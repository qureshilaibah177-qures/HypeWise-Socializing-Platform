import type { PostImageData } from '@/types/content';
import { MAX_POST_IMAGES, planSelection } from './postImages';

export type AttachmentStatus = 'processing' | 'uploading' | 'ready' | 'error';

/** One picture in the composer or the editor: already part of the post ('existing') or chosen just now ('new'). */
export interface AttachmentItem {
  key: string;
  source: 'existing' | 'new';
  status: AttachmentStatus;
  name: string;
  /** New images: a local preview URL. Existing images: the server path of the image (resolve it before use). */
  previewUrl: string | null;
  /** The server id once the image is stored (always set for existing images). */
  imageId: string | null;
  error: string | null;
}

export interface AttachmentSnapshot {
  items: AttachmentItem[];
  /** Why some chosen files were skipped (wrong type, too many), or null. */
  notice: string | null;
  /** An image is still being processed or uploaded. */
  busy: boolean;
  hasFailed: boolean;
  /** Server ids of the images that are ready, in display order. This is what gets attached to the post. */
  readyIds: string[];
  remaining: number;
  canAdd: boolean;
}

export interface AttachmentDeps {
  /** Decode, shrink and re-encode a chosen file (strips metadata, enforces the size limit). */
  process: (file: File) => Promise<Blob>;
  upload: (blob: Blob, signal: AbortSignal) => Promise<{ id: string }>;
  /** Best effort: remove an uploaded image that will not be used. */
  discard: (id: string) => Promise<unknown>;
  createPreview: (file: Blob) => string;
  revokePreview: (url: string) => void;
  errorMessage: (error: unknown) => string;
}

interface Entry extends AttachmentItem {
  file?: File;
  blob?: Blob;
  abort?: AbortController;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Whether the images differ from the post's current ones (same ids in the same order means unchanged). */
export function imagesChanged(snapshot: AttachmentSnapshot, original: readonly PostImageData[]): boolean {
  return !sameIds(snapshot.readyIds, original.map((image) => image.id));
}

const fromExisting = (image: PostImageData): Entry => ({
  key: `existing-${image.id}`,
  source: 'existing',
  status: 'ready',
  name: 'Photo',
  previewUrl: image.url,
  imageId: image.id,
  error: null,
});

/**
 * The images of one post draft. Framework-free so it can be tested directly; React reads it through
 * subscribe/getSnapshot (hooks/useImageAttachments.ts).
 *
 * New images are shown at once (local preview), processed in the browser, then uploaded. Removing one that is
 * already uploaded asks the server to discard it. Images of an existing post are only detached when the post is saved.
 */
export class AttachmentController {
  private entries: Entry[];
  private baseline: PostImageData[];
  private notice: string | null = null;
  private counter = 0;
  private listeners = new Set<() => void>();
  private snapshot: AttachmentSnapshot;

