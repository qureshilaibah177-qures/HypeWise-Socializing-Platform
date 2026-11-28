import { Link } from 'react-router-dom';
import { Avatar, Button, Icon } from '@/components/ui';
import type { StoryData, StoryGroupData } from '@/types/stories';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';
import { ageLabel, expiresLabel, viewCountLabel } from '@/utils/storyLogic';

export interface StoryViewerViewProps {
  group: StoryGroupData;
  story: StoryData;
  index: number;
  /** 0 to 1 for the story on screen. */
  progress: number;
  imageFailed: boolean;
  paused: boolean;
  now?: number;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  onImageError: () => void;
  onHold: (held: boolean) => void;
  onOpenViewers: () => void;
  onDelete: () => void;
}

/** The full-screen story: progress bars on top, author and age, the picture with its caption, and tap areas for previous and next. */
export function StoryViewerView(p: StoryViewerViewProps) {
  const { group, story, index } = p;
  const name = `${group.author.firstName} ${group.author.lastName}`.trim() || group.author.username;
  const src = resolveImageUrl(story.imageUrl);
  return (
    <div role="dialog" aria-modal="true" aria-label={`${name}'s story`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
      <div className="relative flex h-full w-full max-w-md flex-col overflow-hidden bg-black sm:h-[min(100dvh-2rem,52rem)] sm:rounded-2xl">
        <div className="absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 to-transparent px-3 pb-6 pt-3">
          <div className="flex gap-1" role="progressbar" aria-label="Story progress" aria-valuemin={1} aria-valuemax={group.stories.length} aria-valuenow={index + 1} aria-valuetext={`Story ${index + 1} of ${group.stories.length}`}>
            {group.stories.map((s, i) => (
              <span key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                <span className="block h-full bg-white" style={{ width: i < index ? '100%' : i === index ? `${Math.round(p.progress * 100)}%` : '0%' }} />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3 text-white">
            <Link to={`/in/${encodeURIComponent(group.author.username)}`} className="flex min-w-0 items-center gap-2.5" onClick={p.onClose}>
              <Avatar name={name} src={resolveImageUrl(group.author.avatarUrl)} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{name}</span>
                <time dateTime={story.createdAt} className="block text-xs text-white/75">
                  {ageLabel(story.createdAt, p.now)}
                  {story.isMine && expiresLabel(story.expiresAt, p.now) ? ` \u00b7 ${expiresLabel(story.expiresAt, p.now)}` : ''}
                </time>
              </span>
            </Link>
            <button type="button" onClick={p.onClose} aria-label="Close stories" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
              <Icon name="x" size={20} />
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1" onPointerDown={() => p.onHold(true)} onPointerUp={() => p.onHold(false)} onPointerLeave={() => p.onHold(false)} onPointerCancel={() => p.onHold(false)}>
          {p.imageFailed || !src ? (
            <div role="alert" className="grid h-full place-items-center px-6 text-center text-white">
              <div>
                <p className="text-sm font-semibold">This story could not be loaded.</p>
                <Button className="mt-3" variant="outline" size="sm" onClick={p.onNext}>
                  Skip
                </Button>
              </div>
            </div>
          ) : (
            <img src={src} alt={story.caption ?? `Story by ${name}`} onError={p.onImageError} draggable={false} className={cn('size-full select-none object-contain', p.paused && 'opacity-95')} />
          )}
          <button type="button" onClick={p.onPrevious} aria-label="Previous story" className="absolute inset-y-0 left-0 w-1/3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white" />
          <button type="button" onClick={p.onNext} aria-label="Next story" className="absolute inset-y-0 right-0 w-2/3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white" />
        </div>

        {(story.caption || story.isMine) && (
          <div className="z-10 bg-gradient-to-t from-black/80 to-transparent px-4 pb-4 pt-8 text-white">
            {story.caption && <p className="whitespace-pre-wrap break-words text-sm">{story.caption}</p>}
            {story.isMine && (
              <div className="mt-2 flex items-center justify-between">
                <button type="button" onClick={p.onOpenViewers} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
                  <Icon name="eye" size={17} />
                  {viewCountLabel(story.viewCount)}
                </button>
                <button type="button" onClick={p.onDelete} className="rounded-lg px-2 py-1 text-sm font-semibold text-red-300 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
                  Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Shown instead of the viewer while loading, or when there is nothing (any more) to show. */
export function StoryViewerMessage({ loading, error, onClose }: { loading: boolean; error: string | null; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Stories" className="fixed inset-0 z-50 grid place-items-center bg-black/90 px-6 text-center text-white">
      {loading ? (
        <p role="status" aria-busy="true" className="text-sm">
          Loading story&hellip;
        </p>
      ) : (
        <div role="alert">
          <p className="text-sm font-semibold">{error ?? 'This story is no longer available.'}</p>
          <Button className="mt-4" variant="outline" size="sm" onClick={onClose}>
            Back to Home
          </Button>
        </div>
      )}
    </div>
  );
}
