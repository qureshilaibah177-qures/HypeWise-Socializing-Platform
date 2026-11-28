/**
 * Pure helpers that keep cached post and comment lists in step with what the user just did, so the UI changes
 * immediately and a deleted post can never linger in already-loaded data. They know nothing about React Query:
 * they take and return the plain shape of an infinite query ({ pages, pageParams }).
 */
import type { CursorPage } from '@/types/content';

export interface InfiniteData<T> {
  pages: CursorPage<T>[];
  pageParams: unknown[];
}

type Cached<T> = InfiniteData<T> | undefined;

/** Applies `fn` to the item with this id. Returning null removes it. Untouched lists keep their identity. */
export function mapItem<T extends { id: string }>(data: Cached<T>, id: string, fn: (item: T) => T | null): Cached<T> {
  if (!data) return data;
  let changed = false;
  let removed = 0;
  const pages = data.pages.map((page) => {
    if (!page.items.some((item) => item.id === id)) return page;
    changed = true;
    const items: T[] = [];
    for (const item of page.items) {
      if (item.id !== id) {
        items.push(item);
        continue;
      }
      const next = fn(item);
      if (next === null) removed += 1;
      else items.push(next);
    }
    return { ...page, items };
  });
  if (!changed) return data;
  return { ...data, pages: removed > 0 ? adjustTotal(pages, -removed) : pages };
}

export const replaceItem = <T extends { id: string }>(data: Cached<T>, item: T): Cached<T> => mapItem(data, item.id, () => item);
export const patchItem = <T extends { id: string }>(data: Cached<T>, id: string, patch: Partial<T>): Cached<T> =>
  mapItem(data, id, (item) => ({ ...item, ...patch }));
export const removeItem = <T extends { id: string }>(data: Cached<T>, id: string): Cached<T> => mapItem(data, id, () => null);

/** Keeps `total` (present on profile post lists) honest after an add or remove. */
function adjustTotal<T>(pages: CursorPage<T>[], delta: number): CursorPage<T>[] {
  return pages.map((page) => (page.total === undefined ? page : { ...page, total: Math.max(0, page.total + delta) }));
}

/** New posts go to the top of the newest-first list. Already-present ids are left alone (no duplicates). */
export function prependItem<T extends { id: string }>(data: Cached<T>, item: T): Cached<T> {
  if (!data || data.pages.length === 0) return data;
  if (data.pages.some((page) => page.items.some((existing) => existing.id === item.id))) return data;
  const [first, ...rest] = data.pages;
  if (!first) return data;
  const pages = adjustTotal([{ ...first, items: [item, ...first.items] }, ...rest], 1);
  return { ...data, pages };
}

/**
 * New comments go to the end of an oldest-first list, but only when the last loaded page really is the end:
 * otherwise the comment would sit before older, not-yet-loaded ones. @returns the data unchanged in that case.
 */
export function appendItem<T extends { id: string }>(data: Cached<T>, item: T): Cached<T> {
  if (!data || data.pages.length === 0) return data;
  if (data.pages.some((page) => page.items.some((existing) => existing.id === item.id))) return data;
  const last = data.pages[data.pages.length - 1];
  if (!last || last.nextCursor !== null) return data;
  return { ...data, pages: [...data.pages.slice(0, -1), { ...last, items: [...last.items, item] }] };
}

export function allItems<T>(data: Cached<T>): T[] {
  return data ? data.pages.flatMap((page) => page.items) : [];
}

/** The optimistic effect of liking or unliking, applied to a post's counters. */
export function withLike<T extends { likeCount: number; likedByViewer: boolean }>(post: T, liked: boolean): T {
  if (post.likedByViewer === liked) return post;
  return { ...post, likedByViewer: liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) };
}
