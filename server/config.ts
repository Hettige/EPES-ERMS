import path from 'node:path';
import fs from 'node:fs';

export const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const config = {
  port: Number(process.env.PORT ?? 4002),
  /** Keep 127.0.0.1 behind a reverse proxy on the same machine. */
  host: process.env.HOST || '127.0.0.1',
  uploadDir: path.resolve(root, process.env.UPLOAD_DIR ?? 'uploads'),
  demoData: process.env.DEMO_DATA !== '0',
  appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT ?? 4002}`,
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER ?? '',
    password: process.env.SMTP_PASSWORD ?? '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  },
  db: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'erms',
  },
};
