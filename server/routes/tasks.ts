import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { audit, date, day, fail, id, int, notify, oneOf, text } from '../util.ts';
import { person, supervises } from '../access.ts';
import { DONE_STEPS, PRIORITIES, canMoveTask, TASK_MEASURES, TASK_STATUSES, taskTotal } from '../../shared/constants.ts';
import type { User } from '../../shared/constants.ts';

export const tasks = Router();

export const taskSelect = `SELECT t.id, t.title, t.description, t.priority, t.status, t.progress, t.start_date AS startDate,
  t.due_date AS dueDate, t.completed_on AS completedOn, t.assignee_id AS assigneeId, t.assigner_id AS assignerId,
  CONCAT(a.first_name,' ',a.last_name) AS assignee, a.code AS assigneeCode, d.name AS department, a.manager_id AS assigneeManagerId,
  CONCAT(b.first_name,' ',b.last_name) AS assigner, e.total
  FROM tasks t JOIN users a ON a.id=t.assignee_id JOIN users b ON b.id=t.assigner_id
  LEFT JOIN departments d ON d.id=a.department_id LEFT JOIN task_evaluations e ON e.task_id=t.id`;

export function taskScope(u: User): [string, unknown[]] {
  if (u.role === 'admin' || u.role === 'officer') return ['1=1', []];
  return ['(t.assignee_id=? OR t.assigner_id=? OR a.manager_id=?)', [u.id, u.id, u.id]];
}
const reviewer = (u: User, t: any) => u.role === 'admin' || (t.assigneeId !== u.id && (t.assignerId === u.id || t.assigneeManagerId === u.id));

async function load(u: User, taskId: number) {
  const [where, params] = taskScope(u);
  const task = await db.one(`${taskSelect} WHERE t.id=? AND ${where}`, [taskId, ...params]);
  if (!task) fail(404, 'Task not found.');
  return task;
}

tasks.get('/', async (req, res) => {
  const [where, params] = taskScope(req.user);
  res.json(await db.all(`${taskSelect} WHERE ${where} ORDER BY t.due_date, t.id`, params));
});

tasks.get('/:id', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  const [notes, evaluation] = await Promise.all([
    db.all(`SELECT n.id, n.text, n.created_at AS at, CONCAT(u.first_name,' ',u.last_name) AS author
      FROM task_notes n JOIN users u ON u.id=n.user_id WHERE n.task_id=? ORDER BY n.id`, [task.id]),
    db.one(`SELECT e.on_deadline AS onDeadline, e.independent, e.criteria, e.quality, e.cooperation, e.done_pct AS donePct, e.total,
      e.feedback, e.evaluated_on AS evaluatedOn, CONCAT(u.first_name,' ',u.last_name) AS evaluator, u.code AS evaluatorCode,
      u.designation AS evaluatorDesignation FROM task_evaluations e JOIN users u ON u.id=e.evaluator_id WHERE e.task_id=?`, [task.id]),
  ]);
  res.json({ ...task, notes, evaluation: evaluation ?? null, canReview: reviewer(req.user, task), isAssignee: task.assigneeId === req.user.id });
});

function fields(b: any) {
  const startDate = date(b.startDate, 'Start date'), dueDate = date(b.dueDate, 'End date');
  if (dueDate < startDate) fail(400, 'The end date cannot be before the start date.');
  return {
    title: text(b.title, 'Heading', 120), description: text(b.description, 'Description', 2000),
    priority: oneOf(b.priority, PRIORITIES, 'priority'), start_date: startDate, due_date: dueDate,
  };
}

tasks.post('/', async (req, res) => {
  const assignee = await person(req.user, id(req.body.assigneeId));
  if (!supervises(req.user, assignee)) fail(403, 'You can assign tasks only to your own team.');
  if (!assignee.active) fail(400, 'That account is deactivated.');
  const row = fields(req.body);
  const newId = (await db.run('INSERT INTO tasks SET ?', [{ ...row, assignee_id: assignee.id, assigner_id: req.user.id }])).insertId;
  await audit(req.user.id, 'task-assign', 'task', newId, row.title);
  await notify(assignee.id, `New task: ${row.title} (due ${row.due_date})`, `/tasks/${newId}`);
  res.status(201).json({ id: newId });
});

