import { useId, useRef } from 'react';
import { Button, Icon, Spinner } from '@/components/ui';
import { STORY_CAPTION_MAX_LENGTH } from '@/services/storyApi';
import { POST_IMAGE_ACCEPT } from '@/utils/postImages';
import type { DraftState } from '@/utils/storyLogic';

export interface StoryComposerViewProps {
  draft: DraftState;
  caption: string;
  captionError: string | null;
  submitting: boolean;
  submitError: string | null;
  /** null while the setting is loading or failed to load. */
  onChoose: (file: File) => void;
  onRemove: () => void;
  onCaption: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function StoryComposerView(p: StoryComposerViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const captionId = useId();
  const working = p.draft.phase === 'working';
  const ready = p.draft.phase === 'ready';
  const preview = p.draft.phase === 'working' || p.draft.phase === 'ready' ? p.draft.previewUrl : null;
  const remaining = STORY_CAPTION_MAX_LENGTH - p.caption.length;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        p.onSubmit();
      }}
      className="mx-auto max-w-md space-y-4"
    >
      <input
        ref={inputRef}
        type="file"
        accept={POST_IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a story picture"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) p.onChoose(file);
        }}
      />

      <div className="relative aspect-[9/16] max-h-[28rem] w-full overflow-hidden rounded-2xl border border-line bg-surface-muted">
        {preview ? (
          <img src={preview} alt="Story preview" className={working ? 'size-full object-contain opacity-50' : 'size-full object-contain'} />
        ) : (
          <button type="button" onClick={() => inputRef.current?.click()} disabled={working} className="absolute inset-0 grid place-items-center text-ink-muted hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-electric">
            <span className="flex flex-col items-center gap-2 text-sm font-semibold">
              <Icon name="plus" size={28} />
              Choose a picture
              <span className="text-xs font-normal text-ink-subtle">JPEG, PNG or WebP</span>
            </span>
          </button>
        )}
        {working && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-1 text-xs font-semibold text-ink">
              <Spinner size={22} label="" />
              <span role="status">{p.draft.phase === 'working' && p.draft.step === 'processing' ? 'Preparing\u2026' : 'Uploading\u2026'}</span>
            </div>
          </div>
        )}
        {ready && (
          <button type="button" onClick={p.onRemove} aria-label="Remove picture" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/60 text-white hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white">
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
      {p.draft.phase === 'error' && (
        <p role="alert" className="text-sm text-danger">
          {p.draft.message}{' '}
          <button type="button" onClick={() => inputRef.current?.click()} className="font-semibold text-accent hover:underline">
            Choose another picture
          </button>
        </p>
      )}

      <div>
        <label htmlFor={captionId} className="mb-1 block text-sm font-semibold text-ink">
          Caption <span className="font-normal text-ink-subtle">(optional)</span>
        </label>
        <textarea
          id={captionId}
          value={p.caption}
          onChange={(event) => p.onCaption(event.target.value)}
          rows={2}
          aria-invalid={p.captionError ? true : undefined}
          aria-describedby={`${captionId}-hint`}
          className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-brand-electric"
          placeholder="Say something about this&hellip;"
        />
        <div id={`${captionId}-hint`} className="mt-1 flex justify-between text-xs">
          <span role={p.captionError ? 'alert' : undefined} className="text-danger">
            {p.captionError}
          </span>
          <span className={remaining < 0 ? 'font-semibold text-danger' : 'text-ink-subtle'}>{remaining}</span>
        </div>
      </div>

      {p.submitError && (
        <p role="alert" className="text-sm text-danger">
          {p.submitError}
        </p>
      )}
      <p className="text-xs text-ink-subtle">Your story disappears 24 hours after you post it.</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={p.onCancel} disabled={p.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={p.submitting} disabled={!ready || remaining < 0}>
          Share story
        </Button>
      </div>
    </form>
  );
}
