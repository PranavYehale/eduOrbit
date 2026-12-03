import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.API_PORT ?? 4000),
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
  databaseUrl: required('DATABASE_URL'),
  appSecret: required('APP_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-only-insecure-secret-change-me'),
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 12),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
    localDir: process.env.STORAGE_LOCAL_DIR ?? './storage',
  },
  email: {
    driver: (process.env.EMAIL_DRIVER ?? 'log') as 'log',
    from: process.env.EMAIL_FROM ?? 'EduOrbit <no-reply@eduorbit.local>',
  },
  clamavHost: process.env.CLAMAV_HOST || '',
  brandName: process.env.BRAND_NAME ?? 'EduOrbit',
};

if (config.isProd && config.appSecret.length < 32) {
  throw new Error('APP_SECRET must be at least 32 characters in production');
}
