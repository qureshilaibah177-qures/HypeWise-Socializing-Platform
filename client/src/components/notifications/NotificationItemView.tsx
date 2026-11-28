import { Link } from 'react-router-dom';
import { Avatar, Icon } from '@/components/ui';
import type { NotificationData } from '@/types/notifications';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';
import { actionText, actorName, notificationLink, previewText } from '@/utils/notificationText';
import { formatRelativeTime, fullDate } from '@/utils/postText';

export interface NotificationItemViewProps {
  notification: NotificationData;
  /** Injectable clock for tests. */
  now?: number;
  /** The row was opened (the link was followed). The parent marks it read. */
  onOpen: (notification: NotificationData) => void;
  onMarkRead: (notification: NotificationData) => void;
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric';

/** One notification. Presentational: opening and marking read are reported through callbacks. */
export function NotificationItemView({ notification, now, onOpen, onMarkRead }: NotificationItemViewProps) {
  const name = actorName(notification);
  const link = notificationLink(notification);
  const preview = previewText(notification);
  const unread = !notification.isRead;

  const body = (
    <>
      <Avatar name={name} src={resolveImageUrl(notification.actor.avatarUrl)} size="md" />
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm leading-snug text-ink', unread && 'font-semibold')}>
          <span className="font-bold">{name}</span> {actionText(notification)}
        </span>
        {preview && (
          <span className="mt-1.5 block truncate rounded-lg border-l-2 border-line-strong bg-surface-muted px-2.5 py-1 text-sm font-normal text-ink-muted">
            &ldquo;{preview}&rdquo;
          </span>
        )}
        <time dateTime={notification.createdAt} title={fullDate(notification.createdAt)} className="mt-1 block text-xs font-normal text-ink-subtle">
          {formatRelativeTime(notification.createdAt, now)}
        </time>
      </span>
    </>
  );

  return (
    <li data-unread={unread ? 'true' : 'false'} className={cn('relative flex items-start gap-2 px-4 py-4 transition-colors sm:px-5', unread ? 'bg-accent-soft/50' : 'bg-surface')}>
      {unread && <span aria-hidden="true" className="absolute left-1.5 top-1/2 size-2 -translate-y-1/2 rounded-full bg-accent sm:left-2" />}
      {link ? (
        <Link to={link} onClick={() => onOpen(notification)} className={cn('flex min-w-0 flex-1 items-start gap-3 rounded-lg', focusRing)}>
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-start gap-3">{body}</div>
      )}
      {unread && (
        <>
          <span className="sr-only">Unread</span>
          <button
            type="button"
            onClick={() => onMarkRead(notification)}
            aria-label={`Mark the notification from ${name} as read`}
            title="Mark as read"
            className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-accent', focusRing)}
          >
            <Icon name="check" size={18} />
          </button>
        </>
      )}
    </li>
  );
}
