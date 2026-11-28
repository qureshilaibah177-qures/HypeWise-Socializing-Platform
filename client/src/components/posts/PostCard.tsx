import { useState } from 'react';
import { useImageAttachments } from '@/hooks/useImageAttachments';
import { useDeletePost, useRefreshPostLists, useToggleLike, useUpdatePost } from '@/hooks/usePosts';
import type { PostData } from '@/types/content';
import { CommentsSection } from './CommentsSection';
import { PostCardView } from './PostCardView';

/** A post wired to the API: like, edit, delete and comments, all reflected in the cached lists immediately. */
export function PostCard({ post, defaultCommentsOpen = false }: { post: PostData; defaultCommentsOpen?: boolean }) {
  const [commentsOpen, setCommentsOpen] = useState(defaultCommentsOpen);
  const like = useToggleLike(post.id);
  const update = useUpdatePost(post.id);
  const remove = useDeletePost(post.id);
  const refreshLists = useRefreshPostLists();
  const { controller, snapshot } = useImageAttachments(post.images);

  return (
    <PostCardView
      post={post}
      likePending={like.isPending}
      onToggleLike={() => like.mutate(!post.likedByViewer)}
      onSave={async (content, imageIds) => {
        const updated = await update.mutateAsync({ content, imageIds });
        controller.reset(updated.images);
        return updated;
      }}
      attachments={{
        snapshot,
        add: (files) => void controller.add(files),
        remove: (key) => controller.remove(key),
        retry: (key) => void controller.retry(key),
        reset: (images) => controller.reset(images),
        cancel: () => controller.cancel(),
      }}
      onImageExpired={refreshLists}
      onDelete={() => remove.mutateAsync()}
      commentsOpen={commentsOpen}
      onToggleComments={() => setCommentsOpen((open) => !open)}
      commentsSlot={<CommentsSection postId={post.id} />}
    />
  );
}
