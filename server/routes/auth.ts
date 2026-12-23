import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import { config } from '../config.ts';
import { endOtherSessions, endSession, hashPassword, requireUser, sha, startSession, toUser, userColumns, userFrom, verifyPassword } from '../auth.ts';
import { audit, email, fail, notifyRoles, queueEmail, text } from '../util.ts';
import { passwordProblem } from '../../shared/constants.ts';

export const auth = Router();
const attempts = new Map<string, { count: number; until: number }>();
const LOCK_MINUTES = 5;

auth.post('/login', async (req, res) => {
  const username = text(req.body?.username, 'Username or email', 120).toLowerCase();
  const password = String(req.body?.password ?? '');
  const key = `${req.ip}|${username}`;
  const entry = attempts.get(key);
  if (entry && entry.count >= 5 && entry.until > Date.now()) fail(429, `Too many attempts. Try again in ${LOCK_MINUTES} minutes.`);
  const row = await db.one(`SELECT ${userColumns}, u.password_hash AS hash FROM ${userFrom} WHERE u.username=? OR (u.email=? AND u.email<>'')
    ORDER BY u.username=? DESC LIMIT 1`, [username, username, username]);
  if (!row || !row.active || password.length > 200 || !(await verifyPassword(password, row.hash))) {
    const count = entry && entry.until > Date.now() ? entry.count + 1 : 1;
    attempts.set(key, { count, until: Date.now() + LOCK_MINUTES * 60_000 });
    fail(401, 'Incorrect username or password.');
  }
  attempts.delete(key);
  const { hash: _hash, ...user } = row;
  await startSession(res, user.id);
  await audit(user.id, 'sign-in', 'user', user.id, user.username);
  res.json(toUser(user));
});

/** Always answers the same way, so it does not reveal which accounts exist. */
auth.post('/forgot', async (req, res) => {
  const address = email(req.body?.email, true);
  const user = await db.one('SELECT id, username FROM users WHERE email=? AND active=1', [address]);
  if (user && config.smtp.host) {
    const token = crypto.randomBytes(32).toString('hex');
    await db.run('DELETE FROM reset_tokens WHERE user_id=? OR expires_at<?', [user.id, Date.now()]);
    await db.run('INSERT INTO reset_tokens VALUES (?,?,?)', [sha(token), user.id, Date.now() + 3600_000]);
    await queueEmail(address, 'EPES & ERMS: reset your password', 'Use this link within one hour to set a new password. If you did not ask for it, ignore this message.', `/reset?token=${token}`);
  } else if (user) {
    await notifyRoles(['admin'], `${user.username} asked for a password reset`, `/people/${user.id}`, `reset-${user.id}-${new Date().toDateString()}`);
  }
  if (user) await audit(user.id, 'password-forgot', 'user', user.id, user.username);
  res.json({ emailed: !!config.smtp.host });
});

auth.post('/reset', async (req, res) => {
  const next = String(req.body?.next ?? '');
  const problem = passwordProblem(next);
  if (problem) fail(400, problem);
  const token = sha(String(req.body?.token ?? ''));
  const row = await db.one('SELECT user_id AS userId FROM reset_tokens WHERE token_hash=? AND expires_at>?', [token, Date.now()]);
  if (!row) fail(400, 'This reset link is no longer valid. Ask for a new one.');
  await db.run('UPDATE users SET password_hash=?, must_change=0 WHERE id=?', [await hashPassword(next), row.userId]);
  await db.run('DELETE FROM reset_tokens WHERE user_id=?', [row.userId]);
  await endOtherSessions(row.userId);
  await audit(row.userId, 'password-reset', 'user', row.userId, 'Reset by emailed link');
  res.json({ ok: true });
});

auth.post('/logout', async (req, res) => { await endSession(req, res); res.json({ ok: true }); });
auth.get('/me', requireUser, (req, res) => { res.json(req.user); });

auth.put('/password', requireUser, async (req, res) => {
  const current = String(req.body?.current ?? '');
  const next = String(req.body?.next ?? '');
  const problem = passwordProblem(next);
  if (problem) fail(400, problem);
  const row = await db.one('SELECT password_hash AS hash FROM users WHERE id=?', [req.user.id]);
  if (!(await verifyPassword(current, row.hash))) fail(400, 'The current password is incorrect.');
  if (current === next) fail(400, 'Choose a password you have not been using.');
  await db.run('UPDATE users SET password_hash=?, must_change=0 WHERE id=?', [await hashPassword(next), req.user.id]);
  await endOtherSessions(req.user.id, req);
  await audit(req.user.id, 'password-change', 'user', req.user.id, req.user.username);
  res.json({ ok: true });
});
