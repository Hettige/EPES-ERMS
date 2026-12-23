import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { config } from '../config.ts';
import { audit, date, fail, id, int, notify, oneOf, text } from '../util.ts';
import { openDrafts } from './appraisals.ts';

export const admin = Router();
admin.use((req, _res, next) => {
  const officeMayUse = /^\/(categories|cycles)/.test(req.path) && req.user.role === 'officer';
  if (req.user.role !== 'admin' && !officeMayUse) fail(403, 'You do not have permission to do that.');
  next();
});

const duplicate = (message: string) => (e: any): never => { if (e.code === 'ER_DUP_ENTRY') fail(409, message); throw e; };

admin.post('/departments', async (req, res) => {
  const name = text(req.body.name, 'Department name', 80);
  await db.run('INSERT INTO departments (name) VALUES (?)', [name]).catch(duplicate('That department already exists.'));
  await audit(req.user.id, 'department-add', 'department', null, name);
  res.status(201).json({ ok: true });
});
admin.delete('/departments/:id', async (req, res) => {
  const did = id(req.params.id);
  const used = await db.one('SELECT (SELECT COUNT(*) FROM users WHERE department_id=?) + (SELECT COUNT(*) FROM events WHERE department_id=?) AS n', [did, did]);
  if (used.n) fail(409, 'People or events still belong to this department.');
  await db.run('DELETE FROM departments WHERE id=?', [did]);
  await audit(req.user.id, 'department-remove', 'department', did, 'Removed');
  res.json({ ok: true });
});

const category = (b: any) => ({
  code: text(b.code, 'Code', 12).toUpperCase(), name: text(b.name, 'Name', 80),
  retention_years: int(b.retentionYears, 'Retention period', 0, 100), description: text(b.description, 'Description', 300, false),
});
admin.post('/categories', async (req, res) => {
  const row = category(req.body);
  await db.run('INSERT INTO categories SET ?', [row]).catch(duplicate('That code is already used.'));
  await audit(req.user.id, 'category-add', 'category', null, `${row.code} ${row.name}`);
  res.status(201).json({ ok: true });
});
admin.put('/categories/:id', async (req, res) => {
  const row = category(req.body);
  await db.run('UPDATE categories SET ? WHERE id=?', [row, id(req.params.id)]).catch(duplicate('That code is already used.'));
  await audit(req.user.id, 'category-update', 'category', id(req.params.id), `${row.code}: keep ${row.retention_years} years`);
  res.json({ ok: true });
});

admin.post('/cycles', async (req, res) => {
  const name = text(req.body.name, 'Name', 80), start = date(req.body.startDate, 'Start date'), end = date(req.body.endDate, 'End date');
  if (end <= start) fail(400, 'The end date must be after the start date.');
  const opened = await transaction(async (tx) => {
    const cycleId = (await tx.run('INSERT INTO cycles (name,start_date,end_date) VALUES (?,?,?)', [name, start, end])
      .catch(duplicate('A cycle with that name exists.'))).insertId;
    const n = await openDrafts(cycleId, tx);
    await audit(req.user.id, 'cycle-open', 'cycle', cycleId, `${name}: ${n} appraisals`, tx);
    for (const m of await tx.all('SELECT DISTINCT manager_id AS id FROM users WHERE manager_id IS NOT NULL AND active=1'))
      await notify(m.id, `Appraisal cycle "${name}" is open for your team`, '/appraisals', tx);
    return n;
  });
  res.status(201).json({ opened });
});
admin.put('/cycles/:id', async (req, res) => {
  const cycleId = id(req.params.id);
  const status = oneOf(req.body.status, ['open', 'closed'] as const, 'status');
  await db.run('UPDATE cycles SET status=? WHERE id=?', [status, cycleId]);
  const added = status === 'open' ? await openDrafts(cycleId) : 0;
  await audit(req.user.id, `cycle-${status}`, 'cycle', cycleId, added ? `${added} appraisals added` : status);
  res.json({ added });
});

admin.get('/inbox', async (_req, res) => {
  const [requests, outbox] = await Promise.all([
    db.all(`SELECT id, CONCAT(first_name,' ',last_name) AS name, first_name AS firstName, last_name AS lastName, email, message, status, created_at AS at
      FROM access_requests ORDER BY id DESC LIMIT 200`),
    db.all('SELECT id, to_email AS toEmail, subject, status, error, created_at AS at FROM email_outbox ORDER BY id DESC LIMIT 100'),
  ]);
  res.json({ requests, outbox, emailOn: !!config.smtp.host });
});
admin.post('/requests/:id', async (req, res) => {
  const status = oneOf(req.body.status, ['approved', 'declined'] as const, 'decision');
  await db.run('UPDATE access_requests SET status=? WHERE id=?', [status, id(req.params.id)]);
  await audit(req.user.id, `access-${status}`, 'request', id(req.params.id), status);
  res.json({ ok: true });
});

admin.get('/audit', async (_req, res) => {
  res.json(await db.all(`SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.detail, a.created_at AS at,
    COALESCE(CONCAT(u.first_name,' ',u.last_name),'System') AS actor FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 2000`));
});
