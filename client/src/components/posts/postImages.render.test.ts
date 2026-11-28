import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makePost } from '@/test/factories';
import type { PostImageData } from '@/types/content';
import type { AttachmentItem, AttachmentSnapshot } from '@/utils/imageAttachments';
import { ImageAttachments, attachmentSrc, type AttachmentsBinding } from './ImageAttachments';
import { PostCardView, type PostCardViewProps } from './PostCardView';
import { PostImages } from './PostImages';

const html = (element: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, element));
const noop = () => undefined;
const NOW = Date.parse('2026-11-01T10:30:00.000Z');

const image = (id: string): PostImageData => ({ id, url: `/api/v1/post-images/${id}?e=1893456000000&s=abc` });
const images = (n: number) => Array.from({ length: n }, (_, i) => image(`img-${i + 1}`));
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
/** Whether the button labelled `label` carries the disabled attribute (the class list also mentions "disabled:" variants, so match the attribute). */
const isDisabled = (out: string, label: string) => new RegExp(`<button[^>]*\\sdisabled=""[^>]*>(?:(?!</button>)[\\s\\S])*${label}`).test(out);

describe('PostImages', () => {
  it('renders nothing for a text-only post', () => {
    expect(html(createElement(PostImages, { images: [], author: 'Ada Lovelace' }))).toBe('');
  });

  it('renders one <img> per picture (1 to 4) in order, lazily loaded', () => {
    for (const n of [1, 2, 3, 4]) {
      const out = html(createElement(PostImages, { images: images(n), author: 'Ada Lovelace' }));
      expect(count(out, '<img')).toBe(n);
      expect(out).toContain('loading="lazy"');
      expect(out).toContain(n === 1 ? 'aria-label="1 photo"' : `aria-label="${n} photos"`);
      expect(out.indexOf('img-1') <= out.indexOf(`img-${n}`)).toBe(true);
    }
  });

  it('loads pictures from the API origin, keeping the signed query', () => {
    const out = html(createElement(PostImages, { images: [image('a')], author: 'Ada Lovelace' }));
    expect(out).toContain('src="http://localhost:5000/api/v1/post-images/a?e=1893456000000&amp;s=abc"');
  });

  it('describes each picture for screen readers', () => {
    const out = html(createElement(PostImages, { images: images(2), author: 'Ada Lovelace' }));
    expect(out).toContain('alt="Photo 1 of 2 in Ada Lovelace&#x27;s post"');
    expect(out).toContain('alt="Photo 2 of 2 in Ada Lovelace&#x27;s post"');
  });

  it('uses a different layout for each count', () => {
    const grid = (n: number) => html(createElement(PostImages, { images: images(n), author: 'A' }));
    expect(grid(1)).toContain('grid-cols-1');
    expect(grid(2)).toContain('aspect-square');
    expect(grid(3)).toContain('row-span-2');
    expect(grid(4)).toContain('aspect-[4/3]');
    expect(grid(4)).not.toContain('row-span-2');
  });

  it('shows at most four pictures', () => {
    expect(count(html(createElement(PostImages, { images: images(6), author: 'A' })), '<img')).toBe(4);
  });

  it('refuses a picture address that is not a plain server path (nothing is loaded from elsewhere)', () => {
    const out = html(createElement(PostImages, { images: [{ id: 'x', url: 'https://evil.example/pic.jpg' }, { id: 'y', url: '//evil.example/pic.jpg' }], author: 'A' }));
    expect(out).not.toContain('<img');
    expect(out).not.toContain('evil.example');
    expect(count(out, 'Image unavailable') >= 2).toBe(true);
  });
});

function snapshot(items: Partial<AttachmentItem>[], extra: Partial<AttachmentSnapshot> = {}): AttachmentSnapshot {
  const full: AttachmentItem[] = items.map((item, index) => ({
    key: `k${index}`,
    source: 'new',
    status: 'ready',
    name: `p${index}.jpg`,
    previewUrl: `blob:p${index}`,
    imageId: `id${index}`,
    error: null,
    ...item,
  }));
  return {
    items: full,
    notice: null,
    busy: full.some((i) => i.status === 'processing' || i.status === 'uploading'),
    hasFailed: full.some((i) => i.status === 'error'),
    readyIds: full.filter((i) => i.status === 'ready' && i.imageId).map((i) => i.imageId as string),
    remaining: Math.max(0, 4 - full.length),
    canAdd: full.length < 4,
    ...extra,
  };
}

