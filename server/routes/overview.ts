import { Router } from 'express';
import { db } from '../db.ts';
import { audit, date, day, fail, id, notify, text } from '../util.ts';
import { isOffice, recordScope } from '../access.ts';
import { taskScope, taskSelect } from './tasks.ts';
import { appraisalScope } from './appraisals.ts';
import { recordSelect } from './records.ts';

export const overview = Router();

overview.get('/dashboard', async (req, res) => {
  const u = req.user;
  const [tw, tp] = taskScope(u), [rw, rp] = recordScope(u), [aw, ap] = appraisalScope(u);
  const [tasks, records, appraisals, people, activity] = await Promise.all([
    db.all(`${taskSelect} WHERE ${tw} ORDER BY t.due_date`, tp),
    db.all(`${recordSelect} WHERE ${rw}`, rp),
    db.all(`SELECT a.id, a.status, a.total, a.user_id AS userId, a.scores, a.acknowledged_on AS ack, c.name AS cycle, c.status AS cycleStatus
      FROM appraisals a JOIN cycles c ON c.id=a.cycle_id JOIN users u ON u.id=a.user_id WHERE ${aw}`, ap),
    isOffice(u) ? db.one('SELECT COUNT(*) AS n FROM users WHERE active=1') : db.one('SELECT COUNT(*) AS n FROM users WHERE active=1 AND manager_id=?', [u.id]),
    db.all(`SELECT a.id, a.action, a.detail, a.created_at AS at, CONCAT(x.first_name,' ',x.last_name) AS actor FROM audit_log a
      LEFT JOIN users x ON x.id=a.user_id WHERE ${u.role === 'admin' ? '1=1' : 'a.user_id=?'} AND a.action<>'sign-in' ORDER BY a.id DESC LIMIT 8`, [u.id]),
  ]);
  const open = tasks.filter((t) => ['assigned', 'in_progress', 'submitted'].includes(t.status));
  const count = <T>(rows: T[], key: (r: T) => string) => rows.reduce<Record<string, number>>((m, r) => ({ ...m, [key(r)]: (m[key(r)] ?? 0) + 1 }), {});
  res.json({
    people: people.n,
    openTasks: open.length,
    overdue: open.filter((t) => t.dueDate < day()).length,
    records: records.filter((r) => r.status === 'active').length,
    pendingRecords: isOffice(u) ? records.filter((r) => r.status === 'pending').length : 0,
    disposalDue: isOffice(u) ? records.filter((r) => r.status === 'active' && !r.legalHold && r.retainUntil <= day()).length : 0,
    toConfirm: isOffice(u) ? appraisals.filter((a) => a.status === 'submitted' && a.userId !== u.id).length : 0,
    toAppraise: u.role === 'manager' || u.role === 'admin'
      ? appraisals.filter((a) => (a.status === 'draft' || a.status === 'returned') && a.userId !== u.id && a.cycleStatus === 'open').length : 0,
    toAcknowledge: appraisals.filter((a) => a.userId === u.id && a.status === 'confirmed' && !a.ack).length,
    tasksByStatus: count(tasks, (t) => t.status),
    recordsByCategory: count(records.filter((r) => r.status !== 'disposed'), (r) => r.category),
    ratings: appraisals.filter((a) => a.status === 'confirmed' && (a.userId !== u.id || isOffice(u))).map((a) => a.total),
    mine: appraisals.filter((a) => a.userId === u.id && a.status === 'confirmed').map((a) => ({ cycle: a.cycle, total: a.total })),
    upcoming: open.slice(0, 6),
    activity,
  });
});

