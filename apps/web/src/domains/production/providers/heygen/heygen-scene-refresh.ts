type Clip = { id: string; job_id?: string; deleted?: boolean; status: string };

export function scenePollPlan(
  clips: readonly Clip[],
  voices: readonly { clip_id: string }[],
  checked: ReadonlySet<string>,
) {
  const pending = clips.some(c => !c.deleted && c.status === "WAITING_PROVIDER" && c.job_id);
  const voiced = new Set(voices.map(v => v.clip_id));
  const failures = clips.flatMap(c =>
    !c.deleted && c.status === "FAILED" && c.job_id && voiced.has(c.id) && !checked.has(c.job_id)
      ? [c.job_id] : []);
  if (!pending && !failures.length) return null;
  return { delay: pending ? 8000 : 250, failures };
}

// Solo se actualizan datos de generación del mismo trabajo. El formulario
// conserva su orden, inserciones, eliminaciones y campos aún sin guardar.
const statusFields = [
  "status", "duration", "error_message", "external_id", "file_name", "has_audio",
  "provider", "public_url", "storage_path", "voice_error_message", "voice_status",
] as const;

export function mergeSceneStatuses<T extends Clip>(local: T[], remote: T[]): T[] {
  const byId = new Map(remote.map(clip => [clip.id, clip]));
  return local.map(clip => {
    const update = byId.get(clip.id);
    if (clip.deleted || !update || update.job_id !== clip.job_id) return clip;
    const next = { ...clip };
    for (const field of statusFields) {
      if (field in update) Object.assign(next, { [field]: Reflect.get(update, field) });
      else Reflect.deleteProperty(next, field);
    }
    return next;
  });
}
