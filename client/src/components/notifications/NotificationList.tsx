import { useMarkRead, useNotificationPages } from '@/hooks/useNotifications';
import { describeError } from '@/utils/apiErrors';
import { allNotifications } from '@/utils/notificationCache';
import { NotificationListView } from './NotificationListView';

/** The signed-in user's notifications, newest first, a page at a time. Opening or ticking a row marks it read. */
export function NotificationList() {
  const query = useNotificationPages();
  const markRead = useMarkRead();

  return (
    <NotificationListView
      isPending={query.isPending}
      loadError={query.isError && !query.data ? describeError(query.error) : null}
      refreshFailed={query.isRefetchError && !query.isFetchNextPageError}
      loadMoreFailed={query.isFetchNextPageError}
      notifications={allNotifications(query.data)}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
      // Opening marks it read in the background; the navigation itself never waits for it.
      onOpen={(notification) => {
        if (!notification.isRead) markRead.mutate(notification.id);
      }}
      onMarkRead={(notification) => markRead.mutate(notification.id)}
    />
  );
}
