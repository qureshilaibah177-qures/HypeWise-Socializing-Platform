import { MESSAGE_PREVIEW_LENGTH } from '../config/messages.js';
import type { ConversationRecord, MessageRecord, MessageRepository } from '../repositories/messageTypes.js';
import type { ProfileRepository } from '../repositories/socialTypes.js';
import type { CursorPage } from '../types/content.js';
import type { ConversationView, LastMessageView, MessageView } from '../types/messages.js';
import { decodeCursor, encodeCursor } from '../utils/cursor.js';
import { AppError } from '../utils/errors.js';
import { decodeMessageCursor, encodeMessageCursor } from '../utils/messageCursor.js';
import { imagePath } from './profileViews.js';

/**
 * Told about things that already happened, so connected browsers can be updated at once (Phase 7 batch 2 plugs the WebSocket hub in here).
 * Never required, and never allowed to fail the request that caused the event: calls are wrapped, errors are logged and dropped.
 */
export interface MessageEvents {
  /** A new message was stored. `recipientId` and `senderId` are the two people in the conversation. */
  messageCreated(event: { conversationId: string; senderId: string; recipientId: string; message: MessageView }): void;
  /** `readerId` marked the conversation read (their other tabs should clear the unread state). */
  conversationRead(event: { conversationId: string; readerId: string }): void;
}

interface WarnLogger {
  warn(context: object, message: string): void;
}

export interface MessageServiceOptions {
  events?: MessageEvents;
  logger?: WarnLogger;
  now?: () => Date;
}

export const toMessageView = (record: MessageRecord): MessageView => ({
  id: record.id,
  conversationId: record.conversationId,
  senderId: record.senderId,
  body: record.body,
  createdAt: record.createdAt.toISOString(),
  clientId: record.clientId,
});

export function previewOf(body: string, max = MESSAGE_PREVIEW_LENGTH): string {
  const oneLine = body.replace(/\s+/g, ' ').trim();
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max - 1).trimEnd()}\u2026`;
}

const toLastView = (record: MessageRecord): LastMessageView => ({
  id: record.id,
  senderId: record.senderId,
  preview: previewOf(record.body),
  createdAt: record.createdAt.toISOString(),
});

const notFound = () => AppError.notFound('Conversation not found.');

/**
 * Private one-to-one messaging. Rules, enforced here and not in the browser:
 *  - Membership is rechecked on EVERY call: not a participant, unknown id and "the other account is deactivated" all answer the same 404.
 *  - Starting a conversation and sending need eligibility, checked at that moment: the other account is active and either person follows the other.
 *    Reading history, listing and marking read need membership only, so an earlier conversation stays readable after an unfollow.
 *  - The sender is always the signed-in user; no endpoint accepts a sender id.
 */
export class MessageService {
  private readonly events: MessageEvents | undefined;
  private readonly logger: WarnLogger | undefined;
  private readonly now: () => Date;

  constructor(
    private readonly messages: MessageRepository,
    private readonly profiles: ProfileRepository,
    options: MessageServiceOptions = {},
  ) {
    this.events = options.events;
    this.logger = options.logger;
    this.now = options.now ?? (() => new Date());
  }

  private async eligible(viewerId: string, otherId: string): Promise<boolean> {
    return (await this.messages.messageableAmong(viewerId, [otherId])).has(otherId.toLowerCase());
  }

  private toView(record: ConversationRecord, canMessage: boolean): ConversationView {
    return {
      id: record.id,
      other: {
        id: record.other.id,
        username: record.other.username,
        firstName: record.other.firstName,
        lastName: record.other.lastName,
        avatarUrl: imagePath(record.other.id, 'avatar', record.other.avatarUpdatedAt),
      },
      lastMessage: record.last ? toLastView(record.last) : null,
      unreadCount: record.unread,
      activityAt: record.activityAt.toISOString(),
      canMessage,
    };
  }

  private async require(conversationId: string, viewerId: string): Promise<ConversationRecord> {
    const record = await this.messages.getForParticipant(conversationId, viewerId);
    if (!record) throw notFound();
    return record;
  }

  /** Opens (or finds) the conversation with `username`. Idempotent: both people always get the same one. */
  async open(viewerId: string, username: string): Promise<ConversationView> {
    const target = await this.profiles.findByUsername(username);
    if (!target) throw AppError.notFound('User not found.');
    if (target.id === viewerId) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot message yourself.');
    if (!(await this.eligible(viewerId, target.id))) throw AppError.forbidden('You can message people you follow or who follow you.');
    const id = await this.messages.findOrCreate(viewerId, target.id);
    return this.get(viewerId, id);
  }

  async get(viewerId: string, conversationId: string): Promise<ConversationView> {
    const record = await this.require(conversationId, viewerId);
    return this.toView(record, await this.eligible(viewerId, record.other.id));
  }

  async list(viewerId: string, cursor: string | undefined, limit: number): Promise<CursorPage<ConversationView>> {
    const page = await this.messages.list(viewerId, decodeCursor(cursor), limit);
    const allowed = await this.messages.messageableAmong(viewerId, page.items.map((item) => item.other.id));
    return {
      items: page.items.map((item) => this.toView(item, allowed.has(item.other.id.toLowerCase()))),
      nextCursor: page.next ? encodeCursor(page.next) : null,
    };
  }

  /** Number of conversations with unread messages (what the Messages badge shows). */
  async unreadCount(viewerId: string): Promise<{ count: number }> {
    return { count: await this.messages.countUnreadConversations(viewerId) };
  }

  async history(viewerId: string, conversationId: string, cursor: string | undefined, limit: number): Promise<CursorPage<MessageView>> {
    await this.require(conversationId, viewerId);
    const page = await this.messages.listMessages(conversationId, decodeMessageCursor(cursor), limit);
    return { items: page.items.map(toMessageView), nextCursor: page.next === null ? null : encodeMessageCursor(page.next) };
  }

  /** Sends a message. Sending again with the same clientId (a retry) returns the stored message and notifies nobody twice. */
  async send(viewerId: string, conversationId: string, body: string, clientId: string): Promise<MessageView> {
    const text = body.trim();
    if (text === '') throw AppError.validation('Write a message first.');
    const record = await this.require(conversationId, viewerId);
    if (!(await this.eligible(viewerId, record.other.id))) throw AppError.forbidden('You can message people you follow or who follow you.');

    const { message, created } = await this.messages.createMessage({ conversationId, senderId: viewerId, senderSide: record.side, body: text, clientId, at: this.now() });
    if (message.conversationId !== conversationId) throw AppError.conflict('That message id was already used.');
    const view = toMessageView(message);
    if (created) this.publish(() => this.events?.messageCreated({ conversationId, senderId: viewerId, recipientId: record.other.id, message: view }));
    return view;
  }

  /** Marks everything received so far as read. Only the caller's own unread state changes. */
  async markRead(viewerId: string, conversationId: string): Promise<ConversationView> {
    const record = await this.require(conversationId, viewerId);
    const changed = await this.messages.markRead(conversationId, viewerId);
    if (changed) this.publish(() => this.events?.conversationRead({ conversationId, readerId: viewerId }));
    return this.get(viewerId, record.id);
  }

  private publish(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.logger?.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Could not publish a message event');
    }
  }
}
