export const DELIVERY_LIMITS = {
  sessions: 24,
  lessons: 300,
  sessionMinutes: 480,
  text: 8000,
  requestBytes: 2 * 1024 * 1024,
  workspaceBytes: 8 * 1024 * 1024,
  generationTimeoutMs: 90_000,
  unitAttempts: 4,
  materialsGenerationTimeoutMs: 180_000,
  groundingBudgetMs: 120_000,
  persistenceReserveMs: 15_000,
  generationOutputTokens: 16_000,
  // Presupuesto provisional del prompt por unidad, en caracteres. No deriva del contexto de un
  // modelo concreto: corta casos anómalos antes de llamar al proveedor. Ajustar con el log prompt_medido.
  promptCharacters: 400_000,
  pollIntervalMs: 3000,
  snapshotTimeoutMs: 15_000,
  runBudgetMs: 9 * 60_000,
} as const;

export function deliveryGenerationTimeout(operation: "AGENDA" | "PLAN" | "MATERIALS") {
  return operation === "MATERIALS" ? DELIVERY_LIMITS.materialsGenerationTimeoutMs : DELIVERY_LIMITS.generationTimeoutMs;
}

/** Reserva generación, posible respaldo, auditoría y guardado dentro del lease existente. */
export function deliveryUnitBudget(operation: "AGENDA" | "PLAN" | "MATERIALS", fallback: boolean) {
  return deliveryGenerationTimeout(operation) * (fallback ? 2 : 1) + DELIVERY_LIMITS.groundingBudgetMs + DELIVERY_LIMITS.persistenceReserveMs;
}

export const DELIVERY_CAPABILITIES = {
  AGENDA: { setting: "SYNCHRONOUS_AGENDA", parent: "SYLLABUS", prompt: "SYNCHRONOUS_AGENDA" },
  PLAN: { setting: "SYNCHRONOUS_PLAN", parent: "INSTRUCTIONAL_PLAN", prompt: "SYNCHRONOUS_PLAN" },
  MATERIALS: { setting: "SYNCHRONOUS_MATERIALS", parent: "MATERIALS", prompt: "SYNCHRONOUS_MATERIALS" },
} as const;

export const DELIVERY_PROMPTS = {
  SYNCHRONOUS_AGENDA: "Distribuye el syllabus aprobado en sesiones según cantidad y duración solicitadas. Conserva todos los objetivos y referencias de lección. Una sesión por módulo es solo la propuesta inicial. Identifica el alcance parcial o repaso deliberado. Propón título, objetivos y evidencia principal por sesión. No desarrolles materiales todavía.",
  SYNCHRONOUS_PLAN: "Diseña la conducción de esta sesión: bloques con propósito, tiempos, explicación del facilitador, actividad del participante, recursos necesarios y criterios de revisión. Incluye apertura, transiciones y cierre dentro de la duración disponible. En híbrido relaciona las lecciones Nexus y su uso antes/después: complementario prioriza aplicación; versión de clase cubre los objetivos esenciales. No inventes fuentes ni contenido curricular.",
  SYNCHRONOUS_MATERIALS: "Desarrolla contenido fundamentado para esta sesión desde su plan y fuentes aprobadas: conceptos, ejemplo desarrollado, errores comunes a vigilar, actividades con consigna, respuesta razonada y criterios, notas breves y preparación del facilitador. Genera además quizzes interactivos de elección única para comprobar los objetivos de la sesión, con opciones plausibles, una respuesta correcta y explicación reservada respaldada por las fuentes. Preparación: qué comprender, qué explicar, qué conducir, dónde profundizar y cómo ampliar. Cita solo IDs de fuentes suministradas. Conserva IDs de actividades y correspondencia entre consigna y respuesta. La presentación, guía y cuaderno derivarán de este mismo contenido.",
} as const;
