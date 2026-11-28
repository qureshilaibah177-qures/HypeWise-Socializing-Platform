import { Link } from 'react-router-dom';
import { Avatar, Icon, Skeleton } from '@/components/ui';
import type { StoryGroupData } from '@/types/stories';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';

export interface StoryBarViewProps {
  isPending: boolean;
  loadError: string | null;
  groups: StoryGroupData[];
  /** The signed-in user, for the "Your story" tile when they have no stories yet. */
  me: { username: string; name: string; avatarUrl: string | null };
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
}

const ring = (active: boolean) => (active ? 'bg-gradient-to-tr from-[#174b87] to-[#2878e8] p-[2.5px]' : 'bg-line-strong p-[2px]');

function Tile({ to, label, avatarName, avatarUrl, unviewed, badge, hint }: { to: string; label: string; avatarName: string; avatarUrl: string | null; unviewed: boolean; badge?: boolean; hint: string }) {
  return (
    <li className="w-[4.75rem] shrink-0">
      <Link to={to} aria-label={hint} className="group flex flex-col items-center gap-1.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric">
        <span className={cn('relative rounded-full', ring(unviewed))}>
          <span className="block rounded-full bg-surface p-[2px]">
            <Avatar name={avatarName} src={resolveImageUrl(avatarUrl)} size="lg" />
          </span>
          {badge && (
            <span className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent-strong text-on-accent ring-2 ring-surface">
              <Icon name="plus" size={12} strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="w-full truncate text-center text-xs text-ink-muted group-hover:text-ink">{label}</span>
      </Link>
    </li>
  );
}

/** Horizontal bar of people with active stories, newest first. Your own tile leads and always offers "add a story". */
export function StoryBarView({ isPending, loadError, groups, me, hasNextPage, isFetchingNextPage, onRetry, onLoadMore }: StoryBarViewProps) {
  if (isPending) {
    return (
      <div role="status" aria-label="Loading stories" aria-busy="true" className="mb-4 flex gap-3 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex w-[4.75rem] shrink-0 flex-col items-center gap-1.5">
            <Skeleton rounded="full" className="size-[3.75rem]" />
            <Skeleton className="h-3 w-12" />
          </div>
        ))}
      </div>
    );
  }
  const own = groups.find((g) => g.isMine);
  const others = groups.filter((g) => !g.isMine);
  return (
    <section aria-label="Stories" className="mb-4">
      {loadError && (
        <p role="alert" className="mb-2 text-xs text-ink-muted">
          Could not load stories.{' '}
          <button type="button" onClick={onRetry} className="font-semibold text-accent hover:underline">
            Try again
          </button>
        </p>
      )}
      <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]">
        {own ? (
          <Tile to={`/stories/${encodeURIComponent(own.author.username)}`} label="Your story" avatarName={`${own.author.firstName} ${own.author.lastName}`} avatarUrl={own.author.avatarUrl} unviewed={false} hint="View your story" />
        ) : (
          <Tile to="/stories/new" label="Add story" avatarName={me.name} avatarUrl={me.avatarUrl} unviewed={false} badge hint="Add a story" />
        )}
        {own && (
          <li className="w-[4.75rem] shrink-0">
            <Link to="/stories/new" aria-label="Add another story" className="flex flex-col items-center gap-1.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric">
              <span className="grid size-[3.75rem] place-items-center rounded-full border-2 border-dashed border-line-strong text-ink-muted hover:bg-surface-muted">
                <Icon name="plus" size={22} />
              </span>
              <span className="text-xs text-ink-muted">Add</span>
            </Link>
          </li>
        )}
        {others.map((group) => (
          <Tile
            key={group.author.id}
            to={`/stories/${encodeURIComponent(group.author.username)}`}
            label={group.author.firstName || group.author.username}
            avatarName={`${group.author.firstName} ${group.author.lastName}`}
            avatarUrl={group.author.avatarUrl}
            unviewed={group.hasUnviewed}
            hint={`View ${group.author.firstName} ${group.author.lastName}'s story${group.hasUnviewed ? ' (new)' : ''}`}
          />
        ))}
        {hasNextPage && (
          <li className="grid w-[4.75rem] shrink-0 place-items-center">
            <button type="button" onClick={onLoadMore} disabled={isFetchingNextPage} className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-60">
              {isFetchingNextPage ? 'Loading\u2026' : 'More'}
            </button>
          </li>
        )}
      </ul>
      {others.length === 0 && !loadError && <p className="text-xs text-ink-subtle">Stories from people you follow appear here for 24 hours.</p>}
    </section>
  );
}
