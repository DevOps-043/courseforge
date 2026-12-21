import { ChevronDown, Lock } from "lucide-react";
import type { SessionPreviewSection } from "../lib/delivery-session-preview";
import styles from "./delivery-ui.module.css";

export function DeliveryPreviewSections({ sections, showPhases = false }: { sections: SessionPreviewSection[]; showPhases?: boolean }) {
  return <div className={styles.previewList}>{sections.map((item, index) => <div key={index} className={styles.previewList}>
    {showPhases && item.phase && item.phase !== sections[index - 1]?.phase &&
      <p className={`${styles.sectionLabel} ${styles.phaseLabel}`}>{item.phase}</p>}
    <article className={styles.previewCard}>
      <header className={styles.previewCardHeader}>
        <h4>{item.title}</h4>
        {item.reserved && <span className={styles.pill}><Lock size={12} aria-hidden="true" />Reservado para el facilitador</span>}
      </header>
      {item.body && <p>{item.body}</p>}
      {item.points && <ul>{item.points.map((point, position) => <li key={position}>{point}</li>)}</ul>}
      {item.details?.map((detail, position) => <details key={position} className={styles.previewDetail}>
        <summary><ChevronDown size={14} className={styles.chevron} aria-hidden="true" />{detail.title}</summary>
        <p>{detail.body}</p>
      </details>)}
    </article>
  </div>)}</div>;
}
