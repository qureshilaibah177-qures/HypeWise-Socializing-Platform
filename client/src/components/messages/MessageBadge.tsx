import { cn } from '@/utils/cn';
import { messageBadgeLabel } from '@/utils/messageText';

interface MessageBadgeProps {
  /** Number of conversations with unread messages. */
  count: number | undefined;
  variant?: 'corner' | 'pill';
  className?: string;
}

/** Unread conversations as a small badge. Nothing for zero or an unknown count. Read out to screen readers. */
export function MessageBadge({ count, variant = 'corner', className }: MessageBadgeProps) {
  const label = messageBadgeLabel(count);
  if (label === null) return null;
  return (
    <span
      className={cn(
        'inline-grid min-w-[1.125rem] place-items-center rounded-full bg-danger px-1 text-[0.6875rem] font-bold leading-[1.125rem] text-white tabular-nums',
        variant === 'corner' && 'absolute -right-1 -top-1 ring-2 ring-surface',
        variant === 'pill' && 'ml-auto',
        className,
      )}
    >
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{`${label} ${count === 1 ? 'conversation' : 'conversations'} with unread messages`}</span>
    </span>
  );
}
