import type { ProductionRunItemConfiguration } from "./production-automation.types";

type SavedRun = {
  configuration?: { defaults?: ProductionRunItemConfiguration };
  items: Array<{ material_component_id: string; configuration?: ProductionRunItemConfiguration }>;
};

export function productionProfiles(run: SavedRun | null) {
  const defaults = run?.configuration?.defaults;
  const byComponent = new Map((run?.items ?? []).map(({ material_component_id, configuration }) => [
    material_component_id,
    {
      avatar: configuration?.avatar ?? defaults?.avatar,
      slides: configuration?.slides ?? defaults?.slides,
    },
  ] as const));
  // Un borrador anterior puede no incluir las lecciones agregadas después.
  return {
    get: (componentId: string) => byComponent.get(componentId) ?? defaults,
  };
}

export async function readActiveProductionRun(artifactId: string, signal: AbortSignal) {
  const path = "/api/production/automation/runs";
  const options = { cache: "no-store", signal } as const;
  const response = await fetch(path + "?artifactId=" + encodeURIComponent(artifactId), options);
  if (!response.ok) throw new Error("No se pudo consultar el perfil del curso.");
  const { data } = await response.json();
  if (!data?.id) return null;
  const detail = await fetch(path + "/" + encodeURIComponent(data.id), options);
  if (!detail.ok) throw new Error("No se pudo recuperar la configuración de producción.");
  const { data: run } = await detail.json();
  if (run.artifact_id !== artifactId) throw new Error("El perfil no corresponde al curso.");
  return run as SavedRun;
}
