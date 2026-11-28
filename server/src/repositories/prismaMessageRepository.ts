import type { PrismaClient } from '../generated/prisma/client.js';
import type { CursorPosition, KeysetPage } from './contentTypes.js';
import type { ConversationRecord, MessageRecord, MessageRepository, NewMessage, Side } from './messageTypes.js';
import { isUniqueViolation } from './prismaUserRepository.js';

const MESSAGE_SELECT = { id: true, conversationId: true, senderId: true, number: true, body: true, clientId: true, createdAt: true } as const;
const USER_SELECT = { id: true, username: true, firstName: true, lastName: true, avatarUpdatedAt: true, isActive: true } as const;
const CONVERSATION_SELECT = {
  id: true,
  userAId: true,
  userBId: true,
  activityAt: true,
  messageCount: true,
  userAIncoming: true,
  userBIncoming: true,
  userARead: true,
  userBRead: true,
  userA: { select: USER_SELECT },
  userB: { select: USER_SELECT },
  messages: { take: 1, orderBy: { number: 'desc' as const }, select: MESSAGE_SELECT },
} as const;

type UserRow = { id: string; username: string; firstName: string; lastName: string; avatarUpdatedAt: Date | null; isActive: boolean };
interface ConversationRow {
  id: string;
  userAId: string;
  userBId: string;
  activityAt: Date;
  messageCount: number;
  userAIncoming: number;
  userBIncoming: number;
  userARead: number;
  userBRead: number;
  userA: UserRow;
  userB: UserRow;
  messages: MessageRecord[];
}

/** The pair is stored with the smaller id first (compared as lower-case text), so there is exactly one row per pair. */
export function orderPair(x: string, y: string): [string, string] {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? [a, b] : [b, a];
}

/** A conversation the viewer is in, whose other account is active. Membership is part of every query, never a separate step. */
const participantOf = (viewerId: string) => ({
  OR: [
    { userAId: viewerId, userB: { isActive: true } },
    { userBId: viewerId, userA: { isActive: true } },
  ],
});

function toRecord(row: ConversationRow, viewerId: string): ConversationRecord {
  const side: Side = row.userAId.toLowerCase() === viewerId.toLowerCase() ? 'A' : 'B';
  const other = side === 'A' ? row.userB : row.userA;
  const unread = side === 'A' ? row.userAIncoming - row.userARead : row.userBIncoming - row.userBRead;
  return {
    id: row.id,
    side,
    activityAt: row.activityAt,
    other: { id: other.id, username: other.username, firstName: other.firstName, lastName: other.lastName, avatarUpdatedAt: other.avatarUpdatedAt },
    last: row.messages[0] ?? null,
    unread: Math.max(0, unread),
    messageCount: row.messageCount,
  };
}

export class PrismaMessageRepository implements MessageRepository {
  constructor(private readonly db: PrismaClient) {}

  async findOrCreate(userId: string, otherId: string): Promise<string> {
    const [userAId, userBId] = orderPair(userId, otherId);
    const existing = await this.db.conversation.findUnique({ where: { userAId_userBId: { userAId, userBId } }, select: { id: true } });
    if (existing) return existing.id;
    try {
      return (await this.db.conversation.create({ data: { userAId, userBId }, select: { id: true } })).id;
    } catch (error) {
      // Both people started it at the same moment: the unique pair let one win; use that one.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.db.conversation.findUnique({ where: { userAId_userBId: { userAId, userBId } }, select: { id: true } });
      if (!winner) throw error;
      return winner.id;
    }
  }

  async getForParticipant(conversationId: string, viewerId: string): Promise<ConversationRecord | null> {
    const row = await this.db.conversation.findFirst({ where: { id: conversationId, ...participantOf(viewerId) }, select: CONVERSATION_SELECT });
    return row ? toRecord(row as ConversationRow, viewerId) : null;
  }

