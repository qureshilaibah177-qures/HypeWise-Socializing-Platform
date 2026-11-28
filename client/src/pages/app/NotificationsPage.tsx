import { PageHeader } from '@/components/app/PageHeader';
import { NotificationList } from '@/components/notifications/NotificationList';
import { Button, Icon } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMarkAllRead, useUnreadCount } from '@/hooks/useNotifications';
import { pluralize } from '@/utils/postText';

export default function NotificationsPage() {
  useDocumentTitle('Notifications');
  const unread = useUnreadCount().data;
  const markAll = useMarkAllRead();
  const description = unread === undefined ? 'Likes, comments and new followers.' : unread === 0 ? 'You are all caught up.' : `${pluralize(unread, 'unread notification')}.`;

  return (
    <>
      <PageHeader
        title="Notifications"
        description={description}
        action={
          <Button
            variant="outline"
            size="sm"
            loading={markAll.isPending}
            disabled={!unread}
            leftIcon={<Icon name="check" size={16} />}
            onClick={() => markAll.mutate()}
          >
            Mark all as read
          </Button>
        }
      />
      <NotificationList />
    </>
  );
}
