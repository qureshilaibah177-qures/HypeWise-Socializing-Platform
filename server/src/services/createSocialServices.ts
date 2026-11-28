import type { Database } from '../db/prisma.js';
import { PrismaFollowRepository } from '../repositories/prismaFollowRepository.js';
import { PrismaProfileRepository } from '../repositories/prismaProfileRepository.js';
import type { FollowRepository, ProfileRepository } from '../repositories/socialTypes.js';
import { FollowService } from './followService.js';
import type { NotificationRecorder } from './notificationService.js';
import { ProfileService } from './profileService.js';

export interface SocialServices {
  profiles: ProfileService;
  follows: FollowService;
}

/** Wires the services to any repositories (Prisma in production, in-memory fakes in tests). */
export function createSocialServicesFrom(profileRepository: ProfileRepository, followRepository: FollowRepository, notifier?: NotificationRecorder): SocialServices {
  const profiles = new ProfileService(profileRepository, followRepository);
  return { profiles, follows: new FollowService(profileRepository, followRepository, profiles.views, notifier) };
}

export function createSocialServices(database: Database, notifier?: NotificationRecorder): SocialServices {
  return createSocialServicesFrom(new PrismaProfileRepository(database), new PrismaFollowRepository(database), notifier);
}
