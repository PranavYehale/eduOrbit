// Runs before each e2e test file: point the app at the isolated test database & storage.
import path from 'node:path';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://eduorbit:eduorbit@localhost:5432/eduorbit_test';
process.env.APP_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = path.resolve(__dirname, '../.test-storage');
process.env.EMAIL_DRIVER = 'log';
process.env.CLAMAV_HOST = '';
