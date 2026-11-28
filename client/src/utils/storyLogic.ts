/**
 * Pure rules for the story bar and viewer: where "next" and "previous" lead, how far along the progress bar is,
 * time labels, caption checks and the cached-feed updates. No React, no network.
 */
import { STORY_CAPTION_MAX_LENGTH } from '@/services/storyApi';
import type { StoryGroupData } from '@/types/stories';
import type { InfiniteData } from './postCache';

/** How long one story is shown before the next one starts. */
export const STORY_DURATION_MS = 5000;

export type FeedPages = InfiniteData<StoryGroupData> | undefined;

export const allGroups = (data: FeedPages): StoryGroupData[] => (data ? data.pages.flatMap((page) => page.items) : []);

/** 0 to 1. */
export const progressFraction = (elapsedMs: number, durationMs: number = STORY_DURATION_MS): number =>
  durationMs <= 0 ? 1 : Math.min(1, Math.max(0, elapsedMs / durationMs));

/** Opening a person's stories starts at the first one you have not watched, or at the beginning when you have watched them all. */
export function startIndex(group: Pick<StoryGroupData, 'stories'>): number {
  const index = group.stories.findIndex((story) => !story.viewed);
  return index === -1 ? 0 : index;
}

export type Step = { kind: 'story'; index: number } | { kind: 'group'; username: string; atEnd: boolean } | { kind: 'close' };

/**
 * Where tapping "next" (direction 1) or "previous" (-1) leads. Within a person's stories it moves by one; past the last story it
 * goes to the next person in the bar (starting wherever the viewer would normally start); past the first story it goes to the
 * previous person's last story; at either end of the bar it closes (next) or stays on the first story (previous).
 */
export function step(groups: readonly Pick<StoryGroupData, 'author' | 'stories'>[], username: string, index: number, direction: 1 | -1): Step {
  const position = groups.findIndex((g) => g.author.username === username);
  const current = position === -1 ? undefined : groups[position];
  const count = current?.stories.length ?? 0;
  const target = index + direction;
  if (current && target >= 0 && target < count) return { kind: 'story', index: target };
  const neighbour = position === -1 ? undefined : groups[position + direction];
  if (neighbour) return { kind: 'group', username: neighbour.author.username, atEnd: direction === -1 };
  return direction === 1 ? { kind: 'close' } : { kind: 'story', index: 0 };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "Just now", "5m ago", "3h ago", "Yesterday". Stories live 24 hours, so nothing longer is needed. */
export function ageLabel(iso: string, now: number = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const age = Math.max(0, now - at);
  if (age < MINUTE) return 'Just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m ago`;
  if (age < 24 * HOUR) return `${Math.floor(age / HOUR)}h ago`;
  return 'Yesterday';
}

/** For the owner: "Expires in 5h" / "Expires in 12m". Empty once expired. */
export function expiresLabel(iso: string, now: number = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at) || at <= now) return '';
  const left = at - now;
  return left >= HOUR ? `Expires in ${Math.floor(left / HOUR)}h` : `Expires in ${Math.max(1, Math.floor(left / MINUTE))}m`;
}

export function viewCountLabel(count: number | null): string {
  if (count === null) return '';
  return count === 1 ? '1 view' : `${count} views`;
}

/** The caption to send, or an error to show. Mirrors the server: trimmed, up to 200 characters, no NUL. Empty is allowed. */
export function validateCaption(raw: string): { ok: true; caption: string | null } | { ok: false; error: string } {
  const caption = raw.trim();
  if (caption.length > STORY_CAPTION_MAX_LENGTH) return { ok: false, error: `Captions can be up to ${STORY_CAPTION_MAX_LENGTH} characters.` };
  if (caption.includes('\u0000')) return { ok: false, error: 'This caption contains characters that are not allowed.' };
  return { ok: true, caption: caption === '' ? null : caption };
}

/** Marks one story as watched in the cached bar, and clears the group's "unviewed" ring when it was the last one. */
export function markStoryViewed(data: FeedPages, storyId: string): FeedPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    const items = page.items.map((group) => {
      if (!group.stories.some((s) => s.id === storyId && !s.viewed)) return group;
      changed = true;
      const stories = group.stories.map((s) => (s.id === storyId ? { ...s, viewed: true } : s));
      return { ...group, stories, hasUnviewed: stories.some((s) => !s.viewed) };
    });
    return changed ? { ...page, items } : page;
  });
  return changed ? { ...data, pages } : data;
}

/** Removes a deleted story from the cached bar; a person with no stories left disappears from it. */
export function removeStoryFromFeed(data: FeedPages, storyId: string): FeedPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    const items: StoryGroupData[] = [];
    for (const group of page.items) {
      if (!group.stories.some((s) => s.id === storyId)) {
        items.push(group);
        continue;
      }
      changed = true;
      const stories = group.stories.filter((s) => s.id !== storyId);
      if (stories.length > 0) items.push({ ...group, stories, hasUnviewed: stories.some((s) => !s.viewed) });
    }
    return { ...page, items };
  });
  return changed ? { ...data, pages } : data;
}

/** The state of the Add story form. One picture; its upload happens as soon as it is chosen. */
export type DraftState =
  | { phase: 'empty' }
  | { phase: 'working'; step: 'processing' | 'uploading'; previewUrl: string | null }
  | { phase: 'ready'; imageId: string; previewUrl: string | null }
  | { phase: 'error'; message: string };

export type DraftAction =
  | { type: 'chosen' }
  | { type: 'processed'; previewUrl: string | null }
  | { type: 'uploaded'; imageId: string }
  | { type: 'failed'; message: string }
  | { type: 'cleared' };

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'chosen':
      return { phase: 'working', step: 'processing', previewUrl: null };
    case 'processed':
      return state.phase === 'working' ? { phase: 'working', step: 'uploading', previewUrl: action.previewUrl } : state;
    case 'uploaded':
      return state.phase === 'working' ? { phase: 'ready', imageId: action.imageId, previewUrl: state.previewUrl } : state;
    case 'failed':
      return { phase: 'error', message: action.message };
    case 'cleared':
      return { phase: 'empty' };
  }
}
