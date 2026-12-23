import { useContext, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Avatar, Badge, Empty, Field, Form, Loading, Modal, Options, PageHead, Session, announce, formatDate, hue, isOffice, taskTone, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';
import { APPRAISAL_STATUSES, EDUCATION_LEVELS, GENDERS, ROLES, TASK_STATUSES } from '../../../shared/constants.ts';

export function People() {
  const user = useUser();
  const { data, error, reload } = useData<any[]>('/people');
  const lookups = useData('/lookups');
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<{ id: number; username: string; password: string }>();
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHead title="People" sub={isOffice(user) ? 'Everyone in the organisation.' : 'You and your team.'}>
        <button type="button" className="primary" onClick={() => setAdding(true)}>Add a person</button>
      </PageHead>
      <DataTable caption="People" rows={data} exportName="people" card={(p) => (
        <Link className="tile person-tile" to={`/people/${p.id}`}>
          <span className={`cover t${hue(p.department ?? '')}`} />
          <Avatar person={p} size="large" />
          <b>{p.name}</b>
          <small>{p.designation || ROLES[p.role as keyof typeof ROLES]}</small>
          <span className="chips"><span>{p.department ?? 'No department'}</span><span>{p.code}</span></span>
          {p.email && <small className="with-icon"><Icon name="mail" size={14} />{p.email}</small>}
          {!p.active && <Badge tone="bad">Deactivated</Badge>}
        </Link>
      )} columns={[
        { label: 'Name', value: (p) => p.name, render: (p) => <Link className="person" to={`/people/${p.id}`}><Avatar person={p} />{p.name}</Link> },
        { label: 'Code', value: (p) => p.code },
        { label: 'Department', value: (p) => p.department ?? '', filter: 'select' },
        { label: 'Designation', value: (p) => p.designation },
        { label: 'Role', value: (p) => ROLES[p.role as keyof typeof ROLES], filter: 'select' },
        { label: 'Status', value: (p) => (p.active ? 'Active' : 'Deactivated'), filter: 'select', render: (p) => <Badge tone={p.active ? 'good' : 'bad'}>{p.active ? 'Active' : 'Deactivated'}</Badge> },
      ]} />
      {adding && lookups.data && (
        <Modal title="Add a person" onClose={() => setAdding(false)}>
          <Form submit="Create account" onSubmit={async (v) => { setCreated(await api('/people', 'POST', v)); setAdding(false); reload(); }}>
            <div className="form-grid">
              <Field label="Username" hint="Used to sign in."><input name="username" required autoComplete="off" /></Field>
              {user.role === 'admin' && <Field label="Role"><select name="role" defaultValue="employee"><Options items={ROLES} /></select></Field>}
              <PersonFields lookups={lookups.data} employment />
            </div>
          </Form>
        </Modal>
      )}
      {created && <Temporary value={created} onClose={() => setCreated(undefined)} />}
    </>
  );
}

const Temporary = ({ value, onClose }: { value: { username: string; password: string }; onClose: () => void }) => (
  <Modal title="Temporary password" onClose={onClose}>
    <p>Give these details to the person. The password is shown only once and must be changed at first sign-in.</p>
    <dl className="details"><dt>Username</dt><dd><code>{value.username}</code></dd><dt>Password</dt><dd><code>{value.password}</code></dd></dl>
  </Modal>
);

function PersonFields({ lookups, person = {}, employment }: { lookups: any; person?: any; employment: boolean }) {
  const user = useUser();
  return (
    <>
      <Field label="First name"><input name="firstName" defaultValue={person.firstName} required /></Field>
      <Field label="Last name"><input name="lastName" defaultValue={person.lastName} required /></Field>
      <Field label="Email address"><input name="email" type="email" defaultValue={person.email} /></Field>
      <Field label="Phone"><input name="phone" type="tel" defaultValue={person.phone} /></Field>
      <Field label="Gender"><select name="gender" defaultValue={person.gender ?? ''}><option value="">Not recorded</option><Options items={GENDERS} /></select></Field>
      <Field label="Home address" wide><input name="address" defaultValue={person.address} /></Field>
      {employment && (
        <>
          <Field label="Employee code"><input name="code" defaultValue={person.code} required /></Field>
          <Field label="Department"><select name="departmentId" defaultValue={person.departmentId ?? user.departmentId ?? ''}><option value="">None</option><Options items={lookups.departments} /></select></Field>
          <Field label="Designation"><input name="designation" defaultValue={person.designation} /></Field>
          {isOffice(user) && <Field label="Manager"><select name="managerId" defaultValue={person.managerId ?? ''}><option value="">None</option><Options items={lookups.managers} /></select></Field>}
          <Field label="Joining date"><input name="joinedOn" type="date" defaultValue={person.joinedOn ?? ''} /></Field>
        </>
      )}
    </>
  );
}

