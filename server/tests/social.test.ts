import { describe, expect, it } from 'vitest';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { searchTerms, USERNAME_TAKEN_MESSAGE } from '../src/services/profileService.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

async function setup() {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const social = createSocialServicesFrom(profiles, follows);

  const make = async (firstName: string, lastName: string, username: string) =>
    users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:secret', firstName, lastName });

  const ada = await make('Ada', 'Lovelace', 'ada-lovelace');
  const grace = await make('Grace', 'Hopper', 'grace-hopper');
  const alan = await make('Alan', 'Turing', 'alan-turing');
  return { users, social, ada, grace, alan };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject.');
}

describe('viewing profiles', () => {
  it('shows the owner their own profile including email, with placeholders for missing data', async () => {
    const { social, ada } = await setup();
    const view = await social.profiles.getMyProfile(ada.id);
    expect(view).toMatchObject({ username: 'ada-lovelace', firstName: 'Ada', isSelf: true, bio: null, avatarUrl: null, coverUrl: null });
    expect(view.email).toBe('ada-lovelace@example.com');
    expect(view.followersCount).toBe(0);
  });

  it("shows another user's profile without their email", async () => {
    const { social, ada, grace } = await setup();
    const view = await social.profiles.getProfile(ada.id, 'grace-hopper');
    expect(view).toMatchObject({ id: grace.id, isSelf: false, isFollowing: false });
    expect(view.email).toBeUndefined();
  });

  it('answers 404 for an unknown or deactivated user', async () => {
    const { social, ada, grace, users } = await setup();
    expect((await rejection(social.profiles.getProfile(ada.id, 'nobody'))).status).toBe(404);
    users.users.get(grace.id)!.isActive = false;
    expect((await rejection(social.profiles.getProfile(ada.id, 'grace-hopper'))).status).toBe(404);
  });

  it('never leaks credentials in any view', async () => {
    const { social, ada } = await setup();
    const serialized = JSON.stringify([await social.profiles.getMyProfile(ada.id), await social.profiles.getProfile(ada.id, 'grace-hopper')]);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('fake-hash');
  });
});

describe('editing profiles', () => {
  it('updates only the signed-in user', async () => {
    const { social, ada, grace } = await setup();
    const updated = await social.profiles.updateMyProfile(ada.id, { bio: 'Analyst', location: 'London', website: 'https://example.com', firstName: 'Augusta' });
    expect(updated).toMatchObject({ bio: 'Analyst', location: 'London', website: 'https://example.com', firstName: 'Augusta' });
    // Another user's profile is untouched: no function accepts a target id.
    expect(await social.profiles.getProfile(ada.id, 'grace-hopper')).toMatchObject({ id: grace.id, firstName: 'Grace', bio: null });
  });

  it('allows keeping your own username and changing it to a free one', async () => {
    const { social, ada } = await setup();
    expect((await social.profiles.updateMyProfile(ada.id, { username: 'ada-lovelace' })).username).toBe('ada-lovelace');
    expect((await social.profiles.updateMyProfile(ada.id, { username: 'countess' })).username).toBe('countess');
    expect((await social.profiles.getProfile(ada.id, 'countess')).id).toBe(ada.id);
  });

  it("rejects another user's username with a 409 on the username field", async () => {
    const { social, ada } = await setup();
    const error = await rejection(social.profiles.updateMyProfile(ada.id, { username: 'grace-hopper' }));
    expect(error.status).toBe(409);
    expect(error.details).toEqual([{ field: 'username', message: USERNAME_TAKEN_MESSAGE }]);
  });

  it('rejects reserved usernames the same way', async () => {
    const { social, ada } = await setup();
    expect((await rejection(social.profiles.updateMyProfile(ada.id, { username: 'admin' }))).status).toBe(409);
  });

  it('clears optional fields with null', async () => {
    const { social, ada } = await setup();
    await social.profiles.updateMyProfile(ada.id, { bio: 'Hello' });
    expect((await social.profiles.updateMyProfile(ada.id, { bio: null })).bio).toBeNull();
  });
});

