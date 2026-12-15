"use client";

import { useEffect } from "react";

// Solo se cuenta la presencia de formularios pendientes. Los datos quedan en cada editor.
let pendingForms = 0;

export function confirmCourseNavigation() {
  return pendingForms === 0 || window.confirm("Hay cambios sin guardar en el curso. ¿Salir y perder esos cambios?");
}

export function guardCourseLink(event: { preventDefault: () => void }) {
  if (!confirmCourseNavigation()) event.preventDefault();
}

export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    pendingForms++;
    window.addEventListener("beforeunload", warn);
    return () => {
      pendingForms--;
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);
}
