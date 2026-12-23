import { db } from './db.ts';
import { day, notify, notifyRoles } from './util.ts';

/** Task deadlines, today's events and records that reached the end of retention. */
export async function sendReminders() {
  const open = `status IN ('assigned','in_progress')`;
  for (const t of await db.all(`SELECT id, title, assignee_id AS who, due_date AS due FROM tasks WHERE ${open} AND due_date<=?`, [day(2)]))
    await notify(t.who, t.due < day() ? `Overdue task: ${t.title} (was due ${t.due})` : `Task due ${t.due}: ${t.title}`, `/tasks/${t.id}`, db,
      `${t.due < day() ? 'late' : 'due'}-${t.id}-${t.due}`);
  for (const e of await db.all('SELECT id, title, department_id AS dept FROM events WHERE event_date=?', [day()]))
    for (const u of await db.all(`SELECT id FROM users WHERE active=1 ${e.dept ? 'AND department_id=?' : ''}`, e.dept ? [e.dept] : []))
      await notify(u.id, `Today: ${e.title}`, `/calendar?month=${day().slice(0, 7)}`, db, `event-${e.id}`);
  for (const r of await db.all(`SELECT r.id, r.title FROM records r JOIN categories c ON c.id=r.category_id
    WHERE r.status='active' AND r.legal_hold=0 AND DATE_ADD(r.record_date, INTERVAL c.retention_years YEAR)<=?`, [day()]))
    await notifyRoles(['admin', 'officer'], `Retention period ended: ${r.title}`, `/records/${r.id}`, `retain-${r.id}`);
}
