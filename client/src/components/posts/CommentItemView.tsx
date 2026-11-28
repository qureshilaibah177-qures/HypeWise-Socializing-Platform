import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Button, Icon } from '@/components/ui';
import type { CommentData } from '@/types/content';
import { cn } from '@/utils/cn';
import { contentErrorMessage } from '@/utils/contentErrors';
import { resolveImageUrl } from '@/utils/imageUrl';
import { COMMENT_MAX_LENGTH, formatRelativeTime, fullDate, normalizeText, validateComment } from '@/utils/postText';
import { ConfirmDialog } from './ConfirmDialog';
import { PostTextArea } from './PostTextArea';

export interface CommentItemViewProps {
  comment: CommentData;
  now?: number;
  onSave: (content: string) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  initialEditing?: boolean;
}

const iconButton =
  'grid size-8 place-items-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-muted ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric';

/** One comment with edit and delete controls for its author only. Presentational, like PostCardView. */
export function CommentItemView({ comment, now, onSave, onDelete, initialEditing = false }: CommentItemViewProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [draft, setDraft] = useState(comment.content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const name = `${comment.author.firstName} ${comment.author.lastName}`.trim();
  const problem = validateComment(draft);
  const unchanged = normalizeText(draft) === comment.content;

  const save = async () => {
    if (problem || unchanged || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(normalizeText(draft));
      setEditing(false);
    } catch (caught) {
      setError(contentErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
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
    <li className="flex gap-3">
      <Link to={`/in/${comment.author.username}`} aria-label={`${name}'s profile`} className="shrink-0 rounded-full">
        <Avatar name={name} src={resolveImageUrl(comment.author.avatarUrl)} size="sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl bg-surface-muted px-3.5 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate text-sm">
              <Link to={`/in/${comment.author.username}`} className="font-bold text-ink hover:text-accent">
                {name}
              </Link>{' '}
              <span className="text-ink-muted">
                <time dateTime={comment.createdAt} title={fullDate(comment.createdAt)}>
                  {formatRelativeTime(comment.createdAt, now)}
                </time>
                {comment.isEdited && (
                  <>
                    {' '}
                    &middot; <span title={`Edited ${fullDate(comment.updatedAt)}`}>Edited</span>
                  </>
                )}
              </span>
            </p>
            {comment.isMine && !editing && (
              <div className="-my-1 -mr-1.5 flex shrink-0">
                <button type="button" aria-label="Edit comment" onClick={() => { setDraft(comment.content); setError(null); setEditing(true); }} className={cn(iconButton, 'hover:text-ink')}>
                  <Icon name="pencil" size={16} />
                </button>
                <button type="button" aria-label="Delete comment" onClick={() => setConfirmOpen(true)} className={cn(iconButton, 'hover:text-danger')}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            )}
          </div>
          {!editing && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{comment.content}</p>}
        </div>

        {editing && (
          <div className="mt-2">
            <PostTextArea
              label="Edit your comment"
              value={draft}
              onChange={setDraft}
              max={COMMENT_MAX_LENGTH}
              rows={2}
              autoFocus
              disabled={saving}
              error={error ?? (draft.length > COMMENT_MAX_LENGTH || draft === '' ? problem : null)}
              onSubmit={() => void save()}
              onCancel={cancel}
            />
            <div className="mt-1.5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={cancel} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void save()} loading={saving} disabled={Boolean(problem) || unchanged}>
                Save
              </Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog open={confirmOpen} title="Delete this comment?" confirmLabel="Delete comment" busy={deleting} onConfirm={() => void confirmDelete()} onCancel={() => setConfirmOpen(false)}>
        This permanently deletes your comment. This cannot be undone.
      </ConfirmDialog>
    </li>
  );
}
