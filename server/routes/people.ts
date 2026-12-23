import { Router } from 'express';
import crypto from 'node:crypto';
import sharp from 'sharp';
import fs from 'node:fs';
import { db, transaction } from '../db.ts';
import { endOtherSessions, hashPassword, userColumns, userFrom } from '../auth.ts';
import { audit, date, email, fail, id, int, notify, oneOf, queueEmail, text } from '../util.ts';
import { isOffice, peopleScope, person, supervises } from '../access.ts';
import { checkContent, filePath, removeFile, upload } from '../upload.ts';
import { config } from '../config.ts';
import { EDUCATION_LEVELS, GENDERS, ROLES } from '../../shared/constants.ts';
import type { Role, User } from '../../shared/constants.ts';

export const people = Router();

const extra = `u.gender, u.phone, u.address, u.joined_on AS joinedOn, u.inactive_reason AS inactiveReason,
  CONCAT(m.first_name,' ',m.last_name) AS manager`;
const from = `${userFrom} LEFT JOIN users m ON m.id=u.manager_id`;
const shape = (r: any) => ({ ...r, photo: !!r.photo, active: !!r.active, mustChange: !!r.mustChange, emailNotifications: !!r.emailNotifications, name: `${r.firstName} ${r.lastName}` });

people.get('/', async (req, res) => {
  const [where, params] = peopleScope(req.user);
  res.json((await db.all(`SELECT ${userColumns}, ${extra} FROM ${from} WHERE ${where} ORDER BY u.first_name, u.last_name`, params)).map(shape));
});

async function readPerson(u: User, personId: number) {
  await person(u, personId);
  const row = await db.one(`SELECT ${userColumns}, ${extra} FROM ${from} WHERE u.id=?`, [personId]);
  return shape(row);
}

people.get('/:id', async (req, res) => {
  const pid = id(req.params.id);
  const profile = await readPerson(req.user, pid);
  const [education, experience, tasks, appraisals] = await Promise.all([
    db.all('SELECT id, level, course, institute, year, grade FROM education WHERE user_id=? ORDER BY year DESC', [pid]),
    db.all('SELECT id, employer, designation, salary, from_year AS fromYear, to_year AS toYear FROM experience WHERE user_id=? ORDER BY from_year DESC', [pid]),
    db.all(`SELECT t.id, t.title, t.status, t.due_date AS dueDate, e.total FROM tasks t LEFT JOIN task_evaluations e ON e.task_id=t.id
      WHERE t.assignee_id=? ORDER BY t.id DESC LIMIT 20`, [pid]),
    db.all(`SELECT a.id, c.name AS cycle, a.status, IF(a.status='confirmed' OR ?<>a.user_id, a.total, NULL) AS total
      FROM appraisals a JOIN cycles c ON c.id=a.cycle_id WHERE a.user_id=? ORDER BY c.start_date DESC`, [req.user.id, pid]),
  ]);
  res.json({ ...profile, education, experience, tasks, appraisals, canEdit: isOffice(req.user) || supervises(req.user, profile) });
});

/** Personal details that the person, their manager or the office may change. */
function details(b: any) {
  return {
    first_name: text(b.firstName, 'First name', 60), last_name: text(b.lastName, 'Last name', 60),
    email: email(b.email), gender: b.gender ? oneOf(b.gender, GENDERS, 'gender') : '',
    phone: text(b.phone, 'Phone', 20, false), address: text(b.address, 'Address', 200, false),
  };
}
/** Employment details: only the office and the person's manager may change these. */
async function employment(b: any, u: User) {
  const departmentId = b.departmentId ? id(b.departmentId) : null;
  if (departmentId && !(await db.one('SELECT id FROM departments WHERE id=?', [departmentId]))) fail(400, 'Choose a valid department.');
  const managerId = u.role === 'manager' ? u.id : b.managerId ? id(b.managerId) : null;
  if (managerId && !(await db.one(`SELECT id FROM users WHERE id=? AND active=1 AND role IN ('manager','admin')`, [managerId]))) fail(400, 'Choose a valid manager.');
  return {
    code: text(b.code, 'Employee code', 20), department_id: departmentId, designation: text(b.designation, 'Designation', 80, false),
    manager_id: managerId, joined_on: b.joinedOn ? date(b.joinedOn, 'Joining date') : null,
  };
}
const temporaryPassword = () => `Tmp-${crypto.randomBytes(6).toString('base64url')}9a`;

