import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { StoryData, StoryGroupData, StoryViewerData } from '@/types/stories';
import type { DraftState } from '@/utils/storyLogic';
import { StoryBarView, type StoryBarViewProps } from './StoryBarView';
import { StoryComposerView, type StoryComposerViewProps } from './StoryComposerView';
import { StoryViewerMessage, StoryViewerView, type StoryViewerViewProps } from './StoryViewerView';
import { ViewersListView, type ViewersListViewProps } from './ViewersListView';

const html = (e: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
const noop = () => undefined;
const now = Date.parse('2026-11-10T12:00:00.000Z');
const story = (o: Partial<StoryData> = {}): StoryData => ({ id: 's1', imageUrl: '/api/v1/post-images/i1?e=1&s=x', caption: 'Sunrise <b>x</b>', createdAt: '2026-11-10T11:00:00.000Z', expiresAt: '2026-11-11T11:00:00.000Z', viewed: false, isMine: false, viewCount: null, ...o });
const group = (username: string, o: Partial<StoryGroupData> = {}): StoryGroupData => ({
  author: { id: `id-${username}`, username, firstName: username, lastName: 'T', avatarUrl: null }, isMine: false, hasUnviewed: true, latestAt: '2026-11-10T11:00:00.000Z', stories: [story()], ...o,
});

const bar = (o: Partial<StoryBarViewProps> = {}) =>
  html(createElement(StoryBarView, { isPending: false, loadError: null, groups: [], me: { username: 'me', name: 'Me Myself', avatarUrl: null }, hasNextPage: false, isFetchingNextPage: false, onRetry: noop, onLoadMore: noop, ...o }));
const viewer = (o: Partial<StoryViewerViewProps> = {}) =>
  html(createElement(StoryViewerView, { group: group('grace', { stories: [story(), story({ id: 's2' })] }), story: story(), index: 0, progress: 0.5, imageFailed: false, paused: false, now, onNext: noop, onPrevious: noop, onClose: noop, onImageError: noop, onHold: noop, onOpenViewers: noop, onDelete: noop, ...o }));
const viewers = (o: Partial<ViewersListViewProps> = {}) =>
  html(createElement(ViewersListView, { isPending: false, loadError: null, viewers: [], hasNextPage: false, isFetchingNextPage: false, now, onRetry: noop, onLoadMore: noop, ...o }));
const composer = (draft: DraftState, o: Partial<StoryComposerViewProps> = {}) =>
  html(createElement(StoryComposerView, { draft, caption: '', captionError: null, submitting: false, submitError: null, onChoose: noop, onRemove: noop, onCaption: noop, onSubmit: noop, onCancel: noop, ...o }));

describe('story bar', () => {
  it('offers "Add story" first when you have none, and an empty hint', () => {
    const out = bar();
    expect(out).toContain('Add a story');
    expect(out).toContain('/stories/new');
    expect(out).toContain('appear here for 24 hours');
  });
  it('shows your own tile, an add button, and others with a "new" hint when unwatched', () => {
    const out = bar({ groups: [group('me', { isMine: true }), group('grace'), group('alan', { hasUnviewed: false })] });
    expect(out).toContain('View your story');
    expect(out).toContain('Add another story');
    expect(out).toContain("View grace T&#x27;s story (new)");
    expect(out).not.toContain("View alan T&#x27;s story (new)");
    expect(out).toContain('/stories/grace');
  });
  it('loading, error and more', () => {
    expect(bar({ isPending: true })).toContain('Loading stories');
    expect(bar({ loadError: 'Network down' })).toContain('Could not load stories');
    expect(bar({ hasNextPage: true })).toContain('More');
  });
});

describe('story viewer', () => {
  it('shows author, age, caption (escaped), progress and navigation', () => {
    const out = viewer();
    expect(out).toContain('grace T');
    expect(out).toContain('1h ago');
    expect(out).toContain('Story 1 of 2');
    expect(out).toContain('width:50%');
    expect(out).toContain('Next story');
    expect(out).toContain('Previous story');
    expect(out).not.toContain('<b>x</b>');
    expect(out).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
  it('shows the view count and delete only for the owner', () => {
    expect(viewer()).not.toContain('Delete');
    expect(viewer()).not.toMatch(/\d+ views?/);
    const own = viewer({ story: story({ isMine: true, viewCount: 3 }) });
    expect(own).toContain('3 views');
    expect(own).toContain('Delete');
    expect(own).toContain('Expires in');
  });
  it('shows a recoverable state when the picture fails', () => {
    expect(viewer({ imageFailed: true })).toContain('could not be loaded');
  });
  it('loading and unavailable messages', () => {
    expect(html(createElement(StoryViewerMessage, { loading: true, error: null, onClose: noop }))).toContain('Loading story');
    expect(html(createElement(StoryViewerMessage, { loading: false, error: null, onClose: noop }))).toContain('no longer available');
    expect(html(createElement(StoryViewerMessage, { loading: false, error: 'Story not found.', onClose: noop }))).toContain('Story not found.');
  });
});

describe('viewers list', () => {
  const v = (name: string): StoryViewerData => ({ user: { id: `i-${name}`, username: name, firstName: name, lastName: 'T', avatarUrl: null }, viewedAt: '2026-11-10T11:30:00.000Z' });
  it('lists viewers with age, and has loading, empty, error and more states', () => {
    expect(viewers({ viewers: [v('ada')] })).toContain('@ada');
    expect(viewers({ viewers: [v('ada')] })).toContain('30m ago');
    expect(viewers({ isPending: true })).toContain('Loading viewers');
    expect(viewers()).toContain('No one has viewed');
    expect(viewers({ loadError: 'Boom' })).toContain('Boom');
    expect(viewers({ viewers: [v('ada')], hasNextPage: true })).toContain('Show more');
  });
});

describe('add story form', () => {
  it('starts empty with the share button disabled, and the 24-hour note', () => {
    const out = composer({ phase: 'empty' });
    expect(out).toContain('Choose a picture');
    expect(out).toContain('disappears 24 hours');
    expect(out).not.toContain('Private account');
    expect(out).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Share story/s);
  });
  it('shows progress while working, errors, and enables sharing when ready', () => {
    expect(composer({ phase: 'working', step: 'uploading', previewUrl: 'blob:x' })).toContain('Uploading');
    expect(composer({ phase: 'error', message: 'Too big' })).toContain('Too big');
    const ready = composer({ phase: 'ready', imageId: 'i', previewUrl: 'blob:x' });
    expect(ready).toContain('Remove picture');
    expect(ready).not.toMatch(/<button type="submit"[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Share story/s);
  });
  it('shows caption and submit errors', () => {
    const out = composer({ phase: 'ready', imageId: 'i', previewUrl: null }, { captionError: 'Too long', submitError: 'Could not share' });
    expect(out).toContain('Too long');
    expect(out).toContain('Could not share');
  });
});
