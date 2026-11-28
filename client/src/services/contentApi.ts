import type { CommentData, CreatedComment, CursorPage, DeletedComment, PostData, StagedImage } from '@/types/content';
import { api } from './api';

export const PAGE_SIZE = 10;

function pageQuery(cursor: string | undefined): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

const post = (id: string) => `/posts/${encodeURIComponent(id)}`;

export const contentApi = {
  getPost: (id: string, signal?: AbortSignal) => api.get<PostData>(post(id), signal),
  feed: (cursor: string | undefined, signal?: AbortSignal) => api.get<CursorPage<PostData>>(`/posts/feed?${pageQuery(cursor)}`, signal),
  userPosts: (username: string, cursor: string | undefined, signal?: AbortSignal) =>
    api.get<CursorPage<PostData>>(`/users/${encodeURIComponent(username)}/posts?${pageQuery(cursor)}`, signal),
  /** `imageIds` are uploaded images (uploadImage); a text-only post sends exactly what it did before images existed. */
  createPost: (content: string, imageIds: readonly string[] = []) =>
    api.post<PostData>('/posts', imageIds.length > 0 ? { content, imageIds } : { content }),
  /** `imageIds` omitted leaves the post's images alone; given, it is the complete, ordered list (images left out are deleted). */
  updatePost: (id: string, content: string, imageIds?: readonly string[]) =>
    api.patch<PostData>(post(id), imageIds === undefined ? { content } : { content, imageIds }),
  /** Stores one processed image (a JPEG Blob) for the signed-in user. It joins a post when its id is sent with the post. */
  uploadImage: (image: Blob, signal?: AbortSignal) => api.post<StagedImage>('/post-images', image, signal),
  /** Removes an uploaded image that is not part of a post. */
  discardImage: (id: string) => api.delete<void>(`/post-images/${encodeURIComponent(id)}`),
  deletePost: (id: string) => api.delete<void>(post(id)),
  like: (id: string) => api.put<PostData>(`${post(id)}/like`),
  unlike: (id: string) => api.delete<PostData>(`${post(id)}/like`),
  comments: (postId: string, cursor: string | undefined, signal?: AbortSignal) =>
    api.get<CursorPage<CommentData>>(`${post(postId)}/comments?${pageQuery(cursor)}`, signal),
  createComment: (postId: string, content: string) => api.post<CreatedComment>(`${post(postId)}/comments`, { content }),
  updateComment: (id: string, content: string) => api.patch<CommentData>(`/comments/${encodeURIComponent(id)}`, { content }),
  deleteComment: (id: string) => api.delete<DeletedComment>(`/comments/${encodeURIComponent(id)}`),
};
