import type { SessionPreviewSection } from "../lib/delivery-session-preview";
import styles from "./delivery-ui.module.css";

export function DeliveryPreviewSections({ sections }: { sections: SessionPreviewSection[] }) {
  return sections.map((item, index) => <article key={index} className={styles.previewSection}>
    <h4>{item.title}</h4>
    {item.reserved && <span className={styles.status}>Reservado para el facilitador</span>}
    {item.body && <p>{item.body}</p>}
    {item.points && <ul>{item.points.map((point, position) => <li key={position}>{point}</li>)}</ul>}
    {item.details?.map((detail, position) => <details key={position}>
      <summary>{detail.title}</summary><p>{detail.body}</p>
    </details>)}
  </article>);
}
