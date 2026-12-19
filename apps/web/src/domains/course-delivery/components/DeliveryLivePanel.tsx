"use client";

import { academyAgenda, matchAgendaTargets } from "../lib/agenda-targets";
import { EngineSelect } from "@/components/ui/EngineSelect";
import { useId, useRef, useState, type FormEvent } from "react";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import { engineTargetsSchema } from "../types/engine-preparation.contract";
import type { z } from "zod";
import styles from "./delivery-ui.module.css";

export function DeliveryLivePanel({controller}:{controller:CourseDeliveryController}){
  const [source,setSource]=useState(""),[destination,setDestination]=useState(""),[targets,setTargets]=useState<z.infer<typeof engineTargetsSchema>>([]),[notice,setNotice]=useState("");
  const pending=useRef(false);
  const fieldId = useId();
  const [phase, setPhase] = useState<"idle" | "loading" | "delivering">("idle");
  const [failed, setFailed] = useState(false);
  const snapshot=controller.snapshot;
  if(!snapshot?.canReview||!snapshot.readiness.materialsReady)return null;
  async function load(){
    if(pending.current)return;pending.current=true;setNotice("");setFailed(false);setPhase("loading");
    try{const response=await controller.command({action:"LIVE_TARGETS"});const items=engineTargetsSchema.parse("targets" in response?response.targets:undefined);setTargets(items);setDestination("");if(!items.length)setNotice("No tienes sesiones programadas en Academy para esta organización.");}
    catch(error){setFailed(true);setNotice(error instanceof Error?error.message:"No se pudieron consultar tus sesiones.");}
    finally{pending.current=false;setPhase("idle");}
  }
  async function deliver(event:FormEvent){
    event.preventDefault();if(pending.current||!source||!destination)return;
    const target=targets.find(item=>item.session_id===destination);if(!target)return;
    pending.current=true;setNotice("");setFailed(false);setPhase("delivering");
    try{await controller.command({action:"DELIVER",sourceSessionId:source,target:{organization_slug:snapshot!.organizationSlug,session_id:target.session_id,course_id:target.course_id}});setDestination("");setNotice("Preparación confirmada en Academy. Abre o actualiza el aula en Hub para consultar la revisión recibida.");}
    catch(error){setFailed(true);setNotice(error instanceof Error?error.message:"No se confirmó la entrega.");}
    finally{pending.current=false;setPhase("idle");}
  }
  async function sendAgenda() {
    if (pending.current || !window.confirm("¿Enviar títulos, objetivos y duración a tu cuenta de Academy? Se actualizará la propuesta de este curso sin programar sesiones.")) return;
    pending.current = true;
    setFailed(false);
    setPhase("delivering");
    setNotice("");
    try {
      await controller.command({ action: "SEND_AGENDA" });
      setNotice("Agenda disponible en In Live. Selecciona el curso de destino para revisar y aprobar el calendario.");
    } catch (error) {
      setFailed(true);
      setNotice(error instanceof Error ? error.message : "No se confirmó la agenda.");
    } finally { pending.current = false; setPhase("idle"); }
  }
  function exportAgenda() {
    const agenda = academyAgenda(snapshot!.workspace.document.agenda);
    const url = URL.createObjectURL(new Blob([JSON.stringify(agenda)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "agenda-soflia.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const selectedCourse = targets.find(item => item.session_id === destination)?.course_id;
  const matches = selectedCourse && snapshot.workspace.document.config.mode === "SYNCHRONOUS"
    ? matchAgendaTargets(snapshot.workspace.document.agenda, targets, selectedCourse) : [];
  async function deliverAll() {
    if (pending.current || !matches.length || !window.confirm("¿Sustituir la preparación de todas las aulas indicadas con los materiales aprobados?")) return;
    pending.current = true;
    setPhase("delivering");
    setFailed(false);
    let completed = 0;
    try {
      for (const { sourceId, target } of matches) {
        setNotice("Entregando " + (completed + 1) + " de " + matches.length + " · " + target.title);
        await controller.command({ action: "DELIVER", sourceSessionId: sourceId, target: {
          organization_slug: snapshot!.organizationSlug, session_id: target.session_id, course_id: target.course_id,
        } });
        completed++;
      }
      setNotice("Preparación entregada a todas las aulas.");
    } catch (error) {
      setFailed(true);
      setNotice(completed + " entregas confirmadas. " + (error instanceof Error ? error.message : "Revisa las pendientes."));
    } finally { pending.current = false; setPhase("idle"); }
  }
  const busy = controller.busy || phase !== "idle";
  return <form onSubmit={event=>void deliver(event)} className={styles.transfer} aria-busy={phase !== "idle"}>
    <header><p className={styles.eyebrow}>Entrega al aula</p><h3>Prepara tu sesión en Hub</h3>
    <p>Elige un aula para enviar la preparación aprobada. Puedes elegir otra aula y usar el mismo contenido en una nueva edición. Las notas y respuestas quedan reservadas para instructores autorizados.</p></header>
    {snapshot.workspace.document.config.mode === "SYNCHRONOUS" && <div>
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void sendAgenda()}>Enviar agenda completa a Academy</button>
      <button type="button" onClick={exportAgenda} disabled={busy}>Descargar agenda para programar en Academy</button>
      <p>En In Live, selecciona la agenda recibida o importa el archivo y aprueba las fechas del curso. El archivo solo incluye títulos, objetivos, duración e identificadores.</p>
    </div>}
    <ol className={styles.transferSteps} aria-label="Recorrido de la preparación"><li>1. Architect · Preparar</li><li>2. Academy · Validar</li><li>3. Hub · Impartir</li></ol>
    <div className={styles.transferFields}>
      <div>
        <label htmlFor={`${fieldId}-source`}>Contenido que impartirás</label>
        <EngineSelect
          id={`${fieldId}-source`}
          className={styles.selectField}
          required
          disabled={busy}
          value={source}
          onValueChange={setSource}
          options={[
            { value: "", label: "Elige una sesión del curso" },
            ...snapshot.workspace.document.agenda.map(item => ({ value: item.id, label: item.title })),
          ]}
        />
      </div>
      <div>
        <label htmlFor={`${fieldId}-destination`}>Aula de destino</label>
        <EngineSelect
          id={`${fieldId}-destination`}
          className={styles.selectField}
          required
          disabled={busy || !targets.length}
          value={destination}
          onValueChange={setDestination}
          options={[
            { value: "", label: targets.length ? "Elige una sesión programada" : "Consulta tus sesiones para elegir el aula" },
            ...targets.map(item => ({
              value: item.session_id,
              label: `${item.title} · ${new Date(item.starts_at).toLocaleString("es-MX")}`,
            })),
          ]}
        />
      </div>
    </div>
    {matches.length > 0 && <div>
      <p>La agenda coincide con estas aulas del curso seleccionado. Comprueba cada destino antes de entregar.</p>
      <ol>{matches.map(({target}) => <li key={target.session_id}>{target.title} · {new Date(target.starts_at).toLocaleString("es-MX")}</li>)}</ol>
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void deliverAll()}>Entregar toda la agenda a estas aulas</button>
    </div>}
    <p>La entrega sustituye la preparación previa de la sesión elegida. Academy valida su estado y protege las respuestas y entregas existentes.</p>
    <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>void load()}>{phase === "loading" ? "Consultando sesiones…" : "Consultar mis sesiones de Academy"}</button>
      <button disabled={busy||!source||!destination} type="submit" className={styles.primary}>{phase === "delivering"?"Entregando…":"Entregar preparación a Academy"}</button>
    </div>
    {phase !== "idle" && <p role="status">{phase === "loading" ? "Buscando las sesiones a las que tienes acceso…" : "Esperando la confirmación de Academy…"}</p>}
    {notice&&<p className={styles.transferNotice} role={failed ? "alert" : "status"}>{notice}</p>}
  </form>;
}