describe('profile images', () => {
  it('stores an avatar, exposes a versioned URL without any file path, and serves the bytes', async () => {
    const { social, ada } = await setup();
    const view = await social.profiles.saveMyImage(ada.id, 'avatar', JPEG, 'image/jpeg');
    expect(view.avatarUrl).toMatch(new RegExp(`^/api/v1/users/${ada.id}/avatar\\?v=\\d+$`));
    expect(view.coverUrl).toBeNull();
    const stored = await social.profiles.getImage(ada.id, 'avatar');
    expect(stored?.contentType).toBe('image/jpeg');
    expect(stored?.data.length).toBe(JPEG.length);
  });

  it('changes the URL version when the image is replaced', async () => {
    const { social, ada } = await setup();
    const first = (await social.profiles.saveMyImage(ada.id, 'avatar', JPEG, 'image/jpeg')).avatarUrl;
    const second = (await social.profiles.saveMyImage(ada.id, 'avatar', PNG, 'image/png')).avatarUrl;
    expect(second).not.toBe(first);
  });

  it('accepts PNG and WebP covers', async () => {
    const { social, ada } = await setup();
    expect((await social.profiles.saveMyImage(ada.id, 'cover', PNG, 'image/png')).coverUrl).toBeTruthy();
    expect((await social.profiles.saveMyImage(ada.id, 'cover', WEBP, 'image/webp')).coverUrl).toBeTruthy();
  });

  it('rejects a file whose bytes are not the declared image type', async () => {
    const { social, ada } = await setup();
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    expect((await rejection(social.profiles.saveMyImage(ada.id, 'avatar', html, 'image/jpeg'))).status).toBe(415);
    expect((await rejection(social.profiles.saveMyImage(ada.id, 'avatar', PNG, 'image/jpeg'))).status).toBe(415);
    expect((await rejection(social.profiles.saveMyImage(ada.id, 'avatar', JPEG, 'image/svg+xml'))).status).toBe(415);
  });

  it('rejects empty and oversized uploads', async () => {
    const { social, ada } = await setup();
    expect((await rejection(social.profiles.saveMyImage(ada.id, 'avatar', new Uint8Array(0), 'image/jpeg'))).status).toBe(422);
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(JPEG);
    expect((await rejection(social.profiles.saveMyImage(ada.id, 'avatar', big, 'image/jpeg'))).status).toBe(413);
  });

  it('removes an image', async () => {
    const { social, ada } = await setup();
    await social.profiles.saveMyImage(ada.id, 'avatar', JPEG, 'image/jpeg');
    const view = await social.profiles.removeMyImage(ada.id, 'avatar');
    expect(view.avatarUrl).toBeNull();
    expect(await social.profiles.getImage(ada.id, 'avatar')).toBeNull();
  });
});

describe('follow and unfollow', () => {
  it('follows, updates both counts and the viewer flags', async () => {
    const { social, ada, grace } = await setup();
    const view = await social.follows.follow(ada.id, 'grace-hopper');
    expect(view).toMatchObject({ isFollowing: true, followersCount: 1, followingCount: 0 });
    expect((await social.profiles.getMyProfile(ada.id)).followingCount).toBe(1);
    expect((await social.profiles.getProfile(grace.id, 'ada-lovelace')).followsViewer).toBe(true);
  });

  it('handles duplicate follow requests safely', async () => {
    const { social, ada } = await setup();
    await social.follows.follow(ada.id, 'grace-hopper');
    const again = await social.follows.follow(ada.id, 'grace-hopper');
    expect(again.followersCount).toBe(1);
    expect(again.isFollowing).toBe(true);
  });

  it('rejects following yourself', async () => {
    const { social, ada } = await setup();
    const error = await rejection(social.follows.follow(ada.id, 'ada-lovelace'));
    expect(error.status).toBe(400);
    expect((await social.profiles.getMyProfile(ada.id)).followingCount).toBe(0);
  });

  it('returns 404 when the target does not exist', async () => {
    const { social, ada } = await setup();
    expect((await rejection(social.follows.follow(ada.id, 'nobody'))).status).toBe(404);
  });

  it('unfollows, and unfollowing twice (or someone you never followed) is harmless', async () => {
    const { social, ada } = await setup();
    await social.follows.follow(ada.id, 'grace-hopper');
    expect((await social.follows.unfollow(ada.id, 'grace-hopper')).followersCount).toBe(0);
    expect((await social.follows.unfollow(ada.id, 'grace-hopper')).isFollowing).toBe(false);
    expect((await social.follows.unfollow(ada.id, 'alan-turing')).followersCount).toBe(0);
  });

  it("one user's follow never creates a relationship for someone else", async () => {
    const { social, ada, grace, alan } = await setup();
    await social.follows.follow(ada.id, 'alan-turing');
    expect((await social.profiles.getProfile(grace.id, 'alan-turing')).isFollowing).toBe(false);
    expect((await social.profiles.getProfile(alan.id, 'ada-lovelace')).followsViewer).toBe(true);
    expect((await social.profiles.getProfile(grace.id, 'ada-lovelace')).followingCount).toBe(1);
  });

  it('does not count deactivated accounts', async () => {
    const { social, ada, grace, users } = await setup();
    await social.follows.follow(ada.id, 'grace-hopper');
    users.users.get(ada.id)!.isActive = false;
    expect((await social.profiles.getMyProfile(grace.id)).followersCount).toBe(0);
  });
});