const HISTORY = {
  education: {
    title: 'Education', add: 'Add qualification',
    fields: (e: any) => (
      <>
        <Field label="Level"><select name="level" defaultValue={e.level ?? 'Undergraduate'}><Options items={EDUCATION_LEVELS} /></select></Field>
        <Field label="Course"><input name="course" defaultValue={e.course} required /></Field>
        <Field label="School, college or university"><input name="institute" defaultValue={e.institute} required /></Field>
        <Field label="Year of passing"><input name="year" type="number" min={1950} defaultValue={e.year} required /></Field>
        <Field label="Result or percentage (optional)"><input name="grade" defaultValue={e.grade} /></Field>
      </>
    ),
    line: (e: any) => [`${e.course}`, `${e.level} · ${e.institute} · ${e.year}${e.grade ? ` · ${e.grade}` : ''}`],
  },
  experience: {
    title: 'Work experience', add: 'Add employer',
    fields: (e: any) => (
      <>
        <Field label="Employer"><input name="employer" defaultValue={e.employer} required /></Field>
        <Field label="Designation"><input name="designation" defaultValue={e.designation} required /></Field>
        <Field label="Salary (optional)"><input name="salary" defaultValue={e.salary} /></Field>
        <Field label="From year"><input name="fromYear" type="number" min={1950} defaultValue={e.fromYear} required /></Field>
        <Field label="To year" hint="Leave empty if still employed."><input name="toYear" type="number" min={1950} defaultValue={e.toYear ?? ''} /></Field>
      </>
    ),
    line: (e: any) => [`${e.designation}, ${e.employer}`, `${e.fromYear} to ${e.toYear ?? 'present'}${e.salary ? ` · ${e.salary}` : ''}`],
  },
};

