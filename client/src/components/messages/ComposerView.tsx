import { type FormEvent, type KeyboardEvent } from 'react';
import { Button, Icon } from '@/components/ui';
import { MESSAGE_MAX_LENGTH } from '@/services/messageApi';

export interface ComposerViewProps {
  value: string;
  error: string | null;
  /** False once neither person follows the other: the box is replaced by a notice. */
  canMessage: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export function ComposerView({ value, error, canMessage, onChange, onSubmit }: ComposerViewProps) {
  if (!canMessage) {
    return (
      <p role="status" className="border-t border-line bg-surface-muted px-4 py-3 text-center text-sm text-ink-muted">
        You can no longer send messages here, because neither of you follows the other. Earlier messages stay available.
      </p>
    );
  }
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit();
    }
  };
  const remaining = MESSAGE_MAX_LENGTH - value.length;
  return (
    <form onSubmit={handleSubmit} className="border-t border-line p-3">
      <div className="flex items-end gap-2">
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKey}
          rows={1}
          aria-label="Message"
          aria-invalid={error ? true : undefined}
          placeholder="Write a message&hellip;"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-brand-electric"
        />
        <Button type="submit" size="md" aria-label="Send message" disabled={value.trim() === ''} leftIcon={<Icon name="send" size={17} />}>
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span role={error ? 'alert' : undefined} className="text-danger">
          {error}
        </span>
        {remaining < 200 && <span className={remaining < 0 ? 'font-semibold text-danger' : 'text-ink-subtle'}>{remaining}</span>}
      </div>
    </form>
  );
}
