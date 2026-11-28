import { useNavigate } from 'react-router-dom';
import { Button, Icon } from '@/components/ui';
import { useOpenConversation } from '@/hooks/useMessages';
import { conversationPath } from '@/utils/messageText';

/** Opens (or creates) the conversation with this person. The server refuses it unless one of you follows the other, and the reason is shown. */
export function MessageButton({ username }: { username: string }) {
  const navigate = useNavigate();
  const open = useOpenConversation();
  return (
    <Button
      variant="outline"
      size="md"
      loading={open.isPending}
      leftIcon={<Icon name="message" size={17} />}
      onClick={() => open.mutate(username, { onSuccess: (conversation) => navigate(conversationPath(conversation.id)) })}
    >
      Message
    </Button>
  );
}
