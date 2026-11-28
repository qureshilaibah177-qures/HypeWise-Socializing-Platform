import { describe, expect, it } from 'vitest';
import { MAX_ACTIVE_STORIES, STORY_TTL_MS } from '../src/config/stories.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { StoryService } from '../src/services/storyService.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { InMemoryStories } from './helpers/inMemoryStories.js';

const T0 = Date.parse('2026-11-10T10:00:00.000Z');

async function setup() {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const repo = new InMemoryStories(users, follows);
  let clock = T0;
  const warnings: object[] = [];
  const service = new StoryService(repo, profiles, new ImageUrlSigner('s'.repeat(32), { now: () => clock }), {
    now: () => new Date(clock),
    logger: { warn: (c) => void warnings.push(c) },
  });
  const make = (first: string, username: string) => users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:x', firstName: first, lastName: 'T' });
  const ada = await make('Ada', 'ada');
  const grace = await make('Grace', 'grace');
  const alan = await make('Alan', 'alan');
  const post = async (who: { id: string }, caption: string | null = null) => service.create(who.id, repo.addPendingImage(who.id), caption);
  return { users, follows, repo, service, ada, grace, alan, make, post, warnings, advance: (ms: number) => void (clock += ms), setClock: (ms: number) => void (clock = ms) };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject');
}
const feedOf = async (s: Ctx, who: { id: string }) => (await s.service.feed(who.id, undefined, 20)).items;

describe('creating a story', () => {
  it('stores a story that expires exactly 24 hours later, with a trimmed caption and a signed image link', async () => {
    const s = await setup();
    const story = await s.post(s.ada, '  Hello  ');
    expect(story.caption).toBe('Hello');
    expect(Date.parse(story.expiresAt) - Date.parse(story.createdAt)).toBe(STORY_TTL_MS);
    expect(story.imageUrl).toMatch(/^\/api\/v1\/post-images\/[0-9a-f-]{36}\?e=\d+&s=/);
    expect(story).toMatchObject({ isMine: true, viewed: true, viewCount: 0 });
  });
  it('treats an empty caption as no caption', async () => {
    const s = await setup();
    expect((await s.post(s.ada, '   ')).caption).toBeNull();
    expect((await s.post(s.ada, null)).caption).toBeNull();
  });
  it('only accepts your own unused upload, and only once', async () => {
    const s = await setup();
    const mine = s.repo.addPendingImage(s.ada.id);
    expect((await rejection(s.service.create(s.grace.id, mine, null))).status).toBe(422);
    await s.service.create(s.ada.id, mine, null);
    expect((await rejection(s.service.create(s.ada.id, mine, null))).status).toBe(422);
    expect((await rejection(s.service.create(s.ada.id, '11111111-1111-4111-8111-111111111111', null))).status).toBe(422);
  });
  it('caps the number of active stories, and an expired one frees a place', async () => {
    const s = await setup();
    for (let i = 0; i < MAX_ACTIVE_STORIES; i += 1) await s.post(s.ada);
    expect((await rejection(s.post(s.ada))).status).toBe(429);
    s.advance(STORY_TTL_MS + 1);
    await s.post(s.ada);
  });
  it('removes expired stories (and their pictures) when someone posts', async () => {
    const s = await setup();
    await s.post(s.ada);
    s.advance(STORY_TTL_MS + 1000);
    await s.post(s.grace);
    expect(s.repo.rows).toHaveLength(1);
    expect(s.repo.storyImages.size).toBe(1);
  });
  it('a failing cleanup does not stop the new story', async () => {
    const s = await setup();
    s.repo.purgeExpired = async () => {
      throw new Error('db down');
    };
    await s.post(s.ada);
    expect(s.warnings).toEqual([{ errorName: 'Error' }]);
  });
});

