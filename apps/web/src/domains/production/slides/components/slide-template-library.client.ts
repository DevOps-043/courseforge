"use client";

import { useEffect, useState } from "react";
import {
  getSlideTemplatePackagesAction,
  type SlideTemplateLibraryItem,
} from "../slide-template-library.actions";

let slideTemplateLibraryCache: SlideTemplateLibraryItem[] | null = null;
let slideTemplateLibraryRequest: Promise<SlideTemplateLibraryItem[]> | null = null;

/** Biblioteca de plantillas de la organización activa, compartida entre Academy y Hub. */
export async function loadSlideTemplateLibrary() {
  if (slideTemplateLibraryCache) {
    return slideTemplateLibraryCache;
  }

  slideTemplateLibraryRequest ||= getSlideTemplatePackagesAction()
    .then((response) => {
      if (!response.success) {
        throw new Error(response.error || "No se pudieron cargar las plantillas de slides");
      }
      slideTemplateLibraryCache = response.slideTemplates || [];
      return slideTemplateLibraryCache;
    })
    .catch((error) => {
      slideTemplateLibraryRequest = null;
      throw error;
    });

  return slideTemplateLibraryRequest;
}

/** Solo las plantillas empaquetadas pueden usarse para generar slides. */
export function usableSlideTemplates(templates: SlideTemplateLibraryItem[]) {
  return templates.filter((template) => template.status === "PACKAGED" && template.bundle_storage_path);
}

export function useSlideTemplateLibrary(enabled = true) {
  const [templates, setTemplates] = useState<SlideTemplateLibraryItem[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    loadSlideTemplateLibrary()
      .then((items) => { if (mounted) setTemplates(usableSlideTemplates(items)); })
      .catch(() => { if (mounted) setError("No se pudieron cargar las plantillas. Se usará la base SofLIA."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [enabled]);
  return { templates, loading, error };
}
