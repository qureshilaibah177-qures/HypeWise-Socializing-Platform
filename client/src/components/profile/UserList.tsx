import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { describeError } from '@/utils/apiErrors';
import type { IconName } from '@/types/ui';
import type { Paged, UserCardData } from '@/types/profile';
import { ProfileCard } from './ProfileCard';

interface UserListProps {
  queryKey: readonly unknown[];
  fetchPage: (page: number, signal: AbortSignal) => Promise<Paged<UserCardData>>;
  emptyIcon: IconName;
  emptyTitle: string;
  emptyDescription: string;
  /** Singular/plural noun for the screen-reader summary, e.g. "follower". */
  noun: string;
}

function LoadingRows() {
  return (
    <ul aria-hidden="true" className="divide-y divide-line">
      {[0, 1, 2].map((row) => (
        <li key={row} className="flex items-center gap-4 px-4 py-4 sm:px-6">
          <Skeleton rounded="full" className="size-14" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-24" />
          </div>
          <Skeleton rounded="lg" className="h-9 w-24" />
        </li>
      ))}
    </ul>
  );
}

/** Paged list of people with loading, empty and error states. Pages load on demand ("Show more"). */
export function UserList({ queryKey, fetchPage, emptyIcon, emptyTitle, emptyDescription, noun }: UserListProps) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

  if (query.isPending) {
    return (
      <Card padded={false} aria-busy="true">
        <LoadingRows />
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Could not load this list"
          description={describeError(query.error)}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }

  const users = query.data.pages.flatMap((page) => page.items);
  const total = query.data.pages[0]?.total ?? 0;

  if (users.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />
      </Card>
    );
  }

  return (
    <Card padded={false}>
      <p className="sr-only" aria-live="polite">
        {total} {total === 1 ? noun : `${noun}s`}
      </p>
      <ul className="divide-y divide-line">
        {users.map((user) => (
          <ProfileCard key={user.id} user={user} />
        ))}
      </ul>
      {query.hasNextPage && (
        <div className="border-t border-line p-4 text-center">
          <Button variant="outline" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            Show more
          </Button>
        </div>
      )}
    </Card>
  );
}
