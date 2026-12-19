"use client";

import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import type { HTMLAttributes } from "react";
import styles from "./ReorderControls.module.css";

/**
 * Control compacto de orden: asa de arrastre opcional y flechas apiladas.
 * Las etiquetas accesibles conservan el formato «Subir <elemento>» / «Bajar <elemento>».
 */
export function ReorderControls({
  label,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  disabled = false,
  handle,
  className,
}: {
  label: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  disabled?: boolean;
  /** Props del asa de arrastre; sin ellas solo se muestran las flechas. */
  handle?: HTMLAttributes<HTMLSpanElement>;
  className?: string;
}) {
  return (
    <div className={className ? `${styles.root} ${className}` : styles.root}>
      {handle && (
        <span aria-hidden="true" title={`Arrastrar ${label}`} {...handle} className={styles.handle}>
          <GripVertical size={14} strokeWidth={1.75} />
        </span>
      )}
      <div className={styles.arrows}>
        <button type="button" className={styles.arrow} aria-label={`Subir ${label}`} title="Subir"
          disabled={disabled || !canMoveUp} onClick={onMoveUp}>
          <ChevronUp size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button type="button" className={styles.arrow} aria-label={`Bajar ${label}`} title="Bajar"
          disabled={disabled || !canMoveDown} onClick={onMoveDown}>
          <ChevronDown size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
