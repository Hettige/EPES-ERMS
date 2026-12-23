import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Badge, Empty, Field, Form, Loading, Modal, Options, PageHead, announce, formatDate, formatTime, taskTone, today, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';
import { DEADLINE_MARKS, DONE_STEPS, PRIORITIES, RATING_LABELS, TASK_MEASURES, TASK_STATUSES, canMoveTask, taskMarks } from '../../../shared/constants.ts';
import type { TaskStatus } from '../../../shared/constants.ts';

const OPEN = ['assigned', 'in_progress', 'submitted'];
const LANES: Record<TaskStatus, string> = {
  assigned: 'To do', in_progress: 'In progress', submitted: 'Review', completed: 'Done', evaluated: 'Done', archived: 'Done', cancelled: 'Cancelled',
};
const LANE_STATUS: Record<string, TaskStatus> = { 'To do': 'assigned', 'In progress': 'in_progress', Review: 'submitted', Done: 'completed' };
const Status = ({ task }: { task: { status: TaskStatus; dueDate: string } }) => (
  <>
    <Badge tone={taskTone(task.status)}>{TASK_STATUSES[task.status]}</Badge>
    {OPEN.includes(task.status) && task.dueDate < today() && <Badge tone="bad">Overdue</Badge>}
  </>
);

function TaskFields({ task = {} }: { task?: any }) {
  return (
    <>
      <Field label="Heading" wide><input name="title" defaultValue={task.title} required maxLength={120} /></Field>
      <Field label="Priority"><select name="priority" defaultValue={task.priority ?? 'Normal'}><Options items={PRIORITIES} /></select></Field>
      <Field label="Start date"><input name="startDate" type="date" defaultValue={task.startDate ?? today()} required /></Field>
      <Field label="End date"><input name="dueDate" type="date" defaultValue={task.dueDate} required /></Field>
      <Field label="Description" wide><textarea name="description" rows={4} defaultValue={task.description} required maxLength={2000} /></Field>
    </>
  );
}

export function Tasks() {
  const user = useUser();
  const navigate = useNavigate();
  const { data, error, reload } = useData<any[]>('/tasks');
  const people = useData<any[]>('/people');
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} />;
  const movable = (t: any, lane: string) => LANES[t.status as TaskStatus] !== lane && canMoveTask(t.status, LANE_STATUS[lane], t.assigneeId === user.id,
    user.role === 'admin' || (t.assigneeId !== user.id && (t.assignerId === user.id || t.assigneeManagerId === user.id)));
  async function drop(t: any, lane: string) {
    if (!movable(t, lane)) return;
    try {
      await api(`/tasks/${t.id}/status`, 'POST', { status: LANE_STATUS[lane] });
      announce(`"${t.title}" moved to ${lane}.`);
    } catch (e: any) { announce(e.message); }
    reload();
  }
  const team = (people.data ?? []).filter((p) => p.active && p.id !== user.id && (user.role === 'admin' || p.managerId === user.id));
  return (
    <>
      <PageHead title="Tasks" sub="Assigned work, progress and evaluation. Drag a card to another column to move it.">
        {team.length > 0 && <button type="button" className="primary" onClick={() => setAdding(true)}>Assign a task</button>}
      </PageHead>
      <DataTable caption="Tasks" rows={data} exportName="tasks"
        board={{ lanes: ['To do', 'In progress', 'Review', 'Done'], lane: (t) => LANES[t.status as TaskStatus], canMove: movable, move: drop }}
        card={(t) => (
          <Link className={`tile task-tile ${t.priority.toLowerCase()}`} to={`/tasks/${t.id}`} draggable={false}>
            <span className="chips"><span className={`priority ${t.priority.toLowerCase()}`}>{t.priority}</span><Status task={t} /></span>
            <b>{t.title}</b>
            <progress max={100} value={t.progress} aria-label={`${t.progress}% done`} />
            <span className="tile-foot"><small>{t.assignee}</small><small className="with-icon"><Icon name="clock" size={14} />{formatDate(t.dueDate)}</small></span>
            {t.total !== null && <span className="score">{t.total}/100</span>}
          </Link>
        )}
        columns={[
        { label: 'Task', value: (t) => t.title, render: (t) => <Link to={`/tasks/${t.id}`}>{t.title}</Link> },
        { label: 'Assigned to', value: (t) => t.assignee, filter: 'select' },
        { label: 'Priority', value: (t) => t.priority, filter: 'select', render: (t) => <span className={`priority ${t.priority.toLowerCase()}`}>{t.priority}</span> },
        { label: 'Status', value: (t) => TASK_STATUSES[t.status as TaskStatus], filter: 'select', render: (t) => <Status task={t} /> },
        { label: 'End date', value: (t) => t.dueDate, filter: 'date', render: (t) => formatDate(t.dueDate) },
        { label: 'Progress', value: (t) => t.progress, render: (t) => `${t.progress}%` },
        { label: 'Mark', value: (t) => t.total ?? '', render: (t) => (t.total === null ? '—' : `${t.total}/100`) },
      ]} />
      {adding && (
        <Modal title="Assign a task" onClose={() => setAdding(false)}>
          <Form submit="Assign task" onSubmit={async (v) => { const r = await api('/tasks', 'POST', v); announce('Task assigned.'); navigate(`/tasks/${r.id}`); }}>
            <div className="form-grid">
              <Field label="Assign to" wide><select name="assigneeId" required defaultValue="">
                <option value="" disabled>Choose a person</option>
                <Options items={team.map((p) => ({ id: p.id, name: `${p.name} (${p.code})` }))} />
              </select></Field>
              <TaskFields />
            </div>
          </Form>
        </Modal>
      )}
    </>
  );
}

