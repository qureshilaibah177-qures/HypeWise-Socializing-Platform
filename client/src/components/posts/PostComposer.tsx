import { useState } from 'react';
import { Avatar, Button, Card } from '@/components/ui';
import { useImageAttachments } from '@/hooks/useImageAttachments';
import { useCreatePost } from '@/hooks/usePosts';
import { useMyProfile } from '@/hooks/useProfile';
import { toast } from '@/store/toastStore';
import { contentErrorMessage } from '@/utils/contentErrors';
import { resolveImageUrl } from '@/utils/imageUrl';
import { draftContent, validateDraft } from '@/utils/postDraft';
import { POST_MAX_LENGTH } from '@/utils/postText';
import { ImageAttachments } from './ImageAttachments';
import { PostTextArea } from './PostTextArea';

/**
 * "Share an update" box with up to 4 photos. Photos are processed and uploaded as soon as they are chosen; the post
 * can be sent once they are ready. The new post appears at the top of the feed as soon as the server accepts it.
 */
export function PostComposer() {
  const me = useMyProfile().data;
  const create = useCreatePost();
  const { controller, snapshot } = useImageAttachments();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const name = me ? `${me.firstName} ${me.lastName}`.trim() : 'You';
  const problem = validateDraft(text, snapshot.readyIds.length);
  const imagesBlocking = snapshot.busy || snapshot.hasFailed;
  const hasDraft = text.length > 0 || snapshot.items.length > 0;

  const submit = () => {
    if (problem || imagesBlocking || create.isPending) return;
    setError(null);
    create.mutate(
      { content: draftContent(text), imageIds: snapshot.readyIds },
      {
        onSuccess: () => {
          setText('');
          controller.reset();
          toast.success('Post published');
        },
        onError: (caught) => setError(contentErrorMessage(caught)),
      },
    );
  };

  return (
    <Card aria-label="Create a post">
      <div className="flex gap-3">
        <Avatar name={name} src={resolveImageUrl(me?.avatarUrl)} size="md" />
        <div className="min-w-0 flex-1">
          <PostTextArea
            label="Share an update"
            placeholder={me ? `What's on your mind, ${me.firstName}?` : "What's on your mind?"}
            value={text}
            onChange={(value) => {
              setText(value);
              setError(null);
            }}
            max={POST_MAX_LENGTH}
            rows={3}
            disabled={create.isPending}
            error={error ?? (text.length > POST_MAX_LENGTH ? problem : null)}
            onSubmit={submit}
          />
          <ImageAttachments
            snapshot={snapshot}
            onAdd={(files) => {
              setError(null);
              void controller.add(files);
            }}
            onRemove={(key) => {
              setError(null);
              controller.remove(key);
            }}
            onRetry={(key) => void controller.retry(key)}
            disabled={create.isPending}
          />
          <div className="mt-2 flex items-center justify-end gap-2">
            {hasDraft && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setText('');
                  setError(null);
                  controller.cancel();
                }}
                disabled={create.isPending}
              >
                Clear
              </Button>
            )}
            <Button size="sm" onClick={submit} loading={create.isPending} disabled={Boolean(problem) || imagesBlocking}>
              Post
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
