import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { ConversationData, ThreadMessage } from '@/types/messages';
import { ComposerView } from './ComposerView';
import { ConversationListView, type ConversationListViewProps } from './ConversationListView';
import { MessageBadge } from './MessageBadge';
import { ThreadView, type ThreadViewProps } from './ThreadView';

const html = (e: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
const noop = () => undefined;
const conv = (o: Partial<ConversationData> = {}): ConversationData => ({
  id: 'c1', other: { id: 'u2', username: 'grace', firstName: 'Grace', lastName: 'Hopper', avatarUrl: null },
  lastMessage: { id: 'm1', senderId: 'u2', preview: 'See you at 5', createdAt: '2026-11-01T10:00:00.000Z' },
  unreadCount: 0, activityAt: '2026-11-01T10:00:00.000Z', canMessage: true, ...o,
});
const list = (o: Partial<ConversationListViewProps> = {}) =>
  html(createElement(ConversationListView, { isPending: false, loadError: null, refreshFailed: false, conversations: [conv()], viewerId: 'u1', hasNextPage: false, isFetchingNextPage: false, onRetry: noop, onLoadMore: noop, ...o }));
const msg = (o: Partial<ThreadMessage> = {}): ThreadMessage => ({ id: 'm1', conversationId: 'c1', senderId: 'u2', body: 'Hello <b>there</b>', createdAt: '2026-11-01T10:00:00.000Z', clientId: 'k1', ...o });
const thread = (o: Partial<ThreadViewProps> = {}) =>
  html(createElement(ThreadView, { conversation: conv(), conversationError: null, isPending: false, loadError: null, messages: [msg()], viewerId: 'u1', hasEarlier: false, isFetchingEarlier: false, offline: false, onRetry: noop, onLoadEarlier: noop, onRetrySend: noop, composer: null, ...o }));

describe('conversation list', () => {
  it('shows name, preview and no unread marker when read', () => {
    const out = list();
    expect(out).toContain('Grace Hopper');
    expect(out).toContain('See you at 5');
    expect(out).toContain('data-unread="false"');
  });
  it('marks unread conversations with the count', () => {
    const out = list({ conversations: [conv({ unreadCount: 3 })] });
    expect(out).toContain('data-unread="true"');
    expect(out).toContain('3 unread');
  });
  it('prefixes your own last message', () => {
    expect(list({ conversations: [conv({ lastMessage: { id: 'm', senderId: 'u1', preview: 'ok', createdAt: '2026-11-01T10:00:00.000Z' } })] })).toContain('You: ok');
  });
  it('loading, error, empty', () => {
    expect(list({ isPending: true })).toContain('Loading conversations');
    expect(list({ loadError: 'Network down' })).toContain('Network down');
    expect(list({ conversations: [] })).toContain('No conversations yet');
  });
});

describe('thread', () => {
  it('escapes message text', () => {
    const out = thread();
    expect(out).not.toContain('<b>there</b>');
    expect(out).toContain('&lt;b&gt;there&lt;/b&gt;');
  });
  it('shows sending and failed states with retry', () => {
    expect(thread({ messages: [msg({ senderId: 'u1', status: 'sending' })] })).toContain('Sending');
    const failed = thread({ messages: [msg({ senderId: 'u1', status: 'failed' })] });
    expect(failed).toContain('Not sent.');
    expect(failed).toContain('Retry');
  });
  it('shows the reconnecting notice only when offline', () => {
    expect(thread({ offline: true })).toContain('Reconnecting');
    expect(thread()).not.toContain('Reconnecting');
  });
  it('loading, error, empty, conversation unavailable', () => {
    expect(thread({ isPending: true, messages: [] })).toContain('Loading messages');
    expect(thread({ loadError: 'Boom', messages: [] })).toContain('Boom');
    expect(thread({ messages: [] })).toContain('No messages yet');
    expect(thread({ conversation: undefined, conversationError: 'Conversation not found.' })).toContain('Conversation not found.');
  });
  it('offers earlier messages', () => {
    expect(thread({ hasEarlier: true })).toContain('Load earlier messages');
  });
});

describe('composer and badge', () => {
  it('replaces the box with a notice when messaging is not allowed', () => {
    const out = html(createElement(ComposerView, { value: '', error: null, canMessage: false, onChange: noop, onSubmit: noop }));
    expect(out).not.toContain('<textarea');
    expect(out).toContain('no longer send messages');
  });
  it('shows an error and a disabled send for an empty box', () => {
    const out = html(createElement(ComposerView, { value: '', error: 'Write a message first.', canMessage: true, onChange: noop, onSubmit: noop }));
    expect(out).toContain('Write a message first.');
    expect(out).toContain('disabled');
  });
  it('badge hides at zero and caps at 99+', () => {
    expect(html(createElement(MessageBadge, { count: 0 }))).toBe('');
    expect(html(createElement(MessageBadge, { count: undefined }))).toBe('');
    expect(html(createElement(MessageBadge, { count: 150 }))).toContain('99+');
    expect(html(createElement(MessageBadge, { count: 1 }))).toContain('1 conversation with unread');
  });
});