export function TaskDetail() {
  const navigate = useNavigate();
  const tid = Number(useParams().id);
  const { data: t, error, reload } = useData(`/tasks/${tid}`);
  const [dialog, setDialog] = useState<'edit' | 'evaluate'>();
  const [failure, setFailure] = useState('');
  if (!t) return <Loading error={error} />;
  const done = (message: string) => { setDialog(undefined); setFailure(''); reload(); announce(message); };
  async function move(status: string, progress?: number) {
    try { await api(`/tasks/${tid}/status`, 'POST', { status, progress }); done('Task updated.'); }
    catch (e: any) { setFailure(e.message); }
  }
  const open = OPEN.includes(t.status);
  const e = t.evaluation;

  return (
    <>
      <PageHead title={t.title} sub={<>Assigned to <Link to={`/people/${t.assigneeId}`}>{t.assignee}</Link> by {t.assigner}</>}>
        {t.isAssignee && (t.status === 'assigned') && <button type="button" className="primary" onClick={() => move('in_progress', 0)}>Start work</button>}
        {t.isAssignee && t.status === 'in_progress' && <button type="button" className="primary" onClick={() => move('submitted')}>Submit for review</button>}
        {t.canReview && open && <button type="button" className="primary" onClick={() => move('completed')}>Mark completed</button>}
        {t.canReview && t.status === 'submitted' && <button type="button" onClick={() => move('in_progress', 90)}>Send back</button>}
        {t.canReview && (t.status === 'completed' || t.status === 'evaluated') && <button type="button" className="primary" onClick={() => setDialog('evaluate')}>{e ? 'Change evaluation' : 'Evaluate'}</button>}
        {t.canReview && open && <button type="button" onClick={() => setDialog('edit')}>Edit</button>}
        {t.canReview && open && <button type="button" onClick={() => confirm('Cancel this task?') && move('cancelled')}>Cancel task</button>}
        {t.canReview && !['evaluated', 'archived'].includes(t.status) && <button type="button" className="danger" onClick={async () => {
          if (confirm('Delete this task permanently?')) { await api(`/tasks/${tid}`, 'DELETE'); announce('Task deleted.'); navigate('/tasks'); }
        }}>Delete</button>}
      </PageHead>
      {failure && <p className="error" role="alert">{failure}</p>}

      <div className="grid">
        <section className="card pad">
          <h2>Task</h2>
          <p><Status task={t} /></p>
          <p className="prewrap">{t.description}</p>
          <dl className="details">
            <div><dt>Priority</dt><dd>{t.priority}</dd></div>
            <div><dt>Start date</dt><dd>{formatDate(t.startDate)}</dd></div>
            <div><dt>End date</dt><dd>{formatDate(t.dueDate)}</dd></div>
            <div><dt>Finished</dt><dd>{formatDate(t.completedOn)}</dd></div>
          </dl>
          <label className="field"><span>Progress: {t.progress}%</span><progress max={100} value={t.progress} /></label>
          {t.isAssignee && t.status === 'in_progress' && (
            <Form submit="Update progress" onSubmit={async (v) => { await api(`/tasks/${tid}/status`, 'POST', { status: 'in_progress', progress: Number(v.progress) }); done('Progress saved.'); }}>
              <Field label="How far along is it?"><select name="progress" defaultValue={t.progress}>{[0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => <option key={n} value={n}>{n}%</option>)}</select></Field>
            </Form>
          )}
        </section>

        <section className="card pad">
          <h2>Notes</h2>
          {t.notes.length ? <ul className="plain">{t.notes.map((n: any) => (
            <li key={n.id}><span className="prewrap">{n.text}</span><span className="muted">{n.author} · {formatTime(n.at)}</span></li>
          ))}</ul> : <Empty>No notes yet.</Empty>}
          <Form submit="Add note" reset onSubmit={async (v) => { await api(`/tasks/${tid}/notes`, 'POST', v); done('Note added.'); }}>
            <Field label="New note"><textarea name="text" rows={2} required maxLength={1000} /></Field>
          </Form>
        </section>

        {e && (
          <section className="card pad wide">
            <h2>Evaluation: {e.total}/100</h2>
            <dl className="details">
              <div><dt>Met the deadline</dt><dd>{e.onDeadline ? 'Yes' : 'No'}</dd></div>
              <div><dt>Work done</dt><dd>{e.donePct}%</dd></div>
              {TASK_MEASURES.map((m) => <div key={m.key}><dt>{m.label}</dt><dd>{RATING_LABELS[e[m.key]]} ({taskMarks(e[m.key], m.max)}/{m.max})</dd></div>)}
            </dl>
            <h3>Feedback</h3>
            <p className="prewrap">{e.feedback}</p>
            <p className="muted">{e.evaluator} · {e.evaluatorCode} · {e.evaluatorDesignation} · {formatDate(e.evaluatedOn)}</p>
          </section>
        )}
      </div>

      {dialog === 'edit' && (
        <Modal title="Edit task" onClose={() => setDialog(undefined)}>
          <Form submit="Save changes" onSubmit={async (v) => { await api(`/tasks/${tid}`, 'PUT', v); done('Task saved.'); }}>
            <div className="form-grid"><TaskFields task={t} /></div>
          </Form>
        </Modal>
      )}
      {dialog === 'evaluate' && (
        <Modal title="Evaluate task" onClose={() => setDialog(undefined)}>
          <Form submit="Save evaluation" onSubmit={async (v) => { await api(`/tasks/${tid}/evaluation`, 'POST', v); done('Evaluation saved.'); }}>
            <Field label={`Was the deadline met? (${DEADLINE_MARKS} marks)`}>
              <select name="onDeadline" defaultValue={e ? String(!!e.onDeadline) : String((t.completedOn ?? today()) <= t.dueDate)}><option value="true">Yes</option><option value="false">No</option></select>
            </Field>
            <Field label="Percentage of work done (20 marks)">
              <select name="donePct" defaultValue={e?.donePct ?? 100}>{DONE_STEPS.map((n) => <option key={n} value={n}>{n}%</option>)}</select>
            </Field>
            {TASK_MEASURES.map((m) => (
              <Field key={m.key} label={`${m.label} (${m.max} marks)`}>
                <select name={m.key} required defaultValue={e?.[m.key] ?? ''}>
                  <option value="" disabled>Choose a rating</option>
                  {RATING_LABELS.map((label, i) => <option key={label} value={i}>{label}</option>)}
                </select>
              </Field>
            ))}
            <Field label="Feedback to the employee"><textarea name="feedback" rows={3} required defaultValue={e?.feedback} maxLength={2000} /></Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
