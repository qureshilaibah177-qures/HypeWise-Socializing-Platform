import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon } from './Icon';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  error?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ label, error, className, id, ...rest }, ref) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="group flex cursor-pointer items-start gap-3 text-sm text-ink-muted">
        <span className="relative mt-0.5 grid size-5 shrink-0 place-items-center">
          <input
            ref={ref}
            id={inputId}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            className={cn(
              'peer size-5 appearance-none rounded-md border bg-surface transition-colors',
              'checked:border-accent-strong checked:bg-accent-strong',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric',
              error ? 'border-danger' : 'border-line-strong group-hover:border-accent',
            )}
            {...rest}
          />
          <Icon
            name="check"
            size={14}
            strokeWidth={3}
            className="pointer-events-none absolute text-white opacity-0 transition-opacity peer-checked:opacity-100"
          />
        </span>
        <span className="leading-snug">{label}</span>
      </label>
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
});
