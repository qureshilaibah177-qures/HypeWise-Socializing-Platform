import { Link } from 'react-router-dom';
import { Avatar, Button, EmptyState, Skeleton } from '@/components/ui';
import type { ConversationData } from '@/types/messages';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';
import { conversationPath, displayName, listTimeLabel, previewLine } from '@/utils/messageText';

export interface ConversationListViewProps {
  isPending: boolean;
  loadError: string | null;
  refreshFailed: boolean;
  conversations: ConversationData[];
  viewerId: string;
  activeId?: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  now?: number;
  onRetry: () => void;
  onLoadMore: () => void;
}

export function ConversationListView(props: ConversationListViewProps) {
  const { isPending, loadError, refreshFailed, conversations, viewerId, activeId, hasNextPage, isFetchingNextPage, now, onRetry, onLoadMore } = props;

  if (isPending) {
    return (
      <ul role="status" aria-label="Loading conversations" aria-busy="true" className="divide-y divide-line">
        {[0, 1, 2, 3].map((row) => (
          <li key={row} className="flex items-center gap-3 px-4 py-3.5">
            <Skeleton rounded="full" className="size-11" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="px-6 py-10 text-center">
        <p className="text-sm font-semibold text-ink">Could not load your conversations</p>
        <p className="mt-1 text-sm text-ink-muted">{loadError}</p>
        <Button className="mt-4" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (conversations.length === 0) {
    return (
      <EmptyState
        compact
        icon="message"
        title="No conversations yet"
        description="Open a profile of someone you follow, or who follows you, and choose Message."
      />
    );
  }

  return (
    <div>
      {refreshFailed && (
        <p role="status" className="border-b border-line bg-surface-muted px-4 py-2 text-xs text-ink-muted">
          Could not refresh. Showing what was loaded earlier.{' '}
          <button type="button" onClick={onRetry} className="font-semibold text-accent hover:underline">
            Retry
          </button>
        </p>
      )}
      <ul className="divide-y divide-line">
        {conversations.map((conversation) => {
          const name = displayName(conversation.other);
          const unread = conversation.unreadCount > 0;
          const active = conversation.id === activeId;
          return (
            <li key={conversation.id} data-unread={unread ? 'true' : 'false'}>
              <Link
                to={conversationPath(conversation.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-electric',
                  active && 'bg-accent-soft',
                )}
              >
                <Avatar name={name} src={resolveImageUrl(conversation.other.avatarUrl)} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn('truncate text-sm text-ink', unread ? 'font-bold' : 'font-semibold')}>{name}</span>
                    <time dateTime={conversation.activityAt} className="shrink-0 text-xs text-ink-subtle">
                      {listTimeLabel(conversation.activityAt, now)}
                    </time>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={cn('block flex-1 truncate text-sm', unread ? 'font-semibold text-ink' : 'text-ink-muted')}>
                      {previewLine(conversation, viewerId)}
                    </span>
                    {unread && (
                      <span className="inline-grid min-w-[1.25rem] shrink-0 place-items-center rounded-full bg-accent-strong px-1.5 text-[0.6875rem] font-bold leading-5 text-on-accent">
                        <span aria-hidden="true">{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</span>
                        <span className="sr-only">{`${conversation.unreadCount} unread`}</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hasNextPage && (
        <div className="p-3 text-center">
          <Button variant="ghost" size="sm" loading={isFetchingNextPage} onClick={onLoadMore}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}
