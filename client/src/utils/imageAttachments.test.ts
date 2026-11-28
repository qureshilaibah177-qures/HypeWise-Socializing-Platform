import { describe, expect, it } from 'vitest';
import type { PostImageData } from '@/types/content';
import { AttachmentController, imagesChanged, sameIds, type AttachmentDeps } from './imageAttachments';
import { MAX_POST_IMAGES } from './postImages';

const jpeg = (name: string, size = 1000) => ({ name, type: 'image/jpeg', size }) as File;
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Pending {
  resolve: (value: { id: string }) => void;
  reject: (error: unknown) => void;
  signal: AbortSignal;
  blob: Blob;
}

/** Fake browser and server. Uploads finish when the test says so (or at once when `autoUpload` is on). */
function setup(options: { autoUpload?: boolean } = {}) {
  const autoUpload = options.autoUpload ?? true;
  const log = { processed: [] as string[], uploads: [] as Pending[], discarded: [] as string[], previews: new Set<string>(), revoked: [] as string[] };
  let nextId = 0;
  let nextPreview = 0;
  const behaviour = { processError: null as Error | null, uploadError: null as unknown, discardError: false, lateUpload: null as string | null };

  const deps: AttachmentDeps = {
    process: async (file) => {
      log.processed.push(file.name);
      if (behaviour.processError) throw behaviour.processError;
      return { size: 100, type: 'image/jpeg', name: file.name } as unknown as Blob;
    },
    upload: (blob, signal) =>
      new Promise((resolve, reject) => {
        if (behaviour.uploadError) {
          const error = behaviour.uploadError;
          behaviour.uploadError = null;
          reject(error);
          return;
        }
        if (behaviour.lateUpload) {
          const id = behaviour.lateUpload;
          setTimeout(() => resolve({ id }), 5);
          return;
        }
        const pending: Pending = { resolve, reject, signal, blob };
        log.uploads.push(pending);
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        if (autoUpload) {
          nextId += 1;
          resolve({ id: `img-${nextId}` });
        }
      }),
    discard: async (id) => {
      log.discarded.push(id);
      if (behaviour.discardError) throw new Error('server down');
    },
    createPreview: () => {
      nextPreview += 1;
      const url = `blob:preview-${nextPreview}`;
      log.previews.add(url);
      return url;
    },
    revokePreview: (url) => {
      log.revoked.push(url);
    },
    errorMessage: (error) => (error instanceof Error ? error.message : 'Upload failed'),
  };
  const controller = new AttachmentController(deps);
  return { controller, log, behaviour, snap: () => controller.getSnapshot() };
}

const existing = (...ids: string[]): PostImageData[] => ids.map((id) => ({ id, url: `/api/v1/post-images/${id}?e=1&s=x` }));

