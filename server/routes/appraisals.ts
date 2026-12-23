import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { audit, day, fail, id, int, notify, notifyRoles, text } from '../util.ts';
import { isOffice, person, supervises } from '../access.ts';
import { CRITERIA } from '../../shared/constants.ts';
import type { User } from '../../shared/constants.ts';

export const appraisals = Router();

export const appraisalSelect = `SELECT a.id, a.cycle_id AS cycleId, c.name AS cycle, c.status AS cycleStatus, a.user_id AS userId,
  CONCAT(u.first_name,' ',u.last_name) AS name, u.code, u.designation, d.name AS department, u.manager_id AS managerId,
  CONCAT(v.first_name,' ',v.last_name) AS evaluator, v.code AS evaluatorCode, v.designation AS evaluatorDesignation,
  a.status, a.total, a.scores, a.comment, a.self_scores AS selfScores, a.self_comment AS selfComment, a.return_reason AS returnReason,
  a.confirmed_on AS confirmedOn, a.acknowledged_on AS acknowledgedOn, a.ack_comment AS ackComment
  FROM appraisals a JOIN cycles c ON c.id=a.cycle_id JOIN users u ON u.id=a.user_id
  LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN users v ON v.id=a.evaluator_id`;

export function appraisalScope(u: User): [string, unknown[]] {
  if (isOffice(u)) return ['1=1', []];
  return ['(a.user_id=? OR u.manager_id=?)', [u.id, u.id]];
}
const list = (s: string) => (s ? s.split(',').map(Number) : null);

/** The employee sees the manager's marks only after confirmation. */
function present(u: User, row: any) {
  const own = row.userId === u.id;
  const hidden = own && row.status !== 'confirmed';
  return {
    ...row, scores: hidden ? null : list(row.scores), selfScores: list(row.selfScores),
    total: hidden || !row.scores ? null : row.total, comment: hidden ? '' : row.comment, returnReason: own ? '' : row.returnReason,
    canEvaluate: !own && supervises(u, { id: row.userId, managerId: row.managerId }) && row.status !== 'confirmed' && row.cycleStatus === 'open',
    canConfirm: !own && isOffice(u) && row.status === 'submitted',
    canSelfAssess: own && row.status !== 'confirmed' && row.cycleStatus === 'open',
    canAcknowledge: own && row.status === 'confirmed' && !row.acknowledgedOn,
  };
}

async function load(u: User, appraisalId: number) {
  const [where, params] = appraisalScope(u);
  const row = await db.one(`${appraisalSelect} WHERE a.id=? AND ${where}`, [appraisalId, ...params]);
  if (!row) fail(404, 'Appraisal not found.');
  return present(u, row);
}

appraisals.get('/', async (req, res) => {
  const [where, params] = appraisalScope(req.user);
  const rows = await db.all(`${appraisalSelect} WHERE ${where} ORDER BY c.start_date DESC, u.first_name`, params);
  res.json(rows.map((r) => present(req.user, r)));
});

appraisals.get('/:id', async (req, res) => {
  const row = await load(req.user, id(req.params.id));
  const tasks = await db.all(`SELECT t.id, t.title, e.total, e.evaluated_on AS evaluatedOn FROM tasks t JOIN task_evaluations e ON e.task_id=t.id
    JOIN cycles c ON c.id=? WHERE t.assignee_id=? AND e.evaluated_on BETWEEN c.start_date AND c.end_date ORDER BY e.evaluated_on`, [row.cycleId, row.userId]);
  res.json({ ...row, tasks });
});

function scores(value: unknown) {
  if (!Array.isArray(value) || value.length !== CRITERIA.length) fail(400, 'Score every one of the twenty criteria.');
  return value.map((v, i) => int(v, CRITERIA[i], 0, 5));
}