const attachments = (props: Partial<Parameters<typeof ImageAttachments>[0]> & { snapshot: AttachmentSnapshot }) =>
  html(createElement(ImageAttachments, { onAdd: noop, onRemove: noop, onRetry: noop, ...props }));

describe('ImageAttachments', () => {
  it('offers to add photos, accepting only JPEG, PNG and WebP, several at a time', () => {
    const out = attachments({ snapshot: snapshot([]) });
    expect(out).toContain('type="file"');
    expect(out).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(out).toContain('multiple');
    expect(out).toContain('Add photos');
    expect(out).toContain('0 / 4 photos');
    expect(out).not.toContain('<ul');
  });

  it('previews chosen photos with a remove button each', () => {
    const out = attachments({ snapshot: snapshot([{}, {}]) });
    expect(count(out, '<img')).toBe(2);
    expect(out).toContain('src="blob:p0"');
    expect(out).toContain('aria-label="Remove photo 1"');
    expect(out).toContain('aria-label="Remove photo 2"');
    expect(out).toContain('2 / 4 photos');
  });

  it('shows progress while a photo is prepared or uploaded', () => {
    const out = attachments({ snapshot: snapshot([{ status: 'processing' }, { status: 'uploading' }]) });
    expect(out).toContain('Preparing');
    expect(out).toContain('Uploading');
  });

  it('shows the reason a photo failed, with a retry button, and still lets it be removed', () => {
    const out = attachments({ snapshot: snapshot([{ status: 'error', error: 'That image is larger than 2 MB. Try a smaller one.', imageId: null }]) });
    expect(out).toContain('role="alert"');
    expect(out).toContain('That image is larger than 2 MB. Try a smaller one.');
    expect(out).toContain('Try again');
    expect(out).toContain('aria-label="Remove photo 1"');
  });

  it('disables adding at the limit of four', () => {
    const full = attachments({ snapshot: snapshot([{}, {}, {}, {}]) });
    expect(isDisabled(full, 'Add photos')).toBe(true);
    expect(full).toContain('4 / 4 photos');
    expect(isDisabled(attachments({ snapshot: snapshot([{}]) }), 'Add photos')).toBe(false);
  });

  it('shows why files were skipped', () => {
    const out = attachments({ snapshot: snapshot([], { notice: 'a.gif: Choose a JPEG, PNG or WebP image.' }) });
    expect(out).toContain('a.gif: Choose a JPEG, PNG or WebP image.');
    expect(out).toContain('role="alert"');
  });

  it('disables every control while the post is being saved', () => {
    const out = attachments({ snapshot: snapshot([{}]), disabled: true });
    expect(isDisabled(out, 'Add photos')).toBe(true);
    expect(/aria-label="Remove photo 1"[^>]*disabled=""|disabled=""[^>]*aria-label="Remove photo 1"/.test(out)).toBe(true);
  });

  it('shows a photo already on the post through its signed server link', () => {
    const item: AttachmentItem = { key: 'e', source: 'existing', status: 'ready', name: 'Photo', previewUrl: image('a').url, imageId: 'a', error: null };
    expect(attachmentSrc(item)).toBe('http://localhost:5000/api/v1/post-images/a?e=1893456000000&s=abc');
    expect(attachmentSrc({ ...item, previewUrl: 'https://evil.example/x.jpg' })).toBeNull();
    expect(attachmentSrc({ ...item, source: 'new', previewUrl: 'blob:local' })).toBe('blob:local');
  });
});

function card(overrides: Partial<PostCardViewProps> = {}) {
  return html(
    createElement(PostCardView, {
      post: makePost(),
      now: NOW,
      onToggleLike: noop,
      onSave: async () => undefined,
      onDelete: async () => undefined,
      commentsOpen: false,
      onToggleComments: noop,
      ...overrides,
    }),
  );
}

function binding(snap: AttachmentSnapshot): AttachmentsBinding {
  return { snapshot: snap, add: noop, remove: noop, retry: noop, reset: noop, cancel: noop };
}

