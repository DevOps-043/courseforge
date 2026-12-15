"use client";

import { useEffect, useState } from "react";
import { checkHybridPublicationAccessAction } from "../actions/hybrid-publication-preflight.actions";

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

  return <div className="space-y-2">
    {result === null ? <p role="status">Comprobando el vínculo con Academy…</p>
      : result.ok ? <p role="status">Academy verificó el vínculo y tu acceso. El instructor se valida al enviar el taller.</p>
        : <p role="alert">
          {result.message}
          {"requestId" in result && result.requestId && <> Referencia de soporte <code>{result.requestId}</code>.</>}
        </p>}
    <button type="button" disabled={result === null} onClick={() => {
      setResult(null);
      setAttempt(value => value + 1);
    }}>Volver a comprobar Academy</button>
  </div>;
}
