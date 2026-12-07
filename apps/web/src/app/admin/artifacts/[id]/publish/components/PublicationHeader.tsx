'use client';

import { useId } from 'react';

import {
  CheckCircle2,
  Film,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
  Send,
} from 'lucide-react';
import type { PublicationProfile } from '@/domains/publication/types/publication.types';
import styles from '../PublicationWorkspace.module.css';

interface PublicationHeaderProps {
  artifactTitle: string;
  hybrid: boolean;
  lessonsCount: number;
  status?: string;
  publishFailure: { message: string; requestId?: string } | null;
  profile?: PublicationProfile;
  isReady: boolean;
  publicationBlock: string | null;
  metadataCompleteCount: number;
  metadataRequiredCount: number;
  selectedLessonsCount: number;
  selectableLessonsCount: number;
  isSaving: boolean;
  isPublishing: boolean;
  isResetting: boolean;
  onReset: () => void;
  onSaveDraft: () => void;
  onPublish: () => void;
}

function getStatusLabel(status?: string) {
  if (status === 'RECEIVED') return 'Recibido en Academy';
  if (status === 'QUEUED') return 'Confirmación pendiente';
  if (status === 'NO_HYBRID_RECEIPT') return 'Sin recibo híbrido';
  if (status === 'REJECTED') return 'Rechazado';
  if (status === 'SENT') return 'Enviado';
  if (status === 'APPROVED') return 'Aprobado';
  if (status === 'READY') return 'Listo';
  if (status === 'DRAFT') return 'Borrador';
  return 'Nuevo';
}

export function PublicationHeader({
  artifactTitle,
  hybrid,
  lessonsCount,
  status,
  publishFailure,
  profile,
  isReady,
  publicationBlock,
  metadataCompleteCount,
  metadataRequiredCount,
  selectedLessonsCount,
  selectableLessonsCount,
  isSaving,
  isPublishing,
  isResetting,
  onReset,
  onSaveDraft,
  onPublish,
}: PublicationHeaderProps) {
  const blockId = useId();
  return (
    <header className={styles.releaseHeader}>
      <div className={styles.releaseIdentity}>
        <span className={styles.releaseIcon} aria-hidden="true">
          <Rocket size={20} />
        </span>
        <div className={styles.releaseCopy}>
          <span className={styles.eyebrow}>{hybrid ? 'Publicación híbrida · Academy' : 'Centro de publicación'}</span>
          <div className={styles.releaseTitleRow}>
            <h2>{artifactTitle}</h2>
            <span className={styles.statusBadge} data-status={publishFailure ? 'ERROR' : status || 'NEW'}>
              {publishFailure ? 'Envío sin confirmar' : getStatusLabel(status)}
            </span>
          </div>
          <p>{hybrid ? 'Envía a Academy el recorrido completo, con sus lecciones y la preparación de las sesiones en vivo.' : 'Prepara la entrega, valida el contenido y envíalo a SofLIA.'}</p>
        </div>
      </div>

      <div className={styles.releaseMetrics}>
        <div className={styles.releaseMetric} data-complete={metadataCompleteCount === metadataRequiredCount}>
          <CheckCircle2 size={17} />
          <span>
            <strong>{metadataCompleteCount}/{metadataRequiredCount}</strong>
            <small>datos listos</small>
          </span>
        </div>
        <div className={styles.releaseMetric} data-complete={selectedLessonsCount > 0 && (!hybrid || selectedLessonsCount === selectableLessonsCount)}>
          <Film size={17} />
          <span>
            <strong>{selectedLessonsCount}/{selectableLessonsCount}</strong>
            <small>{hybrid ? 'videos de Academy asignados' : 'videos incluidos'}</small>
          </span>
        </div>
        <div className={styles.releaseMetric}>
          <span>
            <strong>{lessonsCount}</strong>
            <small>lecciones totales</small>
          </span>
        </div>
      </div>

      <div className={styles.releaseActions}>
        <button
          type="button"
          onClick={onReset}
          disabled={isResetting || isSaving || isPublishing}
          className={styles.iconButton}
          title="Sincronizar videos desde Producción"
          aria-label="Sincronizar videos desde Producción"
        >
          {isResetting ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
        </button>

        <button
          type="button"
          onClick={onSaveDraft}
          disabled={isSaving || isPublishing}
          className={styles.secondaryButton}
        >
          {isSaving ? (
            <Loader2 className="animate-spin" size={16} />
          ) : (
            <Save size={16} />
          )}
          Guardar borrador
        </button>

        {profile?.platform_role !== 'CONSTRUCTOR' && (
          <button
            type="button"
            onClick={onPublish}
            disabled={(!hybrid && !isReady) || isSaving || isPublishing}
            aria-describedby={publicationBlock ? blockId : publishFailure ? `${blockId}-error` : undefined}
            className={styles.primaryButton}
          >
            {isPublishing ? (
              <Loader2 className="animate-spin" size={16} />
            ) : (
              <Send size={16} />
            )}
            {hybrid ? 'Enviar taller híbrido a Academy' : 'Enviar a SofLIA'}
          </button>
        )}
      </div>
      {publicationBlock && <p id={blockId} role="status" className={styles.releaseBlock}>{publicationBlock}</p>}
      {publishFailure && (
        <p id={`${blockId}-error`} role="alert" className={styles.releaseBlock}>
          {publishFailure.message}
          {publishFailure.requestId && <> Referencia de soporte <code>{publishFailure.requestId}</code>.</>}
        </p>
      )}
    </header>
  );
}
