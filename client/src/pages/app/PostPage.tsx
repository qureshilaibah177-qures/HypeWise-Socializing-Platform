import { useParams, useSearchParams } from 'react-router-dom';
import { PostCard } from '@/components/posts/PostCard';
import { PostPageView } from '@/components/posts/PostPageView';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePost } from '@/hooks/usePosts';

/** One post on its own page (opened from a like or comment notification). It reuses the feed's PostCard, so like, edit, delete and comments all work here. */
export default function PostPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const query = usePost(id);
  const post = query.data;

  useDocumentTitle(post ? `${post.author.firstName} ${post.author.lastName}'s post` : 'Post');

  return (
    <PostPageView
      isPending={query.isPending}
      post={post}
      error={query.error}
      onRetry={() => void query.refetch()}
      // key: another post starts from its own link's comments state. Comments open only when the link asks (?comments=1).
      renderPost={(loaded) => <PostCard key={loaded.id} post={loaded} defaultCommentsOpen={params.get('comments') === '1'} />}
    />
  );
}