describe('expiry is enforced by the queries', () => {
  it('hides a story at exactly 24 hours in the feed, by user, by id, and for views and viewers', async () => {
    const s = await setup();
    await s.follows.follow(s.grace.id, s.ada.id);
    const story = await s.post(s.ada);
    s.advance(STORY_TTL_MS - 1);
    expect(await feedOf(s, s.grace)).toHaveLength(1);
    s.advance(1);
    expect(await feedOf(s, s.grace)).toEqual([]);
    expect(await feedOf(s, s.ada)).toEqual([]);
    expect((await rejection(s.service.forUser(s.grace.id, 'ada'))).status).toBe(404);
    expect((await rejection(s.service.markViewed(s.grace.id, story.id))).status).toBe(404);
    expect((await rejection(s.service.viewers(s.ada.id, story.id, undefined, 10))).status).toBe(404);
  });
  it('an old story disappears while a newer one stays', async () => {
    const s = await setup();
    await s.follows.follow(s.grace.id, s.ada.id);
    await s.post(s.ada, 'old');
    s.advance(STORY_TTL_MS / 2);
    await s.post(s.ada, 'new');
    s.advance(STORY_TTL_MS / 2 + 1);
    const [group] = await feedOf(s, s.grace);
    expect(group!.stories.map((x) => x.caption)).toEqual(['new']);
  });
});

describe('the story bar', () => {
  it('shows your own group first, then people you follow, newest first; nobody else', async () => {
    const s = await setup();
    await s.follows.follow(s.ada.id, s.grace.id);
    await s.post(s.grace);
    s.advance(1000);
    await s.post(s.alan); // ada does not follow alan
    s.advance(1000);
    await s.post(s.ada);
    const groups = await feedOf(s, s.ada);
    expect(groups.map((g) => g.author.username)).toEqual(['ada', 'grace']);
    expect(groups[0]).toMatchObject({ isMine: true, hasUnviewed: false });
    expect(groups[1]).toMatchObject({ isMine: false, hasUnviewed: true });
  });
  it('orders each person\'s stories oldest first and groups them', async () => {
    const s = await setup();
    await s.follows.follow(s.ada.id, s.grace.id);
    await s.post(s.grace, 'one');
    s.advance(1000);
    await s.post(s.grace, 'two');
    const [group] = await feedOf(s, s.ada);
    expect(group!.stories.map((x) => x.caption)).toEqual(['one', 'two']);
  });
  it('pages the people and gives every person once', async () => {
    const s = await setup();
    const names: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const user = await s.make(`U${i}`, `user-${i}`);
      await s.follows.follow(s.ada.id, user.id);
      await s.post(user);
      s.advance(1000);
    }
    let cursor: string | undefined;
    do {
      const page = await s.service.feed(s.ada.id, cursor, 2);
      names.push(...page.items.map((g) => g.author.username));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(names).toEqual(['user-4', 'user-3', 'user-2', 'user-1', 'user-0']);
  });
  it('does not show a deactivated account', async () => {
    const s = await setup();
    await s.follows.follow(s.ada.id, s.grace.id);
    await s.post(s.grace);
    s.users.users.get(s.grace.id)!.isActive = false;
    expect(await feedOf(s, s.ada)).toEqual([]);
  });
  it('rejects a bad cursor', async () => {
    const s = await setup();
    expect((await rejection(s.service.feed(s.ada.id, 'not-a-cursor!', 5))).status).toBe(422);
  });
});

describe('stories are public', () => {
  it('any signed-in user can open any active story, followed or not', async () => {
    const s = await setup();
    const story = await s.post(s.grace);
    expect((await s.service.forUser(s.alan.id, 'grace')).stories).toHaveLength(1);
    await s.service.markViewed(s.alan.id, story.id);
    expect(s.repo.views).toHaveLength(1);
  });
  it('the bar still shows only you and the people you follow', async () => {
    const s = await setup();
    await s.post(s.grace);
    expect(await feedOf(s, s.alan)).toEqual([]);
    await s.follows.follow(s.alan.id, s.grace.id);
    expect(await feedOf(s, s.alan)).toHaveLength(1);
  });
  it('an unknown person and a person with no active story look the same', async () => {
    const s = await setup();
    expect((await rejection(s.service.forUser(s.alan.id, 'nobody'))).message).toBe((await rejection(s.service.forUser(s.alan.id, 'grace'))).message);
  });
});