describe('choosing photos', () => {
  it('shows each photo at once, then processes and uploads it', async () => {
    const { controller, snap, log } = setup({ autoUpload: false });
    const adding = controller.add([jpeg('a.jpg')]);
    expect(snap().items).toHaveLength(1);
    expect(snap().items[0]).toMatchObject({ source: 'new', status: 'processing', name: 'a.jpg', previewUrl: 'blob:preview-1', imageId: null });
    expect(snap().busy).toBe(true);
    await settle();
    expect(snap().items[0]!.status).toBe('uploading');
    log.uploads[0]!.resolve({ id: 'srv-1' });
    await adding;
    expect(snap().items[0]).toMatchObject({ status: 'ready', imageId: 'srv-1', error: null });
    expect(snap().busy).toBe(false);
    expect(snap().readyIds).toEqual(['srv-1']);
  });

  it('uploads the processed copy, not the original file', async () => {
    const { controller, log } = setup();
    await controller.add([jpeg('a.jpg')]);
    expect((log.uploads[0]!.blob as unknown as { name: string }).name).toBe('a.jpg');
    expect(log.processed).toEqual(['a.jpg']);
  });

  it('keeps the order in which photos were chosen even if uploads finish out of order', async () => {
    const { controller, snap, log } = setup({ autoUpload: false });
    const adding = controller.add([jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')]);
    await settle();
    log.uploads[2]!.resolve({ id: 'third' });
    log.uploads[0]!.resolve({ id: 'first' });
    log.uploads[1]!.resolve({ id: 'second' });
    await adding;
    expect(snap().readyIds).toEqual(['first', 'second', 'third']);
  });

  it('allows at most 4 photos and explains why the rest were skipped', async () => {
    const { controller, snap } = setup();
    await controller.add([jpeg('1.jpg'), jpeg('2.jpg'), jpeg('3.jpg')]);
    await controller.add([jpeg('4.jpg'), jpeg('5.jpg'), jpeg('6.jpg')]);
    expect(snap().items).toHaveLength(MAX_POST_IMAGES);
    expect(snap().canAdd).toBe(false);
    expect(snap().remaining).toBe(0);
    expect(snap().notice).toBe('You can add up to 4 images to a post.');
    await controller.add([jpeg('7.jpg')]);
    expect(snap().items).toHaveLength(MAX_POST_IMAGES);
  });

  it('skips files that are not JPEG, PNG or WebP without uploading them', async () => {
    const { controller, snap, log } = setup();
    await controller.add([{ name: 'a.gif', type: 'image/gif', size: 10 } as File, jpeg('ok.jpg')]);
    expect(snap().items.map((i) => i.name)).toEqual(['ok.jpg']);
    expect(snap().notice).toBe('a.gif: Choose a JPEG, PNG or WebP image.');
    expect(log.processed).toEqual(['ok.jpg']);
  });

  it('clears the notice on the next successful selection', async () => {
    const { controller, snap } = setup();
    await controller.add([{ name: 'a.gif', type: 'image/gif', size: 10 } as File]);
    expect(snap().notice).not.toBeNull();
    await controller.add([jpeg('b.jpg')]);
    expect(snap().notice).toBeNull();
  });

  it('tells subscribers about every change, and stops after unsubscribe', async () => {
    const { controller } = setup();
    let calls = 0;
    const unsubscribe = controller.subscribe(() => {
      calls += 1;
    });
    await controller.add([jpeg('a.jpg')]);
    expect(calls > 1).toBe(true);
    const before = calls;
    unsubscribe();
    await controller.add([jpeg('b.jpg')]);
    expect(calls).toBe(before);
  });

  it('gives a new snapshot object after each change (so React re-renders)', async () => {
    const { controller } = setup();
    const first = controller.getSnapshot();
    expect(controller.getSnapshot()).toBe(first);
    await controller.add([jpeg('a.jpg')]);
    expect(controller.getSnapshot()).not.toBe(first);
  });
});

describe('failures and retry', () => {
  it('marks a photo that cannot be processed as failed, with the reason, and does not upload it', async () => {
    const { controller, snap, behaviour, log } = setup();
    behaviour.processError = new Error('That image could not be read. Try a different file.');
    await controller.add([jpeg('broken.jpg')]);
    expect(snap().items[0]).toMatchObject({ status: 'error', error: 'That image could not be read. Try a different file.' });
    expect(snap().hasFailed).toBe(true);
    expect(snap().readyIds).toEqual([]);
    expect(log.uploads).toHaveLength(0);
  });

  it('marks a failed upload and retries it without processing the photo again', async () => {
    const { controller, snap, behaviour, log } = setup();
    behaviour.uploadError = new Error('Unable to reach the server.');
    await controller.add([jpeg('a.jpg')]);
    expect(snap().items[0]).toMatchObject({ status: 'error', error: 'Unable to reach the server.' });
    await controller.retry(snap().items[0]!.key);
    expect(snap().items[0]).toMatchObject({ status: 'ready', error: null });
    expect(log.processed).toEqual(['a.jpg']);
    expect(snap().hasFailed).toBe(false);
  });

  it('retries a photo that failed during processing by processing it again', async () => {
    const { controller, snap, behaviour, log } = setup();
    behaviour.processError = new Error('boom');
    await controller.add([jpeg('a.jpg')]);
    behaviour.processError = null;
    await controller.retry(snap().items[0]!.key);
    expect(snap().items[0]!.status).toBe('ready');
    expect(log.processed).toEqual(['a.jpg', 'a.jpg']);
  });

  it('one failed photo does not affect the others', async () => {
    const { controller, snap, behaviour } = setup();
    behaviour.uploadError = new Error('nope');
    await controller.add([jpeg('a.jpg'), jpeg('b.jpg')]);
    const statuses = snap().items.map((i) => i.status).sort();
    expect(statuses).toEqual(['error', 'ready']);
    expect(snap().readyIds).toHaveLength(1);
  });

  it('retry does nothing for a photo that is not failed', async () => {
    const { controller, snap, log } = setup();
    await controller.add([jpeg('a.jpg')]);
    await controller.retry(snap().items[0]!.key);
    await controller.retry('missing');
    expect(log.uploads).toHaveLength(1);
  });
});

describe('removing photos', () => {
  it('removes a photo that is still uploading, cancels the upload and frees the preview', async () => {
    const { controller, snap, log } = setup({ autoUpload: false });
    const adding = controller.add([jpeg('a.jpg')]);
    await settle();
    const key = snap().items[0]!.key;
    controller.remove(key);
    await adding;
    expect(snap().items).toEqual([]);
    expect(log.uploads[0]!.signal.aborted).toBe(true);
    expect(log.revoked).toEqual(['blob:preview-1']);
    expect(log.discarded).toEqual([]);
  });

  it('asks the server to discard a photo that was already uploaded', async () => {
    const { controller, snap, log } = setup();
    await controller.add([jpeg('a.jpg'), jpeg('b.jpg')]);
    const [first, second] = snap().items;
    controller.remove(first!.key);
    await settle();
    expect(log.discarded).toEqual([first!.imageId]);
    expect(snap().items.map((i) => i.key)).toEqual([second!.key]);
    expect(snap().readyIds).toEqual([second!.imageId]);
  });

  it('discards the stored image when a late upload result arrives for a removed photo', async () => {
    const { controller, snap, log, behaviour } = setup();
    // An upload that ignores the abort signal and succeeds anyway.
    behaviour.lateUpload = 'late-1';
    const adding = controller.add([jpeg('a.jpg')]);
    await settle();
    controller.remove(snap().items[0]!.key);
    await adding;
    await settle();
    expect(log.discarded).toEqual(['late-1']);
  });

  it('keeps working when the discard request fails', async () => {
    const { controller, snap, behaviour } = setup();
    await controller.add([jpeg('a.jpg')]);
    behaviour.discardError = true;
    controller.remove(snap().items[0]!.key);
    await settle();
    expect(snap().items).toEqual([]);
  });

  it('frees room for another photo', async () => {
    const { controller, snap } = setup();
    await controller.add([jpeg('1.jpg'), jpeg('2.jpg'), jpeg('3.jpg'), jpeg('4.jpg')]);
    expect(snap().canAdd).toBe(false);
    controller.remove(snap().items[0]!.key);
    expect(snap().canAdd).toBe(true);
    expect(snap().remaining).toBe(1);
  });

  it('ignores an unknown key', async () => {
    const { controller, snap } = setup();
    await controller.add([jpeg('a.jpg')]);
    controller.remove('nope');
    expect(snap().items).toHaveLength(1);
  });
});

describe('reset, cancel and dispose', () => {
  it('reset empties the draft after a post was published, without touching the server', async () => {
    const { controller, snap, log } = setup();
    await controller.add([jpeg('a.jpg')]);
    controller.reset();
    expect(snap().items).toEqual([]);
    expect(snap().notice).toBeNull();
    expect(log.discarded).toEqual([]);
    expect(log.revoked).toEqual(['blob:preview-1']);
  });

  it('cancel discards the new uploads and brings back the original photos', async () => {
    const { controller, snap, log } = setup();
    controller.reset(existing('old-1', 'old-2'));
    await controller.add([jpeg('new.jpg')]);
    controller.remove('existing-old-1');
    controller.cancel();
    await settle();
    expect(snap().items.map((i) => i.imageId)).toEqual(['old-1', 'old-2']);
    expect(log.discarded).toHaveLength(1);
    expect(log.discarded).not.toContain('old-1');
    expect(log.discarded).not.toContain('old-2');
  });

  it('cancel stops an upload in progress', async () => {
    const { controller, snap, log } = setup({ autoUpload: false });
    const adding = controller.add([jpeg('a.jpg')]);
    await settle();
    controller.cancel();
    await adding;
    expect(log.uploads[0]!.signal.aborted).toBe(true);
    expect(snap().items).toEqual([]);
  });

  it('dispose stops uploads and frees previews but keeps the post\'s own photos', async () => {
    const { controller, snap, log } = setup({ autoUpload: false });
    controller.reset(existing('old'));
    const adding = controller.add([jpeg('a.jpg')]);
    await settle();
    controller.dispose();
    await adding;
    expect(log.uploads[0]!.signal.aborted).toBe(true);
    expect(log.revoked).toEqual(['blob:preview-1']);
    expect(snap().items.map((i) => i.imageId)).toEqual(['old']);
  });
});

describe('editing a post that already has photos', () => {
  it('starts with the post\'s photos, ready, in order, and unchanged', () => {
    const { controller, snap } = setup();
    controller.reset(existing('a', 'b'));
    expect(snap().items.map((i) => [i.source, i.status, i.imageId])).toEqual([
      ['existing', 'ready', 'a'],
      ['existing', 'ready', 'b'],
    ]);
    expect(snap().readyIds).toEqual(['a', 'b']);
    expect(imagesChanged(snap(), existing('a', 'b'))).toBe(false);
  });

  it('counts existing photos towards the limit of 4', async () => {
    const { controller, snap } = setup();
    controller.reset(existing('a', 'b', 'c'));
    await controller.add([jpeg('x.jpg'), jpeg('y.jpg')]);
    expect(snap().items).toHaveLength(4);
    expect(snap().notice).toBe('You can add up to 4 images to a post.');
  });

  it('removing an existing photo only detaches it locally (no server call until the post is saved)', async () => {
    const { controller, snap, log } = setup();
    controller.reset(existing('a', 'b'));
    controller.remove('existing-a');
    await settle();
    expect(snap().readyIds).toEqual(['b']);
    expect(log.discarded).toEqual([]);
    expect(imagesChanged(snap(), existing('a', 'b'))).toBe(true);
  });

  it('adding a photo changes the list; the new one comes last', async () => {
    const { controller, snap } = setup();
    controller.reset(existing('a'));
    await controller.add([jpeg('n.jpg')]);
    expect(snap().readyIds).toEqual(['a', 'img-1']);
    expect(imagesChanged(snap(), existing('a'))).toBe(true);
  });

  it('can remove every photo', () => {
    const { controller, snap } = setup();
    controller.reset(existing('a'));
    controller.remove('existing-a');
    expect(snap().readyIds).toEqual([]);
    expect(imagesChanged(snap(), existing('a'))).toBe(true);
  });

  it('is busy while a new photo is uploading, so saving has to wait', async () => {
    const { controller, snap } = setup({ autoUpload: false });
    controller.reset(existing('a'));
    const adding = controller.add([jpeg('n.jpg')]);
    expect(snap().busy).toBe(true);
    await settle();
    controller.cancel();
    await adding;
    expect(snap().busy).toBe(false);
    expect(snap().readyIds).toEqual(['a']);
  });
});

describe('sameIds', () => {
  it('compares lists by content and order', () => {
    expect(sameIds(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameIds(['a'], ['a', 'b'])).toBe(false);
    expect(sameIds([], [])).toBe(true);
  });
});
