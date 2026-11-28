import { useRef, useState } from 'react';
import { Icon, Spinner } from '@/components/ui';
import type { PostImageData } from '@/types/content';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';

interface PostImagesProps {
  images: readonly PostImageData[];
  /** Used in the pictures' descriptions, e.g. "Ada Lovelace". */
  author: string;
  /**
   * Called (once per picture) when a picture fails to load, which usually means its signed link expired.
   * Should refetch the post lists; the new link then arrives through `images`. The promise settles when that is done.
   */
  onExpired?: () => Promise<unknown>;
}

/** Layout per number of pictures: the grid's classes and each tile's classes. */
const LAYOUT: Record<number, { grid: string; tile: (index: number) => string }> = {
  1: { grid: 'grid-cols-1', tile: () => 'aspect-[16/10]' },
  2: { grid: 'grid-cols-2', tile: () => 'aspect-square' },
  3: { grid: 'grid-cols-2 grid-rows-2 aspect-[4/3]', tile: (index) => (index === 0 ? 'row-span-2 size-full' : 'size-full') },
  4: { grid: 'grid-cols-2', tile: () => 'aspect-[4/3]' },
};

type Failure = { url: string; phase: 'refreshing' | 'broken' };

function Tile({ image, alt, className, onExpired }: { image: PostImageData; alt: string; className: string; onExpired?: () => Promise<unknown> }) {
  const src = resolveImageUrl(image.url);
  const [failure, setFailure] = useState<Failure | null>(null);
  const attempted = useRef(false);
  // A failure belongs to one link. When a refetch brings a new link for the same picture, it is shown again.
  const phase = src === null ? 'broken' : failure && failure.url === image.url ? failure.phase : 'ok';

  const handleError = () => {
    if (attempted.current || !onExpired) {
      setFailure({ url: image.url, phase: 'broken' });
      return;
    }
    attempted.current = true;
    setFailure({ url: image.url, phase: 'refreshing' });
    void onExpired().finally(() => setFailure((current) => (current && current.url === image.url && current.phase === 'refreshing' ? { url: image.url, phase: 'broken' } : current)));
  };

  return (
    <div className={cn('relative overflow-hidden bg-surface-muted', className)}>
      {phase === 'ok' && src && <img key={image.url} src={src} alt={alt} loading="lazy" decoding="async" onError={handleError} className="size-full object-cover" />}
      {phase === 'refreshing' && (
        <div className="flex size-full items-center justify-center text-accent">
          <Spinner size={22} label="Reloading image" />
        </div>
      )}
      {phase === 'broken' && (
        <div role="img" aria-label="Image unavailable" className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-ink-muted">
          <Icon name="alert" size={18} />
          <span>Image unavailable</span>
        </div>
      )}
    </div>
  );
}

/** The pictures of a post as a responsive grid (1 to 4). Nothing is rendered for a text-only post. */
export function PostImages({ images, author, onExpired }: PostImagesProps) {
  if (images.length === 0) return null;
  const shown = images.slice(0, 4);
  const layout = LAYOUT[shown.length] ?? LAYOUT[4]!;
  return (
    <div role="group" aria-label={`${shown.length} ${shown.length === 1 ? 'photo' : 'photos'}`} className={cn('mt-3 grid gap-1 overflow-hidden rounded-xl border border-line', layout.grid)}>
      {shown.map((image, index) => (
        <Tile key={image.id} image={image} alt={`Photo ${index + 1} of ${shown.length} in ${author}'s post`} className={layout.tile(index)} onExpired={onExpired} />
      ))}
    </div>
  );
}