tasks.put('/:id', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  if (!reviewer(req.user, task)) fail(403, 'Only the reviewer can edit this task.');
  if (!['assigned', 'in_progress', 'submitted'].includes(task.status)) fail(409, 'A finished task can no longer be edited.');
  const row = fields(req.body);
  await db.run('UPDATE tasks SET ? WHERE id=?', [row, task.id]);
  await audit(req.user.id, 'task-update', 'task', task.id, row.title);
  await notify(task.assigneeId, `Task updated: ${row.title}`, `/tasks/${task.id}`);
  res.json({ ok: true });
});

tasks.delete('/:id', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  if (!reviewer(req.user, task)) fail(403, 'Only the reviewer can delete this task.');
  if (task.status === 'evaluated' || task.status === 'archived') fail(409, 'Evaluated tasks are part of the record and cannot be deleted.');
  await db.run('DELETE FROM tasks WHERE id=?', [task.id]);
  await audit(req.user.id, 'task-delete', 'task', task.id, task.title);
  res.json({ ok: true });
});

tasks.post('/:id/notes', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  const note = text(req.body.text, 'Note', 1000);
  await db.run('INSERT INTO task_notes (task_id,user_id,text) VALUES (?,?,?)', [task.id, req.user.id, note]);
  const other = req.user.id === task.assigneeId ? task.assignerId : task.assigneeId;
  if (other !== req.user.id) await notify(other, `New note on task: ${task.title}`, `/tasks/${task.id}`);
  res.status(201).json({ ok: true });
});

/** Workflow: assigned <-> in progress <-> awaiting review <-> completed -> evaluated. */
tasks.post('/:id/status', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  const next = oneOf(req.body.status, ['assigned', 'in_progress', 'submitted', 'completed', 'cancelled'] as const, 'status');
  const mine = task.assigneeId === req.user.id, review = reviewer(req.user, task);
  const allowed = canMoveTask(task.status, next, mine, review);
  if (!allowed) fail(409, `This task cannot be moved to "${TASK_STATUSES[next]}".`);
  const progress = next === 'assigned' ? 0 : next === 'in_progress' ? int(req.body.progress ?? Math.min(task.progress, 90), 'Progress', 0, 99) : next === 'cancelled' ? task.progress : 100;
  await db.run('UPDATE tasks SET status=?, progress=?, completed_on=? WHERE id=?',
    [next, progress, next === 'completed' || next === 'submitted' ? day() : null, task.id]);
  await audit(req.user.id, 'task-status', 'task', task.id, `${task.title}: ${TASK_STATUSES[next]}`);
  if (next !== 'in_progress' || task.status !== 'in_progress')
    await notify(mine ? task.assignerId : task.assigneeId, `Task "${task.title}" is now ${TASK_STATUSES[next].toLowerCase()}`, `/tasks/${task.id}`);
  res.json({ ok: true });
});

tasks.post('/:id/evaluation', async (req, res) => {
  const task = await load(req.user, id(req.params.id));
  if (!reviewer(req.user, task)) fail(403, 'Only the reviewer can evaluate this task.');
  if (task.status !== 'completed' && task.status !== 'evaluated') fail(409, 'Mark the task as completed before evaluating it.');
  const b = req.body;
  const marks = Object.fromEntries(TASK_MEASURES.map((m) => [m.key, int(b[m.key], m.label, 0, 4)])) as Record<(typeof TASK_MEASURES)[number]['key'], number>;
  const donePct = int(b.donePct, 'Percentage of work done', 20, 100);
  if (!DONE_STEPS.includes(donePct as 20)) fail(400, 'Choose a valid percentage.');
  const onDeadline = oneOf(String(b.onDeadline), ['true', 'false'] as const, 'deadline answer') === 'true';
  const row = {
    ...marks, on_deadline: onDeadline ? 1 : 0, done_pct: donePct, total: taskTotal({ ...marks, onDeadline, donePct }),
    feedback: text(b.feedback, 'Feedback', 2000), evaluator_id: req.user.id, evaluated_on: day(),
  };
  await transaction(async (tx) => {
    await tx.run('REPLACE INTO task_evaluations SET ?', [{ task_id: task.id, ...row }]);
    await tx.run(`UPDATE tasks SET status='evaluated' WHERE id=?`, [task.id]);
    await audit(req.user.id, 'task-evaluate', 'task', task.id, `${task.title}: ${row.total}/100`, tx);
    await notify(task.assigneeId, `Your task "${task.title}" was evaluated: ${row.total}/100`, `/tasks/${task.id}`, tx);
  });
  res.json({ total: row.total });
});
