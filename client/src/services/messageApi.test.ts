import { describe, expect, it } from 'vitest';
import { conversationListPath, messageListPath } from './messageApi';

describe('message paths', () => {
  it('lists with an explicit limit and optional cursor', () => {
    expect(conversationListPath(undefined)).toBe('/conversations?limit=20');
    expect(conversationListPath('abc')).toBe('/conversations?limit=20&cursor=abc');
  });
  it('encodes ids', () => {
    expect(messageListPath('a/b', 'm.3')).toBe('/conversations/a%2Fb/messages?limit=30&cursor=m.3');
  });
});
