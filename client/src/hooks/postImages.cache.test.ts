import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { makePost, pagesOf } from '@/test/factories';
import type { PostData } from '@/types/content';
import { allItems, type InfiniteData } from '@/utils/postCache';
import { addCreatedPost, postKeys, refreshPostLists, syncPost } from './usePosts';

const img = (id: string, v = 1) => ({ id, url: `/api/v1/post-images/${id}?e=${v}&s=sig${v}` });
const read = (client: QueryClient, key: readonly unknown[]) => allItems(client.getQueryData<InfiniteData<PostData>>(key));

describe('posts with images in the cache', () => {
  it('a new post with images appears at the top of the feed and of its author\'s profile, images included', () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.feed(), pagesOf({ items: [makePost({ id: 'old' })] }));
    client.setQueryData(postKeys.user('ada-lovelace'), pagesOf({ items: [makePost({ id: 'old' })], total: 1 }));
    addCreatedPost(client, makePost({ id: 'new', content: '', images: [img('a'), img('b')] }));
    for (const key of [postKeys.feed(), postKeys.user('ada-lovelace')]) {
      const posts = read(client, key);
      expect(posts.map((p) => p.id)).toEqual(['new', 'old']);
      expect(posts[0]!.images.map((i) => i.id)).toEqual(['a', 'b']);
    }
  });

  it('an edited post replaces its images everywhere (added, removed and fresh links)', () => {
    const client = new QueryClient();
    const original = makePost({ id: 'p', images: [img('a'), img('b')] });
    client.setQueryData(postKeys.feed(), pagesOf({ items: [original] }));
    client.setQueryData(postKeys.user('ada-lovelace'), pagesOf({ items: [original], total: 1 }));
    syncPost(client, makePost({ id: 'p', isEdited: true, images: [img('c'), img('a', 2)] }));
    for (const key of [postKeys.feed(), postKeys.user('ada-lovelace')]) {
      expect(read(client, key)[0]!.images).toEqual([img('c'), img('a', 2)]);
    }
  });

  it('a like response (which carries fresh image links) keeps the images', () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.feed(), pagesOf({ items: [makePost({ id: 'p', images: [img('a', 1)] })] }));
    syncPost(client, makePost({ id: 'p', likeCount: 1, likedByViewer: true, images: [img('a', 2)] }));
    expect(read(client, postKeys.feed())[0]).toMatchObject({ likeCount: 1, images: [img('a', 2)] });
  });
});

describe('refreshPostLists (expired image links)', () => {
  it('marks every loaded post list stale so it is fetched again', async () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.feed(), pagesOf({ items: [makePost()] }));
    client.setQueryData(postKeys.user('ada-lovelace'), pagesOf({ items: [makePost()] }));
    client.setQueryData(postKeys.comments('p1'), pagesOf({ items: [] }));
    await refreshPostLists(client);
    expect(client.getQueryState(postKeys.feed())?.isInvalidated).toBe(true);
    expect(client.getQueryState(postKeys.user('ada-lovelace'))?.isInvalidated).toBe(true);
    // Comments carry no images; they are left alone.
    expect(client.getQueryState(postKeys.comments('p1'))?.isInvalidated).toBe(false);
  });

  it('also marks every loaded post page (/posts/:id) stale, since its images expire too', async () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.detail('p1'), makePost({ id: 'p1' }));
    client.setQueryData(postKeys.detail('p2'), makePost({ id: 'p2' }));
    client.setQueryData(postKeys.comments('p1'), pagesOf({ items: [] }));
    await refreshPostLists(client);
    expect(client.getQueryState(postKeys.detail('p1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(postKeys.detail('p2'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(postKeys.comments('p1'))?.isInvalidated).toBe(false);
  });

  it('shares one refresh between many calls (a page of images failing together)', async () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.feed(), pagesOf({ items: [makePost()] }));
    client.setQueryData(postKeys.detail('p1'), makePost());
    const original = client.invalidateQueries.bind(client);
    const invalidated: unknown[] = [];
    client.invalidateQueries = ((...args: Parameters<QueryClient['invalidateQueries']>) => {
      invalidated.push(args[0]?.queryKey);
      return original(...args);
    }) as QueryClient['invalidateQueries'];
    await Promise.all([refreshPostLists(client), refreshPostLists(client), refreshPostLists(client)]);
    await refreshPostLists(client);
    // One logical refresh covers both query groups (the lists and the post pages), once each, however many calls were made.
    expect(invalidated).toHaveLength(2);
    expect(invalidated).toContainEqual(postKeys.lists);
    expect(invalidated).toContainEqual(postKeys.details);
  });

  it('keeps separate state per QueryClient', async () => {
    const a = new QueryClient();
    const b = new QueryClient();
    for (const client of [a, b]) client.setQueryData(postKeys.feed(), pagesOf({ items: [makePost()] }));
    await refreshPostLists(a);
    await refreshPostLists(b);
    expect(b.getQueryState(postKeys.feed())?.isInvalidated).toBe(true);
  });
});
