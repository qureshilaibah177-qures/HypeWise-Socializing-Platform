import type { Database } from '../db/prisma.js';
import { PrismaMessageRepository } from '../repositories/prismaMessageRepository.js';
import { PrismaProfileRepository } from '../repositories/prismaProfileRepository.js';
import { MessageService, type MessageServiceOptions } from './messageService.js';

export function createMessageService(database: Database, options: MessageServiceOptions = {}): MessageService {
  return new MessageService(new PrismaMessageRepository(database), new PrismaProfileRepository(database), options);
}
