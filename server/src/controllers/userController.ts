import type { Request, Response } from 'express';
import type { FollowService } from '../services/followService.js';
import type { ProfileService } from '../services/profileService.js';
import { AppError } from '../utils/errors.js';
import type { ImageKind } from '../repositories/socialTypes.js';
import type { PaginationQuery, SearchQuery, UpdateProfileBody } from '../validators/profileValidators.js';

type Handler = (req: Request, res: Response) => Promise<void>;

/** The id of the signed-in user, set by requireAuth. Every write below is scoped to it. */
function viewerId(req: Request): string {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth.userId;
}

export function createUserController(profiles: ProfileService, follows: FollowService) {
  const getMe: Handler = async (req, res) => {
    res.json({ data: await profiles.getMyProfile(viewerId(req)) });
  };

  const updateMe: Handler = async (req, res) => {
    res.json({ data: await profiles.updateMyProfile(viewerId(req), req.body as UpdateProfileBody) });
  };

  const saveImage =
    (kind: ImageKind): Handler =>
    async (req, res) => {
      // express.raw leaves req.body as {} when the Content-Type is not an accepted image type or the body is empty.
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AppError(415, 'VALIDATION_ERROR', 'Send the image as the request body with Content-Type image/jpeg, image/png or image/webp.');
      }
      const view = await profiles.saveMyImage(viewerId(req), kind, req.body, req.headers['content-type'] ?? '');
      res.json({ data: view });
    };

  const removeImage =
    (kind: ImageKind): Handler =>
    async (req, res) => {
      res.json({ data: await profiles.removeMyImage(viewerId(req), kind) });
    };

  const search: Handler = async (req, res) => {
    const { q, page, pageSize } = req.query as unknown as SearchQuery;
    res.json({ data: await profiles.search(viewerId(req), q, { page, pageSize }) });
  };

  const getProfile: Handler = async (req, res) => {
    res.json({ data: await profiles.getProfile(viewerId(req), req.params['username'] ?? '') });
  };

  const follow: Handler = async (req, res) => {
    res.json({ data: await follows.follow(viewerId(req), req.params['username'] ?? '') });
  };

  const unfollow: Handler = async (req, res) => {
    res.json({ data: await follows.unfollow(viewerId(req), req.params['username'] ?? '') });
  };

  const followers: Handler = async (req, res) => {
    const { page, pageSize } = req.query as unknown as PaginationQuery;
    res.json({ data: await follows.followers(viewerId(req), req.params['username'] ?? '', { page, pageSize }) });
  };

  const following: Handler = async (req, res) => {
    const { page, pageSize } = req.query as unknown as PaginationQuery;
    res.json({ data: await follows.following(viewerId(req), req.params['username'] ?? '', { page, pageSize }) });
  };

  /** Public image bytes. Only the stored type and bytes are sent, never a path or any user data. */
  const image =
    (kind: ImageKind): Handler =>
    async (req, res) => {
      const stored = await profiles.getImage(req.params['userId'] ?? '', kind);
      if (!stored) throw AppError.notFound('Image not found.');
      const body = Buffer.from(stored.data);
      res.set({
        'Content-Type': stored.contentType,
        'Content-Length': String(body.length),
        'Content-Disposition': 'inline',
        'Cache-Control': 'public, max-age=86400',
        'Last-Modified': stored.updatedAt.toUTCString(),
        // Helmet defaults to same-origin, which would stop the app (another origin in development) from displaying it.
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      res.status(200).end(body);
    };

  return { getMe, updateMe, saveImage, removeImage, search, getProfile, follow, unfollow, followers, following, image };
}