describe('PostCardView with pictures', () => {
  it('shows the pictures under the text', () => {
    const out = card({ post: makePost({ images: images(2) }) });
    expect(out.indexOf('Hello campus') < out.indexOf('<img')).toBe(true);
    expect(count(out, '<img')).toBe(2);
    expect(out).toContain('aria-label="2 photos"');
  });

  it('a text-only post looks exactly as before: no picture group', () => {
    const out = card();
    expect(out).not.toContain('<img');
    expect(out).not.toContain('role="group"');
  });

  it('a photo-only post shows no empty text paragraph', () => {
    const out = card({ post: makePost({ content: '', images: images(1) }) });
    expect(out).not.toContain('<p class="mt-4 whitespace-pre-wrap');
    expect(count(out, '<img')).toBe(1);
  });

  it('does not show the post\'s pictures while editing; the editor shows them instead', () => {
    const post = makePost({ isMine: true, images: images(2) });
    const snap = snapshot([
      { source: 'existing', previewUrl: post.images[0]!.url, imageId: 'img-1' },
      { source: 'existing', previewUrl: post.images[1]!.url, imageId: 'img-2' },
    ]);
    const out = card({ post, initialEditing: true, attachments: binding(snap) });
    expect(out).toContain('aria-label="Remove photo 1"');
    expect(out).toContain('aria-label="Remove photo 2"');
    expect(out).not.toContain('aria-label="2 photos"');
    expect(out).toContain('2 / 4 photos');
  });

  it('keeps Save disabled until the text or the pictures change', () => {
    const post = makePost({ isMine: true, images: images(1) });
    const same = snapshot([{ source: 'existing', previewUrl: post.images[0]!.url, imageId: 'img-1' }]);
    const saveDisabled = (out: string) => isDisabled(out, 'Save');
    expect(saveDisabled(card({ post, initialEditing: true, attachments: binding(same) }))).toBe(true);
    const removed = snapshot([]);
    expect(saveDisabled(card({ post, initialEditing: true, attachments: binding(removed) }))).toBe(false);
    const added = snapshot([{ source: 'existing', previewUrl: post.images[0]!.url, imageId: 'img-1' }, { imageId: 'new-1' }]);
    expect(saveDisabled(card({ post, initialEditing: true, attachments: binding(added) }))).toBe(false);
  });

  it('disables Save while a new photo is uploading or has failed', () => {
    const post = makePost({ isMine: true, images: images(1) });
    const saveDisabled = (out: string) => isDisabled(out, 'Save');
    const base = { source: 'existing' as const, previewUrl: post.images[0]!.url, imageId: 'img-1' };
    expect(saveDisabled(card({ post, initialEditing: true, attachments: binding(snapshot([base, { status: 'uploading', imageId: null }])) }))).toBe(true);
    expect(saveDisabled(card({ post, initialEditing: true, attachments: binding(snapshot([base, { status: 'error', imageId: null, error: 'x' }])) }))).toBe(true);
  });

  it('allows saving a post with no text when it has a picture, but not an empty post', () => {
    const saveDisabled = (out: string) => isDisabled(out, 'Save');
    const withPicture = makePost({ isMine: true, content: 'caption', images: images(1) });
    const picture = snapshot([{ source: 'existing', previewUrl: withPicture.images[0]!.url, imageId: 'img-1' }]);
    // Text cleared, picture kept: the draft is valid and differs from the saved text.
    const cleared = card({ post: { ...withPicture, content: '' }, initialEditing: true, attachments: binding(picture) });
    expect(cleared).not.toContain('Post cannot be empty');
    // Text-only post with its text emptied: still invalid.
    const textOnly = makePost({ isMine: true, content: '' });
    expect(saveDisabled(card({ post: textOnly, initialEditing: true }))).toBe(true);
    expect(card({ post: textOnly, initialEditing: true })).toContain('Add some text or a photo');
  });

  it('still lets only the author edit or delete, with pictures present', () => {
    const out = card({ post: makePost({ isMine: false, images: images(1) }) });
    expect(out).not.toContain('aria-label="Edit post"');
    expect(out).not.toContain('aria-label="Delete post"');
  });
});
