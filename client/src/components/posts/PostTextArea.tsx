import { useId, type KeyboardEvent } from 'react';
import { cn } from '@/utils/cn';

interface PostTextAreaProps {
  /** Accessible name. Shown to screen readers only: the placeholder carries the visible prompt. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  placeholder?: string;
  /** A message to show (already worded for the user), or null/undefined for none. */
  error?: string | null;
  rows?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Ctrl/Cmd + Enter. */
  onSubmit?: () => void;
  /** Escape. */
  onCancel?: () => void;
}

/** Compact multi-line field with a live "n / max" counter, used by the composer, the editors and the comment box. */
export function PostTextArea({ label, value, onChange, max, placeholder, error, rows = 3, disabled, autoFocus, onSubmit, onCancel }: PostTextAreaProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const over = value.length > max;

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      onSubmit?.();
    } else if (event.key === 'Escape' && onCancel) {
      event.stopPropagation();
      onCancel();
    }
  };

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-invalid={error || over ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className={cn(
          'w-full resize-y rounded-xl border bg-surface px-3.5 py-3 text-[0.9375rem] text-ink placeholder:text-ink-subtle',
          'transition-[border-color,box-shadow] duration-150 focus:outline-none focus:ring-4',
          error || over
            ? 'border-danger focus:border-danger focus:ring-danger/20'
            : 'border-line-strong hover:border-accent/60 focus:border-brand-electric focus:ring-brand-electric/20',
        )}
      />
      <div className="mt-1.5 flex justify-between gap-3 text-xs">
        <span id={errorId} role={error ? 'alert' : undefined} className="font-medium text-danger">
          {error ?? ''}
        </span>
        <span className={cn('tabular-nums', over ? 'font-medium text-danger' : 'text-ink-subtle')}>
          {value.length} / {max}
        </span>
      </div>
    </div>
  );
}
