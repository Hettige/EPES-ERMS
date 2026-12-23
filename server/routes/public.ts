import { Router } from 'express';
import { db } from '../db.ts';
import { email, fail, notifyRoles, text } from '../util.ts';

/** The pages anyone can use: requests for an account. */
export const open = Router();
const hits = new Map<string, number[]>();
open.use((req, _res, next) => {
  if (req.method === 'GET') return next();
  const recent = (hits.get(req.ip!) ?? []).filter((t) => t > Date.now() - 3600_000);
  if (recent.length >= 10) fail(429, 'Too many submissions. Please try again later.');
  hits.set(req.ip!, [...recent, Date.now()]);
  next();
});

open.post('/access-requests', async (req, res) => {
  const b = req.body ?? {};
  const first = text(b.firstName, 'First name', 60), last = text(b.lastName, 'Last name', 60);
  await db.run('INSERT INTO access_requests (first_name,last_name,email,message) VALUES (?,?,?,?)',
    [first, last, email(b.email, true), text(b.message, 'Message', 500, false)]);
  await notifyRoles(['admin'], `${first} ${last} asked for an account`, '/admin/inbox');
  res.status(201).json({ ok: true });
});