people.post('/', async (req, res) => {
  if (req.user.role === 'employee') fail(403, 'You do not have permission to do that.');
  const b = req.body;
  const role: Role = req.user.role === 'admin' ? oneOf(b.role, Object.keys(ROLES) as Role[], 'role') : 'employee';
  const username = text(b.username, 'Username', 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,}$/.test(username)) fail(400, 'Username needs at least 3 letters, numbers, dots, dashes or underscores.');
  const row = { username, role, ...details(b), ...(await employment(b, req.user)) };
  const password = temporaryPassword();
  let newId = 0;
  try {
    newId = (await db.run('INSERT INTO users SET ?, password_hash=?, must_change=1', [row, await hashPassword(password)])).insertId;
  } catch (e: any) {
    if (e.code === 'ER_DUP_ENTRY') fail(409, 'That username or employee code is already in use.');
    throw e;
  }
  await audit(req.user.id, 'person-create', 'user', newId, `${row.first_name} ${row.last_name} (${role})`);
  if (row.email && config.smtp.host)
    await queueEmail(row.email, 'ERMS: your account', `An account was created for you. Username: ${username}. Your manager or administrator will give you the temporary password.`, '/signin');
  await notify(newId, 'Welcome to ERMS. Please check that your profile is complete.', `/people/${newId}`);
  res.status(201).json({ id: newId, username, password });
});

people.put('/:id', async (req, res) => {
  const pid = id(req.params.id);
  const target = await person(req.user, pid);
  const manages = isOffice(req.user) || supervises(req.user, target);
  if (!manages && pid !== req.user.id) fail(403, 'You do not have permission to do that.');
  const row: Record<string, unknown> = details(req.body);
  // People cannot change their own employment details (administrators excepted).
  if (manages && (pid !== req.user.id || isOffice(req.user))) {
    const jobs = await employment(req.body, req.user);
    if (jobs.manager_id === pid) fail(400, 'A person cannot be their own manager.');
    Object.assign(row, jobs);
  }
  if (req.user.role === 'admin' && pid !== req.user.id && req.body.role) row.role = oneOf(req.body.role, Object.keys(ROLES) as Role[], 'role');
  if (pid === req.user.id) row.email_notifications = req.body.emailNotifications ? 1 : 0;
  try { await db.run('UPDATE users SET ? WHERE id=?', [row, pid]); }
  catch (e: any) { if (e.code === 'ER_DUP_ENTRY') fail(409, 'That employee code is already in use.'); throw e; }
  await audit(req.user.id, 'person-update', 'user', pid, `${row.first_name} ${row.last_name}`);
  res.json({ ok: true });
});

people.post('/:id/status', async (req, res) => {
  const pid = id(req.params.id);
  const target = await person(req.user, pid);
  if (pid === req.user.id || !(isOffice(req.user) || supervises(req.user, target))) fail(403, 'You do not have permission to do that.');
  if (target.role === 'admin' && req.user.role !== 'admin') fail(403, 'Only an administrator can change this account.');
  const active = !!req.body.active;
  const reason = active ? '' : text(req.body.reason, 'Reason', 200);
  await db.run('UPDATE users SET active=?, inactive_reason=? WHERE id=?', [active ? 1 : 0, reason, pid]);
  if (!active) await endOtherSessions(pid);
  await audit(req.user.id, active ? 'person-activate' : 'person-deactivate', 'user', pid, reason || 'Reactivated');
  res.json({ ok: true });
});

people.post('/:id/reset-password', async (req, res) => {
  if (req.user.role !== 'admin') fail(403, 'Only an administrator can reset passwords.');
  const pid = id(req.params.id);
  if (pid === req.user.id) fail(400, 'Use My account to change your own password.');
  const target = await db.one('SELECT username FROM users WHERE id=?', [pid]);
  if (!target) fail(404, 'Person not found.');
  const password = temporaryPassword();
  await db.run('UPDATE users SET password_hash=?, must_change=1 WHERE id=?', [await hashPassword(password), pid]);
  await endOtherSessions(pid);
  await audit(req.user.id, 'password-reset', 'user', pid, target.username);
  res.json({ username: target.username, password });
});

