import type { ReactNode } from 'react';
import { usePostPages } from '@/hooks/usePosts';
import type { CursorPage, PostData } from '@/types/content';
import type { IconName } from '@/types/ui';
import { describeError } from '@/utils/apiErrors';
import { PostCard } from './PostCard';
import { PostListView } from './PostListView';

interface PostListProps {
  queryKey: readonly unknown[];
  fetchPage: (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<PostData>>;
  emptyIcon: IconName;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  /** Shown above the list when the server reports a total (profile posts). */
  heading?: (total: number) => string;
}

/** Posts newest first, a page at a time. Posts leave the list the moment they are deleted (the cache is updated, not refetched). */
export function PostList({ queryKey, fetchPage, ...view }: PostListProps) {
  const query = usePostPages(queryKey, fetchPage);

  return (
    <PostListView
      {...view}
      isPending={query.isPending}
      loadError={query.isError && !query.data ? describeError(query.error) : null}
      refreshFailed={query.isRefetchError && !query.isFetchNextPageError}
      loadMoreFailed={query.isFetchNextPageError}
      posts={query.data?.pages.flatMap((page) => page.items) ?? []}
      total={query.data?.pages[0]?.total}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
      renderPost={(post) => <PostCard post={post} />}
    />
  );
}
