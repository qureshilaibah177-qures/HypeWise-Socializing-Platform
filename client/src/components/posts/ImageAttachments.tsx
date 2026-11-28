import { useId, useRef } from 'react';
import { Button, Icon, Spinner } from '@/components/ui';
import type { PostImageData } from '@/types/content';
import type { AttachmentItem, AttachmentSnapshot } from '@/utils/imageAttachments';
import { resolveImageUrl } from '@/utils/imageUrl';
import { MAX_POST_IMAGES, POST_IMAGE_ACCEPT } from '@/utils/postImages';

/** What a draft's picture list needs from its owner (see useImageAttachments). */
export interface AttachmentsBinding {
  snapshot: AttachmentSnapshot;
  add: (files: File[]) => void;
  remove: (key: string) => void;
  retry: (key: string) => void;
  /** Start over from a post's current images (when editing begins). */
  reset: (images: PostImageData[]) => void;
  /** Abandon the draft: pictures uploaded for it are discarded. */
  cancel: () => void;
}

/** The URL to show for a picture: a local preview for a new one, the signed server link for one already on the post. */
export function attachmentSrc(item: AttachmentItem): string | null {
  return item.source === 'existing' ? resolveImageUrl(item.previewUrl) : item.previewUrl;
}

const statusText: Partial<Record<AttachmentItem['status'], string>> = { processing: 'Preparing…', uploading: 'Uploading…' };

interface ImageAttachmentsProps {
  snapshot: AttachmentSnapshot;
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
  disabled?: boolean;
}

/** Add-photo button, previews with progress, retry and remove. Used in the composer and when editing a post. */
export function ImageAttachments({ snapshot, onAdd, onRemove, onRetry, disabled = false }: ImageAttachmentsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const noticeId = useId();
  const count = snapshot.items.length;

  return (
    <div className="mt-2">
      <input
        ref={inputRef}
        type="file"
        accept={POST_IMAGE_ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose photos"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // Clear the input so choosing the same file again still fires onChange.
          event.target.value = '';
          if (files.length > 0) onAdd(files);
        }}
      />

      {count > 0 && (
        <ul aria-label="Photos in this post" className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {snapshot.items.map((item, index) => {
            const src = attachmentSrc(item);
            const working = item.status === 'processing' || item.status === 'uploading';
            return (
              <li key={item.key} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-surface-muted">
                {src && <img src={src} alt={`Photo ${index + 1}`} className={working || item.status === 'error' ? 'size-full object-cover opacity-50' : 'size-full object-cover'} />}
                {working && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-ink">
                    <Spinner size={20} label="" />
                    <span role="status">{statusText[item.status]}</span>
                  </div>
                )}
                {item.status === 'error' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center">
                    <span role="alert" className="text-xs font-semibold text-danger">
                      {item.error ?? 'Upload failed'}
                    </span>
                    <button type="button" onClick={() => onRetry(item.key)} disabled={disabled} className="rounded-lg bg-surface px-2 py-1 text-xs font-semibold text-accent shadow-card hover:bg-accent-soft">
                      Try again
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() => onRemove(item.key)}
                  disabled={disabled}
                  className="absolute right-1 top-1 inline-flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric disabled:opacity-50"
                >
                  <Icon name="x" size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={disabled || !snapshot.canAdd} onClick={() => inputRef.current?.click()} leftIcon={<Icon name="plus" size={16} />}>
          Add photos
        </Button>
        <span className="text-xs text-ink-subtle" aria-live="polite">
          {count} / {MAX_POST_IMAGES} photos &middot; JPEG, PNG or WebP
        </span>
      </div>

      {snapshot.notice && (
        <p id={noticeId} role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {snapshot.notice}
        </p>
      )}
    </div>
  );
}