appraisals.put('/:id/evaluation', async (req, res) => {
  const row = await load(req.user, id(req.params.id));
  if (!row.canEvaluate) fail(403, 'You cannot evaluate this appraisal.');
  const marks = scores(req.body.scores);
  const submit = !!req.body.submit;
  await db.run(`UPDATE appraisals SET scores=?, total=?, comment=?, evaluator_id=?, status=?, return_reason=IF(?, '', return_reason) WHERE id=?`,
    [marks.join(), marks.reduce((a, b) => a + b, 0), text(req.body.comment, 'Comment', 2000, submit), req.user.id,
      submit ? 'submitted' : 'draft', submit, row.id]);
  await audit(req.user.id, submit ? 'appraisal-submit' : 'appraisal-draft', 'appraisal', row.id, `${row.name}, ${row.cycle}`);
  if (submit) await notifyRoles(['admin', 'officer'], `Appraisal of ${row.name} is ready for confirmation`, `/appraisals/${row.id}`);
  res.json({ ok: true });
});

appraisals.put('/:id/self', async (req, res) => {
  const row = await load(req.user, id(req.params.id));
  if (!row.canSelfAssess) fail(403, 'Self-assessment is closed for this appraisal.');
  await db.run('UPDATE appraisals SET self_scores=?, self_comment=? WHERE id=?',
    [scores(req.body.scores).join(), text(req.body.comment, 'Comment', 2000, false), row.id]);
  await audit(req.user.id, 'appraisal-self', 'appraisal', row.id, row.cycle);
  if (row.managerId) await notify(row.managerId, `${row.name} completed a self-assessment`, `/appraisals/${row.id}`);
  res.json({ ok: true });
});

appraisals.post('/:id/decision', async (req, res) => {
  const row = await load(req.user, id(req.params.id));
  if (!row.canConfirm) fail(403, 'This appraisal is not waiting for your confirmation.');
  if (req.body.confirm) {
    await transaction(async (tx) => {
      await tx.run(`UPDATE appraisals SET status='confirmed', confirmed_by=?, confirmed_on=? WHERE id=?`, [req.user.id, day(), row.id]);
      // Evaluated tasks of the cycle move to the history once the appraisal is confirmed.
      await tx.run(`UPDATE tasks t JOIN task_evaluations e ON e.task_id=t.id JOIN cycles c ON c.id=?
        SET t.status='archived' WHERE t.assignee_id=? AND e.evaluated_on BETWEEN c.start_date AND c.end_date`, [row.cycleId, row.userId]);
      await audit(req.user.id, 'appraisal-confirm', 'appraisal', row.id, `${row.name}, ${row.cycle}`, tx);
      await notify(row.userId, `Your ${row.cycle} appraisal is confirmed. Please read and acknowledge it.`, `/appraisals/${row.id}`, tx);
    });
  } else {
    const reason = text(req.body.reason, 'Reason', 500);
    await db.run(`UPDATE appraisals SET status='returned', return_reason=? WHERE id=?`, [reason, row.id]);
    await audit(req.user.id, 'appraisal-return', 'appraisal', row.id, reason);
    if (row.managerId) await notify(row.managerId, `Appraisal of ${row.name} was returned: ${reason}`, `/appraisals/${row.id}`);
  }
  res.json({ ok: true });
});

appraisals.post('/:id/acknowledge', async (req, res) => {
  const row = await load(req.user, id(req.params.id));
  if (!row.canAcknowledge) fail(403, 'There is nothing to acknowledge.');
  await db.run('UPDATE appraisals SET acknowledged_on=?, ack_comment=? WHERE id=?', [day(), text(req.body.comment, 'Comment', 1000, false), row.id]);
  await audit(req.user.id, 'appraisal-acknowledge', 'appraisal', row.id, row.cycle);
  res.json({ ok: true });
});

/** Opens a draft for every active person who has a manager. */
export async function openDrafts(cycleId: number, conn = db) {
  return (await conn.run(`INSERT IGNORE INTO appraisals (cycle_id, user_id) SELECT ?, id FROM users WHERE active=1 AND manager_id IS NOT NULL`, [cycleId])).affectedRows;
}
