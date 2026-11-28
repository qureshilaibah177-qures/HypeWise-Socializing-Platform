import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Button, Icon } from '@/components/ui';
import type { PostData } from '@/types/content';
import { cn } from '@/utils/cn';
import { contentErrorMessage } from '@/utils/contentErrors';
import { resolveImageUrl } from '@/utils/imageUrl';
import { imagesChanged } from '@/utils/imageAttachments';
import { draftContent, validateDraft } from '@/utils/postDraft';
import { formatRelativeTime, fullDate, pluralize, POST_MAX_LENGTH } from '@/utils/postText';
import { ConfirmDialog } from './ConfirmDialog';
import { ImageAttachments, type AttachmentsBinding } from './ImageAttachments';
import { PostImages } from './PostImages';
import { PostTextArea } from './PostTextArea';

export interface PostCardViewProps {
  post: PostData;
  /** Injectable clock for tests. */
  now?: number;
  likePending?: boolean;
  onToggleLike: () => void;
  /**
   * Rejects when saving fails; the editor stays open and shows the reason. `imageIds` is given only when the pictures
   * changed (the complete, ordered list); when it is undefined the post's pictures are left alone.
   */
  onSave: (content: string, imageIds?: string[]) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  commentsOpen: boolean;
  onToggleComments: () => void;
  commentsSlot?: ReactNode;
  /** The picture list used while editing. Without it the editor changes text only. */
  attachments?: AttachmentsBinding;
  /** A picture failed to load (its signed link probably expired): refetch the lists. Settles when done. */
  onImageExpired?: () => Promise<unknown>;
  /** Start in edit mode (tests). */
  initialEditing?: boolean;
}

const actionButton =
  'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric disabled:opacity-60';

/** One post. Presentational: every change is reported through a callback, so the parent decides what it means. */
export function PostCardView({
  post,
  now,
  likePending = false,
  onToggleLike,
  onSave,
  onDelete,
  commentsOpen,
  onToggleComments,
  commentsSlot,
  attachments,
  onImageExpired,
  initialEditing = false,
}: PostCardViewProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [draft, setDraft] = useState(post.content);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const name = `${post.author.firstName} ${post.author.lastName}`.trim();
  const picture = attachments?.snapshot;
  const imageCount = picture ? picture.readyIds.length : post.images.length;
  const draftProblem = validateDraft(draft, imageCount);
  const imagesEdited = picture ? imagesChanged(picture, post.images) : false;
  const unchanged = draftContent(draft) === post.content && !imagesEdited;
  const imagesBusy = Boolean(picture && (picture.busy || picture.hasFailed));
  const commentsId = `comments-${post.id}`;

  const startEditing = () => {
    setDraft(post.content);
    setSaveError(null);
    attachments?.reset(post.images);
    setEditing(true);
  };

  const cancelEditing = () => {
    attachments?.cancel();
    setEditing(false);
    setSaveError(null);
  };

  const save = async () => {
    if (draftProblem || unchanged || saving || imagesBusy) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(draftContent(draft), imagesEdited && picture ? picture.readyIds : undefined);
      setEditing(false);
    } catch (error) {
      setSaveError(contentErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete();
    } catch {
      // The mutation already told the user why it failed.
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <article aria-label={`Post by ${name}`} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <header className="flex items-start gap-3">
        <Link to={`/in/${post.author.username}`} aria-label={`${name}'s profile`} className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric">
          <Avatar name={name} src={resolveImageUrl(post.author.avatarUrl)} size="md" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/in/${post.author.username}`} className="block truncate font-bold text-ink hover:text-accent">
            {name}
          </Link>
          <p className="truncate text-sm text-ink-muted">
            @{post.author.username} &middot;{' '}
            <time dateTime={post.createdAt} title={fullDate(post.createdAt)}>
              {formatRelativeTime(post.createdAt, now)}
            </time>
            {post.isEdited && (
              <>
                {' '}
                &middot; <span title={`Edited ${fullDate(post.updatedAt)}`}>Edited</span>
              </>
            )}
          </p>
        </div>
        {post.isMine && !editing && (
          <div className="-mr-1.5 flex shrink-0 gap-0.5">
            <button type="button" aria-label="Edit post" onClick={startEditing} className={cn(actionButton, 'w-9 justify-center px-0 text-ink-muted hover:bg-surface-muted hover:text-ink')}>
              <Icon name="pencil" size={18} />
            </button>
            <button type="button" aria-label="Delete post" onClick={() => setConfirmOpen(true)} className={cn(actionButton, 'w-9 justify-center px-0 text-ink-muted hover:bg-surface-muted hover:text-danger')}>
              <Icon name="trash" size={18} />
            </button>
          </div>
        )}
      </header>

      {editing ? (
        <div className="mt-4">
          <PostTextArea
            label="Edit your post"
            value={draft}
            onChange={setDraft}
            max={POST_MAX_LENGTH}
            rows={4}
            autoFocus
            disabled={saving}
            error={saveError ?? (draft.length > POST_MAX_LENGTH || (draft === '' && imageCount === 0) ? draftProblem : null)}
            onSubmit={() => void save()}
            onCancel={cancelEditing}
          />
          {attachments && (
            <ImageAttachments snapshot={attachments.snapshot} onAdd={attachments.add} onRemove={attachments.remove} onRetry={attachments.retry} disabled={saving} />
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={cancelEditing} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} loading={saving} disabled={Boolean(draftProblem) || unchanged || imagesBusy}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <>
          {post.content !== '' && <p className="mt-4 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink">{post.content}</p>}
          <PostImages images={post.images} author={name} onExpired={onImageExpired} />
        </>
      )}

      <div className="mt-4 flex items-center gap-1 border-t border-line pt-3">
        <button
          type="button"
          onClick={onToggleLike}
          disabled={likePending}
          aria-pressed={post.likedByViewer}
          aria-label={`${post.likedByViewer ? 'Unlike' : 'Like'} this post, ${pluralize(post.likeCount, 'like')}`}
          className={cn(actionButton, post.likedByViewer ? 'text-danger hover:bg-surface-muted' : 'text-ink-muted hover:bg-surface-muted hover:text-ink')}
        >
          <Icon name="heart" size={19} fill={post.likedByViewer ? 'currentColor' : 'none'} />
          <span aria-hidden="true" className="tabular-nums">
            {post.likeCount}
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleComments}
          aria-expanded={commentsOpen}
          aria-controls={commentsId}
          aria-label={`${commentsOpen ? 'Hide' : 'Show'} comments, ${pluralize(post.commentCount, 'comment')}`}
          className={cn(actionButton, commentsOpen ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-muted hover:text-ink')}
        >
          <Icon name="messageCircle" size={19} />
          <span aria-hidden="true" className="tabular-nums">
            {post.commentCount}
          </span>
        </button>
      </div>

      {commentsOpen && (
        <div id={commentsId} className="mt-3 border-t border-line pt-4">
          {commentsSlot}
        </div>
      )}

      <ConfirmDialog open={confirmOpen} title="Delete this post?" confirmLabel="Delete post" busy={deleting} onConfirm={() => void confirmDelete()} onCancel={() => setConfirmOpen(false)}>
        This permanently deletes the post together with its likes and comments. This cannot be undone.
      </ConfirmDialog>
    </article>
  );
}
