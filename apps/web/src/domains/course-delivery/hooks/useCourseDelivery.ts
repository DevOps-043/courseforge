"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DeliverySnapshot } from "../services/delivery-api";
import type { z } from "zod";
import type { deliveryCommandSchema } from "../services/delivery-api";
import { usePolling } from "../../../shared/hooks/usePolling";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { deliveryProgressNeedsReload, isDeliveryProgressFor } from "../lib/delivery-progress";

type CommandInput = z.infer<typeof deliveryCommandSchema> extends infer Command ? Command extends { revision: number } ? Omit<Command, "revision"> : never : never;
export function useCourseDelivery(artifactId: string, contextVersion = "") {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<DeliverySnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const activeArtifact = useRef(artifactId);
  const requestVersion = useRef(0);
  const manualRequest = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkedAt, setCheckedAt] = useState("");
  const latestSnapshot = useRef<DeliverySnapshot | null>(null);
  useEffect(() => { latestSnapshot.current = snapshot; }, [snapshot]);

  // Devuelve true cuando el sondeo ligero detecta que hace falta el snapshot completo.
  const read = useCallback(async (mode: "manual" | "focus" | "progress" | "reload"): Promise<boolean> => {
    if (activeArtifact.current !== artifactId) return false;
    // Una lectura parcial o el foco no deben interrumpir la consulta solicitada.
    if (manualRequest.current && mode !== "reload") return false;
    const version = ++requestVersion.current;
    const manual = mode === "manual";
    const progress = mode === "progress";
    const current = () => activeArtifact.current === artifactId && version === requestVersion.current;
    manualRequest.current = manual;
    return fetch("/api/artifacts/" + artifactId + "/delivery" + (progress ? "?view=progress" : ""), {
      cache: "no-store", signal: AbortSignal.timeout(DELIVERY_LIMITS.snapshotTimeoutMs),
    }).then(async response => {
      const result = await response.json().catch(() => null);
      if (!current()) return false;
      const lightweight = progress && isDeliveryProgressFor(result, artifactId);
      // Un servidor anterior (despliegue escalonado o rollback) ignora view=progress y devuelve el snapshot completo.
      if (!response.ok || (!lightweight && result?.workspace?.artifact_id !== artifactId)) {
        setError(!response.ok && typeof result?.message === "string" && result.message
          ? result.message : "No se pudo consultar la impartición. Vuelve a intentarlo.");
        return false;
      }
      if (lightweight) {
        const previous = latestSnapshot.current;
        if (!previous || previous.workspace.artifact_id !== artifactId
          || deliveryProgressNeedsReload({ revision: previous.workspace.revision, run: previous.run }, result)) return true;
        // Misma revisión y misma ejecución en curso: solo cambia el estado de la ejecución.
        setSnapshot((latest): DeliverySnapshot | null => latest && latest.workspace.artifact_id === artifactId ? { ...latest, run: result.run } as DeliverySnapshot : latest);
        setError("");
        return false;
      }
      setSnapshot(previous => progress ? { ...result, settings: previous?.settings || [] } : result);
      setError("");
      if (manual) setCheckedAt(new Date().toLocaleTimeString("es-MX"));
      return false;
    }).catch(failure => {
      if (current()) setError(failure instanceof Error && failure.name === "TimeoutError"
        ? "La consulta de impartición tardó demasiado. Vuelve a intentarlo."
        : "No se pudo consultar la impartición. Comprueba la conexión y vuelve a intentarlo.");
      return false;
    }).finally(() => {
      if (current()) {
        manualRequest.current = false;
        if (mode === "reload") setCheckedAt("");
        setRefreshing(false);
      }
    });
  }, [artifactId]);
  const refresh = useCallback(async () => {
    if (busy || manualRequest.current || activeArtifact.current !== artifactId) return;
    setRefreshing(true);
    setCheckedAt("");
    setError("");
    await read("manual");
  }, [artifactId, busy, read]);
  useEffect(() => {
    activeArtifact.current = artifactId;
    void read("reload");
    return () => { activeArtifact.current = ""; };
  }, [artifactId, contextVersion, read]);
  useEffect(() => {
    const onFocus = () => { void read("focus"); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [read]);
  const currentSnapshot = snapshot?.workspace.artifact_id === artifactId ? snapshot : null;
  const running = currentSnapshot?.run && ["QUEUED", "RUNNING"].includes(currentSnapshot.run.status);
  // La recarga completa usa la lectura de foco: cede ante una consulta manual pendiente.
  const poll = useCallback(async () => { if (await read("progress")) await read("focus"); }, [read]);
  usePolling(poll, Boolean(running), { intervalMs: DELIVERY_LIMITS.pollIntervalMs });
  const command = async (input: CommandInput) => {
    if (!snapshot || snapshot.workspace.artifact_id !== artifactId) throw new Error("Espera a que cargue el curso.");
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/artifacts/${artifactId}/delivery`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, revision: snapshot.workspace.revision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "No se pudo completar la operación.");
      await read("reload"); router.refresh();
      return result;
    } catch (failure) { const message = failure instanceof Error ? failure.message : "No se pudo completar la operación."; setError(message); throw new Error(message); }
    finally { setBusy(false); }
  };
  return { snapshot: currentSnapshot, busy, error, refresh, refreshing, checkedAt, command, artifactId };
}
export type CourseDeliveryController = ReturnType<typeof useCourseDelivery>;
