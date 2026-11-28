import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import {
  markSending,
  useConversation,
  useConversationPages,
  useMarkConversationRead,
  useSendMessage,
  useThreadPages,
} from '@/hooks/useMessages';
import { useSocketStore } from '@/store/socketStore';
import type { ThreadMessage } from '@/types/messages';
import { describeError } from '@/utils/apiErrors';
import { cn } from '@/utils/cn';
import { inReadingOrder, type ConversationPages } from '@/utils/messageCache';
import { newClientId, validateMessage } from '@/utils/messageText';
import { ComposerView } from './ComposerView';
import { ConversationListView } from './ConversationListView';
import { ThreadView } from './ThreadView';

function ConversationList({ activeId }: { activeId?: string }) {
  const { user } = useAuth();
  const query = useConversationPages();
  const conversations = (query.data as ConversationPages)?.pages.flatMap((page) => page.items) ?? [];
  return (
    <ConversationListView
      isPending={query.isPending}
      loadError={query.isError && !query.data ? describeError(query.error) : null}
      refreshFailed={query.isRefetchError && !query.isFetchNextPageError}
      conversations={conversations}
      viewerId={user?.id ?? ''}
      activeId={activeId}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
    />
  );
}

function Thread({ id }: { id: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const conversation = useConversation(id);
  const thread = useThreadPages(id);
  const send = useSendMessage(id);
  const markRead = useMarkConversationRead();
  const offline = useSocketStore((state) => state.status !== 'open');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const messages = inReadingOrder(thread.data);
  const newest = messages[messages.length - 1]?.clientId;

  // A different conversation starts with an empty box.
  useEffect(() => {
    setDraft('');
    setError(null);
  }, [id]);

  // Reading: opening the conversation, or a message arriving while it is open and visible, marks it read. A reply does not.
  const unread = conversation.data?.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0 && document.visibilityState === 'visible' && !markRead.isPending) markRead.mutate(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, unread]);

  // Stay at the bottom when a message is added.
  useEffect(() => {
    endRef.current?.querySelector('[data-thread-end]')?.scrollIntoView({ block: 'end' });
  }, [newest]);

  const submit = () => {
    const result = validateMessage(draft);
    if (!result.ok) return setError(result.error);
    setError(null);
    setDraft('');
    send.mutate({ body: result.body, clientId: newClientId() });
  };

  return (
    <div ref={endRef} className="h-full">
      <ThreadView
        conversation={conversation.data}
        conversationError={conversation.isError && !conversation.data ? describeError(conversation.error) : null}
        isPending={thread.isPending}
        loadError={thread.isError ? describeError(thread.error) : null}
        messages={messages}
        viewerId={user?.id ?? ''}
        hasEarlier={thread.hasNextPage}
        isFetchingEarlier={thread.isFetchingNextPage}
        offline={offline}
        onRetry={() => {
          void conversation.refetch();
          void thread.refetch();
        }}
        onLoadEarlier={() => void thread.fetchNextPage()}
        onRetrySend={(message: ThreadMessage) => {
          markSending(queryClient, id, message.clientId);
          send.mutate({ body: message.body, clientId: message.clientId });
        }}
        backTo="/messages"
        composer={<ComposerView value={draft} error={error} canMessage={conversation.data?.canMessage ?? true} onChange={setDraft} onSubmit={submit} />}
      />
    </div>
  );
}

/** Two panes from `md` up; on a phone either the list or the open conversation. */
export function MessagesWorkspace({ conversationId }: { conversationId?: string }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="grid h-[calc(100dvh-13rem)] min-h-[26rem] md:grid-cols-[19rem_minmax(0,1fr)]">
        <div className={cn('min-h-0 overflow-y-auto border-line md:border-r', conversationId && 'hidden md:block')}>
          <ConversationList activeId={conversationId} />
        </div>
        <div className={cn('min-h-0', !conversationId && 'hidden md:grid md:place-items-center')}>
          {conversationId ? (
            <Thread key={conversationId} id={conversationId} />
          ) : (
            <p className="px-6 text-center text-sm text-ink-muted">Choose a conversation to start reading.</p>
          )}
        </div>
      </div>
    </Card>
  );
}