overview.get('/calendar', async (req, res) => {
  const u = req.user;
  const month = String(req.query.month ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(400, 'Choose a month.');
  const from = `${month}-01`, to = `${month}-31`;
  const [tw, tp] = taskScope(u), [rw, rp] = recordScope(u);
  const [events, tasks, cycles, records] = await Promise.all([
    db.all(`SELECT e.id, e.title, e.event_date AS date, e.event_time AS time, e.location, e.description, d.name AS department, e.created_by AS createdBy
      FROM events e LEFT JOIN departments d ON d.id=e.department_id WHERE e.event_date BETWEEN ? AND ?
      ${isOffice(u) ? '' : 'AND (e.department_id IS NULL OR e.department_id=? OR e.created_by=?)'} ORDER BY e.event_date, e.event_time`,
      [from, to, ...(isOffice(u) ? [] : [u.departmentId, u.id])]),
    db.all(`${taskSelect} WHERE t.due_date BETWEEN ? AND ? AND t.status<>'cancelled' AND ${tw}`, [from, to, ...tp]),
    db.all('SELECT id, name, start_date AS startDate, end_date AS endDate FROM cycles WHERE start_date BETWEEN ? AND ? OR end_date BETWEEN ? AND ?', [from, to, from, to]),
    isOffice(u) ? db.all(`${recordSelect} WHERE r.status='active' AND ${rw} HAVING retainUntil BETWEEN ? AND ?`, [...rp, from, to]) : Promise.resolve([] as any[]),
  ]);
  res.json([
    ...events.map((e) => ({ key: `e${e.id}`, kind: 'event', ...e, canRemove: u.role === 'admin' || e.createdBy === u.id })),
    ...tasks.map((t) => ({ key: `t${t.id}`, kind: 'task', date: t.dueDate, title: `Due: ${t.title}`, description: t.assignee, link: `/tasks/${t.id}` })),
    ...cycles.flatMap((c) => [['start', c.startDate], ['end', c.endDate]].filter(([, d]) => d >= from && d <= to)
      .map(([edge, d]) => ({ key: `c${c.id}${edge}`, kind: 'cycle', date: d, title: `${c.name} ${edge}s`, link: '/appraisals' }))),
    ...records.map((r) => ({ key: `r${r.id}`, kind: 'retention', date: r.retainUntil, title: `Retention ends: ${r.title}`, link: `/records/${r.id}` })),
  ].sort((a, b) => a.date.localeCompare(b.date)));
});

overview.post('/events', async (req, res) => {
  const u = req.user;
  if (u.role === 'employee') fail(403, 'You do not have permission to add events.');
  const b = req.body;
  const departmentId = u.role === 'manager' ? u.departmentId : b.departmentId ? id(b.departmentId) : null;
  const time = text(b.time, 'Time', 5, false);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, 'Enter a valid time.');
  const row = {
    title: text(b.title, 'Title', 120), event_date: date(b.date, 'Date'), event_time: time, location: text(b.location, 'Location', 120, false),
    description: text(b.description, 'Description', 500, false), department_id: departmentId, created_by: u.id,
  };
  const newId = (await db.run('INSERT INTO events SET ?', [row])).insertId;
  await audit(u.id, 'event-add', 'event', newId, row.title);
  const audience = await db.all(`SELECT id FROM users WHERE active=1 AND id<>? ${departmentId ? 'AND department_id=?' : ''}`, [u.id, ...(departmentId ? [departmentId] : [])]);
  for (const a of audience) await notify(a.id, `New event on ${row.event_date}: ${row.title}`, `/calendar?month=${row.event_date.slice(0, 7)}`);
  res.status(201).json({ id: newId });
});

overview.delete('/events/:id', async (req, res) => {
  const event = await db.one('SELECT id, title, created_by AS createdBy FROM events WHERE id=?', [id(req.params.id)]);
  if (!event) fail(404, 'Event not found.');
  if (req.user.role !== 'admin' && event.createdBy !== req.user.id) fail(403, 'Only its creator can remove this event.');
  await db.run('DELETE FROM events WHERE id=?', [event.id]);
  await audit(req.user.id, 'event-remove', 'event', event.id, event.title);
  res.json({ ok: true });
});

overview.get('/notifications', async (req, res) => {
  const items = await db.all('SELECT id, text, link, is_read AS isRead, created_at AS at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100', [req.user.id]);
  res.json({ unread: items.filter((n) => !n.isRead).length, items: items.map((n) => ({ ...n, isRead: !!n.isRead })) });
});
overview.post('/notifications/read', async (req, res) => {
  const one = req.body.id ? id(req.body.id) : null;
  await db.run(`UPDATE notifications SET is_read=1 WHERE user_id=? ${one ? 'AND id=?' : ''}`, [req.user.id, ...(one ? [one] : [])]);
  res.json({ ok: true });
});

/** Lists used to fill select boxes. */
overview.get('/lookups', async (req, res) => {
  const [departments, categories, managers, cycles] = await Promise.all([
    db.all('SELECT id, name FROM departments ORDER BY name'),
    db.all('SELECT id, code, name, retention_years AS retentionYears, description FROM categories ORDER BY code'),
    db.all(`SELECT id, CONCAT(first_name,' ',last_name) AS name FROM users WHERE active=1 AND role IN ('manager','admin') ORDER BY first_name`),
    db.all('SELECT id, name, start_date AS startDate, end_date AS endDate, status FROM cycles ORDER BY start_date DESC'),
  ]);
  res.json({ departments, categories, managers, cycles });
});
