-- Reserva y finalización serializadas del diseño IA. No llama a proveedores.
BEGIN;
CREATE OR REPLACE FUNCTION public.reserve_slide_template_ai_design(
  p_conversation uuid, p_organization uuid, p_user uuid, p_mode text, p_job uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE previous public.soflia_bundle_messages%ROWTYPE; latest public.soflia_bundle_specs%ROWTYPE;
  instruction public.soflia_bundle_messages%ROWTYPE; job jsonb; requested timestamptz := clock_timestamp(); total integer;
BEGIN
  -- Orden de locks estable; también serializa el cupo entre conversaciones del actor.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_organization::text || ':' || p_user::text, 0));
  PERFORM 1 FROM public.soflia_bundle_conversations WHERE id=p_conversation AND organization_id=p_organization AND artifact_kind='slide_template' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plantilla no disponible en esta organización'; END IF;
  IF p_mode IS NULL OR p_job IS NULL OR p_user IS NULL OR p_mode NOT IN ('create','rewrite') THEN RAISE EXCEPTION 'Modo de diseño inválido'; END IF;
  SELECT * INTO previous FROM public.soflia_bundle_messages WHERE conversation_id=p_conversation AND organization_id=p_organization AND role='TOOL' AND metadata ? 'aiDesignJob' ORDER BY created_at DESC,id DESC LIMIT 1;
  IF previous.metadata->'aiDesignJob'->>'status'='PENDING' THEN
    IF (previous.metadata->'aiDesignJob'->>'requestedAt')::timestamptz > requested - interval '15 minutes' THEN RETURN jsonb_build_object('status','CONFLICT'); END IF;
    UPDATE public.soflia_bundle_messages SET content_redacted='El diseño con IA no respondió. Vuelve a intentarlo.',
      metadata=jsonb_set(metadata,'{aiDesignJob,status}','"FAILED"') || jsonb_build_object('issues',jsonb_build_array('El trabajo superó el plazo de 15 minutos.')) WHERE id=previous.id;
  END IF;
  SELECT * INTO latest FROM public.soflia_bundle_specs WHERE conversation_id=p_conversation AND organization_id=p_organization ORDER BY version_number DESC LIMIT 1;
  IF latest.spec_json ? 'designBase' OR (latest.spec_json ? 'importedDesign' AND NOT latest.spec_json ? 'generatedDesign') OR (latest.id IS NOT NULL AND NOT latest.spec_json ? 'importedDesign') OR (p_mode='rewrite' AND NOT coalesce(latest.spec_json ? 'generatedDesign',false)) THEN
    RETURN jsonb_build_object('status','INVALID_MODE');
  END IF;
  SELECT * INTO instruction FROM public.soflia_bundle_messages WHERE conversation_id=p_conversation AND organization_id=p_organization AND role='USER' ORDER BY created_at DESC,id DESC LIMIT 1;
  IF instruction.id IS NULL OR btrim(instruction.content_redacted)='' THEN RETURN jsonb_build_object('status','NO_INSTRUCTION'); END IF;
  SELECT count(DISTINCT metadata->'aiDesignJob'->>'id') INTO total FROM public.soflia_bundle_messages
    WHERE organization_id=p_organization AND created_by=p_user AND role='TOOL' AND metadata ? 'aiDesignJob' AND created_at>=requested-interval '1 hour';
  IF total>=12 THEN RETURN jsonb_build_object('status','LIMIT'); END IF;
  job=jsonb_build_object('id',p_job,'status','PENDING','mode',p_mode,'requestedAt',to_char(requested AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  INSERT INTO public.soflia_bundle_messages(conversation_id,organization_id,role,content_redacted,metadata,created_by,created_at)
    VALUES(p_conversation,p_organization,'TOOL','Diseñando la plantilla con IA…',jsonb_build_object('aiDesignJob',job,'instructionMessageId',instruction.id,'baseSpecId',latest.id),p_user,requested);
  RETURN job;
END $$;

CREATE OR REPLACE FUNCTION public.finish_slide_template_ai_design(
  p_conversation uuid, p_organization uuid, p_user uuid, p_job uuid,
  p_status text, p_content text, p_metadata jsonb, p_spec jsonb DEFAULT NULL, p_spec_hash text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE current_job public.soflia_bundle_messages%ROWTYPE; latest public.soflia_bundle_specs%ROWTYPE; saved uuid;
  final_status text := p_status; issues jsonb := p_metadata->'issues';
BEGIN
  PERFORM 1 FROM public.soflia_bundle_conversations WHERE id=p_conversation AND organization_id=p_organization AND artifact_kind='slide_template' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','SKIPPED'); END IF;
  SELECT * INTO current_job FROM public.soflia_bundle_messages WHERE conversation_id=p_conversation AND organization_id=p_organization AND role='TOOL' AND metadata ? 'aiDesignJob' ORDER BY created_at DESC,id DESC LIMIT 1;
  IF current_job.metadata->'aiDesignJob'->>'id' IS DISTINCT FROM p_job::text OR current_job.metadata->'aiDesignJob'->>'status' IS DISTINCT FROM 'PENDING' OR current_job.created_by IS DISTINCT FROM p_user THEN RETURN jsonb_build_object('status','SKIPPED'); END IF;
  IF p_status IS NULL OR p_status NOT IN ('DONE','FAILED') THEN RAISE EXCEPTION 'Estado terminal inválido'; END IF;
  SELECT * INTO latest FROM public.soflia_bundle_specs WHERE conversation_id=p_conversation AND organization_id=p_organization ORDER BY version_number DESC LIMIT 1;
  IF (current_job.metadata->'aiDesignJob'->>'requestedAt')::timestamptz <= clock_timestamp()-interval '15 minutes' THEN
    final_status='FAILED'; issues=jsonb_build_array('El trabajo superó el plazo de 15 minutos.');
  ELSIF final_status='DONE' AND (current_job.metadata->>'baseSpecId') IS DISTINCT FROM latest.id::text THEN
    final_status='FAILED'; issues=jsonb_build_array('Otra edición sustituyó la versión de partida. Reintenta sobre la versión vigente.');
  END IF;
  IF final_status='DONE' THEN
    IF p_spec IS NULL OR p_spec_hash IS NULL THEN RAISE EXCEPTION 'Falta una especificación validada'; END IF;
    INSERT INTO public.soflia_bundle_specs(conversation_id,organization_id,version_number,spec_json,spec_hash,created_by)
      VALUES(p_conversation,p_organization,coalesce(latest.version_number,0)+1,p_spec,p_spec_hash,p_user) RETURNING id INTO saved;
    UPDATE public.soflia_bundle_conversations SET status='READY_FOR_GENERATION',updated_at=clock_timestamp() WHERE id=p_conversation;
  ELSE
    IF issues IS NULL OR jsonb_typeof(issues)<>'array' OR jsonb_array_length(issues)=0 THEN issues=jsonb_build_array('No se pudo completar el diseño. Reintenta.'); END IF;
  END IF;
  UPDATE public.soflia_bundle_messages SET content_redacted=CASE WHEN final_status=p_status THEN p_content ELSE 'El diseño dejó de estar vigente. Vuelve a intentarlo.' END,
    metadata=jsonb_set(metadata,'{aiDesignJob,status}',to_jsonb(final_status)) || (coalesce(p_metadata,'{}'::jsonb) - 'aiDesignJob' - 'baseSpecId' - 'instructionMessageId')
      || CASE WHEN final_status='FAILED' THEN jsonb_build_object('issues',issues) ELSE jsonb_build_object('specId',saved,'specHash',p_spec_hash) END
    WHERE id=current_job.id;
  RETURN jsonb_build_object('status',final_status,'specId',saved);
END $$;
REVOKE ALL ON FUNCTION public.reserve_slide_template_ai_design(uuid,uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_slide_template_ai_design(uuid,uuid,uuid,uuid,text,text,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_slide_template_ai_design(uuid,uuid,uuid,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_slide_template_ai_design(uuid,uuid,uuid,uuid,text,text,jsonb,jsonb,text) TO service_role;
COMMIT;
