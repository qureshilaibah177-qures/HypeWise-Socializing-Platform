import { describe, expect, it } from 'vitest';
import { decodeMessageCursor, encodeMessageCursor } from '../src/utils/messageCursor.js';
import { conversationIdParamSchema, conversationListQuerySchema, messageListQuerySchema, openConversationBodySchema, sendMessageBodySchema } from '../src/validators/messageValidators.js';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('sendMessageBodySchema', () => {
  it('trims the text and requires a uuid clientId', () => {
    expect(sendMessageBodySchema.parse({ body: '  hi  ', clientId: UUID })).toEqual({ body: 'hi', clientId: UUID });
  });
  it('rejects blank, too long, null-byte, missing or malformed input', () => {
    for (const input of [{ body: '   ', clientId: UUID }, { body: 'x'.repeat(2001), clientId: UUID }, { body: 'a\u0000b', clientId: UUID }, { clientId: UUID }, { body: 'hi' }, { body: 'hi', clientId: 'nope' }, { body: 5, clientId: UUID }]) {
      expect(sendMessageBodySchema.safeParse(input).success).toBe(false);
    }
    expect(sendMessageBodySchema.safeParse({ body: 'x'.repeat(2000), clientId: UUID }).success).toBe(true);
  });
});

describe('other schemas', () => {
  it('open: lower-cases and checks the username', () => {
    expect(openConversationBodySchema.parse({ username: ' Ada-Lovelace ' }).username).toBe('ada-lovelace');
    for (const username of ['', 'ab', 'a b', '../x', 'x'.repeat(31)]) expect(openConversationBodySchema.safeParse({ username }).success).toBe(false);
  });
  it('conversation list: default 20, max 50', () => {
    expect(conversationListQuerySchema.parse({}).limit).toBe(20);
    expect(conversationListQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(conversationListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });
  it('message list: default 30, max 100', () => {
    expect(messageListQuerySchema.parse({}).limit).toBe(30);
    expect(messageListQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    expect(messageListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });
  it('id param must be a uuid', () => {
    expect(conversationIdParamSchema.safeParse({ id: UUID }).success).toBe(true);
    for (const id of ['', '1', 'unread-count']) expect(conversationIdParamSchema.safeParse({ id }).success).toBe(false);
  });
});

describe('message cursor', () => {
  it('round-trips a number and rejects anything else', () => {
    expect(decodeMessageCursor(encodeMessageCursor(42))).toBe(42);
    expect(decodeMessageCursor(undefined)).toBeNull();
    expect(decodeMessageCursor('')).toBeNull();
    for (const bad of ['!!!', 'bQ', Buffer.from('m.0').toString('base64url'), Buffer.from('x.5').toString('base64url'), Buffer.from('m.-1').toString('base64url'), 'a'.repeat(41)]) {
      expect(() => decodeMessageCursor(bad)).toThrow();
    }
  });
});
