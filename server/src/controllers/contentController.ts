import type { Request, Response } from 'express';
import type { ContentServices } from '../services/createContentServices.js';
import { AppError } from '../utils/errors.js';
import type { CommentBody, CursorQuery, PostBody, UpdatePostBody } from '../validators/contentValidators.js';

type Handler = (req: Request, res: Response) => Promise<void>;

/** The id of the signed-in user, set by requireAuth. Every write below is scoped to it; no endpoint accepts a user id for likes or authorship. */
function viewerId(req: Request): string {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth.userId;
}

const idParam = (req: Request): string => req.params['id'] ?? '';

export function createContentController({ posts, comments }: ContentServices) {
  const createPost: Handler = async (req, res) => {
    const body = req.body as PostBody;
    res.status(201).json({ data: await posts.create(viewerId(req), body.content, body.imageIds ?? []) });
  };

  const feed: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as CursorQuery;
    res.json({ data: await posts.feed(viewerId(req), cursor, limit) });
  };

  const userPosts: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as CursorQuery;
    res.json({ data: await posts.byUsername(viewerId(req), req.params['username'] ?? '', cursor, limit) });
  };

  const getPost: Handler = async (req, res) => {
    res.json({ data: await posts.get(viewerId(req), idParam(req)) });
  };

  const updatePost: Handler = async (req, res) => {
    const body = req.body as UpdatePostBody;
    res.json({ data: await posts.update(viewerId(req), idParam(req), body.content, body.imageIds) });
  };

  const deletePost: Handler = async (req, res) => {
    await posts.delete(viewerId(req), idParam(req));
    res.status(204).end();
  };

  const likePost: Handler = async (req, res) => {
    res.json({ data: await posts.like(viewerId(req), idParam(req)) });
  };

  const unlikePost: Handler = async (req, res) => {
    res.json({ data: await posts.unlike(viewerId(req), idParam(req)) });
  };

  const listComments: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as CursorQuery;
    res.json({ data: await comments.list(viewerId(req), idParam(req), cursor, limit) });
  };

  const createComment: Handler = async (req, res) => {
    res.status(201).json({ data: await comments.create(viewerId(req), idParam(req), (req.body as CommentBody).content) });
  };

  const updateComment: Handler = async (req, res) => {
    res.json({ data: await comments.update(viewerId(req), idParam(req), (req.body as CommentBody).content) });
  };

  const deleteComment: Handler = async (req, res) => {
    res.json({ data: await comments.delete(viewerId(req), idParam(req)) });
  };

  return { createPost, feed, userPosts, getPost, updatePost, deletePost, likePost, unlikePost, listComments, createComment, updateComment, deleteComment };
}
