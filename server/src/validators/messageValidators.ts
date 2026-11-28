import { z } from 'zod';
import {
  CONVERSATION_MAX_PAGE_SIZE,
  CONVERSATION_PAGE_SIZE,
  MESSAGE_MAX_LENGTH,
  MESSAGE_MAX_PAGE_SIZE,
  MESSAGE_PAGE_SIZE,
} from '../config/messages.js';
import { USERNAME_PATTERN } from './profileValidators.js';

const pageSize = (max: number, fallback: number) =>
  z.coerce.number().int('Limit must be a whole number').min(1, 'Limit must be at least 1').max(max, `Limit must be ${max} or fewer`).default(fallback);

export const conversationListQuerySchema = z.object({
  cursor: z.string().max(100, 'Invalid cursor').optional(),
  limit: pageSize(CONVERSATION_MAX_PAGE_SIZE, CONVERSATION_PAGE_SIZE),
});

export const messageListQuerySchema = z.object({
  cursor: z.string().max(40, 'Invalid cursor').optional(),
  limit: pageSize(MESSAGE_MAX_PAGE_SIZE, MESSAGE_PAGE_SIZE),
});

export const conversationIdParamSchema = z.object({ id: z.string().uuid('Invalid id') });

export const openConversationBodySchema = z.object({
  username: z.string({ required_error: 'Username is required' }).trim().toLowerCase().min(3).max(30).regex(USERNAME_PATTERN, 'Invalid username'),
});

export const sendMessageBodySchema = z.object({
  body: z
    .string({ required_error: 'Write a message first.' })
    .trim()
    .min(1, 'Write a message first.')
    .max(MESSAGE_MAX_LENGTH, `Messages can be up to ${MESSAGE_MAX_LENGTH} characters`)
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/\u0000/.test(value), 'Messages cannot contain null characters'),
  clientId: z.string({ required_error: 'clientId is required' }).uuid('clientId must be a UUID'),
});

export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>;
export type MessageListQuery = z.infer<typeof messageListQuerySchema>;
export type SendMessageBody = z.infer<typeof sendMessageBodySchema>;
