import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api';
import { messageApi } from '@/services/messageApi';
import { toast } from '@/store/toastStore';
import { useSocketStore } from '@/store/socketStore';
import type { ConversationData, MessageData, ThreadMessage } from '@/types/messages';
import { describeError } from '@/utils/apiErrors';
import {
  badgeAfterRead,
  findConversation,
  markConversationRead,
  pendingMessage,
  setMessageStatus,
  stored,
  upsertMessage,
  type ConversationPages,
  type ThreadPages,
} from '@/utils/messageCache';
import { useAuth } from './useAuth';

export const messageKeys = {
  all: ['messages'] as const,
  conversations: () => ['messages', 'conversations'] as const,
  conversation: (id: string) => ['messages', 'conversation', id] as const,
  thread: (id: string) => ['messages', 'thread', id] as const,
  unread: () => ['messages', 'unread'] as const,
  send: ['messages', 'send'] as const,
  read: ['messages', 'read'] as const,
};

/** Fallback poll for the badge while the socket is down. */
export const UNREAD_FALLBACK_POLL_MS = 30_000;

export function shouldRetryMessageQuery(failures: number, error: unknown): boolean {
  if (error instanceof ApiClientError && [401, 403, 404, 429].includes(error.status)) return false;
  return failures < 1;
}

const fetchUnread = async ({ signal }: { signal: AbortSignal }) => (await messageApi.unreadCount(signal)).count;

/** Number of conversations with unread messages, for the badges. Only reads the cache after its first load; useMessageUnreadSync keeps it fresh. */
export function useMessageUnreadCount() {
  return useQuery({
    queryKey: messageKeys.unread(),
    queryFn: fetchUnread,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: shouldRetryMessageQuery,
  });
}

/** Mount once in the app shell. Polls only while the live connection is down; the socket's events refresh it otherwise. */
export function useMessageUnreadSync(): void {
  const status = useSocketStore((state) => state.status);
  useQuery({
    queryKey: messageKeys.unread(),
    queryFn: fetchUnread,
    staleTime: 0,
    refetchInterval: status === 'open' ? false : UNREAD_FALLBACK_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    retry: shouldRetryMessageQuery,
  });
}

export function useConversationPages() {
  return useInfiniteQuery({
    queryKey: messageKeys.conversations(),
    queryFn: ({ pageParam, signal }) => messageApi.list(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: shouldRetryMessageQuery,
  });
}

/** One conversation (the other person, whether sending is allowed). A 404 means it is not yours or no longer exists. */
export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: messageKeys.conversation(id ?? ''),
    queryFn: ({ signal }) => messageApi.get(id!, signal),
    enabled: Boolean(id),
    retry: shouldRetryMessageQuery,
  });
}

export function useThreadPages(id: string | undefined) {
  return useInfiniteQuery({
    queryKey: messageKeys.thread(id ?? ''),
    queryFn: ({ pageParam, signal }) => messageApi.history(id!, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(id),
    retry: shouldRetryMessageQuery,
  });
}

/** Everything the screens may show again after an event or a reconnect. Server data is the truth; these are cheap refetches. */
export function refreshMessaging(queryClient: QueryClient, conversationId?: string): void {
  void queryClient.invalidateQueries({ queryKey: messageKeys.conversations() });
  void queryClient.invalidateQueries({ queryKey: messageKeys.unread() });
  if (conversationId) {
    void queryClient.invalidateQueries({ queryKey: messageKeys.conversation(conversationId) });
    void queryClient.invalidateQueries({ queryKey: messageKeys.thread(conversationId) });
  } else {
    void queryClient.invalidateQueries({ queryKey: ['messages', 'thread'] });
    void queryClient.invalidateQueries({ queryKey: ['messages', 'conversation'] });
  }
}

/**
 * Send a message. It appears at once as "sending" with a made-up clientId; the stored message replaces it. A failed one stays
 * in the thread marked "failed", and Retry sends the SAME clientId again, so a request that actually reached the server
 * the first time is not stored twice (the server returns the message it already has). Sending never changes the unread
 * counts: only reading a conversation does.
 */
export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const key = messageKeys.thread(conversationId);

  return useMutation({
    mutationKey: messageKeys.send,
    mutationFn: ({ body, clientId }: { body: string; clientId: string }) => messageApi.send(conversationId, body, clientId),
    onMutate: async ({ body, clientId }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const pending = pendingMessage({ conversationId, senderId: user?.id ?? '', body, clientId, now: new Date().toISOString() });
      queryClient.setQueryData<ThreadPages>(key, (data) => upsertMessage(data, pending));
    },
    onSuccess: (message: MessageData) => {
      queryClient.setQueryData<ThreadPages>(key, (data) => upsertMessage(data, stored(message)));
      void queryClient.invalidateQueries({ queryKey: messageKeys.conversations() });
    },
    onError: (error, { clientId }) => {
      queryClient.setQueryData<ThreadPages>(key, (data) => setMessageStatus(data, clientId, 'failed'));
      if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) {
        // Not allowed any more (unfollowed, account gone): refresh the header so the composer closes.
        void queryClient.invalidateQueries({ queryKey: messageKeys.conversation(conversationId) });
      }
      toast.error('Message not sent', { description: describeError(error) });
    },
  });
}

/** Retrying puts the message back to "sending" first. */
export function markSending(queryClient: QueryClient, conversationId: string, clientId: string): void {
  queryClient.setQueryData<ThreadPages>(messageKeys.thread(conversationId), (data) => setMessageStatus(data, clientId, 'sending'));
}

/**
 * Mark a conversation read. The list row and the badge change at once; the server's answer then settles them. The server only
 * marks what the viewer had received when the call arrived, so a message that comes in while this runs stays unread
 * (the refetch afterwards shows it).
 */
export function useMarkConversationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: messageKeys.read,
    mutationFn: (id: string) => messageApi.markRead(id),
    onMutate: (id) => {
      const conversation = findConversation(queryClient.getQueryData<ConversationPages>(messageKeys.conversations()), id);
      queryClient.setQueryData<ConversationPages>(messageKeys.conversations(), (data) => markConversationRead(data, id));
      queryClient.setQueryData<number | undefined>(messageKeys.unread(), (count) => badgeAfterRead(count, conversation));
    },
    onSettled: (_d, _e, id) => {
      if (queryClient.isMutating({ mutationKey: messageKeys.read }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: messageKeys.conversations() });
      void queryClient.invalidateQueries({ queryKey: messageKeys.unread() });
      void queryClient.invalidateQueries({ queryKey: messageKeys.conversation(id) });
    },
  });
}

/** Start (or reopen) a conversation with a user. The server decides whether messaging is allowed. */
export function useOpenConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => messageApi.open(username),
    onSuccess: (conversation: ConversationData) => queryClient.setQueryData(messageKeys.conversation(conversation.id), conversation),
    onError: (error) => toast.error('Could not open the conversation', { description: describeError(error) }),
  });
}

export type { ThreadMessage };
