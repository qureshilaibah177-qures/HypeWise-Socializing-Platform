import type { RequestHandler } from 'express';
import type { AppConfig } from '../config/env.js';
import { getHealthStatus } from '../services/healthService.js';
import type { HealthStatus, SuccessBody } from '../types/api.js';

export function createHealthController(config: AppConfig): RequestHandler {
  return (_req, res) => {
    const body: SuccessBody<HealthStatus> = { data: getHealthStatus(config) };
    res.status(200).json(body);
  };
}
