'use client';

import { forwardRef, useId, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export type ControlDensity = 'standard' | 'compact';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  density?: ControlDensity;
}

/** Primitive sin wrapper para conservar labels externos y layouts existentes. */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ density = 'standard', className, ...props }, ref) => (
    <input ref={ref} className={cn('engine-input', className)} data-density={density} {...props} />
  ),
);
Input.displayName = 'Input';

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  density?: ControlDensity;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(
  ({ density = 'standard', className, rows = 4, ...props }, ref) => (
    <textarea ref={ref} className={cn('engine-input engine-textarea', className)} data-density={density} rows={rows} {...props} />
  ),
);
TextArea.displayName = 'TextArea';

export interface TextFieldProps extends InputProps {
  label?: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  icon?: ReactNode;
  endAdornment?: ReactNode;
  wrapperClassName?: string;
}

/** Los ids unen ayuda/error con el input y permanecen estables en hidratación. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  ({ id, label, help, error, icon, endAdornment, wrapperClassName, density = 'standard', 'aria-describedby': describedBy, 'aria-invalid': invalid, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const helpId = help ? `${inputId}-help` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    return (
      <div className={cn('engine-form-field', wrapperClassName)} data-density={density}>
        {label && <label className="engine-label" htmlFor={inputId}>{label}</label>}
        <div className="engine-input-wrap" data-icon={Boolean(icon)} data-adornment={Boolean(endAdornment)}>
          {icon && <span className="engine-input-icon" aria-hidden="true">{icon}</span>}
          <Input
            {...props}
            ref={ref}
            id={inputId}
            density={density}
            aria-invalid={error ? true : invalid}
            aria-describedby={[describedBy, helpId, errorId].filter(Boolean).join(' ') || undefined}
          />
          {endAdornment && <span className="engine-input-adornment">{endAdornment}</span>}
        </div>
        {help && <p id={helpId} className="engine-field-help">{help}</p>}
        {error && <p id={errorId} className="engine-field-error" role="alert">{error}</p>}
      </div>
    );
  },
);
TextField.displayName = 'TextField';
