import type { Request, Response } from 'express';
import type { StoryService } from '../services/storyService.js';
import { AppError } from '../utils/errors.js';
import type { CreateStoryBody, StoryFeedQuery, StoryViewersQuery } from '../validators/storyValidators.js';

type Handler = (req: Request, res: Response) => Promise<void>;

/** The signed-in user. Nothing here accepts a user id for "who is acting". */
function viewerId(req: Request): string {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth.userId;
}
const idOf = (req: Request): string => req.params['id'] ?? '';

export function createStoryController(stories: StoryService) {
  const create: Handler = async (req, res) => {
    const { imageId, caption } = req.body as CreateStoryBody;
    res.status(201).json({ data: await stories.create(viewerId(req), imageId, caption ?? null) });
  };
  const feed: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as StoryFeedQuery;
    res.json({ data: await stories.feed(viewerId(req), cursor, limit) });
  };
  const forUser: Handler = async (req, res) => {
    res.json({ data: await stories.forUser(viewerId(req), req.params['username'] ?? '') });
  };
  const remove: Handler = async (req, res) => {
    await stories.delete(viewerId(req), idOf(req));
    res.status(204).end();
  };
  const view: Handler = async (req, res) => {
    await stories.markViewed(viewerId(req), idOf(req));
    res.status(204).end();
  };
  const viewers: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as StoryViewersQuery;
    res.json({ data: await stories.viewers(viewerId(req), idOf(req), cursor, limit) });
  };
  return { create, feed, forUser, remove, view, viewers };
}
