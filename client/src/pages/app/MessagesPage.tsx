import { useParams } from 'react-router-dom';
import { PageHeader } from '@/components/app/PageHeader';
import { MessagesWorkspace } from '@/components/messages/MessagesWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function MessagesPage() {
  useDocumentTitle('Messages');
  const { conversationId } = useParams();
  return (
    <>
      <PageHeader title="Messages" description="Private conversations with people you are connected to." />
      <MessagesWorkspace conversationId={conversationId} />
    </>
  );
}
