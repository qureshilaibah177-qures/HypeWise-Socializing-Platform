import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api';
import { contentApi } from '@/services/contentApi';
import { toast } from '@/store/toastStore';
import type { CommentData, CursorPage, PostData } from '@/types/content';
import { describeError } from '@/utils/apiErrors';
import { isUnavailable } from '@/utils/contentErrors';
import { createCoalescedRefresh } from '@/utils/imageRefresh';
import { notificationKeys } from '@/hooks/useNotifications';
import {
  appendItem,
  patchItem,
  prependItem,
  removeItem,
  replaceItem,
  withLike,
  mapItem,
  type InfiniteData,
} from '@/utils/postCache';

/**
 * Query keys. Post lists (feed, profile posts) share one prefix so a single update reaches every loaded copy of a post;
 * comments live under their own prefix, one list per post.
 */
export const postKeys = {
  lists: ['post-lists'] as const,
  feed: () => ['post-lists', 'feed'] as const,
  user: (username: string) => ['post-lists', 'user', username] as const,
  comments: (postId: string) => ['post-comments', postId] as const,
  /** One post on its own page (/posts/:id). A single PostData, not a list, so it lives outside the list prefix. */
  details: ['post-detail'] as const,
  detail: (postId: string) => ['post-detail', postId] as const,
};

type PostPages = InfiniteData<PostData>;
type CommentPages = InfiniteData<CommentData>;

export const isNotFound = (error: unknown): boolean => error instanceof ApiClientError && error.status === 404;

/* ---- cache synchronisation (exported so it can be tested against a real QueryClient) ---- */

/** The server's version of a post replaces every loaded copy: feed, profile lists, anywhere. */
export function syncPost(queryClient: QueryClient, post: PostData): void {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists }, (data) => replaceItem(data, post));
  // The post's own page, if it is loaded (returning undefined leaves a missing entry missing).
  queryClient.setQueryData<PostData>(postKeys.detail(post.id), (current) => (current ? post : undefined));
}

/** A post is gone: remove it from every loaded list (fixing profile totals) and drop its comments. */
export function dropPost(queryClient: QueryClient, postId: string): void {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists }, (data) => removeItem(data, postId));
  queryClient.removeQueries({ queryKey: postKeys.comments(postId) });
  // Its own page refetches and shows "no longer available"; the post's notifications were removed by the server too.
  void queryClient.invalidateQueries({ queryKey: postKeys.detail(postId) });
  void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
}

/** A new post appears at the top of the feed and of its author's profile list without waiting for a refetch. */
export function addCreatedPost(queryClient: QueryClient, post: PostData): void {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.feed() }, (data) => prependItem(data, post));
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.user(post.author.username) }, (data) => prependItem(data, post));
}

export function setCommentCount(queryClient: QueryClient, postId: string, commentCount: number): void {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists }, (data) => patchItem(data, postId, { commentCount }));
  queryClient.setQueryData<PostData>(postKeys.detail(postId), (current) => (current ? { ...current, commentCount } : undefined));
}

const refreshers = new WeakMap<QueryClient, () => Promise<void>>();

/**
 * Refetch the loaded post lists to get fresh image links (the old ones expired). Shared per QueryClient and
 * coalesced, so a whole page of images failing at once triggers a single refetch.
 */
export function refreshPostLists(queryClient: QueryClient): Promise<void> {
  let refresh = refreshers.get(queryClient);
  if (!refresh) {
    refresh = createCoalescedRefresh(() => Promise.all([queryClient.invalidateQueries({ queryKey: postKeys.lists }), queryClient.invalidateQueries({ queryKey: postKeys.details })]));
    refreshers.set(queryClient, refresh);
  }
  return refresh();
}

export function useRefreshPostLists(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => refreshPostLists(queryClient);
}

function dropGonePost(queryClient: QueryClient, postId: string): void {
  dropPost(queryClient, postId);
  toast.info('This post is no longer available', { description: 'It was deleted, so it has been removed from your feed.' });
}

/* ---- queries ---- */

