import type { Request, Response } from 'express';
import type { MessageService } from '../services/messageService.js';
import { AppError } from '../utils/errors.js';
import type { ConversationListQuery, MessageListQuery, SendMessageBody } from '../validators/messageValidators.js';

type Handler = (req: Request, res: Response) => Promise<void>;

/** The signed-in user. Nothing here accepts a user id for "who is acting". */
function viewerId(req: Request): string {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth.userId;
}

const idOf = (req: Request): string => req.params['id'] ?? '';

export function createMessageController(messages: MessageService) {
  const list: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as ConversationListQuery;
    res.json({ data: await messages.list(viewerId(req), cursor, limit) });
  };
  const unreadCount: Handler = async (req, res) => {
    res.json({ data: await messages.unreadCount(viewerId(req)) });
  };
  const open: Handler = async (req, res) => {
    const { username } = req.body as { username: string };
    res.json({ data: await messages.open(viewerId(req), username) });
  };
  const get: Handler = async (req, res) => {
    res.json({ data: await messages.get(viewerId(req), idOf(req)) });
  };
  const history: Handler = async (req, res) => {
    const { cursor, limit } = req.query as unknown as MessageListQuery;
    res.json({ data: await messages.history(viewerId(req), idOf(req), cursor, limit) });
  };
  const send: Handler = async (req, res) => {
    const { body, clientId } = req.body as SendMessageBody;
    res.status(201).json({ data: await messages.send(viewerId(req), idOf(req), body, clientId) });
  };
  const markRead: Handler = async (req, res) => {
    res.json({ data: await messages.markRead(viewerId(req), idOf(req)) });
  };
  return { list, unreadCount, open, get, history, send, markRead };
}
