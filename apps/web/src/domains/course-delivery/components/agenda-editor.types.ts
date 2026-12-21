import type { AgendaDraft } from "../lib/agenda-proposal";
import type { CurriculumLesson, DeliveryConfig } from "../types/delivery.schemas";

export interface AgendaEditorProps {
  draft: AgendaDraft;
  config: DeliveryConfig;
  lessons: CurriculumLesson[];
  change: (draft: AgendaDraft) => void;
  /** Bloquea la edición sin impedir buscar, filtrar ni abrir módulos. */
  readOnly?: boolean;
}
