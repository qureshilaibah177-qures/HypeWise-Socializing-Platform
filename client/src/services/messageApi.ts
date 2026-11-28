import type { CursorPage } from '@/types/content';
import type { ConversationData, MessageData, UnreadConversations } from '@/types/messages';
import { api } from './api';

export const CONVERSATION_PAGE_SIZE = 20;
export const MESSAGE_PAGE_SIZE = 30;
/** Same limit as the server (server/src/config/messages.ts). */
export const MESSAGE_MAX_LENGTH = 2000;

function pagePath(base: string, limit: number, cursor: string | undefined): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  return `${base}?${params.toString()}`;
}

export const conversationListPath = (cursor: string | undefined) => pagePath('/conversations', CONVERSATION_PAGE_SIZE, cursor);
export const messageListPath = (conversationId: string, cursor: string | undefined) =>
  pagePath(`/conversations/${encodeURIComponent(conversationId)}/messages`, MESSAGE_PAGE_SIZE, cursor);

export const messageApi = {
  list: (cursor: string | undefined, signal?: AbortSignal) => api.get<CursorPage<ConversationData>>(conversationListPath(cursor), signal),
  unreadCount: (signal?: AbortSignal) => api.get<UnreadConversations>('/conversations/unread-count', signal),
  open: (username: string) => api.post<ConversationData>('/conversations', { username }),
  get: (id: string, signal?: AbortSignal) => api.get<ConversationData>(`/conversations/${encodeURIComponent(id)}`, signal),
  history: (id: string, cursor: string | undefined, signal?: AbortSignal) => api.get<CursorPage<MessageData>>(messageListPath(id, cursor), signal),
  send: (id: string, body: string, clientId: string) => api.post<MessageData>(`/conversations/${encodeURIComponent(id)}/messages`, { body, clientId }),
  markRead: (id: string) => api.post<ConversationData>(`/conversations/${encodeURIComponent(id)}/read`),
};