export function Profile() {
  const user = useUser();
  const { refresh } = useContext(Session);
  const pid = Number(useParams().id);
  const { data: p, error, reload } = useData(`/people/${pid}`);
  const lookups = useData('/lookups');
  const [dialog, setDialog] = useState<{ type: 'edit' | 'status' } | { type: 'education' | 'experience'; item?: any }>();
  const [temporary, setTemporary] = useState<{ username: string; password: string }>();
  if (!p) return <Loading error={error} />;
  const mine = pid === user.id;
  const mayEdit = mine || p.canEdit;
  const done = (message: string) => { setDialog(undefined); reload(); announce(message); if (mine) refresh(); };

  return (
    <>
      <div className={`profile-cover t${hue(p.department ?? '')}`} />
      <div className="profile-face"><Avatar person={p} size="large" /></div>
      <PageHead title={p.name} sub={`${p.designation || ROLES[p.role as keyof typeof ROLES]} · ${p.department ?? 'No department'} · ${p.code}`}>
        {mayEdit && <button type="button" className="primary" onClick={() => setDialog({ type: 'edit' })}>Edit details</button>}
        {p.canEdit && !mine && <button type="button" onClick={() => setDialog({ type: 'status' })}>{p.active ? 'Deactivate' : 'Reactivate'}</button>}
        {user.role === 'admin' && !mine && <button type="button" onClick={async () => setTemporary(await api(`/people/${pid}/reset-password`, 'POST'))}>Reset password</button>}
        {(isOffice(user) || p.canEdit || mine) && <a className="button" href={`/api/reports/people?person=${pid}&format=pdf`}>Data sheet (PDF)</a>}
      </PageHead>
      {!p.active && <p className="notice bad">This account is deactivated: {p.inactiveReason}</p>}

      <div className="grid">
        <section className="card pad">
          <h2>Details</h2>
          {mayEdit && (
              <details className="photo-row"><summary>Change profile picture</summary>
              <Form submit="Upload picture" reset onSubmit={async (_, data) => { await api(`/people/${pid}/photo`, 'POST', data); done('Picture updated.'); }}>
                <Field label="New profile picture"><input type="file" name="file" accept=".png,.jpg,.jpeg" required /></Field>
              </Form>
              </details>
            )}
          <dl className="details">
            {[['Email', p.email], ['Phone', p.phone], ['Gender', p.gender], ['Address', p.address], ['Manager', p.manager], ['Joined', p.joinedOn && formatDate(p.joinedOn)], ['Username', p.username]].map(([k, v]) => (
              <div key={k as string}><dt>{k}</dt><dd>{v || '—'}</dd></div>
            ))}
          </dl>
        </section>

        {(['education', 'experience'] as const).map((kind) => (
          <section key={kind} className="card pad">
            <div className="card-head"><h2>{HISTORY[kind].title}</h2>
              {mayEdit && <button type="button" onClick={() => setDialog({ type: kind })}>{HISTORY[kind].add}</button>}</div>
            {p[kind].length ? (
              <ul className="plain">{p[kind].map((item: any) => {
                const [main, sub] = HISTORY[kind].line(item);
                return (
                  <li key={item.id}><b>{main}</b><span className="muted">{sub}</span>
                    {mayEdit && <span className="row-actions">
                      <button type="button" onClick={() => setDialog({ type: kind, item })}>Edit<span className="sr-only"> {main}</span></button>
                      <button type="button" onClick={async () => { if (confirm(`Remove "${main}"?`)) { await api(`/people/${pid}/${kind}/${item.id}`, 'DELETE'); done('Entry removed.'); } }}>Remove<span className="sr-only"> {main}</span></button>
                    </span>}
                  </li>
                );
              })}</ul>
            ) : <Empty>Nothing recorded yet.</Empty>}
          </section>
        ))}

        <section className="card pad">
          <h2>Appraisals</h2>
          {p.appraisals.length ? <ul className="plain">{p.appraisals.map((a: any) => (
            <li key={a.id}><Link to={`/appraisals/${a.id}`}>{a.cycle}</Link>
              <span className="muted">{APPRAISAL_STATUSES[a.status as keyof typeof APPRAISAL_STATUSES]}{a.status === 'confirmed' ? ` · ${a.total}/100` : ''}</span></li>
          ))}</ul> : <Empty>No appraisals yet.</Empty>}
        </section>
        <section className="card pad">
          <h2>Recent tasks</h2>
          {p.tasks.length ? <ul className="plain">{p.tasks.map((t: any) => (
            <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.title}</Link>
              <span className="muted">Due {formatDate(t.dueDate)}{t.total !== null ? ` · ${t.total}/100` : ''}</span>
              <Badge tone={taskTone(t.status)}>{TASK_STATUSES[t.status as keyof typeof TASK_STATUSES]}</Badge></li>
          ))}</ul> : <Empty>No tasks yet.</Empty>}
        </section>
      </div>

      {dialog?.type === 'edit' && lookups.data && (
        <Modal title={`Edit ${p.name}`} onClose={() => setDialog(undefined)}>
          <Form submit="Save changes" onSubmit={async (v) => { await api(`/people/${pid}`, 'PUT', v); done('Profile saved.'); }}>
            <div className="form-grid">
              {user.role === 'admin' && !mine && <Field label="Role"><select name="role" defaultValue={p.role}><Options items={ROLES} /></select></Field>}
              <PersonFields lookups={lookups.data} person={p} employment={isOffice(user) || (p.canEdit && !mine)} />
              {mine && <label className="check wide"><input type="checkbox" name="emailNotifications" defaultChecked={p.emailNotifications} /> Email me my notifications</label>}
            </div>
          </Form>
        </Modal>
      )}
      {(dialog?.type === 'education' || dialog?.type === 'experience') && (
        <Modal title={dialog.item ? `Edit ${HISTORY[dialog.type].title.toLowerCase()}` : HISTORY[dialog.type].add} onClose={() => setDialog(undefined)}>
          <Form submit="Save" onSubmit={async (v) => {
            await api(`/people/${pid}/${dialog.type}${dialog.item ? `/${dialog.item.id}` : ''}`, dialog.item ? 'PUT' : 'POST', v); done('Saved.');
          }}>{HISTORY[dialog.type].fields(dialog.item ?? {})}</Form>
        </Modal>
      )}
      {dialog?.type === 'status' && (
        <Modal title={p.active ? `Deactivate ${p.name}` : `Reactivate ${p.name}`} onClose={() => setDialog(undefined)}>
          <Form submit={p.active ? 'Deactivate account' : 'Reactivate account'} onSubmit={async (v) => {
            await api(`/people/${pid}/status`, 'POST', { active: !p.active, reason: v.reason }); done('Account updated.');
          }}>
            {p.active ? <Field label="Reason" hint="Their records are kept. They can no longer sign in."><input name="reason" required /></Field> : <p>They will be able to sign in again.</p>}
          </Form>
        </Modal>
      )}
      {temporary && <Temporary value={temporary} onClose={() => setTemporary(undefined)} />}
    </>
  );
}