describe('followers and following lists', () => {
  it('lists the right people, newest first, with the viewer follow state', async () => {
    const { social, ada, grace, alan } = await setup();
    await social.follows.follow(grace.id, 'ada-lovelace');
    await social.follows.follow(alan.id, 'ada-lovelace');
    await social.follows.follow(ada.id, 'alan-turing');

    const followers = await social.follows.followers(ada.id, 'ada-lovelace', { page: 1, pageSize: 20 });
    expect(followers.items.map((card) => card.username)).toEqual(['alan-turing', 'grace-hopper']);
    expect(followers.total).toBe(2);
    expect(followers.items[0]).toMatchObject({ isFollowing: true, isSelf: false });
    expect(followers.items[1]).toMatchObject({ isFollowing: false });

    const following = await social.follows.following(ada.id, 'ada-lovelace', { page: 1, pageSize: 20 });
    expect(following.items.map((card) => card.username)).toEqual(['alan-turing']);
  });

  it('paginates', async () => {
    const { social, ada, grace, alan } = await setup();
    await social.follows.follow(grace.id, 'ada-lovelace');
    await social.follows.follow(alan.id, 'ada-lovelace');
    const first = await social.follows.followers(ada.id, 'ada-lovelace', { page: 1, pageSize: 1 });
    expect(first).toMatchObject({ total: 2, hasMore: true, page: 1, pageSize: 1 });
    const second = await social.follows.followers(ada.id, 'ada-lovelace', { page: 2, pageSize: 1 });
    expect(second.hasMore).toBe(false);
    expect(second.items).toHaveLength(1);
    expect(second.items[0]?.username).not.toBe(first.items[0]?.username);
  });

  it('shows an empty list for a user with no followers, and 404 for an unknown user', async () => {
    const { social, ada } = await setup();
    expect((await social.follows.followers(ada.id, 'ada-lovelace', { page: 1, pageSize: 20 })).items).toHaveLength(0);
    expect((await rejection(social.follows.followers(ada.id, 'nobody', { page: 1, pageSize: 20 }))).status).toBe(404);
  });

  it('list cards carry no email or credentials', async () => {
    const { social, ada, grace } = await setup();
    await social.follows.follow(grace.id, 'ada-lovelace');
    const serialized = JSON.stringify(await social.follows.followers(ada.id, 'ada-lovelace', { page: 1, pageSize: 20 }));
    expect(serialized).not.toContain('email');
    expect(serialized).not.toContain('passwordHash');
  });
});

describe('search', () => {
  it('matches by first name, last name, username and a multi-word full name', async () => {
    const { social, ada } = await setup();
    const names = async (q: string) => (await social.profiles.search(ada.id, q, { page: 1, pageSize: 20 })).items.map((card) => card.username);
    expect(await names('grace')).toEqual(['grace-hopper']);
    expect(await names('TURING')).toEqual(['alan-turing']);
    expect(await names('ada-love')).toEqual(['ada-lovelace']);
    expect(await names('alan tur')).toEqual(['alan-turing']);
    expect(await names('zzzz')).toEqual([]);
  });

  it('flags self and follow state on results', async () => {
    const { social, ada } = await setup();
    await social.follows.follow(ada.id, 'grace-hopper');
    const page = await social.profiles.search(ada.id, 'a', { page: 1, pageSize: 20 });
    const byName = Object.fromEntries(page.items.map((card) => [card.username, card]));
    expect(byName['ada-lovelace']).toMatchObject({ isSelf: true });
    expect(byName['grace-hopper']).toMatchObject({ isFollowing: true });
  });

  it('paginates and excludes deactivated users', async () => {
    const { social, ada, grace, users } = await setup();
    const first = await social.profiles.search(ada.id, 'a', { page: 1, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.hasMore).toBe(true);
    users.users.get(grace.id)!.isActive = false;
    const all = await social.profiles.search(ada.id, 'a', { page: 1, pageSize: 20 });
    expect(all.items.map((card) => card.username)).not.toContain('grace-hopper');
  });

  it('treats SQL wildcards literally: a bare wildcard matches nothing', async () => {
    const { social, ada } = await setup();
    expect((await social.profiles.search(ada.id, '%%', { page: 1, pageSize: 20 })).items).toHaveLength(0);
    expect(searchTerms('a%b _c[d]')).toEqual(['a', 'b', 'c', 'd']);
    expect(searchTerms('x\\y')).toEqual(['x', 'y']);
    expect(searchTerms('one two three four five six')).toHaveLength(4);
  });
});