describe('deleting', () => {
  it('only the owner can delete; others get the same 404 as for a missing story', async () => {
    const s = await setup();
    const story = await s.post(s.ada);
    expect((await rejection(s.service.delete(s.grace.id, story.id))).status).toBe(404);
    expect(s.repo.rows).toHaveLength(1);
    await s.service.delete(s.ada.id, story.id);
    expect(s.repo.rows).toHaveLength(0);
    expect(s.repo.storyImages.size).toBe(0);
    expect((await rejection(s.service.delete(s.ada.id, story.id))).status).toBe(404);
  });
});

describe('views', () => {
  it('records each viewer once; the owner\'s own views do not count', async () => {
    const s = await setup();
    const story = await s.post(s.ada);
    await s.service.markViewed(s.grace.id, story.id);
    await s.service.markViewed(s.grace.id, story.id);
    await s.service.markViewed(s.ada.id, story.id);
    expect(s.repo.views).toHaveLength(1);
  });
  it('shows the count and the viewer list to the owner only', async () => {
    const s = await setup();
    const story = await s.post(s.ada);
    await s.service.markViewed(s.grace.id, story.id);
    s.advance(1000);
    await s.service.markViewed(s.alan.id, story.id);
    const owner = (await feedOf(s, s.ada))[0]!.stories[0]!;
    expect(owner.viewCount).toBe(2);
    const viewers = await s.service.viewers(s.ada.id, story.id, undefined, 10);
    expect(viewers.items.map((v) => v.user.username)).toEqual(['alan', 'grace']);
    // someone who CAN see the story still gets the same answer as for a missing one
    expect((await rejection(s.service.viewers(s.grace.id, story.id, undefined, 10))).status).toBe(404);
    await s.follows.follow(s.grace.id, s.ada.id);
    const asViewer = (await s.service.forUser(s.grace.id, 'ada')).stories[0]!;
    expect(asViewer.viewCount).toBeNull();
    expect(asViewer.viewed).toBe(true);
  });
  it('marks a story as viewed for the viewer only', async () => {
    const s = await setup();
    await s.follows.follow(s.grace.id, s.ada.id);
    await s.follows.follow(s.alan.id, s.ada.id);
    const story = await s.post(s.ada);
    await s.service.markViewed(s.grace.id, story.id);
    expect((await feedOf(s, s.grace))[0]).toMatchObject({ hasUnviewed: false });
    expect((await feedOf(s, s.alan))[0]).toMatchObject({ hasUnviewed: true });
  });
  it('pages the viewer list', async () => {
    const s = await setup();
    const story = await s.post(s.ada);
    for (let i = 0; i < 5; i += 1) {
      await s.service.markViewed((await s.make(`V${i}`, `viewer-${i}`)).id, story.id);
      s.advance(1000);
    }
    const names: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await s.service.viewers(s.ada.id, story.id, cursor, 2);
      names.push(...page.items.map((v) => v.user.username));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(names).toEqual(['viewer-4', 'viewer-3', 'viewer-2', 'viewer-1', 'viewer-0']);
  });
  it('a viewer that was deactivated is not listed', async () => {
    const s = await setup();
    const story = await s.post(s.ada);
    await s.service.markViewed(s.grace.id, story.id);
    s.users.users.get(s.grace.id)!.isActive = false;
    expect((await s.service.viewers(s.ada.id, story.id, undefined, 10)).items).toEqual([]);
  });
  it('never exposes private data in views', async () => {
    const s = await setup();
    await s.follows.follow(s.grace.id, s.ada.id);
    await s.post(s.ada);
    const text = JSON.stringify(await feedOf(s, s.grace));
    expect(text).not.toMatch(/email|passwordHash|imageId/i);
  });
});
