import { Avatar, Button, Skeleton } from '@/components/ui';
import type { StoryViewerData } from '@/types/stories';
import { resolveImageUrl } from '@/utils/imageUrl';
import { ageLabel } from '@/utils/storyLogic';

export interface ViewersListViewProps {
  isPending: boolean;
  loadError: string | null;
  viewers: StoryViewerData[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  now?: number;
  onRetry: () => void;
  onLoadMore: () => void;
}

/** Who has watched a story. Only ever rendered for the story's owner (the server refuses everyone else). */
export function ViewersListView({ isPending, loadError, viewers, hasNextPage, isFetchingNextPage, now, onRetry, onLoadMore }: ViewersListViewProps) {
  if (isPending) {
    return (
      <ul role="status" aria-label="Loading viewers" aria-busy="true" className="space-y-3">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-3">
            <Skeleton rounded="full" className="size-9" />
            <Skeleton className="h-3.5 w-1/2" />
          </li>
        ))}
      </ul>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="py-4 text-center text-sm">
        <p className="text-ink-muted">{loadError}</p>
        <Button className="mt-3" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (viewers.length === 0) return <p className="py-4 text-center text-sm text-ink-muted">No one has viewed this story yet.</p>;
  return (
    <div>
      <ul className="divide-y divide-line">
        {viewers.map((viewer) => {
          const name = `${viewer.user.firstName} ${viewer.user.lastName}`.trim() || viewer.user.username;
          return (
            <li key={viewer.user.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={name} src={resolveImageUrl(viewer.user.avatarUrl)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{name}</span>
                <span className="block truncate text-xs text-ink-subtle">@{viewer.user.username}</span>
              </span>
              <time dateTime={viewer.viewedAt} className="shrink-0 text-xs text-ink-subtle">
                {ageLabel(viewer.viewedAt, now)}
              </time>
            </li>
          );
        })}
      </ul>
      {hasNextPage && (
        <div className="pt-3 text-center">
          <Button variant="ghost" size="sm" loading={isFetchingNextPage} onClick={onLoadMore}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}
