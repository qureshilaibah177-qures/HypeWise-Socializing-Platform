import { describe, expect, it } from 'vitest';
import { MAX_PENDING_IMAGES, MAX_POST_IMAGES, PENDING_IMAGE_TTL_MS, POST_IMAGE_MAX_BYTES } from '../src/config/postImages.js';
import { createContentServicesFrom } from '../src/services/createContentServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { PostImageService } from '../src/services/postImageService.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryContent } from './helpers/inMemoryContent.js';
import { GIF, HTML, JPEG, PNG, SVG, WEBP } from './helpers/imageBytes.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';

async function setup() {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const store = new InMemoryContent(profiles, follows);
  const signer = new ImageUrlSigner('unit-test-secret-unit-test-secret-1234');
  const services = createContentServicesFrom(store, store.comments, profiles, store.images, signer);
  const make = (first: string, username: string) => users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:x', firstName: first, lastName: 'T' });
  const ada = await make('Ada', 'ada');
  const grace = await make('Grace', 'grace');
  const alan = await make('Alan', 'alan');
  /** Uploads one valid JPEG as `owner` and returns its id. */
  const upload = async (owner: { id: string }, bytes: Uint8Array = JPEG(), type = 'image/jpeg') => (await services.images.stage(owner.id, bytes, type)).id;
  return { users, store, signer, ...services, ada, grace, alan, upload };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject');
}

