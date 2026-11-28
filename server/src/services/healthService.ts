import type { AppConfig } from '../config/env.js';
import type { HealthStatus } from '../types/api.js';

/**
 * Liveness status of the API process itself.
 * Database connectivity is deliberately not reported yet: Prisma and SQL Server arrive in a later phase,
 * and this endpoint must not claim a dependency that does not exist.
 */
export function getHealthStatus(config: AppConfig): HealthStatus {
  return {
    status: 'ok',
    service: config.serviceName,
    version: config.version,
    environment: config.env,
    uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    timestamp: new Date().toISOString(),
  };
}