async function canEditHistory(u: User, pid: number) {
  const target = await person(u, pid);
  if (pid !== u.id && !isOffice(u) && !supervises(u, target)) fail(403, 'You do not have permission to do that.');
}
const year = (v: unknown, label: string) => int(v, label, 1950, new Date().getFullYear() + 8);
const history = {
  education: (b: any) => ({
    level: oneOf(b.level, EDUCATION_LEVELS, 'level'), course: text(b.course, 'Course', 120), institute: text(b.institute, 'Institute', 120),
    year: year(b.year, 'Year'), grade: text(b.grade, 'Grade', 30, false),
  }),
  experience: (b: any) => {
    const from_year = year(b.fromYear, 'From year'), to_year = b.toYear ? year(b.toYear, 'To year') : null;
    if (to_year && to_year < from_year) fail(400, 'The end year cannot be before the start year.');
    return { employer: text(b.employer, 'Employer', 120), designation: text(b.designation, 'Designation', 80), salary: text(b.salary, 'Salary', 40, false), from_year, to_year };
  },
};
for (const kind of ['education', 'experience'] as const) {
  people.post(`/:id/${kind}`, async (req, res) => {
    const pid = id(req.params.id);
    await canEditHistory(req.user, pid);
    await db.run(`INSERT INTO ${kind} SET ?`, [{ user_id: pid, ...history[kind](req.body) }]);
    await audit(req.user.id, `${kind}-add`, 'user', pid, `Added ${kind}`);
    res.status(201).json({ ok: true });
  });
  people.put(`/:id/${kind}/:item`, async (req, res) => {
    const pid = id(req.params.id);
    await canEditHistory(req.user, pid);
    const done = await db.run(`UPDATE ${kind} SET ? WHERE id=? AND user_id=?`, [history[kind](req.body), id(req.params.item), pid]);
    if (!done.affectedRows) fail(404, 'Entry not found.');
    await audit(req.user.id, `${kind}-update`, 'user', pid, `Updated ${kind}`);
    res.json({ ok: true });
  });
  people.delete(`/:id/${kind}/:item`, async (req, res) => {
    const pid = id(req.params.id);
    await canEditHistory(req.user, pid);
    await db.run(`DELETE FROM ${kind} WHERE id=? AND user_id=?`, [id(req.params.item), pid]);
    await audit(req.user.id, `${kind}-remove`, 'user', pid, `Removed ${kind}`);
    res.json({ ok: true });
  });
}

people.get('/:id/photo', async (req, res) => {
  // Faces and names are shown across the organisation, so any signed-in user may load a photo.
  const row = await db.one('SELECT photo FROM users WHERE id=?', [id(req.params.id)]);
  if (!row?.photo || !fs.existsSync(filePath(row.photo))) fail(404, 'No photo.');
  res.type('image/webp').set('Cache-Control', 'private, max-age=60').send(fs.readFileSync(filePath(row.photo)));
});

people.post('/:id/photo', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) fail(400, 'Choose a picture.');
  try {
    const pid = id(req.params.id);
    await canEditHistory(req.user, pid);
    checkContent(file);
    const stored = `${crypto.randomUUID()}.webp`;
    try {
      await sharp(fs.readFileSync(file.path)).rotate().resize(320, 320, { fit: 'cover' }).webp({ quality: 82 }).toFile(filePath(stored));
    } catch { fail(400, 'That picture could not be read.'); }
    const old = await db.one('SELECT photo FROM users WHERE id=?', [pid]);
    await db.run('UPDATE users SET photo=? WHERE id=?', [stored, pid]);
    if (old.photo) removeFile(old.photo);
    await audit(req.user.id, 'photo-update', 'user', pid, 'Profile picture changed');
    res.json({ ok: true });
  } finally {
    removeFile(file.filename);
  }
});
