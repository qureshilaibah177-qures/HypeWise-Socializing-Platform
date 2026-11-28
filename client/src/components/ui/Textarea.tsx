import { forwardRef, useId, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
  /** Shows "n / max" under the field when set. */
  counterMax?: number;
}

/** Multi-line counterpart of Input, with the same label, hint and error behaviour. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, counterMax, className, id, value, ...rest },
  ref,
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  const length = typeof value === 'string' ? value.length : 0;

  return (
    <div>
      <label htmlFor={fieldId} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      <textarea
        ref={ref}
        id={fieldId}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'min-h-28 w-full resize-y rounded-xl border bg-surface px-3.5 py-3 text-[0.9375rem] text-ink placeholder:text-ink-subtle',
          'transition-[border-color,box-shadow] duration-150',
          'focus:border-brand-electric focus:outline-none focus:ring-4 focus:ring-brand-electric/20',
          error ? 'border-danger focus:border-danger focus:ring-danger/20' : 'border-line-strong hover:border-accent/60',
          className,
        )}
        {...rest}
      />
      <div className="mt-1.5 flex justify-between gap-3 text-xs">
        <span id={error ? `${fieldId}-error` : `${fieldId}-hint`} className={error ? 'font-medium text-danger' : 'text-ink-muted'}>
          {error ?? hint}
        </span>
        {counterMax !== undefined && (
          <span className={cn('tabular-nums', length > counterMax ? 'font-medium text-danger' : 'text-ink-subtle')}>
            {length} / {counterMax}
          </span>
        )}
      </div>
    </div>
  );
});
