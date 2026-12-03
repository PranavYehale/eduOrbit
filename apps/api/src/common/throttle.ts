import { config } from '../config';
/** Per-route rate limit (requests per minute per client). Relaxed under NODE_ENV=test so suites can log in repeatedly. */
export const limit = (perMinute: number) => ({ default: { limit: config.isTest ? 10_000 : perMinute, ttl: 60_000 } });
