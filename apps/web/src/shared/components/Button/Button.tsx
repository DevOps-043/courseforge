'use client';

import React, { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { EngineIcon } from '@/components/ui/EngineIcon';
import { cn } from '@/shared/utils/cn';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'standard' | 'compact';
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'standard', loading = false, disabled, icon, children, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          'engine-button',
          `engine-button--${variant === 'outline' ? 'secondary' : variant}`,
          size === 'compact' && 'engine-button--compact',
          className
        )}
        {...props}
        aria-busy={loading || props['aria-busy'] || undefined}
      >
        {loading ? <EngineIcon icon={Loader2} size={size === 'compact' ? 'compact' : 'standard'} className="engine-spinner" /> : icon}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export type IconButtonProps = Omit<ButtonProps, 'children' | 'icon'> & {
  'aria-label': string;
  icon: ReactNode;
};

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, className, variant = 'ghost', ...props }, ref) => (
    <Button ref={ref} variant={variant} className={cn('engine-button--icon', className)} icon={icon} {...props} />
  ),
);
IconButton.displayName = 'IconButton';
