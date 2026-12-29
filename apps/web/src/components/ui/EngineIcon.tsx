import type { LucideIcon, LucideProps } from 'lucide-react';

export interface EngineIconProps extends Omit<LucideProps, 'size'> {
  icon: LucideIcon;
  size?: 'compact' | 'standard' | 'large' | number;
}

const SIZES = { compact: 16, standard: 20, large: 24 };

/** El control conserva su nombre; sólo los iconos con etiqueta son imágenes accesibles. */
export function EngineIcon({ icon: Icon, size = 'standard', className, ...props }: EngineIconProps) {
  const named = Boolean(props['aria-label'] || props['aria-labelledby']);
  return (
    <Icon
      size={typeof size === 'number' ? size : SIZES[size]}
      strokeWidth={1.75}
      aria-hidden={named ? undefined : true}
      role={named ? 'img' : undefined}
      focusable="false"
      {...props}
      className={`engine-icon ${className || ''}`}
    />
  );
}
