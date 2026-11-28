import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, ButtonLink, Card, EmptyState, Icon, PostSkeleton } from '@/components/ui';
import type { PostData } from '@/types/content';
import { describeError } from '@/utils/apiErrors';
import { isUnavailable } from '@/utils/contentErrors';

export interface PostPageViewProps {
  isPending: boolean;
  post: PostData | undefined;
  error: unknown;
  onRetry: () => void;
  renderPost: (post: PostData) => ReactNode;
}

/** What /posts/:id can look like: loading, the post, "not available" (deleted or invalid link), or a load error with retry. */
export function PostPageView({ isPending, post, error, onRetry, renderPost }: PostPageViewProps) {
  if (isPending) return <PostSkeleton />;

  if (post) {
    return (
      <>
        <Link to="/notifications" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-accent">
          <Icon name="arrowRight" size={16} className="rotate-180" />
          Notifications
        </Link>
        {renderPost(post)}
      </>
    );
  }

  const gone = isUnavailable(error);
  return (
    <Card padded={false}>
      <EmptyState
        icon={gone ? 'layers' : 'alert'}
        title={gone ? 'This post is not available' : 'Could not load this post'}
        description={gone ? 'It may have been deleted, or the link is not valid.' : describeError(error)}
        action={
          gone ? (
            <ButtonLink to="/home" variant="outline">
              Back to home
            </ButtonLink>
          ) : (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )
        }
      />
    </Card>
  );
}