describe('uploading an image', () => {
  it('accepts JPEG, PNG and WebP and stores the type found in the bytes', async () => {
    const { images, ada } = await setup();
    expect(await images.stage(ada.id, JPEG(), 'image/jpeg')).toMatchObject({ contentType: 'image/jpeg', sizeBytes: 64 });
    expect(await images.stage(ada.id, PNG(), 'image/png')).toMatchObject({ contentType: 'image/png' });
    expect(await images.stage(ada.id, WEBP(), 'image/webp')).toMatchObject({ contentType: 'image/webp' });
  });

  it('accepts a Content-Type with parameters and different letter case', async () => {
    const { images, ada } = await setup();
    expect((await images.stage(ada.id, JPEG(), 'Image/JPEG; charset=binary')).contentType).toBe('image/jpeg');
  });

  it('rejects an empty upload (422)', async () => {
    const { images, ada } = await setup();
    expect((await rejection(images.stage(ada.id, new Uint8Array(0), 'image/jpeg'))).status).toBe(422);
  });

  it('allows exactly 2 MB and rejects one byte more (413)', async () => {
    const { images, ada } = await setup();
    await images.stage(ada.id, JPEG(POST_IMAGE_MAX_BYTES), 'image/jpeg');
    const tooBig = await rejection(images.stage(ada.id, JPEG(POST_IMAGE_MAX_BYTES + 1), 'image/jpeg'));
    expect(tooBig.status).toBe(413);
    expect(tooBig.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects GIF, SVG, HTML and random bytes even when labelled as an image (415)', async () => {
    const { images, ada } = await setup();
    for (const bytes of [GIF(), SVG(), HTML(), Uint8Array.from([1, 2, 3, 4, 5])]) {
      expect((await rejection(images.stage(ada.id, bytes, 'image/jpeg'))).status).toBe(415);
    }
  });

  it('rejects a file whose bytes do not match its declared type, and types that are not allowed (415)', async () => {
    const { images, ada } = await setup();
    expect((await rejection(images.stage(ada.id, PNG(), 'image/jpeg'))).status).toBe(415);
    expect((await rejection(images.stage(ada.id, JPEG(), 'image/gif'))).status).toBe(415);
    expect((await rejection(images.stage(ada.id, JPEG(), 'image/svg+xml'))).status).toBe(415);
    expect((await rejection(images.stage(ada.id, JPEG(), ''))).status).toBe(415);
  });

  it('keeps the upload private to its owner and unattached', async () => {
    const { store, upload, ada } = await setup();
    const id = await upload(ada);
    expect(store.imageRows.get(id)).toMatchObject({ ownerId: ada.id, postId: null });
  });

  it('limits unattached uploads per user, without affecting other users', async () => {
    const { images, ada, grace } = await setup();
    for (let i = 0; i < MAX_PENDING_IMAGES; i += 1) await images.stage(ada.id, JPEG(), 'image/jpeg');
    expect((await rejection(images.stage(ada.id, JPEG(), 'image/jpeg'))).status).toBe(429);
    await images.stage(grace.id, JPEG(), 'image/jpeg');
  });

  it('discards abandoned uploads older than 24 hours when the next upload arrives', async () => {
    const { images, store, ada, upload } = await setup();
    const stale = await upload(ada);
    const fresh = await upload(ada);
    store.imageRows.get(stale)!.createdAt = new Date(Date.now() - PENDING_IMAGE_TTL_MS - 60_000);
    await images.stage(ada.id, JPEG(), 'image/jpeg');
    expect(store.imageRows.has(stale)).toBe(false);
    expect(store.imageRows.has(fresh)).toBe(true);
  });

  it('never discards an attached image during cleanup', async () => {
    const { posts, images, store, ada, upload } = await setup();
    const id = await upload(ada);
    await posts.create(ada.id, 'with picture', [id]);
    store.imageRows.get(id)!.createdAt = new Date(Date.now() - 10 * PENDING_IMAGE_TTL_MS);
    await images.stage(ada.id, JPEG(), 'image/jpeg');
    expect(store.imageRows.has(id)).toBe(true);
  });

  it('uses an injectable clock for the 24 hour rule', async () => {
    const { store, ada } = await setup();
    const later = new PostImageService(store.images, { now: () => new Date(Date.now() + 2 * PENDING_IMAGE_TTL_MS) });
    const early = new PostImageService(store.images);
    const id = (await early.stage(ada.id, JPEG(), 'image/jpeg')).id;
    await later.stage(ada.id, JPEG(), 'image/jpeg');
    expect(store.imageRows.has(id)).toBe(false);
  });
});

describe('discarding an upload', () => {
  it('lets the owner remove an unattached image', async () => {
    const { images, store, ada, upload } = await setup();
    const id = await upload(ada);
    await images.discard(ada.id, id);
    expect(store.imageRows.has(id)).toBe(false);
  });

  it('answers 404 for another user\'s upload and leaves it in place', async () => {
    const { images, store, ada, grace, upload } = await setup();
    const id = await upload(ada);
    expect((await rejection(images.discard(grace.id, id))).status).toBe(404);
    expect(store.imageRows.get(id)).toMatchObject({ ownerId: ada.id, postId: null });
  });

  it('answers 404 for an unknown image', async () => {
    const { images, ada } = await setup();
    expect((await rejection(images.discard(ada.id, '11111111-1111-4111-8111-111111111111'))).status).toBe(404);
  });

  it('refuses to discard an image that is part of a post (409), for its owner and answers 404 for others', async () => {
    const { posts, images, store, ada, grace, upload } = await setup();
    const id = await upload(ada);
    await posts.create(ada.id, 'x', [id]);
    expect((await rejection(images.discard(ada.id, id))).status).toBe(409);
    expect((await rejection(images.discard(grace.id, id))).status).toBe(404);
    expect(store.imageRows.has(id)).toBe(true);
  });
});

describe('creating a post with images', () => {
  it('attaches the images in the given order and returns signed links', async () => {
    const { posts, signer, ada, upload } = await setup();
    const [a, b, c] = [await upload(ada), await upload(ada, PNG(), 'image/png'), await upload(ada, WEBP(), 'image/webp')];
    const post = await posts.create(ada.id, 'Trip', [c, a, b]);
    expect(post.images.map((image) => image.id)).toEqual([c, a, b]);
    for (const image of post.images) expect(image.url).toMatch(new RegExp(`^/api/v1/post-images/${image.id}\\?e=\\d+&s=`));
    const [first] = post.images;
    const url = new URL(first!.url, 'http://x');
    expect(signer.verify(first!.id, url.searchParams.get('e'), url.searchParams.get('s'))).toBe(true);
  });

  it('allows a photo-only post (no text) but never a post with neither', async () => {
    const { posts, ada, upload } = await setup();
    const id = await upload(ada);
    expect(await posts.create(ada.id, '', [id])).toMatchObject({ content: '', images: [{ id }] });
    const error = await rejection(posts.create(ada.id, '', []));
    expect(error.status).toBe(422);
    expect(error.details).toEqual([{ field: 'body.content', message: 'Post cannot be empty' }]);
  });

  it('allows at most four images and no duplicates', async () => {
    const { posts, ada, upload } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < MAX_POST_IMAGES + 1; i += 1) ids.push(await upload(ada));
    expect((await rejection(posts.create(ada.id, 'x', ids))).status).toBe(422);
    expect((await posts.create(ada.id, 'x', ids.slice(0, MAX_POST_IMAGES))).images).toHaveLength(MAX_POST_IMAGES);
    const again = await upload(ada);
    expect((await rejection(posts.create(ada.id, 'x', [again, again]))).status).toBe(422);
  });

  it('refuses another user\'s upload, creates no post, and leaves the owner\'s upload untouched', async () => {
    const { posts, store, ada, grace, upload } = await setup();
    const victim = await upload(ada);
    const error = await rejection(posts.create(grace.id, 'stolen', [victim]));
    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe('body.imageIds');
    expect(store.postRows.size).toBe(0);
    expect(store.imageRows.get(victim)).toMatchObject({ ownerId: ada.id, postId: null });
  });

  it('refuses an image that is already attached to a post: one image, one post', async () => {
    const { posts, store, ada, upload } = await setup();
    const id = await upload(ada);
    const first = await posts.create(ada.id, 'first', [id]);
    expect((await rejection(posts.create(ada.id, 'second', [id]))).status).toBe(422);
    expect(store.postRows.size).toBe(1);
    expect(store.imageRows.get(id)?.postId).toBe(first.id);
  });

  it('refuses an unknown image id', async () => {
    const { posts, store, ada } = await setup();
    expect((await rejection(posts.create(ada.id, 'x', ['11111111-1111-4111-8111-111111111111']))).status).toBe(422);
    expect(store.postRows.size).toBe(0);
  });

  it('is all-or-nothing: one bad image means no post and no image is attached', async () => {
    const { posts, store, ada, grace, upload } = await setup();
    const mine = await upload(ada);
    const theirs = await upload(grace);
    await rejection(posts.create(ada.id, 'mixed', [mine, theirs]));
    expect(store.postRows.size).toBe(0);
    expect(store.imageRows.get(mine)?.postId).toBeNull();
    expect(store.imageRows.get(theirs)?.postId).toBeNull();
  });

  it('lets only one of two simultaneous posts claim the same image', async () => {
    const { posts, store, ada, upload } = await setup();
    const id = await upload(ada);
    const results = await Promise.allSettled([posts.create(ada.id, 'a', [id]), posts.create(ada.id, 'b', [id])]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(store.postRows.size).toBe(1);
  });

  it('shows images in the feed, the profile list and a single post, and keeps them after reloading', async () => {
    const { posts, ada, upload } = await setup();
    const id = await upload(ada);
    const created = await posts.create(ada.id, 'pic', [id]);
    expect((await posts.feed(ada.id, undefined, 10)).items[0]?.images.map((i) => i.id)).toEqual([id]);
    expect((await posts.byUsername(ada.id, 'ada', undefined, 10)).items[0]?.images.map((i) => i.id)).toEqual([id]);
    expect((await posts.get(ada.id, created.id)).images.map((i) => i.id)).toEqual([id]);
    expect((await posts.like(ada.id, created.id)).images.map((i) => i.id)).toEqual([id]);
  });
});

describe('editing a post\'s images', () => {
  it('leaves the images alone when the edit does not mention them', async () => {
    const { posts, ada, upload } = await setup();
    const id = await upload(ada);
    const post = await posts.create(ada.id, 'before', [id]);
    const edited = await posts.update(ada.id, post.id, 'after');
    expect(edited).toMatchObject({ content: 'after', isEdited: true });
    expect(edited.images.map((i) => i.id)).toEqual([id]);
  });

  it('removes, adds and reorders in one edit, deleting the removed image\'s data', async () => {
    const { posts, store, ada, upload } = await setup();
    const [a, b] = [await upload(ada), await upload(ada)];
    const post = await posts.create(ada.id, 'x', [a, b]);
    const added = await upload(ada, PNG(), 'image/png');
    const edited = await posts.update(ada.id, post.id, 'x', [added, b]);
    expect(edited.images.map((i) => i.id)).toEqual([added, b]);
    expect(edited.isEdited).toBe(true);
    expect(store.imageRows.has(a)).toBe(false);
  });

  it('counts an images-only change as an edit, and a repeat of the same list as no change', async () => {
    const { posts, ada, upload } = await setup();
    const [a, b] = [await upload(ada), await upload(ada)];
    const post = await posts.create(ada.id, 'x', [a, b]);
    expect((await posts.update(ada.id, post.id, 'x', [a, b])).isEdited).toBe(false);
    expect((await posts.update(ada.id, post.id, 'x', [b, a])).isEdited).toBe(true);
  });

  it('can remove every image from a post that has text, but not from a photo-only post', async () => {
    const { posts, ada, upload } = await setup();
    const withText = await posts.create(ada.id, 'caption', [await upload(ada)]);
    expect((await posts.update(ada.id, withText.id, 'caption', [])).images).toEqual([]);

    const photoOnly = await posts.create(ada.id, '', [await upload(ada)]);
    expect((await rejection(posts.update(ada.id, photoOnly.id, '', []))).status).toBe(422);
    expect((await posts.get(ada.id, photoOnly.id)).images).toHaveLength(1);
  });

  it('allows clearing the text while images stay, and refuses a post that would end up empty', async () => {
    const { posts, ada, upload } = await setup();
    const post = await posts.create(ada.id, 'caption', [await upload(ada)]);
    expect(await posts.update(ada.id, post.id, '')).toMatchObject({ content: '' });
    const textOnly = await posts.create(ada.id, 'just text');
    expect((await rejection(posts.update(ada.id, textOnly.id, ''))).status).toBe(422);
  });

  it('cannot attach another user\'s upload or an image from another post, and a failed edit changes nothing', async () => {
    const { posts, store, ada, grace, upload } = await setup();
    const mine = await upload(ada);
    const post = await posts.create(ada.id, 'mine', [mine]);
    const theirs = await upload(grace);
    const otherPost = await posts.create(grace.id, 'theirs', [await upload(grace)]);
    const otherImage = otherPost.images[0]!.id;

    expect((await rejection(posts.update(ada.id, post.id, 'changed', [mine, theirs]))).status).toBe(422);
    expect((await rejection(posts.update(ada.id, post.id, 'changed', [otherImage]))).status).toBe(422);

    expect(await posts.get(ada.id, post.id)).toMatchObject({ content: 'mine', isEdited: false });
    expect((await posts.get(ada.id, post.id)).images.map((i) => i.id)).toEqual([mine]);
    expect(store.imageRows.get(theirs)?.postId).toBeNull();
    expect(store.imageRows.get(otherImage)?.postId).toBe(otherPost.id);
  });

  it('forbids another user from editing the post or its images (403) and changes nothing', async () => {
    const { posts, grace, ada, upload } = await setup();
    const id = await upload(ada);
    const post = await posts.create(ada.id, 'x', [id]);
    expect((await rejection(posts.update(grace.id, post.id, 'x', []))).status).toBe(403);
    expect((await posts.get(ada.id, post.id)).images).toHaveLength(1);
  });

  it('enforces the four image limit on edit', async () => {
    const { posts, ada, upload } = await setup();
    const post = await posts.create(ada.id, 'x');
    const ids: string[] = [];
    for (let i = 0; i < MAX_POST_IMAGES + 1; i += 1) ids.push(await upload(ada));
    expect((await rejection(posts.update(ada.id, post.id, 'x', ids))).status).toBe(422);
    expect((await posts.update(ada.id, post.id, 'x', ids.slice(0, MAX_POST_IMAGES))).images).toHaveLength(MAX_POST_IMAGES);
  });
});

describe('deleting a post with images', () => {
  it('deletes the post\'s images and nothing else', async () => {
    const { posts, store, ada, upload } = await setup();
    const doomed = await posts.create(ada.id, 'doomed', [await upload(ada), await upload(ada)]);
    const kept = await posts.create(ada.id, 'kept', [await upload(ada)]);
    const pending = await upload(ada);

    await posts.delete(ada.id, doomed.id);

    expect([...store.imageRows.values()].filter((image) => image.postId === doomed.id)).toHaveLength(0);
    expect(store.imageRows.size).toBe(2);
    expect(store.imageRows.get(pending)?.postId).toBeNull();
    expect((await posts.get(ada.id, kept.id)).images).toHaveLength(1);
  });

  it('forbids another user from deleting the post (403) and keeps its images', async () => {
    const { posts, store, ada, grace, upload } = await setup();
    const post = await posts.create(ada.id, 'x', [await upload(ada)]);
    expect((await rejection(posts.delete(grace.id, post.id))).status).toBe(403);
    expect(store.imageRows.size).toBe(1);
  });

  it('makes the image bytes unreachable once the post is gone', async () => {
    const { posts, images, ada, upload } = await setup();
    const id = await upload(ada);
    const post = await posts.create(ada.id, 'x', [id]);
    expect(await images.read(id)).not.toBeNull();
    await posts.delete(ada.id, post.id);
    expect(await images.read(id)).toBeNull();
  });
});

describe('reading image bytes', () => {
  it('returns the stored type and bytes, and hides images of a deactivated author\'s posts', async () => {
    const { posts, images, users, ada, upload } = await setup();
    const id = await upload(ada);
    await posts.create(ada.id, 'x', [id]);
    expect(await images.read(id)).toMatchObject({ contentType: 'image/jpeg' });
    users.users.get(ada.id)!.isActive = false;
    expect(await images.read(id)).toBeNull();
  });

  it('returns null for an unknown id', async () => {
    const { images } = await setup();
    expect(await images.read('11111111-1111-4111-8111-111111111111')).toBeNull();
  });
});
