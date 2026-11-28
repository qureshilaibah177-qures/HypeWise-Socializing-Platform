/** Standard success envelope: every successful JSON response is `{ data: ... }`. */
export interface SuccessBody<T> {
  data: T;
}

export interface HealthStatus {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}
