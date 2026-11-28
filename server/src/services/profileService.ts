import { UniqueViolationError } from '../repositories/types.js';
import type { FollowRepository, ImageKind, ProfilePatch, ProfileRepository, StoredImage } from '../repositories/socialTypes.js';
import type { Page, ProfileView, UserCard } from '../types/profile.js';
import { AppError } from '../utils/errors.js';
import { RESERVED_USERNAMES } from '../utils/reservedUsernames.js';
import { ALLOWED_IMAGE_TYPES, detectImageType, IMAGE_LIMITS, type ImageMime } from './imageValidation.js';
import { ProfileViews } from './profileViews.js';

export const USERNAME_TAKEN_MESSAGE = 'This username is already taken.';
const MAX_SEARCH_TERMS = 4;

export interface PageRequest {
  page: number;
  pageSize: number;
}

/** Wildcards and escapes are removed so a search term can only ever match literally. */
export function searchTerms(query: string): string[] {
  return query
    .replace(/[%_[\]\\^]/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length > 0)
    .slice(0, MAX_SEARCH_TERMS);
}

export function toPage<T>(items: T[], total: number, request: PageRequest): Page<T> {
  return {
    items,
    page: request.page,
    pageSize: request.pageSize,
    total,
    hasMore: (request.page - 1) * request.pageSize + items.length < total,
  };
}

export const offsetOf = (request: PageRequest): number => (request.page - 1) * request.pageSize;

/** Reading and editing profiles, profile images and user search. Every write is scoped to the signed-in user's own id. */
export class ProfileService {
  readonly views: ProfileViews;

  constructor(
    private readonly profiles: ProfileRepository,
    follows: FollowRepository,
  ) {
    this.views = new ProfileViews(follows);
  }

  async getMyProfile(viewerId: string): Promise<ProfileView> {
    const record = await this.profiles.findById(viewerId);
    // A valid token for a user that no longer exists or was deactivated.
    if (!record) throw AppError.unauthenticated();
    return this.views.view(record, viewerId);
  }

  async getProfile(viewerId: string, username: string): Promise<ProfileView> {
    const record = await this.profiles.findByUsername(username);
    if (!record) throw AppError.notFound('This profile does not exist.');
    return this.views.view(record, viewerId);
  }

  /** `patch` is already validated and normalised by the request validator. The target is always the viewer. */
  async updateMyProfile(viewerId: string, patch: ProfilePatch): Promise<ProfileView> {
    if (patch.username !== undefined) {
      if (RESERVED_USERNAMES.has(patch.username)) throw this.usernameTaken();
      const owner = await this.profiles.findByUsername(patch.username);
      if (owner && owner.id !== viewerId) throw this.usernameTaken();
    }

    try {
      const record = await this.profiles.update(viewerId, patch);
      return this.views.view(record, viewerId);
    } catch (error) {
      // Two people claiming the same username at once: the database unique index decides.
      if (error instanceof UniqueViolationError) throw this.usernameTaken();
      throw error;
    }
  }

  async saveMyImage(viewerId: string, kind: ImageKind, bytes: Uint8Array, declaredType: string): Promise<ProfileView> {
    if (bytes.byteLength === 0) throw AppError.validation('The image is empty.');
    if (bytes.byteLength > IMAGE_LIMITS[kind]) {
      throw new AppError(413, 'PAYLOAD_TOO_LARGE', `The image must be ${IMAGE_LIMITS[kind] / (1024 * 1024)} MB or smaller.`);
    }

    const actual = detectImageType(bytes);
    const declared = declaredType.split(';')[0]?.trim().toLowerCase();
    if (!actual || !ALLOWED_IMAGE_TYPES.includes(actual) || actual !== (declared as ImageMime | undefined)) {
      throw new AppError(415, 'VALIDATION_ERROR', 'Upload a JPEG, PNG or WebP image.');
    }

    const record = await this.profiles.setImage(viewerId, kind, { contentType: actual, data: bytes });
    return this.views.view(record, viewerId);
  }

  async removeMyImage(viewerId: string, kind: ImageKind): Promise<ProfileView> {
    const record = await this.profiles.removeImage(viewerId, kind);
    return this.views.view(record, viewerId);
  }

  /** Public: image tags cannot send an Authorization header. Only the bytes and type are returned. */
  getImage(userId: string, kind: ImageKind): Promise<StoredImage | null> {
    return this.profiles.getImage(userId, kind);
  }

  async search(viewerId: string, query: string, request: PageRequest): Promise<Page<UserCard>> {
    const terms = searchTerms(query);
    if (terms.length === 0) return toPage([], 0, request);

    const { items, total } = await this.profiles.search(terms, offsetOf(request), request.pageSize);
    return toPage(await this.views.cards(items, viewerId), total, request);
  }

  private usernameTaken(): AppError {
    return AppError.conflict(USERNAME_TAKEN_MESSAGE, [{ field: 'username', message: USERNAME_TAKEN_MESSAGE }]);
  }
}
