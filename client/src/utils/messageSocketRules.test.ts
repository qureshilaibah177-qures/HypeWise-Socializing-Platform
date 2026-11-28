import { describe, expect, it } from 'vitest';
import { backoffDelay, parseServerFrame, socketUrl } from './messageSocketRules';

const message = { id: 'm', conversationId: 'c', senderId: 's', body: 'b', createdAt: 't', clientId: 'k' };

describe('parseServerFrame', () => {
  it('accepts the four frames', () => {
    expect(parseServerFrame(JSON.stringify({ type: 'ready', expiresAt: 1 }))).toEqual({ type: 'ready', expiresAt: 1 });
    expect(parseServerFrame('{"type":"pong"}')).toEqual({ type: 'pong' });
    expect(parseServerFrame(JSON.stringify({ type: 'message:new', conversationId: 'c', message }))?.type).toBe('message:new');
    expect(parseServerFrame('{"type":"conversation:read","conversationId":"c"}')?.type).toBe('conversation:read');
  });
  it('rejects junk', () => {
    for (const bad of ['', 'nope', '{}', '{"type":"x"}', '{"type":"message:new","conversationId":"c"}', 5, null, undefined]) {
      expect(parseServerFrame(bad)).toBeNull();
    }
  });
});

describe('socketUrl', () => {
  it('switches scheme and path', () => {
    expect(socketUrl('http://localhost:5000')).toBe('ws://localhost:5000/ws');
    expect(socketUrl('https://api.example.com/')).toBe('wss://api.example.com/ws');
  });
});

describe('backoffDelay', () => {
  it('grows and is capped', () => {
    expect(backoffDelay(0, () => 1)).toBe(1000);
    expect(backoffDelay(3, () => 1)).toBe(8000);
    expect(backoffDelay(20, () => 1)).toBe(30000);
  });
  it('has jitter of up to half', () => {
    expect(backoffDelay(2, () => 0)).toBe(2000);
  });
});
