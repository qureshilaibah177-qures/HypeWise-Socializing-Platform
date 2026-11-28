import { useUnreadCount } from '@/hooks/useNotifications';
import { NotificationBadge } from './NotificationBadge';

/** The badge wired to the live unread count. If the count cannot be loaded, the last known value stays (or nothing shows). */
export function UnreadBadge({ variant = 'corner', className }: { variant?: 'corner' | 'pill'; className?: string }) {
  const { data } = useUnreadCount();
  return <NotificationBadge count={data} variant={variant} className={className} />;
}
