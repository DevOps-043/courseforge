/** Un límite global incluye configuración, reparaciones y modelos de respaldo. */
export class SlideTemplateDesignDeadlineError extends Error {
  constructor() { super("El diseño con IA agotó su presupuesto de ejecución. La versión anterior se conserva."); }
}

export async function withinSlideTemplateDesignDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>, milliseconds: number,
): Promise<T> {
  if (milliseconds <= 0) throw new SlideTemplateDesignDeadlineError();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new SlideTemplateDesignDeadlineError();
      controller.abort(error);
      reject(error);
    }, Math.max(0, milliseconds));
  });
  try { return await Promise.race([Promise.resolve().then(() => run(controller.signal)), deadline]); }
  finally { if (timer) clearTimeout(timer); }
}
