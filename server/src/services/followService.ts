import type { FollowRepository, ProfileRepository } from '../repositories/socialTypes.js';
import type { Page, ProfileView, UserCard } from '../types/profile.js';
import { AppError } from '../utils/errors.js';
import type { NotificationRecorder } from './notificationService.js';
import { offsetOf, toPage, type PageRequest } from './profileService.js';
import type { ProfileViews } from './profileViews.js';

/**
 * Follow and unfollow. The follower is ALWAYS the signed-in user: no endpoint accepts a follower id, so one
 * user cannot create or remove another user's relationships. Both actions are idempotent.
 */
export class FollowService {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly follows: FollowRepository,
    private readonly views: ProfileViews,
    /** Phase 6: told about new followers. Optional, and never allowed to fail a follow. */
    private readonly notifier?: NotificationRecorder,
  ) {}

  async follow(viewerId: string, username: string): Promise<ProfileView> {
    const target = await this.requireTarget(username);
    if (target.id === viewerId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot follow yourself.');
    }
    // false means the relationship already existed (double click, two tabs): the end state is what was asked for.
    const created = await this.follows.follow(viewerId, target.id);
    if (created) await this.notifier?.recordFollow(viewerId, target.id);
    return this.views.view(target, viewerId);
  }

  async unfollow(viewerId: string, username: string): Promise<ProfileView> {
    const target = await this.requireTarget(username);
    if (target.id !== viewerId) await this.follows.unfollow(viewerId, target.id);
    return this.views.view(target, viewerId);
  }

  async followers(viewerId: string, username: string, request: PageRequest): Promise<Page<UserCard>> {
    const target = await this.requireTarget(username);
    const { items, total } = await this.follows.followers(target.id, offsetOf(request), request.pageSize);
    return toPage(await this.views.cards(items, viewerId), total, request);
  }

  async following(viewerId: string, username: string, request: PageRequest): Promise<Page<UserCard>> {
    const target = await this.requireTarget(username);
    const { items, total } = await this.follows.following(target.id, offsetOf(request), request.pageSize);
    return toPage(await this.views.cards(items, viewerId), total, request);
  }

  private async requireTarget(username: string) {
    const target = await this.profiles.findByUsername(username);
    if (!target) throw AppError.notFound('This profile does not exist.');
    return target;
  }
}
