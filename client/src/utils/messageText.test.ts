import { describe, expect, it } from 'vitest';
import { conversationPath, dayLabel, listTimeLabel, messageBadgeLabel, newClientId, previewLine, validateMessage } from './messageText';

describe('validateMessage', () => {
  it('trims and accepts', () => expect(validateMessage('  hi  ')).toEqual({ ok: true, body: 'hi' }));
  it('rejects empty and whitespace', () => {
    expect(validateMessage('').ok).toBe(false);
    expect(validateMessage('   \n ').ok).toBe(false);
  });
  it('enforces 2000 characters', () => {
    expect(validateMessage('a'.repeat(2000)).ok).toBe(true);
    expect(validateMessage('a'.repeat(2001)).ok).toBe(false);
  });
  it('rejects NUL', () => expect(validateMessage('a\u0000b').ok).toBe(false));
});

describe('labels', () => {
  it('badge', () => {
    expect(messageBadgeLabel(undefined)).toBeNull();
    expect(messageBadgeLabel(0)).toBeNull();
    expect(messageBadgeLabel(7)).toBe('7');
    expect(messageBadgeLabel(120)).toBe('99+');
  });
  it('days', () => {
    const now = new Date(2026, 10, 10, 15, 0).getTime();
    expect(dayLabel(new Date(2026, 10, 10, 1, 0).toISOString(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 9, 23, 0).toISOString(), now)).toBe('Yesterday');
    expect(listTimeLabel(new Date(2026, 10, 9, 23, 0).toISOString(), now)).toBe('Yesterday');
    expect(listTimeLabel('garbage', now)).toBe('');
  });
  it('path encodes', () => expect(conversationPath('a/b')).toBe('/messages/a%2Fb'));
  it('preview prefixes own messages case-insensitively', () => {
    const c = { lastMessage: { id: 'm', senderId: 'ABC', preview: 'hey', createdAt: '' } } as never;
    expect(previewLine(c, 'abc')).toBe('You: hey');
    expect(previewLine(c, 'zzz')).toBe('hey');
    expect(previewLine({ lastMessage: null } as never, 'x')).toBe('No messages yet');
  });
  it('client ids look like UUIDs and differ', () => {
    const a = newClientId(), b = newClientId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a === b).toBe(false);
  });
});
