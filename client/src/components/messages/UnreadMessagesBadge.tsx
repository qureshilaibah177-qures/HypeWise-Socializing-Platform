import { useMessageUnreadCount } from '@/hooks/useMessages';
import { MessageBadge } from './MessageBadge';

/** The badge wired to the live count of conversations with unread messages. */
export function UnreadMessagesBadge({ variant = 'corner', className }: { variant?: 'corner' | 'pill'; className?: string }) {
  const { data } = useMessageUnreadCount();
  return <MessageBadge count={data} variant={variant} className={className} />;
}
