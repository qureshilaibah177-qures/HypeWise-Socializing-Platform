import type { Database } from '../db/prisma.js';
import { PrismaNotificationRepository } from '../repositories/prismaNotificationRepository.js';
import { NotificationService, type NotificationServiceOptions } from './notificationService.js';

export function createNotificationService(database: Database, options: NotificationServiceOptions = {}): NotificationService {
  return new NotificationService(new PrismaNotificationRepository(database), options);
}
