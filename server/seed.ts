import fs from 'node:fs';
import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { config } from './config.ts';
import { db } from './db.ts';
import { hashPassword } from './auth.ts';
import { day, notify } from './util.ts';
import { filePath, hashFile } from './upload.ts';
import { openDrafts } from './routes/appraisals.ts';
import { taskTotal } from '../shared/constants.ts';

export const DEMO_PASSWORD = 'Demo@1234';

const DEPARTMENTS = ['Information Technology', 'Human Resources', 'Finance', 'Operations', 'Legal'];
const CATEGORIES: [string, string, number, string][] = [
  ['CON', 'Employment contracts', 7, 'Offer letters, contracts and amendments'],
  ['CRT', 'Qualifications and certificates', 10, 'Academic and professional certificates'],
  ['APP', 'Performance records', 6, 'Signed appraisals and improvement plans'],
  ['TMS', 'Timesheets and attendance', 3, 'Monthly timesheets and attendance sheets'],
  ['POL', 'Policies and procedures', 5, 'Organisation-wide policies'],
  ['COR', 'Correspondence', 2, 'Official letters and memos'],
];
// username, role, first, last, department, designation, manager, gender
const PEOPLE: [string, string, string, string, number, string, string, string][] = [
  ['admin', 'admin', 'Amara', 'Perera', 2, 'System Administrator', '', 'Female'],
  ['officer', 'officer', 'Nimal', 'Fernando', 2, 'Records Officer', 'admin', 'Male'],
  ['manager', 'manager', 'Kavindi', 'Silva', 1, 'Engineering Manager', 'admin', 'Female'],
  ['manager2', 'manager', 'Ruwan', 'Jayawardena', 3, 'Finance Manager', 'admin', 'Male'],
  ['employee', 'employee', 'Sahan', 'Wickramasinghe', 1, 'Software Engineer', 'manager', 'Male'],
  ['dinithi', 'employee', 'Dinithi', 'Rathnayake', 1, 'Business Analyst', 'manager', 'Female'],
  ['tharindu', 'employee', 'Tharindu', 'Bandara', 1, 'QA Engineer', 'manager', 'Male'],
  ['ishara', 'employee', 'Ishara', 'Gunasekara', 3, 'Accountant', 'manager2', 'Female'],
  ['malith', 'employee', 'Malith', 'Senanayake', 3, 'Accounts Assistant', 'manager2', 'Male'],
];

function demoPdf(title: string, lines: string[]): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  doc.font('Times-Bold').fontSize(20).text(title).moveDown();
  doc.font('Helvetica').fontSize(11).text(lines.join('\n\n')).moveDown(2);
  doc.fontSize(9).fillColor('#666').text('Sample document created for demonstration. It does not describe a real person.');
  doc.end();
  return done;
}

