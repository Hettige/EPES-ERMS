import { db } from './db.ts';
import type { User } from '../shared/constants.ts';
import { fail } from './util.ts';

export const isOffice = (u: User) => u.role === 'admin' || u.role === 'officer';

/** SQL condition limiting a users alias to the people this user may see. */
export function peopleScope(u: User, alias = 'u'): [string, unknown[]] {
  if (isOffice(u)) return ['1=1', []];
  return [`(${alias}.id=? OR ${alias}.manager_id=?)`, [u.id, u.id]];
}

export async function person(u: User, personId: number) {
  const [where, params] = peopleScope(u);
  const row = await db.one(`SELECT u.id, u.role, u.manager_id AS managerId, u.active, u.first_name AS firstName, u.last_name AS lastName
    FROM users u WHERE u.id=? AND ${where}`, [personId, ...params]);
  if (!row) fail(404, 'Person not found.');
  return row;
}
/** True when the user supervises the person (or is an administrator). */
export const supervises = (u: User, p: { id: number; managerId: number | null }) =>
  u.role === 'admin' || (p.managerId === u.id && p.id !== u.id);

/** Which records a user may open. Aliases: r = records, o = owner (users). */
export function recordScope(u: User): [string, unknown[]] {
  if (isOffice(u)) return ['1=1', []];
  return [`(r.created_by=? OR (r.owner_id=? AND r.confidentiality<>'restricted')
    OR (o.manager_id=? AND r.confidentiality<>'restricted')
    OR (r.owner_id IS NULL AND r.confidentiality IN ('public','internal') AND r.status='active'))`, [u.id, u.id, u.id]];
}
