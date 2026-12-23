import { config } from './config.ts';
import { db } from './db.ts';
import type { Db } from './db.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export function fail(status: number, message: string): never { throw new HttpError(status, message); }

export function text(value: unknown, label: string, max = 150, required = true): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) fail(400, `${label} is required.`);
  if (s.length > max) fail(400, `${label} must be at most ${max} characters.`);
  return s;
}
export function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (!allowed.includes(value as T)) fail(400, `Choose a valid ${label}.`);
  return value as T;
}
export function int(value: unknown, label: string, min: number, max: number): number {
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < min || n > max) fail(400, `${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
export function date(value: unknown, label: string): string {
  const s = String(value ?? '');
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
    fail(400, `${label} must be a valid date.`);
  return s;
}
export function id(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) fail(404, 'Record not found.');
  return n;
}
export function email(value: unknown, required = false): string {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (required && !s) fail(400, 'Email address is required.');
  if (s && (s.length > 120 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s))) fail(400, 'Enter a valid email address.');
  return s;
}
/** Local calendar date, offset by a number of days. */
export function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const queueEmail = (to: string, subject: string, body: string, link: string, conn: Db = db) =>
  conn.run('INSERT INTO email_outbox (to_email,subject,body,link) VALUES (?,?,?,?)', [to, subject.slice(0, 200), body.slice(0, 600), link]);

/** Adds an in-app notification; also queues an email when SMTP is configured. A repeated dedupe key is ignored. */
export async function notify(userId: number, message: string, link: string, conn: Db = db, dedupe: string | null = null) {
  const note = message.slice(0, 300);
  const added = await conn.run('INSERT IGNORE INTO notifications (user_id,text,link,dedupe) VALUES (?,?,?,?)', [userId, note, link, dedupe]);
  if (!added.affectedRows || !config.smtp.host) return;
  const user = await conn.one(`SELECT email FROM users WHERE id=? AND active=1 AND email<>'' AND email_notifications=1`, [userId]);
  if (user) await queueEmail(user.email, `EPES & ERMS: ${note}`, note, link, conn);
}
export async function notifyRoles(roles: string[], message: string, link: string, dedupe: string | null = null) {
  for (const u of await db.all('SELECT id FROM users WHERE active=1 AND role IN (?)', [roles])) await notify(u.id, message, link, db, dedupe);
}
export const audit = (userId: number | null, action: string, entity: string, entityId: number | null, detail: string, conn: Db = db) =>
  conn.run('INSERT INTO audit_log (user_id,action,entity,entity_id,detail) VALUES (?,?,?,?,?)', [userId, action, entity, entityId, detail.slice(0, 300)]);
