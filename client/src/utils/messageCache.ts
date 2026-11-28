/**
 * Pure helpers for the cached message thread and conversation list. They take and return plain values (no React Query),
 * so the rules are testable on their own. The thread is stored newest first, like the server's pages.
 */
import type { ConversationData, MessageData, ThreadMessage } from '@/types/messages';
import type { InfiniteData } from './postCache';

export type ThreadPages = InfiniteData<ThreadMessage> | undefined;
export type ConversationPages = InfiniteData<ConversationData> | undefined;

export function allThreadMessages(data: ThreadPages): ThreadMessage[] {
  return data ? data.pages.flatMap((page) => page.items) : [];
}

/** Oldest first, which is the order a chat is drawn in. */
export const inReadingOrder = (data: ThreadPages): ThreadMessage[] => [...allThreadMessages(data)].reverse();

const sameMessage = (a: ThreadMessage, b: { id: string; clientId: string }): boolean => a.id === b.id || a.clientId === b.clientId;

/**
 * Adds a message to the thread, or replaces the copy that is already there. A message is "already there" when its id OR its
 * clientId matches, so the same message arriving three ways (the send response, the socket, a refetch) is shown once, and the
 * pending copy made while sending is replaced by the stored one rather than doubled. No cached thread: nothing to patch.
 */
export function upsertMessage(data: ThreadPages, message: ThreadMessage): ThreadPages {
  if (!data) return data;
  let found = false;
  const pages = data.pages.map((page) => {
    if (!page.items.some((item) => sameMessage(item, message))) return page;
    found = true;
    return { ...page, items: page.items.map((item) => (sameMessage(item, message) ? message : item)) };
  });
  if (found) return { ...data, pages };
  const [first, ...rest] = data.pages;
  if (!first) return { ...data, pages: [{ items: [message], nextCursor: null }] };
  return { ...data, pages: [{ ...first, items: [message, ...first.items] }, ...rest] };
}

export function setMessageStatus(data: ThreadPages, clientId: string, status: ThreadMessage['status']): ThreadPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    if (!page.items.some((item) => item.clientId === clientId && item.status !== status)) return page;
    changed = true;
    return {
      ...page,
      items: page.items.map((item) => {
        if (item.clientId !== clientId) return item;
        const { status: _old, ...rest } = item;
        return status ? { ...rest, status } : rest;
      }),
    };
  });
  return changed ? { ...data, pages } : data;
}

/** The message shown while the request is in flight. Its id is local; the stored message replaces it. */
export function pendingMessage(input: { conversationId: string; senderId: string; body: string; clientId: string; now: string }): ThreadMessage {
  return {
    id: `pending-${input.clientId}`,
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: input.body,
    createdAt: input.now,
    clientId: input.clientId,
    status: 'sending',
  };
}

export const stored = (message: MessageData): ThreadMessage => ({ ...message });

/** The conversation as the viewer has just read it: unread goes to zero. Nothing else changes. */
export function markConversationRead(data: ConversationPages, conversationId: string): ConversationPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    if (!page.items.some((item) => item.id === conversationId && item.unreadCount !== 0)) return page;
    changed = true;
    return { ...page, items: page.items.map((item) => (item.id === conversationId ? { ...item, unreadCount: 0 } : item)) };
  });
  return changed ? { ...data, pages } : data;
}

export function findConversation(data: ConversationPages, id: string): ConversationData | undefined {
  return data?.pages.flatMap((page) => page.items).find((item) => item.id === id);
}

/** The unread count for the badge after reading `conversation`: one fewer conversation has unread messages. */
export function badgeAfterRead(count: number | undefined, conversation: ConversationData | undefined): number | undefined {
  if (count === undefined || !conversation || conversation.unreadCount === 0) return count;
  return Math.max(0, count - 1);
}
