import { cn } from '@/utils/cn';

interface SkeletonProps {
  className?: string;
  rounded?: 'md' | 'lg' | 'full';
}

const radius = { md: 'rounded-md', lg: 'rounded-xl', full: 'rounded-full' } as const;

/** Shimmering placeholder block. Size it with className, e.g. <Skeleton className="h-4 w-1/2" />. */
export function Skeleton({ className, rounded = 'md' }: SkeletonProps) {
  return <div aria-hidden="true" className={cn('skeleton', radius[rounded], className)} />;
}

interface SkeletonTextProps {
  lines?: number;
  className?: string;
}

export function SkeletonText({ lines = 3, className }: SkeletonTextProps) {
  return (
    <div className={cn('space-y-2.5', className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn('h-3.5', index === lines - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

/** Loading placeholder shaped like a feed post card. */
export function PostSkeleton() {
  return (
    <div role="status" aria-label="Loading content" className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center gap-3">
        <Skeleton rounded="full" className="size-11" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <SkeletonText lines={3} className="mt-5" />
      <Skeleton rounded="lg" className="mt-5 h-40 w-full" />
    </div>
  );
}
