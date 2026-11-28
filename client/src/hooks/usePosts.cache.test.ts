import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { makePost, pagesOf } from '@/test/factories';
import type { PostData } from '@/types/content';
import { allItems, type InfiniteData } from '@/utils/postCache';
import { addCreatedPost, dropPost, postKeys, setCommentCount, syncPost } from './usePosts';

/** These run against a real QueryClient: they check the key prefixes that make one update reach every loaded list. */
function setup() {
  const client = new QueryClient();
  const mine = makePost({ id: 'mine', isMine: true });
  const other = makePost({ id: 'other', author: { id: 'u9', username: 'grace-hopper', firstName: 'Grace', lastName: 'Hopper', avatarUrl: null } });
  client.setQueryData(postKeys.feed(), pagesOf({ items: [mine, other] }));
  client.setQueryData(postKeys.user('ada-lovelace'), pagesOf({ items: [mine], total: 1 }));
  client.setQueryData(postKeys.user('grace-hopper'), pagesOf({ items: [other], total: 1 }));
  const ids = (key: readonly unknown[]) => allItems(client.getQueryData<InfiniteData<PostData>>(key)).map((p) => p.id);
  return { client, ids };
}

describe('post cache synchronisation', () => {
  it('syncPost updates a post in the feed and on the profile at once', () => {
    const { client } = setup();
    syncPost(client, makePost({ id: 'mine', content: 'edited', isEdited: true, likeCount: 4 }));
    for (const key of [postKeys.feed(), postKeys.user('ada-lovelace')]) {
      const post = allItems(client.getQueryData<InfiniteData<PostData>>(key)).find((p) => p.id === 'mine');
      expect(post).toMatchObject({ content: 'edited', isEdited: true, likeCount: 4 });
    }
  });

  it('dropPost removes a deleted post from every loaded list, fixes totals and forgets its comments', () => {
    const { client, ids } = setup();
    client.setQueryData(postKeys.comments('mine'), pagesOf({ items: [] }));
    dropPost(client, 'mine');
    expect(ids(postKeys.feed())).toEqual(['other']);
    expect(ids(postKeys.user('ada-lovelace'))).toEqual([]);
    expect(client.getQueryData<{ pages: { total: number }[] }>(postKeys.user('ada-lovelace'))?.pages[0]?.total).toBe(0);
    expect(ids(postKeys.user('grace-hopper'))).toEqual(['other']);
    expect(client.getQueryData(postKeys.comments('mine'))).toBeUndefined();
  });

  it('addCreatedPost puts a new post on top of the feed and of its author\'s profile only', () => {
    const { client, ids } = setup();
    addCreatedPost(client, makePost({ id: 'fresh', isMine: true }));
    expect(ids(postKeys.feed())).toEqual(['fresh', 'mine', 'other']);
    expect(ids(postKeys.user('ada-lovelace'))).toEqual(['fresh', 'mine']);
    expect(ids(postKeys.user('grace-hopper'))).toEqual(['other']);
    // Running it again (for example after a refetch already contains the post) never duplicates.
    addCreatedPost(client, makePost({ id: 'fresh', isMine: true }));
    expect(ids(postKeys.feed())).toEqual(['fresh', 'mine', 'other']);
  });

  it('setCommentCount updates the counter shown on the post everywhere', () => {
    const { client } = setup();
    setCommentCount(client, 'mine', 5);
    const feed = allItems(client.getQueryData<InfiniteData<PostData>>(postKeys.feed()));
    expect(feed.find((p) => p.id === 'mine')?.commentCount).toBe(5);
    expect(feed.find((p) => p.id === 'other')?.commentCount).toBe(0);
  });

  it('does not touch comment queries when post lists change', () => {
    const { client } = setup();
    client.setQueryData(postKeys.comments('mine'), pagesOf({ items: [] }));
    syncPost(client, makePost({ id: 'mine', likeCount: 9 }));
    expect(client.getQueryData(postKeys.comments('mine'))).toBeDefined();
  });
});
