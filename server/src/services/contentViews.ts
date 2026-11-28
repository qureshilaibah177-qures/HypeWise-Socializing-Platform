import type { AuthorSummary, CommentRecord, PostRecord } from '../repositories/contentTypes.js';
import type { AuthorView, CommentView, PostView } from '../types/content.js';
import type { ImageUrlSigner } from './imageUrlSigner.js';
import { imagePath } from './profileViews.js';

export function toAuthorView(author: AuthorSummary): AuthorView {
  return {
    id: author.id,
    username: author.username,
    firstName: author.firstName,
    lastName: author.lastName,
    avatarUrl: imagePath(author.id, 'avatar', author.avatarUpdatedAt),
  };
}

export const wasEdited = (createdAt: Date, updatedAt: Date): boolean => updatedAt.getTime() !== createdAt.getTime();

export function toPostView(record: PostRecord, viewerId: string, signer: ImageUrlSigner): PostView {
  return {
    id: record.id,
    content: record.content,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    isEdited: wasEdited(record.createdAt, record.updatedAt),
    author: toAuthorView(record.author),
    likeCount: record.likeCount,
    commentCount: record.commentCount,
    images: record.images.map((image) => ({ id: image.id, url: signer.url(image.id) })),
    likedByViewer: record.likedByViewer,
    isMine: record.author.id === viewerId,
  };
}

export function toCommentView(record: CommentRecord, viewerId: string): CommentView {
  return {
    id: record.id,
    postId: record.postId,
    content: record.content,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    isEdited: wasEdited(record.createdAt, record.updatedAt),
    author: toAuthorView(record.author),
    isMine: record.author.id === viewerId,
  };
}
