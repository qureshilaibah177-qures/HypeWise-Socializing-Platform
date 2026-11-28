import { useState } from 'react';
import { Avatar, Button } from '@/components/ui';
import { useCreateComment, useComments, useDeleteComment, useUpdateComment } from '@/hooks/usePosts';
import { useMyProfile } from '@/hooks/useProfile';
import type { CommentData } from '@/types/content';
import { describeError } from '@/utils/apiErrors';
import { contentErrorMessage } from '@/utils/contentErrors';
import { resolveImageUrl } from '@/utils/imageUrl';
import { COMMENT_MAX_LENGTH, normalizeText, validateComment } from '@/utils/postText';
import { CommentItemView } from './CommentItemView';
import { CommentThreadView } from './CommentThreadView';
import { PostTextArea } from './PostTextArea';

function CommentItem({ postId, comment }: { postId: string; comment: CommentData }) {
  const update = useUpdateComment(postId, comment.id);
  const remove = useDeleteComment(postId, comment.id);
  return <CommentItemView comment={comment} onSave={(content) => update.mutateAsync(content)} onDelete={() => remove.mutateAsync()} />;
}

function CommentBox({ postId }: { postId: string }) {
  const me = useMyProfile().data;
  const create = useCreateComment(postId);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const name = me ? `${me.firstName} ${me.lastName}`.trim() : 'You';
  const problem = validateComment(text);

  const submit = () => {
    if (problem || create.isPending) return;
    setError(null);
    create.mutate(normalizeText(text), {
      onSuccess: () => setText(''),
      onError: (caught) => setError(contentErrorMessage(caught)),
    });
  };

  return (
    <div className="flex gap-3">
      <Avatar name={name} src={resolveImageUrl(me?.avatarUrl)} size="sm" />
      <div className="min-w-0 flex-1">
        <PostTextArea
          label="Write a comment"
          placeholder="Write a comment..."
          value={text}
          onChange={(value) => {
            setText(value);
            setError(null);
          }}
          max={COMMENT_MAX_LENGTH}
          rows={2}
          disabled={create.isPending}
          error={error ?? (text.length > COMMENT_MAX_LENGTH ? problem : null)}
          onSubmit={submit}
        />
        <div className="mt-1 flex justify-end">
          <Button size="sm" onClick={submit} loading={create.isPending} disabled={Boolean(problem)}>
            Comment
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The comment thread under a post: a box to write in, then the comments oldest first, loaded a page at a time. */
export function CommentsSection({ postId }: { postId: string }) {
  const query = useComments(postId, true);

  return (
    <CommentThreadView
      box={<CommentBox postId={postId} />}
      isPending={query.isPending}
      loadError={query.isError && !query.data ? describeError(query.error) : null}
      comments={query.data?.pages.flatMap((page) => page.items) ?? []}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      loadMoreFailed={query.isFetchNextPageError}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
      renderComment={(comment) => <CommentItem key={comment.id} postId={postId} comment={comment} />}
    />
  );
}
