import type { HealthStatus } from '@/types/api';
import { api } from './api';

export function getHealth(signal?: AbortSignal): Promise<HealthStatus> {
  return api.get<HealthStatus>('/health', signal);
}
