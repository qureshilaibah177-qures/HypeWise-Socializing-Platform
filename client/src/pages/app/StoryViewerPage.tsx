import { useParams } from 'react-router-dom';
import { StoryViewer } from '@/components/stories/StoryViewer';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function StoryViewerPage() {
  useDocumentTitle('Stories');
  const { username = '' } = useParams();
  return <StoryViewer username={username} />;
}
