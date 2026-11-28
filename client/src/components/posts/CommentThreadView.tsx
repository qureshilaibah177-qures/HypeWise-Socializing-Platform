import type { ReactNode } from 'react';
import { Button, Skeleton } from '@/components/ui';
import type { CommentData } from '@/types/content';

export interface CommentThreadViewProps {
  /** The "write a comment" box. */
  box: ReactNode;
  isPending: boolean;
  loadError: string | null;
  comments: CommentData[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  loadMoreFailed: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  renderComment: (comment: CommentData) => ReactNode;
}

/** The states of a comment thread: loading, failed, empty, populated and paged. */
export function CommentThreadView({
  box,
  isPending,
  loadError,
  comments,
  hasNextPage,
  isFetchingNextPage,
  loadMoreFailed,
  onRetry,
  onLoadMore,
  renderComment,
}: CommentThreadViewProps) {
  return (
    <section aria-label="Comments" className="space-y-4">
      {box}

      {isPending && (
        <div aria-busy="true" role="status" aria-label="Loading comments" className="space-y-3">
          {[0, 1].map((row) => (
            <div key={row} className="flex gap-3">
              <Skeleton rounded="full" className="size-9" />
              <Skeleton rounded="lg" className="h-14 flex-1" />
            </div>
          ))}
        </div>
      )}

      {loadError !== null && (
        <div role="alert" className="rounded-xl border border-line bg-surface-muted p-4 text-center text-sm text-ink-muted">
          <p>{loadError}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}

      {!isPending && loadError === null && comments.length === 0 && (
        <p className="py-2 text-center text-sm text-ink-muted">No comments yet. Start the conversation.</p>
      )}

      {comments.length > 0 && <ul className="space-y-3">{comments.map((comment) => renderComment(comment))}</ul>}

      {loadMoreFailed && (
        <p role="alert" className="text-center text-sm text-danger">
          Could not load more comments.
        </p>
      )}
      {hasNextPage && (
        <div className="text-center">
          <Button variant="ghost" size="sm" loading={isFetchingNextPage} onClick={onLoadMore}>
            Show more comments
          </Button>
        </div>
      )}
    </section>
  );
}
