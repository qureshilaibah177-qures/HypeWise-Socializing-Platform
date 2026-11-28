import { ApiStatusCard } from '@/components/app/ApiStatusCard';
import { PageHeader } from '@/components/app/PageHeader';
import { StoryBar } from '@/components/stories/StoryBar';
import { PostComposer } from '@/components/posts/PostComposer';
import { PostList } from '@/components/posts/PostList';
import { ButtonLink } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { postKeys } from '@/hooks/usePosts';
import { contentApi } from '@/services/contentApi';

export default function HomePage() {
  useDocumentTitle('Home');
  return (
    <>
      <PageHeader title="Home" description="Updates from you and the people you follow." />
      <StoryBar />
      <PostComposer />
      <PostList
        queryKey={postKeys.feed()}
        fetchPage={(cursor, signal) => contentApi.feed(cursor, signal)}
        emptyIcon="layers"
        emptyTitle="Your feed is empty"
        emptyDescription="Share your first update above, or follow people to see what they post."
        emptyAction={
          <ButtonLink to="/search" variant="outline">
            Find people to follow
          </ButtonLink>
        }
      />
      <ApiStatusCard />
    </>
  );
}
