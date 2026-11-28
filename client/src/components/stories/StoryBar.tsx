import { useAuth } from '@/hooks/useAuth';
import { useStoryFeed } from '@/hooks/useStories';
import { describeError } from '@/utils/apiErrors';
import { allGroups } from '@/utils/storyLogic';
import { StoryBarView } from './StoryBarView';

export function StoryBar() {
  const { user } = useAuth();
  const query = useStoryFeed();
  if (!user) return null;
  return (
    <StoryBarView
      isPending={query.isPending}
      loadError={query.isError ? describeError(query.error) : null}
      groups={allGroups(query.data)}
      me={{ username: user.username, name: `${user.firstName} ${user.lastName}`.trim() || user.username, avatarUrl: null }}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
    />
  );
}
