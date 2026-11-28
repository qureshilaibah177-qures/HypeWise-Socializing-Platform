import { z } from 'zod';
import { NOTIFICATION_MAX_PAGE_SIZE, NOTIFICATION_PAGE_SIZE } from '../config/notifications.js';

export const notificationListQuerySchema = z.object({
  cursor: z.string().max(100, 'Invalid cursor').optional(),
  limit: z.coerce
    .number()
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(NOTIFICATION_MAX_PAGE_SIZE, `Limit must be ${NOTIFICATION_MAX_PAGE_SIZE} or fewer`)
    .default(NOTIFICATION_PAGE_SIZE),
});

export const notificationIdParamSchema = z.object({ id: z.string().uuid('Invalid id') });

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
