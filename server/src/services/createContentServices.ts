import type { Database } from '../db/prisma.js';
import type { CommentRepository, PostImageRepository, PostRepository } from '../repositories/contentTypes.js';
import { PrismaCommentRepository } from '../repositories/prismaCommentRepository.js';
import { PrismaPostImageRepository } from '../repositories/prismaPostImageRepository.js';
import { PrismaPostRepository } from '../repositories/prismaPostRepository.js';
import { PrismaProfileRepository } from '../repositories/prismaProfileRepository.js';
import type { ProfileRepository } from '../repositories/socialTypes.js';
import { CommentService } from './commentService.js';
import { ImageUrlSigner } from './imageUrlSigner.js';
import type { NotificationRecorder } from './notificationService.js';
import { PostImageService } from './postImageService.js';
import { PostService } from './postService.js';

export interface ContentServices {
  posts: PostService;
  comments: CommentService;
  images: PostImageService;
  /** Verifies links on the public image route; also used by PostService to create them. */
  urls: ImageUrlSigner;
}

/** Wires the services to any repositories (Prisma in production, in-memory fakes in tests). */
export function createContentServicesFrom(
  posts: PostRepository,
  comments: CommentRepository,
  profiles: ProfileRepository,
  images: PostImageRepository,
  urls: ImageUrlSigner,
  notifier?: NotificationRecorder,
): ContentServices {
  return { posts: new PostService(posts, profiles, urls, notifier), comments: new CommentService(comments, posts, notifier), images: new PostImageService(images), urls };
}

/** `signingSecret` is the JWT access secret; the image-link key is derived from it, never the secret itself. */
export function createContentServices(database: Database, signingSecret: string, notifier?: NotificationRecorder): ContentServices {
  return createContentServicesFrom(
    new PrismaPostRepository(database),
    new PrismaCommentRepository(database),
    new PrismaProfileRepository(database),
    new PrismaPostImageRepository(database),
    new ImageUrlSigner(signingSecret),
    notifier,
  );
}
