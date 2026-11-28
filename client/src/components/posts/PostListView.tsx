import type { ReactNode } from 'react';
import { Button, Card, EmptyState, PostSkeleton } from '@/components/ui';
import type { PostData } from '@/types/content';
import type { IconName } from '@/types/ui';

export interface PostListViewProps {
  /** First load in progress, nothing to show yet. */
  isPending: boolean;
  /** The first load failed and there is nothing to show. */
  loadError: string | null;
  /** A later refresh failed; the earlier posts are still shown. */
  refreshFailed: boolean;
  loadMoreFailed: boolean;
  posts: PostData[];
  /** Total from the server (profile post lists only). */
  total?: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  renderPost: (post: PostData) => ReactNode;
  emptyIcon: IconName;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  heading?: (total: number) => string;
}

/** Everything a list of posts can look like: loading, failed, empty, populated, with paging and refresh problems. */
export function PostListView({
  isPending,
  loadError,
  refreshFailed,
  loadMoreFailed,
  posts,
  total,
  hasNextPage,
  isFetchingNextPage,
  onRetry,
  onLoadMore,
  renderPost,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  emptyAction,
  heading,
}: PostListViewProps) {
  if (isPending) {
    return (
      <div aria-busy="true" className="space-y-4">
        {[0, 1, 2].map((row) => (
          <PostSkeleton key={row} />
        ))}
      </div>
    );
  }

  if (loadError !== null) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Could not load posts"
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

  if (posts.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} action={emptyAction} />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {heading && total !== undefined && <h2 className="px-1 text-sm font-semibold text-ink-muted">{heading(total)}</h2>}
      {refreshFailed && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted px-4 py-3 text-sm text-ink-muted">
          <span>Could not refresh. Showing what was loaded earlier.</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      <div role="feed" aria-busy={isFetchingNextPage} className="space-y-4">
        {posts.map((post) => (
          <div key={post.id}>{renderPost(post)}</div>
        ))}
      </div>
      {loadMoreFailed && (
        <p role="alert" className="text-center text-sm text-danger">
          Could not load more posts.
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