/** First run: an administrator only, or (by default) a filled-in demonstration organisation. */
export async function seed() {
  if (await db.one('SELECT id FROM users LIMIT 1')) return;
  for (const name of DEPARTMENTS) await db.run('INSERT INTO departments (name) VALUES (?)', [name]);
  for (const c of CATEGORIES) await db.run('INSERT INTO categories (code,name,retention_years,description) VALUES (?,?,?,?)', c);

  const ids: Record<string, number> = {};
  const demo = config.demoData;
  const hash = await hashPassword(demo ? DEMO_PASSWORD : 'ChangeMe@123');
  for (const [i, [username, role, first, last, department, designation, manager, gender]] of (demo ? PEOPLE : PEOPLE.slice(0, 1)).entries()) {
    ids[username] = (await db.run('INSERT INTO users SET ?', [{
      username, role, first_name: first, last_name: last, code: `EMP-${String(i + 1).padStart(3, '0')}`,
      email: demo ? `${username}@example.org` : '', department_id: department, designation, manager_id: ids[manager] ?? null, gender,
      phone: demo ? `011 555 ${String(1000 + i)}` : '', address: demo ? 'Kandy, Sri Lanka' : '', joined_on: day(-900 + i * 40),
      password_hash: hash, must_change: demo ? 0 : 1,
    }])).insertId;
  }
  if (!demo) return;

  const education: [string, string, string, string, number, string][] = [
    ['employee', 'Undergraduate', 'BSc (Hons) Software Engineering', 'Example University', 2021, 'Second Upper'],
    ['employee', 'Advanced level', 'Physical Science stream', 'Example College', 2016, '2A 1B'],
    ['dinithi', 'Undergraduate', 'BSc Business Information Systems', 'Example University', 2020, 'First Class'],
    ['ishara', 'Professional', 'Chartered Accountancy, Strategic Level', 'Example Institute', 2022, 'Pass'],
  ];
  for (const [u, ...e] of education) await db.run('INSERT INTO education (user_id,level,course,institute,year,grade) VALUES (?,?,?,?,?,?)', [ids[u], ...e]);
  const experience: [string, string, string, number, number | null][] = [
    ['employee', 'Example Software (Pvt) Ltd', 'Intern Developer', 2020, 2021], ['employee', 'Sample Systems', 'Associate Engineer', 2021, 2023],
    ['dinithi', 'Sample Consulting', 'Junior Analyst', 2020, 2022],
  ];
  for (const [u, ...e] of experience) await db.run('INSERT INTO experience (user_id,employer,designation,from_year,to_year) VALUES (?,?,?,?,?)', [ids[u], ...e]);

  const year = new Date().getFullYear();
  const cycle = async (y: number, status: string) =>
    (await db.run('INSERT INTO cycles (name,start_date,end_date,status) VALUES (?,?,?,?)', [`Annual review ${y}`, `${y}-01-01`, `${y}-12-31`, status])).insertId;
  const previous = await cycle(year - 1, 'closed'), current = await cycle(year, 'open');
  const staff = ['employee', 'dinithi', 'tharindu', 'ishara', 'malith'];
  const scoresFor = (seedNo: number, low: number) => Array.from({ length: 20 }, (_, i) => Math.min(5, low + ((i * 7 + seedNo * 3) % 3)));
  for (const [i, name] of staff.entries()) {
    const scores = scoresFor(i, i % 2 ? 2 : 3);
    await db.run('INSERT INTO appraisals SET ?', [{ cycle_id: previous, user_id: ids[name], evaluator_id: ids[i > 2 ? 'manager2' : 'manager'], scores: scores.join(),
      total: scores.reduce((a, b) => a + b, 0), comment: 'A steady year with clear contributions to team goals.', status: 'confirmed',
      confirmed_by: ids.admin, confirmed_on: `${year}-01-15`, acknowledged_on: i ? `${year}-01-20` : null }]);
  }
  await openDrafts(current);
  const submitted = scoresFor(2, 3);
  await db.run(`UPDATE appraisals SET scores=?, total=?, comment=?, status='submitted', evaluator_id=? WHERE cycle_id=? AND user_id=?`,
    [submitted.join(), submitted.reduce((a, b) => a + b, 0), 'Excellent attention to detail in release testing.', ids.manager, current, ids.tharindu]);

  const tasks: [string, string, string, string, number, number, string, number][] = [
    ['Migrate personnel files to the repository', 'Scan and index the remaining paper files.', 'employee', 'Critical', -10, 4, 'in_progress', 60],
    ['Write the data retention guide', 'Summarise the retention schedule for staff.', 'dinithi', 'Important', -5, 9, 'assigned', 0],
    ['Regression test the records search', 'Cover filters, permissions and exports.', 'tharindu', 'Normal', -20, -2, 'submitted', 100],
    ['Quarterly account reconciliation', 'Reconcile supplier accounts.', 'ishara', 'Important', -30, -12, 'completed', 100],
    ['Prepare the access control review', 'List who can open confidential records.', 'employee', 'Normal', -60, -40, 'evaluated', 100],
    ['Update the onboarding checklist', 'Add the records induction step.', 'dinithi', 'Low', -45, -25, 'evaluated', 100],
    ['Invoice archive clean-up', 'Remove duplicate scans.', 'malith', 'Low', -25, -6, 'in_progress', 30],
  ];
  for (const [title, description, who, priority, start, due, status, progress] of tasks) {
    const manager = ids[who === 'ishara' || who === 'malith' ? 'manager2' : 'manager'];
    const taskId = (await db.run('INSERT INTO tasks SET ?', [{ title, description, priority, assignee_id: ids[who], assigner_id: manager,
      start_date: day(start), due_date: day(due), status, progress, completed_on: progress === 100 ? day(Math.min(due, -1)) : null }])).insertId;
    if (status === 'evaluated') {
      const marks = { onDeadline: true, donePct: 100, independent: 3, criteria: 3, quality: priority === 'Low' ? 2 : 4, cooperation: 4 };
      await db.run('INSERT INTO task_evaluations SET ?', [{ task_id: taskId, on_deadline: 1, done_pct: 100, independent: 3, criteria: 3, quality: marks.quality,
        cooperation: 4, total: taskTotal(marks), feedback: 'Clear, complete work delivered on time.', evaluator_id: manager, evaluated_on: day(due + 1) }]);
    }
    if (status !== 'evaluated') await notify(ids[who], `New task: ${title} (due ${day(due)})`, `/tasks/${taskId}`);
  }

  fs.mkdirSync(config.uploadDir, { recursive: true });
  const records: [string, string, string | null, string, string, number, number][] = [
    ['Employment contract', 'CON', 'employee', 'confidential', 'active', -700, 0],
    ['Degree certificate', 'CRT', 'employee', 'internal', 'active', -650, 0],
    ['Timesheet, last month', 'TMS', 'employee', 'internal', 'pending', -12, 0],
    ['Employment contract', 'CON', 'dinithi', 'confidential', 'active', -640, 0],
    ['Records management policy', 'POL', null, 'internal', 'active', -200, 0],
    ['Leave and attendance policy', 'POL', null, 'public', 'active', -300, 0],
    ['Disciplinary inquiry file', 'COR', 'malith', 'restricted', 'active', -900, 1],
    ['Supplier correspondence (old)', 'COR', null, 'internal', 'active', -1100, 0],
  ];
  for (const [title, code, who, confidentiality, status, age, hold] of records) {
    const owner = who ? PEOPLE.find((p) => p[0] === who)! : null;
    const stored = `${crypto.randomUUID()}.pdf`;
    const data = await demoPdf(title, [owner ? `Held on the file of ${owner[2]} ${owner[3]}.` : 'Organisation-wide record.', `Dated ${day(age)}.`]);
    fs.writeFileSync(filePath(stored), data);
    const by = status === 'pending' ? ids[who!] : ids.officer;
    const recordId = (await db.run('INSERT INTO records SET ?', [{ title, category_id: CATEGORIES.findIndex((c) => c[0] === code) + 1, owner_id: who ? ids[who] : null,
      confidentiality, status, record_date: day(age), legal_hold: hold, created_by: by, tags: code.toLowerCase() }])).insertId;
    await db.run('INSERT INTO record_versions (record_id,version,file_name,stored_name,size,sha256,note,uploaded_by) VALUES (?,1,?,?,?,?,?,?)',
      [recordId, `${title}.pdf`, stored, data.length, hashFile(stored), 'First filing', by]);
    await db.run(`INSERT INTO audit_log (user_id,action,entity,entity_id,detail) VALUES (?,'record-file','record',?,?)`, [by, recordId, title]);
  }

  const events: [string, number, string, string, number | null][] = [
    ['All-staff records awareness session', 6, '10:00', 'Main hall', null], ['Sprint review', 2, '14:00', 'Room 2', 1],
    ['Month-end closing', 12, '09:00', 'Finance office', 3],
  ];
  for (const [title, offset, time, location, department] of events)
    await db.run('INSERT INTO events (title,event_date,event_time,location,department_id,created_by) VALUES (?,?,?,?,?,?)', [title, day(offset), time, location, department, ids.admin]);
  await notify(ids.officer, 'Record to verify: Timesheet, last month', '/records/3');
  await notify(ids.admin, 'Appraisal of Tharindu Bandara is ready for confirmation', '/appraisals');
}
