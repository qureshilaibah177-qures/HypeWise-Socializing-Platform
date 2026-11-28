import { PageHeader } from '@/components/app/PageHeader';
import { StoryComposer } from '@/components/stories/StoryComposer';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function StoryCreatePage() {
  useDocumentTitle('Add story');
  return (
    <>
      <PageHeader title="Add story" description="Share a picture that disappears after 24 hours." />
      <StoryComposer />
    </>
  );
}
