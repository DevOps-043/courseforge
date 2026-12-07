'use client';

import { AlertTriangle, CalendarDays, ClipboardCheck, Film } from 'lucide-react';
import { EngineDialog } from '@/components/ui/EngineDialog';
import styles from '../PublicationWorkspace.module.css';

export interface HybridReviewScope {
  academyLessons: readonly { id: string; title: string }[];
  hubOnlyLessons: readonly string[];
  sessionTitles: readonly string[];
}

interface HybridSubmissionReviewProps {
  isOpen: boolean;
  onClose: () => void;
  onSend: () => void;
  onSaveDraft?: () => void;
  onReviewHub: () => void;
  scope: HybridReviewScope;
  missingVideos: readonly string[];
  invalidHostedVideos: readonly string[];
  missingDurations: readonly string[];
  blocker: string | null;
  canSend: boolean;
  busy: boolean;
}

export function HybridSubmissionReview({
  isOpen, onClose, onSend, onSaveDraft, onReviewHub, scope, missingVideos, invalidHostedVideos, missingDurations, blocker, canSend, busy,
}: HybridSubmissionReviewProps) {
  const total = scope.academyLessons.length;
  const assigned = total - missingVideos.length;
  const videoIssues = [
    { label: 'Sin video asignado', titles: missingVideos },
    { label: 'Con ID o enlace de YouTube o Vimeo inválido', titles: invalidHostedVideos },
    { label: 'Con duración pendiente', titles: missingDurations },
  ];

  return (
    <EngineDialog
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={busy}
      size="standard"
      eyebrow="Publicación híbrida"
      title="Revisa el envío del taller"
      description="Al confirmar, envías a Academy el recorrido y sus materiales, incluidos los videos finales de Architect con integridad verificada. Academy revisa el taller antes de aprobarlo. La preparación de Hub se vincula cuando haya un aula programada."
      icon={blocker ? <AlertTriangle /> : <ClipboardCheck />}
      footer={<>
        <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={busy}>Volver</button>
        {canSend ? (
          <button type="button" className={styles.primaryButton} onClick={onSend} disabled={busy}>
            {scope.sessionTitles.length ? 'Enviar a revisión y programar después' : 'Enviar a revisión en Academy'}
          </button>
        ) : onSaveDraft && (
          <button type="button" className={styles.primaryButton} onClick={onSaveDraft} disabled={busy}>Guardar borrador en Architect</button>
        )}
      </>}
    >
      <div className={styles.hybridReview}>
        {blocker && <div className={styles.partialNotice} role="status">
          <AlertTriangle size={19} aria-hidden="true" />
          <div>
            <strong>Envío a Academy pendiente</strong>
            <p>{blocker}</p>
          </div>
        </div>}

        <section className={styles.hybridReviewSection} aria-label="Videos de Academy">
          <h3><Film size={18} aria-hidden="true" /> Academy · {assigned} de {total} videos asignados</h3>
          {videoIssues.map(({ label, titles }) => titles.length > 0 && (
            <div key={label}>
              <p>{label} ({titles.length})</p>
              <ul>{titles.map((title, index) => <li key={index}>{title}</li>)}</ul>
            </div>
          ))}
        </section>

        <section className={styles.hybridReviewSection} aria-label="Sesiones de Hub">
          <h3><CalendarDays size={18} aria-hidden="true" /> Hub · {scope.sessionTitles.length} sesiones previstas</h3>
          {scope.sessionTitles.length > 0 && <>
            <p>Consulta en Academy cuáles tienen fecha y aula confirmadas. La programación puede completarse después del envío a revisión.</p>
            <ul>{scope.sessionTitles.map((title, index) => <li key={index}>{title}</li>)}</ul>
            <button type="button" className={styles.secondaryButton} onClick={onReviewHub} disabled={busy}>Revisar aulas de Hub</button>
          </>}
          {scope.hubOnlyLessons.length > 0 && (
            <details>
              <summary>{scope.hubOnlyLessons.length} lecciones exclusivas de Hub</summary>
              <p>Se incluyen en el recorrido para impartirse en vivo.</p>
              <ul>{scope.hubOnlyLessons.map((title, index) => <li key={index}>{title}</li>)}</ul>
            </details>
          )}
        </section>
      </div>
    </EngineDialog>
  );
}