  async list(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<ConversationRecord>> {
    const keyset = after ? [{ OR: [{ activityAt: { lt: after.createdAt } }, { activityAt: after.createdAt, id: { lt: after.id } }] }] : [];
    const rows = await this.db.conversation.findMany({
      where: { AND: [{ messageCount: { gt: 0 } }, participantOf(viewerId), ...keyset] },
      orderBy: [{ activityAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: CONVERSATION_SELECT,
    });
    const items = rows.slice(0, limit).map((row) => toRecord(row as ConversationRow, viewerId));
    const last = items[items.length - 1];
    return { items, next: rows.length > limit && last ? { createdAt: last.activityAt, id: last.id } : null };
  }

  async messageableAmong(viewerId: string, otherIds: readonly string[]): Promise<Set<string>> {
    if (otherIds.length === 0) return new Set();
    const rows = await this.db.user.findMany({
      where: {
        id: { in: [...otherIds] },
        isActive: true,
        // Either person follows the other: they follow the viewer (their `following` rows), or the viewer follows them (their `followers` rows).
        OR: [{ following: { some: { followingId: viewerId } } }, { followers: { some: { followerId: viewerId } } }],
      },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id.toLowerCase()));
  }

  async createMessage(input: NewMessage): Promise<{ message: MessageRecord; created: boolean }> {
    const existing = await this.findByClientId(input.senderId, input.clientId);
    if (existing) return { message: existing, created: false };
    const recipientIncoming = input.senderSide === 'A' ? 'userBIncoming' : 'userAIncoming';
    try {
      const message = await this.db.$transaction(async (tx) => {
        // One UPDATE hands out the number, raises the recipient's unread counter and locks the row, so concurrent sends are ordered exactly.
        const conversation = await tx.conversation.update({
          where: { id: input.conversationId },
          data: { messageCount: { increment: 1 }, [recipientIncoming]: { increment: 1 }, activityAt: input.at },
          select: { messageCount: true },
        });
        return tx.message.create({
          data: { conversationId: input.conversationId, senderId: input.senderId, number: conversation.messageCount, body: input.body, clientId: input.clientId, createdAt: input.at },
          select: MESSAGE_SELECT,
        });
      });
      return { message, created: true };
    } catch (error) {
      // The same send arrived twice at once: the transaction rolled back (counters included); return the one that won.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.findByClientId(input.senderId, input.clientId);
      if (!winner) throw error;
      return { message: winner, created: false };
    }
  }

  private findByClientId(senderId: string, clientId: string): Promise<MessageRecord | null> {
    return this.db.message.findUnique({ where: { senderId_clientId: { senderId, clientId } }, select: MESSAGE_SELECT });
  }

  async listMessages(conversationId: string, before: number | null, limit: number): Promise<{ items: MessageRecord[]; next: number | null }> {
    const rows = await this.db.message.findMany({
      where: { conversationId, ...(before === null ? {} : { number: { lt: before } }) },
      orderBy: { number: 'desc' },
      take: limit + 1,
      select: MESSAGE_SELECT,
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return { items, next: rows.length > limit && last ? last.number : null };
  }

  async markRead(conversationId: string, viewerId: string): Promise<boolean> {
    const row = await this.db.conversation.findFirst({
      where: { id: conversationId, ...participantOf(viewerId) },
      select: { userAId: true, userAIncoming: true, userARead: true, userBIncoming: true, userBRead: true },
    });
    if (!row) return false;
    const isA = row.userAId.toLowerCase() === viewerId.toLowerCase();
    const seen = isA ? row.userAIncoming : row.userBIncoming;
    const readField = isA ? 'userARead' : 'userBRead';
    // Read up to what was seen a moment ago. A message that arrives meanwhile raised Incoming above `seen`, so it stays unread,
    // and the condition makes the counter only ever move forward.
    const result = await this.db.conversation.updateMany({
      where: { id: conversationId, [readField]: { lt: seen } },
      data: { [readField]: seen },
    });
    return result.count > 0;
  }

  countUnreadConversations(viewerId: string): Promise<number> {
    return this.db.conversation.count({
      where: {
        messageCount: { gt: 0 },
        OR: [
          { userAId: viewerId, userB: { isActive: true }, userAIncoming: { gt: this.db.conversation.fields.userARead } },
          { userBId: viewerId, userA: { isActive: true }, userBIncoming: { gt: this.db.conversation.fields.userBRead } },
        ],
      },
    });
  }
}
