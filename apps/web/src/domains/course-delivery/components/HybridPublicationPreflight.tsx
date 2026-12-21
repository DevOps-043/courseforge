"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { checkHybridPublicationAccessAction } from "../actions/hybrid-publication-preflight.actions";
import styles from "./delivery-ui.module.css";

type Result = Awaited<ReturnType<typeof checkHybridPublicationAccessAction>>;

export function HybridPublicationPreflight({ artifactId }: { artifactId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let current = true;
    void checkHybridPublicationAccessAction(artifactId).then(
      value => { if (current) setResult(value); },
      () => { if (current) setResult({ ok: false, message: "No se pudo verificar la conexión con Academy. Vuelve a comprobarla." }); },
    );
    return () => { current = false; };
  }, [artifactId, attempt]);

  const tone = result === null ? undefined : result.ok ? "info" : "danger";
  return <div className={styles.notice} data-tone={tone} role={result && !result.ok ? "alert" : "status"}>
    {result === null ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : result.ok ? <ShieldCheck size={18} aria-hidden="true" /> : <AlertTriangle size={18} aria-hidden="true" />}
    <div className="grid min-w-0 flex-1 gap-3">
      <p>{result === null ? "Comprobando el vínculo con Academy…" : result.ok
        ? "Academy verificó el vínculo y tu acceso. El instructor se valida al enviar el taller."
        : <>{result.message}{"requestId" in result && result.requestId && <> Referencia de soporte <code>{result.requestId}</code>.</>}</>}</p>
      <div><button type="button" className={styles.button} data-variant="ghost" disabled={result === null} onClick={() => {
        setResult(null);
        setAttempt(value => value + 1);
      }}><RefreshCw size={15} aria-hidden="true" />Volver a comprobar Academy</button></div>
    </div>
  </div>;
}
