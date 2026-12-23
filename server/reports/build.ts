import { db } from '../db.ts';
import { date, day, fail, id } from '../util.ts';
import { isOffice, peopleScope, person, recordScope } from '../access.ts';
import { taskScope, taskSelect } from '../routes/tasks.ts';
import { appraisalScope, appraisalSelect } from '../routes/appraisals.ts';
import { recordSelect } from '../routes/records.ts';
import { APPRAISAL_STATUSES, CONFIDENTIALITY, CRITERIA, grade, RECORD_STATUSES, ROLES, SCALE, TASK_STATUSES } from '../../shared/constants.ts';
import type { User } from '../../shared/constants.ts';

export interface Section { title: string; columns: string[]; widths: number[]; rows: (string | number)[][] }
export interface Report { title: string; generatedAt: string; generatedBy: string; filters: string[]; summary: [string, string | number][]; sections: Section[] }

const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);

export async function buildReport(u: User, type: string, q: Record<string, string>): Promise<Report> {
  const filters: string[] = [];
  const from = q.from ? date(q.from, 'From date') : '';
  const to = q.to ? date(q.to, 'To date') : '';
  const department = q.department ? id(q.department) : 0;
  const personId = q.person ? id(q.person) : 0;
  if (from) filters.push(`From ${from}`);
  if (to) filters.push(`To ${to}`);
  if (department) filters.push(`Department: ${(await db.one('SELECT name FROM departments WHERE id=?', [department]))?.name ?? department}`);
  if (personId) {
    const p = await person(u, personId);
    filters.push(`Person: ${p.firstName} ${p.lastName}`);
  }
  const base = { generatedAt: `${day()} ${new Date().toTimeString().slice(0, 5)}`, generatedBy: `${u.firstName} ${u.lastName}`, filters };
  const range = (column: string): [string, unknown[]] => [
    `${from ? ` AND ${column}>=?` : ''}${to ? ` AND ${column}<=?` : ''}`, [from, to].filter(Boolean)];
  const match = (idColumn: string, userAlias: string): [string, unknown[]] => [
    `${personId ? ` AND ${idColumn}=?` : ''}${department ? ` AND ${userAlias}.department_id=?` : ''}`, [personId, department].filter(Boolean)];

  if (type === 'people') {
    const [where, params] = peopleScope(u);
    const [m, mp] = match('u.id', 'u'), [r, rp] = range('u.joined_on');
    const rows = await db.all(`SELECT u.id, u.code, CONCAT(u.first_name,' ',u.last_name) AS name, u.role, d.name AS department, u.designation,
      u.email, u.phone, u.gender, u.address, u.joined_on AS joinedOn, u.active FROM users u LEFT JOIN departments d ON d.id=u.department_id
      WHERE ${where}${m}${r} ORDER BY u.code`, [...params, ...mp, ...rp]);
    const sections: Section[] = [{
      title: 'Employees', columns: ['Code', 'Name', 'Role', 'Department', 'Designation', 'Email', 'Phone', 'Joined', 'Status'],
      widths: [8, 18, 11, 14, 16, 24, 12, 10, 8],
      rows: rows.map((p) => [p.code, p.name, ROLES[p.role as keyof typeof ROLES], p.department ?? '', p.designation, p.email, p.phone, p.joinedOn ?? '', p.active ? 'Active' : 'Inactive']),
    }];
    // A single person gets the full data sheet, with education and experience.
    if (personId) {
      const p = rows[0];
      if (!p) fail(404, 'No data for these filters.');
      const [education, experience] = await Promise.all([
        db.all('SELECT level, course, institute, year, grade FROM education WHERE user_id=? ORDER BY year DESC', [personId]),
        db.all('SELECT employer, designation, salary, from_year AS f, to_year AS t FROM experience WHERE user_id=? ORDER BY from_year DESC', [personId]),
      ]);
      sections.push(
        { title: 'Personal details', columns: ['Field', 'Value'], widths: [20, 70], rows: [['Gender', p.gender], ['Address', p.address]] },
        { title: 'Education', columns: ['Level', 'Course', 'Institute', 'Year', 'Grade'], widths: [16, 30, 30, 8, 12], rows: education.map((e) => [e.level, e.course, e.institute, e.year, e.grade]) },
        { title: 'Experience', columns: ['Employer', 'Designation', 'Salary', 'From', 'To'], widths: [30, 24, 16, 8, 8], rows: experience.map((e) => [e.employer, e.designation, e.salary, e.f, e.t ?? 'Present']) });
    }
    return { ...base, title: personId ? 'Employee data report' : 'Employee register', sections,
      summary: [['People', rows.length], ['Active', rows.filter((p) => p.active).length], ['Departments', new Set(rows.map((p) => p.department).filter(Boolean)).size]] };
  }

  if (type === 'tasks') {
    const [where, params] = taskScope(u);
    const [m, mp] = match('t.assignee_id', 'a'), [r, rp] = range('t.due_date');
    const rows = await db.all(`${taskSelect} WHERE ${where}${m}${r} ORDER BY t.due_date`, [...params, ...mp, ...rp]);
    const scored = rows.filter((t) => t.total !== null);
    return { ...base, title: 'Task report',
      summary: [['Tasks', rows.length], ['Open', rows.filter((t) => ['assigned', 'in_progress', 'submitted'].includes(t.status)).length],
        ['Evaluated', scored.length], ['Average mark', average(scored.map((t) => t.total))]],
      sections: [{ title: 'Tasks', columns: ['Task', 'Assigned to', 'Assigned by', 'Priority', 'Start', 'End', 'Status', 'Mark'], widths: [28, 18, 18, 10, 11, 11, 14, 7],
        rows: rows.map((t) => [t.title, t.assignee, t.assigner, t.priority, t.startDate, t.dueDate, TASK_STATUSES[t.status as keyof typeof TASK_STATUSES], t.total ?? '']) }] };
  }

  if (type === 'appraisals') {
    const [where, params] = appraisalScope(u);
    const [m, mp] = match('a.user_id', 'u'), [r, rp] = range('c.end_date');
    // People see their own marks only once confirmed; drafts of others never appear in reports.
    const rows = await db.all(`${appraisalSelect} WHERE ${where} AND a.scores<>'' AND (a.status='confirmed' OR (a.status<>'draft' AND a.user_id<>?))${m}${r}
      ORDER BY c.start_date DESC, u.first_name`, [...params, u.id, ...mp, ...rp]);
    const sections: Section[] = [{ title: 'Annual appraisals', columns: ['Cycle', 'Code', 'Name', 'Department', 'Evaluator', 'Total', 'Grade', 'Status'],
      widths: [18, 8, 18, 14, 18, 7, 16, 16],
      rows: rows.map((a) => [a.cycle, a.code, a.name, a.department ?? '', a.evaluator ?? '', a.total, grade(a.total), APPRAISAL_STATUSES[a.status as keyof typeof APPRAISAL_STATUSES]]) }];
    if (personId) for (const a of rows) sections.push({ title: `${a.cycle}: criteria`, columns: ['Criterion', 'Mark out of 5', 'Meaning'], widths: [40, 14, 36],
      rows: a.scores.split(',').map((s: string, i: number) => [CRITERIA[i], Number(s), SCALE[Number(s)]]) });
    return { ...base, title: 'Performance appraisal report', sections,
      summary: [['Appraisals', rows.length], ['Average', average(rows.map((a) => a.total))], ['Highest', Math.max(0, ...rows.map((a) => a.total))]] };
  }

  if (type === 'records') {
    const [where, params] = recordScope(u);
    const [m, mp] = match('r.owner_id', 'o'), [r, rp] = range('r.record_date');
    const rows = await db.all(`${recordSelect} WHERE ${where}${m}${r} ORDER BY r.id`, [...params, ...mp, ...rp]);
    return { ...base, title: 'Records register',
      summary: [['Records', rows.length], ['Active', rows.filter((x) => x.status === 'active').length],
        ['Legal holds', rows.filter((x) => x.legalHold).length], ['Past retention', rows.filter((x) => x.status === 'active' && !x.legalHold && x.retainUntil <= day()).length]],
      sections: [{ title: 'Records', columns: ['Reference', 'Title', 'Category', 'Person', 'Classification', 'Dated', 'Keep until', 'Status'], widths: [11, 28, 16, 17, 13, 11, 11, 14],
        rows: rows.map((x) => [x.ref, x.title, x.category, x.owner ?? 'Organisation', CONFIDENTIALITY[x.confidentiality as keyof typeof CONFIDENTIALITY], x.recordDate, x.retainUntil, RECORD_STATUSES[x.status as keyof typeof RECORD_STATUSES]]) }] };
  }

  if (type === 'audit') {
    if (!isOffice(u)) fail(403, 'You do not have permission to see this report.');
    const [r, rp] = range('DATE(a.created_at)');
    const rows = await db.all(`SELECT a.created_at AS at, COALESCE(CONCAT(u.first_name,' ',u.last_name),'System') AS actor, a.action, a.detail
      FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE 1=1${r}${personId ? ' AND a.user_id=?' : ''} ORDER BY a.id DESC LIMIT 5000`, [...rp, ...(personId ? [personId] : [])]);
    return { ...base, title: 'Audit trail', summary: [['Entries', rows.length], ['People', new Set(rows.map((x) => x.actor)).size]],
      sections: [{ title: 'Activity', columns: ['When', 'Who', 'Action', 'Detail'], widths: [18, 18, 18, 60], rows: rows.map((x) => [x.at, x.actor, x.action, x.detail]) }] };
  }
  fail(404, 'Unknown report.');
}
