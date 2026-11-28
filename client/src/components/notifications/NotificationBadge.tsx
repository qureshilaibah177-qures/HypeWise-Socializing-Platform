import { badgeLabel } from '@/utils/notificationText';
import { cn } from '@/utils/cn';

interface NotificationBadgeProps {
  count: number | undefined;
  /** "corner" sits on top of an icon (position it with className); "pill" sits inline at the end of a row. */
  variant?: 'corner' | 'pill';
  className?: string;
}

/** The unread count as a small red badge. Renders nothing for zero or an unknown count. The number is also read out to screen readers. */
export function NotificationBadge({ count, variant = 'corner', className }: NotificationBadgeProps) {
  const label = badgeLabel(count);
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
      <span className="sr-only">{`${label} unread notifications`}</span>
    </span>
  );
}
