import type { Request, Response } from 'express';
import type { NotificationService } from '../services/notificationService.js';
import { AppError } from '../utils/errors.js';
import type { NotificationListQuery } from '../validators/notificationValidators.js';

type Handler = (req: Request, res: Response) => Promise<void>;

/** The signed-in user. Nothing here accepts a user id: every call is about the caller's own notifications. */
function viewerId(req: Request): string {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth.userId;
}

export function createNotificationController(notifications: NotificationService) {
  const list: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as NotificationListQuery;
    res.json({ data: await notifications.list(viewerId(req), cursor, limit) });
  };

  const unreadCount: Handler = async (req, res) => {
    res.json({ data: await notifications.unreadCount(viewerId(req)) });
  };

  const markRead: Handler = async (req, res) => {
    res.json({ data: await notifications.markRead(viewerId(req), req.params['id'] ?? '') });
  };

  const markAllRead: Handler = async (req, res) => {
    res.json({ data: await notifications.markAllRead(viewerId(req)) });
  };

  return { list, unreadCount, markRead, markAllRead };
}
