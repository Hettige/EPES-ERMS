import { config } from './config.ts';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { User, Role } from '../shared/constants.ts';
import { fail } from './util.ts';

const scrypt = promisify(crypto.scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const SESSION_HOURS = 8;
const COOKIE = 'erms_session';

export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}

export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const readToken = (req: Request) =>
  req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1];

export const userColumns = `u.id, u.username, u.role, u.first_name AS firstName, u.last_name AS lastName, u.email, u.code,
  u.department_id AS departmentId, d.name AS department, u.designation, u.manager_id AS managerId, u.photo<>'' AS photo,
  u.active, u.must_change AS mustChange, u.email_notifications AS emailNotifications`;
export const userFrom = 'users u LEFT JOIN departments d ON d.id=u.department_id';
export const toUser = (row: any): User => ({ ...row, photo: !!row.photo, active: !!row.active, mustChange: !!row.mustChange, emailNotifications: !!row.emailNotifications });

export async function startSession(res: Response, userId: number) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('DELETE FROM sessions WHERE expires_at < ?', [Date.now()]);
  await db.run('INSERT INTO sessions VALUES (?,?,?)', [sha(token), userId, Date.now() + SESSION_HOURS * 3600_000]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.appUrl.startsWith('https:'), maxAge: SESSION_HOURS * 3600_000 });
}

export async function endSession(req: Request, res: Response) {
  const token = readToken(req);
  if (token) await db.run('DELETE FROM sessions WHERE token_hash=?', [sha(token)]);
  res.clearCookie(COOKIE);
}

/** Ends every other session of a user, for example after a password change. */
export async function endOtherSessions(userId: number, req?: Request) {
  const token = req && readToken(req);
  await db.run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', [userId, token ? sha(token) : '']);
}

declare global { namespace Express { interface Request { user: User } } }

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  const row = token && await db.one(
    `SELECT ${userColumns} FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN departments d ON d.id=u.department_id
     WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`, [sha(token), Date.now()]);
  if (!row) fail(401, 'Please sign in.');
  req.user = toUser(row);
  if (req.user.mustChange && !req.originalUrl.startsWith('/api/auth/')) fail(403, 'Change your temporary password first.');
  next();
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!roles.includes(req.user.role)) fail(403, 'You do not have permission to do that.');
  next();
};
