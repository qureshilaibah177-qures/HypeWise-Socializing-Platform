import { describe, expect, it } from 'vitest';
import { pagesOf } from '@/test/factories';
import type { StoryData, StoryGroupData } from '@/types/stories';
import { allGroups, ageLabel, draftReducer, expiresLabel, markStoryViewed, progressFraction, removeStoryFromFeed, startIndex, step, validateCaption, viewCountLabel } from './storyLogic';

const story = (id: string, viewed = false): StoryData => ({ id, imageUrl: `/api/v1/post-images/${id}`, caption: null, createdAt: '2026-11-10T10:00:00.000Z', expiresAt: '2026-11-11T10:00:00.000Z', viewed, isMine: false, viewCount: null });
const group = (username: string, stories: StoryData[], extra: Partial<StoryGroupData> = {}): StoryGroupData => ({
  author: { id: `id-${username}`, username, firstName: username, lastName: 'T', avatarUrl: null },
  isMine: false, hasUnviewed: stories.some((s) => !s.viewed), latestAt: '2026-11-10T10:00:00.000Z', stories, ...extra,
});

describe('navigation', () => {
  const groups = [group('ada', [story('a1'), story('a2')]), group('grace', [story('g1')])];
  it('starts at the first unwatched story, or the beginning when all are watched', () => {
    expect(startIndex({ stories: [story('1', true), story('2'), story('3')] })).toBe(1);
    expect(startIndex({ stories: [story('1', true), story('2', true)] })).toBe(0);
  });
  it('moves within a person, then to the next person, then closes', () => {
    expect(step(groups, 'ada', 0, 1)).toEqual({ kind: 'story', index: 1 });
    expect(step(groups, 'ada', 1, 1)).toEqual({ kind: 'group', username: 'grace', atEnd: false });
    expect(step(groups, 'grace', 0, 1)).toEqual({ kind: 'close' });
  });
  it('goes back within a person, then to the previous person\'s last story, and stays at the very start', () => {
    expect(step(groups, 'ada', 1, -1)).toEqual({ kind: 'story', index: 0 });
    expect(step(groups, 'grace', 0, -1)).toEqual({ kind: 'group', username: 'ada', atEnd: true });
    expect(step(groups, 'ada', 0, -1)).toEqual({ kind: 'story', index: 0 });
  });
  it('a person who is not in the bar still moves within their own stories and then closes', () => {
    const solo = [group('zed', [story('z1'), story('z2')])];
    expect(step(solo, 'zed', 0, 1)).toEqual({ kind: 'story', index: 1 });
    expect(step(solo, 'zed', 1, 1)).toEqual({ kind: 'close' });
    expect(step([], 'nobody', 0, 1)).toEqual({ kind: 'close' });
  });
});

describe('progress and labels', () => {
  it('progress is clamped to 0..1', () => {
    expect(progressFraction(-5)).toBe(0);
    expect(progressFraction(2500)).toBe(0.5);
    expect(progressFraction(99999)).toBe(1);
    expect(progressFraction(10, 0)).toBe(1);
  });
  it('age', () => {
    const now = Date.parse('2026-11-10T12:00:00.000Z');
    expect(ageLabel('2026-11-10T11:59:40.000Z', now)).toBe('Just now');
    expect(ageLabel('2026-11-10T11:30:00.000Z', now)).toBe('30m ago');
    expect(ageLabel('2026-11-10T07:00:00.000Z', now)).toBe('5h ago');
    expect(ageLabel('2026-11-09T07:00:00.000Z', now)).toBe('Yesterday');
    expect(ageLabel('nope', now)).toBe('');
  });
  it('time left and view counts', () => {
    const now = Date.parse('2026-11-10T12:00:00.000Z');
    expect(expiresLabel('2026-11-10T17:30:00.000Z', now)).toBe('Expires in 5h');
    expect(expiresLabel('2026-11-10T12:20:00.000Z', now)).toBe('Expires in 20m');
    expect(expiresLabel('2026-11-10T11:00:00.000Z', now)).toBe('');
    expect(viewCountLabel(null)).toBe('');
    expect(viewCountLabel(1)).toBe('1 view');
    expect(viewCountLabel(0)).toBe('0 views');
  });
});

describe('caption', () => {
  it('trims, allows empty, and limits to 200', () => {
    expect(validateCaption('  hi ')).toEqual({ ok: true, caption: 'hi' });
    expect(validateCaption('   ')).toEqual({ ok: true, caption: null });
    expect(validateCaption('a'.repeat(200)).ok).toBe(true);
    expect(validateCaption('a'.repeat(201)).ok).toBe(false);
    expect(validateCaption('a\u0000').ok).toBe(false);
  });
});

describe('cached bar', () => {
  const feed = () => pagesOf<StoryGroupData>({ items: [group('ada', [story('a1'), story('a2')]), group('grace', [story('g1')])] });
  it('marking a story viewed clears the ring only when it was the last unwatched one', () => {
    const one = markStoryViewed(feed(), 'a1');
    expect(allGroups(one)[0]).toMatchObject({ hasUnviewed: true });
    expect(allGroups(one)[0]!.stories[0]!.viewed).toBe(true);
    const two = markStoryViewed(one, 'a2');
    expect(allGroups(two)[0]).toMatchObject({ hasUnviewed: false });
  });
  it('keeps identity when nothing changes', () => {
    const f = feed();
    expect(markStoryViewed(f, 'nope')).toBe(f);
    expect(markStoryViewed(undefined, 'a1')).toBeUndefined();
    expect(removeStoryFromFeed(f, 'nope')).toBe(f);
  });
  it('deleting removes the story, and a person with none left disappears', () => {
    const afterOne = removeStoryFromFeed(feed(), 'a1');
    expect(allGroups(afterOne)[0]!.stories.map((s) => s.id)).toEqual(['a2']);
    const afterGrace = removeStoryFromFeed(feed(), 'g1');
    expect(allGroups(afterGrace).map((g) => g.author.username)).toEqual(['ada']);
  });
});

describe('add-story draft', () => {
  it('goes empty -> processing -> uploading -> ready, and can fail or be cleared', () => {
    let s = draftReducer({ phase: 'empty' }, { type: 'chosen' });
    expect(s).toMatchObject({ phase: 'working', step: 'processing' });
    s = draftReducer(s, { type: 'processed', previewUrl: 'blob:1' });
    expect(s).toMatchObject({ phase: 'working', step: 'uploading', previewUrl: 'blob:1' });
    s = draftReducer(s, { type: 'uploaded', imageId: 'img' });
    expect(s).toEqual({ phase: 'ready', imageId: 'img', previewUrl: 'blob:1' });
    expect(draftReducer(s, { type: 'cleared' })).toEqual({ phase: 'empty' });
    expect(draftReducer(s, { type: 'failed', message: 'no' })).toEqual({ phase: 'error', message: 'no' });
  });
  it('ignores a late result when no longer working', () => {
    const empty = { phase: 'empty' } as const;
    expect(draftReducer(empty, { type: 'uploaded', imageId: 'x' })).toBe(empty);
    expect(draftReducer(empty, { type: 'processed', previewUrl: null })).toBe(empty);
  });
});