export function usePostPages(queryKey: readonly unknown[], fetchPage: (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<PostData>>) {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** One post for /posts/:id. A missing post (404) or a malformed id (422) will not appear on retry. */
export function usePost(postId: string) {
  return useQuery({
    queryKey: postKeys.detail(postId),
    queryFn: ({ signal }) => contentApi.getPost(postId, signal),
    retry: (failures, error) => !isUnavailable(error) && failures < 2,
  });
}

export function useComments(postId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: postKeys.comments(postId),
    queryFn: ({ pageParam, signal }) => contentApi.comments(postId, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    retry: (failures, error) => !isNotFound(error) && failures < 2,
  });
}

/* ---- post mutations ---- */

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ content, imageIds }: { content: string; imageIds: readonly string[] }) => contentApi.createPost(content, imageIds),
    onSuccess: (post) => addCreatedPost(queryClient, post),
  });
}

export function useUpdatePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ content, imageIds }: { content: string; imageIds?: readonly string[] }) => contentApi.updatePost(postId, content, imageIds),
    onSuccess: (post) => syncPost(queryClient, post),
    onError: (error) => {
      if (isNotFound(error)) dropGonePost(queryClient, postId);
    },
  });
}

export function useDeletePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => contentApi.deletePost(postId),
    onSuccess: () => {
      dropPost(queryClient, postId);
      toast.success('Post deleted');
    },
    onError: (error) => {
      // Already deleted elsewhere: the end state is what the user wanted.
      if (isNotFound(error)) dropPost(queryClient, postId);
      else toast.error('Could not delete the post', { description: describeError(error) });
    },
  });
}

/** Like / unlike. The heart and the count change at once; the server's answer then replaces them (or the change is undone). */
export function useToggleLike(postId: string) {
  const queryClient = useQueryClient();
  const apply = (liked: boolean) =>
    queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists }, (data) => mapItem(data, postId, (post) => withLike(post, liked)));

  return useMutation({
    mutationFn: (like: boolean) => (like ? contentApi.like(postId) : contentApi.unlike(postId)),
    onMutate: (like) => {
      apply(like);
      queryClient.setQueryData<PostData>(postKeys.detail(postId), (current) => (current ? withLike(current, like) : undefined));
    },
    onSuccess: (post) => syncPost(queryClient, post),
    onError: (error, like) => {
      if (isNotFound(error)) {
        dropGonePost(queryClient, postId);
        return;
      }
      apply(!like);
      queryClient.setQueryData<PostData>(postKeys.detail(postId), (current) => (current ? withLike(current, !like) : undefined));
      toast.error(like ? 'Could not like the post' : 'Could not remove your like', { description: describeError(error) });
    },
  });
}

/* ---- comment mutations ---- */

export function useCreateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => contentApi.createComment(postId, content),
    onSuccess: ({ comment, commentCount }) => {
      const key = postKeys.comments(postId);
      const before = queryClient.getQueryData<CommentPages>(key);
      queryClient.setQueryData<CommentPages>(key, (data) => appendItem(data, comment));
      setCommentCount(queryClient, postId, commentCount);
      // Older comments are still unloaded: the new one belongs after them, so it is not shown out of order.
      if (before && before.pages[before.pages.length - 1]?.nextCursor) {
        toast.success('Comment posted', { description: 'Show more comments to see it.' });
      }
    },
    onError: (error) => {
      if (isNotFound(error)) dropGonePost(queryClient, postId);
    },
  });
}

export function useUpdateComment(postId: string, commentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => contentApi.updateComment(commentId, content),
    onSuccess: (comment) => queryClient.setQueryData<CommentPages>(postKeys.comments(postId), (data) => replaceItem(data, comment)),
    onError: (error) => {
      if (isNotFound(error)) {
        queryClient.setQueryData<CommentPages>(postKeys.comments(postId), (data) => removeItem(data, commentId));
        void queryClient.invalidateQueries({ queryKey: postKeys.lists });
      }
    },
  });
}

export function useDeleteComment(postId: string, commentId: string) {
  const queryClient = useQueryClient();
  const removeLocally = () => queryClient.setQueryData<CommentPages>(postKeys.comments(postId), (data) => removeItem(data, commentId));
  return useMutation({
    mutationFn: () => contentApi.deleteComment(commentId),
    onSuccess: ({ commentCount }) => {
      removeLocally();
      setCommentCount(queryClient, postId, commentCount);
    },
    onError: (error) => {
      if (isNotFound(error)) {
        removeLocally();
        void queryClient.invalidateQueries({ queryKey: postKeys.lists });
      } else {
        toast.error('Could not delete the comment', { description: describeError(error) });
      }
    },
  });
}
