import { randomUUID } from 'node:crypto';
import type { CursorPosition, KeysetPage } from '../../src/repositories/contentTypes.js';
import type { ConversationRecord, MessageRecord, MessageRepository, NewMessage, Side } from '../../src/repositories/messageTypes.js';
import type { InMemoryUserRepository } from './inMemoryRepositories.js';
import type { InMemoryFollowRepository } from './inMemorySocial.js';

interface ConversationRow {
  id: string;
  userAId: string;
  userBId: string;
  activityAt: Date;
  messageCount: number;
  incoming: Record<Side, number>;
  read: Record<Side, number>;
}

/**
 * Test double for messages. It mimics the rules that matter: one row per pair (smaller id first), numbering and the
 * recipient's counter changing together, a unique (sender, clientId), and membership built into every lookup.
 */
export class InMemoryMessages implements MessageRepository {
  readonly conversations: ConversationRow[] = [];
  readonly messages: MessageRecord[] = [];
  private clock = 1_700_000_000_000;
  /** Called inside markRead between reading the counter and saving it: lets a test deliver a message "while mark read runs". */
  duringMarkRead: (() => Promise<void>) | null = null;

  constructor(
    private readonly users: InMemoryUserRepository,
    private readonly follows: InMemoryFollowRepository,
  ) {}

  private row(id: string): ConversationRow | undefined {
    return this.conversations.find((conversation) => conversation.id === id);
  }

  private sideOf(row: ConversationRow, userId: string): Side | null {
    return row.userAId === userId ? 'A' : row.userBId === userId ? 'B' : null;
  }

  private active(id: string): boolean {
    return this.users.users.get(id)?.isActive === true;
  }

  async findOrCreate(userId: string, otherId: string): Promise<string> {
    const [userAId, userBId] = userId < otherId ? [userId, otherId] : [otherId, userId];
    const existing = this.conversations.find((c) => c.userAId === userAId && c.userBId === userBId);
    if (existing) return existing.id;
    const row: ConversationRow = {
      id: randomUUID(),
      userAId,
      userBId,
      activityAt: new Date((this.clock += 1000)),
      messageCount: 0,
      incoming: { A: 0, B: 0 },
      read: { A: 0, B: 0 },
    };
    this.conversations.push(row);
    return row.id;
  }

  private record(row: ConversationRow, viewerId: string): ConversationRecord | null {
    const side = this.sideOf(row, viewerId);
    if (!side) return null;
    const otherId = side === 'A' ? row.userBId : row.userAId;
    const other = this.users.users.get(otherId);
    if (!other?.isActive) return null;
    const last = this.messages.filter((m) => m.conversationId === row.id).sort((a, b) => b.number - a.number)[0] ?? null;
    return {
      id: row.id,
      side,
      activityAt: row.activityAt,
      other: { id: other.id, username: other.username, firstName: other.firstName, lastName: other.lastName, avatarUpdatedAt: null },
      last,
      unread: Math.max(0, row.incoming[side] - row.read[side]),
      messageCount: row.messageCount,
    };
  }

  async getForParticipant(conversationId: string, viewerId: string) {
    const row = this.row(conversationId);
    return row ? this.record(row, viewerId) : null;
  }

  async list(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<ConversationRecord>> {
    const sorted = this.conversations
      .filter((row) => row.messageCount > 0)
      .map((row) => this.record(row, viewerId))
      .filter((record): record is ConversationRecord => record !== null)
      .sort((a, b) => b.activityAt.getTime() - a.activityAt.getTime() || (a.id < b.id ? 1 : -1));
    const rest = after
      ? sorted.filter((r) => r.activityAt.getTime() < after.createdAt.getTime() || (r.activityAt.getTime() === after.createdAt.getTime() && r.id < after.id))
      : sorted;
    const items = rest.slice(0, limit);
    const last = items[items.length - 1];
    return { items, next: rest.length > limit && last ? { createdAt: last.activityAt, id: last.id } : null };
  }

  async messageableAmong(viewerId: string, otherIds: readonly string[]): Promise<Set<string>> {
    const allowed = new Set<string>();
    for (const id of otherIds) {
      if (!this.active(id)) continue;
      if ((await this.follows.isFollowing(viewerId, id)) || (await this.follows.isFollowing(id, viewerId))) allowed.add(id.toLowerCase());
    }
    return allowed;
  }

  async createMessage(input: NewMessage): Promise<{ message: MessageRecord; created: boolean }> {
    const duplicate = this.messages.find((m) => m.senderId === input.senderId && m.clientId === input.clientId);
    if (duplicate) return { message: duplicate, created: false };
    const row = this.row(input.conversationId);
    if (!row) throw new Error('missing conversation');
    // These three changes are one transaction in the database.
    row.messageCount += 1;
    row.incoming[input.senderSide === 'A' ? 'B' : 'A'] += 1;
    row.activityAt = input.at;
    const message: MessageRecord = {
      id: randomUUID(),
      conversationId: row.id,
      senderId: input.senderId,
      number: row.messageCount,
      body: input.body,
      clientId: input.clientId,
      createdAt: input.at,
    };
    this.messages.push(message);
    return { message, created: true };
  }

  async listMessages(conversationId: string, before: number | null, limit: number) {
    const all = this.messages.filter((m) => m.conversationId === conversationId && (before === null || m.number < before)).sort((a, b) => b.number - a.number);
    const items = all.slice(0, limit);
    const last = items[items.length - 1];
    return { items, next: all.length > limit && last ? last.number : null };
  }

  async markRead(conversationId: string, viewerId: string): Promise<boolean> {
    const row = this.row(conversationId);
    const side = row ? this.sideOf(row, viewerId) : null;
    if (!row || !side || !this.active(side === 'A' ? row.userBId : row.userAId)) return false;
    const seen = row.incoming[side];
    if (this.duringMarkRead) await this.duringMarkRead();
    if (row.read[side] >= seen) return false;
    row.read[side] = seen;
    return true;
  }

  async countUnreadConversations(viewerId: string): Promise<number> {
    return this.conversations.filter((row) => row.messageCount > 0 && (this.record(row, viewerId)?.unread ?? 0) > 0).length;
  }
}
