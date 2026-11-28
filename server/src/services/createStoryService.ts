import type { Database } from '../db/prisma.js';
import { PrismaProfileRepository } from '../repositories/prismaProfileRepository.js';
import { PrismaStoryRepository } from '../repositories/prismaStoryRepository.js';
import type { ImageUrlSigner } from './imageUrlSigner.js';
import { StoryService, type StoryServiceOptions } from './storyService.js';

/** `urls` is the signer from the content services, so story pictures use the same signed links as post images. */
export function createStoryService(database: Database, urls: ImageUrlSigner, options: StoryServiceOptions = {}): StoryService {
  return new StoryService(new PrismaStoryRepository(database), new PrismaProfileRepository(database), urls, options);
}
