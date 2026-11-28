import { Button, Card, EmptyState, Skeleton } from '@/components/ui';
import type { NotificationData } from '@/types/notifications';
import { NotificationItemView } from './NotificationItemView';

export interface NotificationListViewProps {
  /** First load in progress, nothing to show yet. */
  isPending: boolean;
  /** The first load failed and there is nothing to show. */
  loadError: string | null;
  /** A later refresh failed; the earlier notifications are still shown. */
  refreshFailed: boolean;
  loadMoreFailed: boolean;
  notifications: NotificationData[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  now?: number;
  onRetry: () => void;
  onLoadMore: () => void;
  onOpen: (notification: NotificationData) => void;
  onMarkRead: (notification: NotificationData) => void;
}

function LoadingRows() {
  return (
    <ul role="status" aria-label="Loading notifications" aria-busy="true" className="divide-y divide-line">
      {[0, 1, 2, 3].map((row) => (
        <li key={row} className="flex items-start gap-3 px-4 py-4 sm:px-5">
          <Skeleton rounded="full" className="size-11" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Everything the list can look like: loading, failed, empty, populated, with paging and refresh problems. */
export function NotificationListView({
  isPending,
  loadError,
  refreshFailed,
  loadMoreFailed,
  notifications,
  hasNextPage,
  isFetchingNextPage,
  now,
  onRetry,
  onLoadMore,
  onOpen,
  onMarkRead,
}: NotificationListViewProps) {
  if (isPending) {
    return (
      <Card padded={false}>
        <LoadingRows />
      </Card>
    );
  }

  if (loadError !== null) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Could not load notifications"
          description={loadError}
          action={
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }

  if (notifications.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState icon="bell" title="No notifications yet" description="When someone likes or comments on your posts, or follows you, it shows up here." />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {refreshFailed && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted px-4 py-3 text-sm text-ink-muted">
          <span>Could not refresh. Showing what was loaded earlier.</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      <Card padded={false} className="overflow-hidden">
        <ul aria-busy={isFetchingNextPage} className="divide-y divide-line">
          {notifications.map((notification) => (
            <NotificationItemView key={notification.id} notification={notification} now={now} onOpen={onOpen} onMarkRead={onMarkRead} />
          ))}
        </ul>
      </Card>
      {loadMoreFailed && (
        <p role="alert" className="text-center text-sm text-danger">
          Could not load more notifications.
        </p>
      )}
      {hasNextPage && (
        <div className="text-center">
          <Button variant="outline" loading={isFetchingNextPage} onClick={onLoadMore}>
            {loadMoreFailed ? 'Try again' : 'Show more'}
          </Button>
        </div>
      )}
    </div>
  );
}