  constructor(
    private readonly deps: AttachmentDeps,
    existing: readonly PostImageData[] = [],
    private readonly max = MAX_POST_IMAGES,
  ) {
    this.baseline = [...existing];
    this.entries = this.baseline.map(fromExisting);
    this.snapshot = this.build();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AttachmentSnapshot => this.snapshot;

  /** Starts over with these images (or none). Uploads in progress are cancelled; nothing is sent to the server. */
  reset(existing: readonly PostImageData[] = []): void {
    this.dropNewEntries();
    this.baseline = [...existing];
    this.entries = this.baseline.map(fromExisting);
    this.notice = null;
    this.emit();
  }

  /** Abandon the draft: images uploaded for it are discarded on the server, and the original images come back. */
  cancel(): void {
    for (const entry of this.entries) if (entry.source === 'new' && entry.imageId) this.discardQuietly(entry.imageId);
    this.reset(this.baseline);
  }

  /** The component is going away: stop work and free previews. Server-side leftovers are cleaned up by the server. */
  dispose(): void {
    this.dropNewEntries();
    this.entries = this.entries.filter((entry) => entry.source === 'existing');
    this.snapshot = this.build();
  }

  clearNotice(): void {
    if (this.notice === null) return;
    this.notice = null;
    this.emit();
  }

  /** Adds chosen files (up to the limit), shows them immediately, and processes and uploads them. */
  async add(files: readonly File[]): Promise<void> {
    const plan = planSelection(files, this.entries.length, this.max);
    this.notice = plan.problems.length > 0 ? plan.problems.join(' ') : null;
    const added: Entry[] = plan.accepted.map((file) => {
      this.counter += 1;
      return {
        key: `new-${this.counter}`,
        source: 'new',
        status: 'processing',
        name: file.name || 'Photo',
        previewUrl: this.deps.createPreview(file),
        imageId: null,
        error: null,
        file,
      };
    });
    this.entries = [...this.entries, ...added];
    this.emit();
    await Promise.all(added.map((entry) => this.run(entry)));
  }

  /** Try a failed image again (the processed copy is kept, so a failed upload does not re-process). */
  async retry(key: string): Promise<void> {
    const entry = this.entries.find((candidate) => candidate.key === key);
    if (!entry || entry.source !== 'new' || entry.status !== 'error') return;
    entry.error = null;
    entry.status = entry.blob ? 'uploading' : 'processing';
    this.emit();
    await this.run(entry);
  }

  remove(key: string): void {
    const entry = this.entries.find((candidate) => candidate.key === key);
    if (!entry) return;
    this.entries = this.entries.filter((candidate) => candidate !== entry);
    if (entry.source === 'new') {
      entry.abort?.abort();
      if (entry.previewUrl) this.deps.revokePreview(entry.previewUrl);
      if (entry.imageId) this.discardQuietly(entry.imageId);
    }
    this.notice = null;
    this.emit();
  }

  private async run(entry: Entry): Promise<void> {
    try {
      if (!entry.blob) {
        if (!entry.file) throw new Error('Nothing to upload.');
        entry.blob = await this.deps.process(entry.file);
        if (!this.entries.includes(entry)) return;
        entry.status = 'uploading';
        this.emit();
      }
      entry.abort = new AbortController();
      const stored = await this.deps.upload(entry.blob, entry.abort.signal);
      if (!this.entries.includes(entry)) {
        // Removed while the upload was running: the server now holds an image nobody wants.
        this.discardQuietly(stored.id);
        return;
      }
      entry.imageId = stored.id;
      entry.status = 'ready';
      this.emit();
    } catch (error) {
      if (!this.entries.includes(entry) || isAbort(error)) return;
      entry.status = 'error';
      entry.error = this.deps.errorMessage(error);
      this.emit();
    }
  }

  private dropNewEntries(): void {
    for (const entry of this.entries) {
      if (entry.source !== 'new') continue;
      entry.abort?.abort();
      if (entry.previewUrl) this.deps.revokePreview(entry.previewUrl);
    }
  }

  private discardQuietly(id: string): void {
    void Promise.resolve()
      .then(() => this.deps.discard(id))
      .catch(() => undefined);
  }

  private build(): AttachmentSnapshot {
    const items: AttachmentItem[] = this.entries.map(({ key, source, status, name, previewUrl, imageId, error }) => ({ key, source, status, name, previewUrl, imageId, error }));
    return {
      items,
      notice: this.notice,
      busy: items.some((item) => item.status === 'processing' || item.status === 'uploading'),
      hasFailed: items.some((item) => item.status === 'error'),
      readyIds: items.filter((item) => item.status === 'ready' && item.imageId).map((item) => item.imageId as string),
      remaining: Math.max(0, this.max - items.length),
      canAdd: items.length < this.max,
    };
  }

  private emit(): void {
    this.snapshot = this.build();
    for (const listener of this.listeners) listener();
  }
}
