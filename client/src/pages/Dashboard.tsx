import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../api.ts';
import { Badge, Bars, Empty, Loading, Ring, Stat, formatDate, formatTime, taskTone, today, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';
import type { IconName } from '../icons.tsx';
import { TASK_STATUSES, grade } from '../../../shared/constants.ts';
import type { TaskStatus } from '../../../shared/constants.ts';

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return <time dateTime={now.toISOString()}>{now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>;
}

export function Dashboard() {
  const user = useUser();
  const { data, error } = useData('/dashboard');
  if (!data) return <Loading error={error} />;
  const todo: [number, string, string][] = ([
    [data.pendingRecords, 'record(s) to verify', '/records'], [data.toConfirm, 'appraisal(s) to confirm', '/appraisals'],
    [data.toAppraise, 'appraisal(s) to complete', '/appraisals'], [data.toAcknowledge, 'appraisal(s) to acknowledge', '/appraisals'],
    [data.disposalDue, 'record(s) past retention', '/records'], [data.overdue, 'overdue task(s)', '/tasks'],
  ] as [number, string, string][]).map(([n, label, to]) => [n, label.replace('(s)', n === 1 ? '' : 's'), to]);
  const needed = todo.filter(([n]) => n > 0);
  const figures: [string, number, string, IconName][] = [
    ...(user.role === 'employee' ? [] : [['People', data.people, '/people', 'people'] as [string, number, string, IconName]]),
    ['Active records', data.records, '/records', 'records'], ['Open tasks', data.openTasks, '/tasks', 'tasks'], ['Overdue', data.overdue, '/tasks', 'alert'],
  ];
  const bands: [string, number][] = [85, 70, 55, 40, 0].map((low) => [grade(low), data.ratings.filter((t: number) => grade(t) === grade(low)).length]);
  const total = Object.values(data.tasksByStatus as Record<string, number>).reduce((a, b) => a + b, 0);
  const finished = ['completed', 'evaluated', 'archived'].reduce((n, k) => n + (data.tasksByStatus[k] ?? 0), 0);
  const hour = new Date().getHours();

  return (
    <>
      <div className="banner">
        <div>
          <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {user.firstName}</h1>
          <p><Clock /></p>
          <p className="row-actions">
            <Link className="button light" to="/records?new=1"><Icon name="plus" size={18} />File a record</Link>
            <Link className="button glass" to="/calendar"><Icon name="calendar" size={18} />Open calendar</Link>
          </p>
        </div>
        <div className="banner-meter">
          <Ring value={total ? Math.round((finished / total) * 100) : 0} size={128} label="%" />
          <span>{finished} of {total} tasks finished</span>
        </div>
      </div>

      <div className="stats">
        {figures.map(([label, value, to, icon], i) => <Stat key={label} icon={icon} tone={i + 1} value={value} label={<Link to={to}>{label}</Link>} />)}
      </div>

      <div className="grid">
        <section className="card pad">
          <h2>Needs your attention</h2>
          {needed.length ? <ul className="todo">{needed.map(([n, label, to]) => <li key={label}><Link to={to}><b>{n}</b><span>{label}</span><Icon name="arrow" size={18} /></Link></li>)}</ul>
            : <Empty>All caught up. Nothing is waiting for you.</Empty>}
        </section>
        <section className="card pad">
          <h2>Next deadlines</h2>
          {data.upcoming.length ? (
            <ul className="plain">{data.upcoming.map((t: any) => (
              <li key={t.id} className="line"><span className="date-tile"><b>{Number(t.dueDate.slice(8))}</b>{new Date(`${t.dueDate}T00:00:00`).toLocaleDateString('en-GB', { month: 'short' })}</span>
                <span className="grow"><Link to={`/tasks/${t.id}`}>{t.title}</Link><small>{t.assignee}</small></span>
                {t.dueDate < today() ? <Badge tone="bad">Overdue</Badge> : <Badge tone={taskTone(t.status)}>{TASK_STATUSES[t.status as TaskStatus]}</Badge>}</li>
            ))}</ul>
          ) : <Empty>No open tasks.</Empty>}
        </section>
        <section className="card pad">
          <h2>Tasks by status</h2>
          <Bars data={Object.entries(TASK_STATUSES).filter(([k]) => data.tasksByStatus[k]).map(([k, label]) => [label, data.tasksByStatus[k]])} />
        </section>
        <section className="card pad">
          <h2>Records by category</h2>
          <Bars data={Object.entries(data.recordsByCategory as Record<string, number>)} />
        </section>
        {user.role !== 'employee' && (
          <section className="card pad">
            <h2>Confirmed appraisal grades</h2>
            <Bars data={data.ratings.length ? bands : []} empty="No confirmed appraisals yet." />
          </section>
        )}
        <section className="card pad">
          <h2>My appraisal marks</h2>
          {data.mine.length ? <div className="rings">{data.mine.map((m: any) => <figure key={m.cycle}><Ring value={m.total} /><figcaption>{m.cycle}<small>{grade(m.total)}</small></figcaption></figure>)}</div>
            : <Empty>No confirmed appraisal yet.</Empty>}
        </section>
        <section className="card pad wide">
          <h2>Recent activity</h2>
          {data.activity.length ? <ul className="timeline">{data.activity.map((a: any) => (
            <li key={a.id}><b>{a.detail}</b><small>{a.actor ?? 'System'} · {a.action.replace('-', ' ')} · {formatTime(a.at)}</small></li>
          ))}</ul> : <Empty>No activity yet.</Empty>}
        </section>
      </div>
    </>
  );
}
