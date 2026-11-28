import { describe, expect, it } from 'vitest';
import { makeComment, makePost, pagesOf } from '@/test/factories';
import { allItems, appendItem, patchItem, prependItem, removeItem, replaceItem, withLike } from './postCache';

describe('replaceItem and patchItem (edits, likes, counts)', () => {
  it('replaces one post wherever it is loaded, leaving the others', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' }), makePost({ id: 'b' })], nextCursor: 'x' }, { items: [makePost({ id: 'c' })] });
    const next = replaceItem(data, makePost({ id: 'c', content: 'edited', isEdited: true }));
    expect(allItems(next).map((p) => p.content)).toEqual(['Hello campus', 'Hello campus', 'edited']);
    expect(allItems(next)[2]?.isEdited).toBe(true);
  });
  it('patches only the named fields', () => {
    const data = pagesOf({ items: [makePost({ id: 'a', likeCount: 1 })] });
    const next = patchItem(data, 'a', { commentCount: 4 });
    expect(allItems(next)[0]).toMatchObject({ likeCount: 1, commentCount: 4 });
  });
  it('returns the same object when nothing matches, so React does not re-render', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' })] });
    expect(replaceItem(data, makePost({ id: 'zzz' }))).toBe(data);
    expect(patchItem(data, 'zzz', { likeCount: 9 })).toBe(data);
  });
  it('does not mutate its input', () => {
    const data = pagesOf({ items: [makePost({ id: 'a', likeCount: 1 })] });
    patchItem(data, 'a', { likeCount: 2 });
    expect(allItems(data)[0]?.likeCount).toBe(1);
  });
  it('passes undefined (a list that is not loaded) straight through', () => {
    expect(replaceItem(undefined, makePost())).toBeUndefined();
    expect(removeItem(undefined, 'a')).toBeUndefined();
  });
});

describe('removeItem (deleted posts must not linger)', () => {
  it('removes the post from whichever loaded page holds it', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' }), makePost({ id: 'b' })], nextCursor: 'x' }, { items: [makePost({ id: 'c' })] });
    expect(allItems(removeItem(data, 'c')).map((p) => p.id)).toEqual(['a', 'b']);
    expect(allItems(removeItem(data, 'a')).map((p) => p.id)).toEqual(['b', 'c']);
  });
  it('keeps the paging cursor so "Show more" still works', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' })], nextCursor: 'x' });
    expect(removeItem(data, 'a')?.pages[0]?.nextCursor).toBe('x');
  });
  it('lowers a profile list\'s total by one and never below zero', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' })], total: 1 });
    const once = removeItem(data, 'a');
    expect(once?.pages[0]?.total).toBe(0);
    expect(removeItem(once, 'a')?.pages[0]?.total).toBe(0);
  });
  it('leaves lists without a total alone', () => {
    const next = removeItem(pagesOf({ items: [makePost({ id: 'a' })] }), 'a');
    expect(next?.pages[0]).toEqual({ items: [], nextCursor: null });
  });
});

describe('prependItem (a new post appears at the top)', () => {
  it('adds to the first page and raises the total', () => {
    const data = pagesOf({ items: [makePost({ id: 'old' })], total: 1 });
    const next = prependItem(data, makePost({ id: 'new' }));
    expect(allItems(next).map((p) => p.id)).toEqual(['new', 'old']);
    expect(next?.pages[0]?.total).toBe(2);
  });
  it('does not add a post that is already there (no duplicates after a refetch)', () => {
    const data = pagesOf({ items: [makePost({ id: 'a' })], total: 1 });
    expect(prependItem(data, makePost({ id: 'a' }))).toBe(data);
  });
  it('does nothing for a list that is not loaded', () => {
    expect(prependItem(undefined, makePost())).toBeUndefined();
  });
});

describe('appendItem (comments, oldest first)', () => {
  it('adds to the end when the last loaded page is the end of the thread', () => {
    const data = pagesOf({ items: [makeComment({ id: 'c1' })] });
    expect(allItems(appendItem(data, makeComment({ id: 'c2' }))).map((c) => c.id)).toEqual(['c1', 'c2']);
  });
  it('does not add out of order while older comments are still unloaded', () => {
    const data = pagesOf({ items: [makeComment({ id: 'c1' })], nextCursor: 'more' });
    expect(appendItem(data, makeComment({ id: 'c2' }))).toBe(data);
  });
  it('ignores a comment that is already present', () => {
    const data = pagesOf({ items: [makeComment({ id: 'c1' })] });
    expect(appendItem(data, makeComment({ id: 'c1' }))).toBe(data);
  });
});

describe('withLike (optimistic like and unlike)', () => {
  it('likes: sets the flag and adds one', () => {
    expect(withLike(makePost({ likeCount: 2 }), true)).toMatchObject({ likedByViewer: true, likeCount: 3 });
  });
  it('unlikes: clears the flag and removes one', () => {
    expect(withLike(makePost({ likeCount: 2, likedByViewer: true }), false)).toMatchObject({ likedByViewer: false, likeCount: 1 });
  });
  it('is idempotent and never goes negative', () => {
    const liked = makePost({ likeCount: 1, likedByViewer: true });
    expect(withLike(liked, true)).toBe(liked);
    expect(withLike(makePost({ likeCount: 0, likedByViewer: true }), false).likeCount).toBe(0);
  });
  it('applying the inverse restores the original (rollback)', () => {
    const post = makePost({ likeCount: 5 });
    expect(withLike(withLike(post, true), false)).toEqual(post);
  });
});
