import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Badge, Empty, ErrorText, Field, Form, Loading, Modal, PageHead, announce, formatDate, formatTime, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';

export function Notifications() {
  const { data, error, reload } = useData('/notifications');
  if (!data) return <Loading error={error} />;
  const read = async (id?: number) => { await api('/notifications/read', 'POST', { id }); reload(); window.dispatchEvent(new Event('notifications')); };
  return (
    <>
      <PageHead title="Notices" sub={`${data.unread} unread`}>
        <button type="button" disabled={!data.unread} onClick={() => read()}>Mark all as read</button>
      </PageHead>
      <section className="card pad">
        {data.items.length ? <ul className="plain">{data.items.map((n: any) => (
          <li key={n.id} className={`line ${n.isRead ? '' : 'unread'}`}>
            <span className="stat-icon small"><Icon name="bell" size={18} /></span>
            <span className="grow"><Link to={n.link} onClick={() => read(n.id)}>{n.text}</Link><small>{formatTime(n.at)}</small></span>
            {!n.isRead && <Badge tone="info">New</Badge>}
          </li>
        ))}</ul> : <Empty>No notices yet.</Empty>}
      </section>
    </>
  );
}

export function Admin() {
  const user = useUser();
  const tabs: [string, string][] = [['cycles', 'Appraisal cycles'], ['categories', 'Retention schedule'],
    ...(user.role === 'admin' ? [['departments', 'Departments'], ['inbox', 'Inbox and email'], ['audit', 'Audit trail']] as [string, string][] : [])];
  const section = useParams().section ?? 'cycles';
  return (
    <>
      <PageHead title="Administration" />
      <nav className="subnav" aria-label="Administration sections">
        {tabs.map(([k, label]) => <NavLink key={k} to={`/admin/${k}`} className={section === k ? 'active' : ''}>{label}</NavLink>)}
      </nav>
      {section === 'cycles' && <Cycles />}
      {section === 'categories' && <Categories />}
      {section === 'departments' && <Departments />}
      {section === 'inbox' && <Inbox />}
      {section === 'audit' && <Audit />}
    </>
  );
}

function Cycles() {
  const { data, error, reload } = useData('/lookups');
  if (!data) return <Loading error={error} />;
  return (
    <div className="grid">
      <section className="card pad">
        <h2>Cycles</h2>
        {data.cycles.length ? <ul className="plain">{data.cycles.map((c: any) => (
          <li key={c.id}><b>{c.name}</b><span className="muted">{formatDate(c.startDate)} to {formatDate(c.endDate)}</span>
            <Badge tone={c.status === 'open' ? 'good' : 'quiet'}>{c.status === 'open' ? 'Open' : 'Closed'}</Badge>
            <span className="row-actions"><button type="button" onClick={async () => {
              const { added } = await api(`/admin/cycles/${c.id}`, 'PUT', { status: c.status === 'open' ? 'closed' : 'open' });
              reload(); announce(added ? `Cycle opened, ${added} appraisals added.` : 'Cycle updated.');
            }}>{c.status === 'open' ? 'Close' : 'Reopen and add new staff'}<span className="sr-only"> {c.name}</span></button></span>
          </li>
        ))}</ul> : <Empty>No cycles yet.</Empty>}
      </section>
      <section className="card pad">
        <h2>Open a new cycle</h2>
        <Form submit="Open cycle" reset onSubmit={async (v) => { const r = await api('/admin/cycles', 'POST', v); reload(); announce(`Cycle opened with ${r.opened} appraisals.`); }}>
          <Field label="Name"><input name="name" required maxLength={80} placeholder="Annual review 2027" /></Field>
          <Field label="Start date"><input name="startDate" type="date" required /></Field>
          <Field label="End date"><input name="endDate" type="date" required /></Field>
        </Form>
      </section>
    </div>
  );
}

function Categories() {
  const { data, error, reload } = useData('/lookups');
  const [editing, setEditing] = useState<any>();
  if (!data) return <Loading error={error} />;
  return (
    <>
      <p><button type="button" className="primary" onClick={() => setEditing({})}>Add category</button></p>
      <DataTable<any> caption="Retention schedule" rows={data.categories} columns={[
        { label: 'Code', value: (c) => c.code },
        { label: 'Category', value: (c) => c.name, render: (c) => <button type="button" className="link" onClick={() => setEditing(c)}>{c.name}<span className="sr-only">, edit</span></button> },
        { label: 'Keep for (years)', value: (c) => c.retentionYears },
        { label: 'Description', value: (c) => c.description },
      ]} />
      {editing && (
        <Modal title={editing.id ? 'Edit category' : 'Add category'} onClose={() => setEditing(undefined)}>
          <Form submit="Save" onSubmit={async (v) => {
            await api(`/admin/categories${editing.id ? `/${editing.id}` : ''}`, editing.id ? 'PUT' : 'POST', v); setEditing(undefined); reload(); announce('Schedule saved.');
          }}>
            <Field label="Code"><input name="code" defaultValue={editing.code} required maxLength={12} /></Field>
            <Field label="Name"><input name="name" defaultValue={editing.name} required /></Field>
            <Field label="Retention period in years"><input name="retentionYears" type="number" min={0} max={100} defaultValue={editing.retentionYears ?? 7} required /></Field>
            <Field label="Description"><textarea name="description" rows={2} defaultValue={editing.description} /></Field>
          </Form>
        </Modal>
      )}
    </>
  );
}

function Departments() {
  const { data, error, reload } = useData('/lookups');
  const [failure, setFailure] = useState('');
  if (!data) return <Loading error={error} />;
  return (
    <div className="grid">
      <section className="card pad">
        <h2>Departments</h2>
        <ErrorText>{failure}</ErrorText>
        <ul className="plain">{data.departments.map((d: any) => (
          <li key={d.id}><b>{d.name}</b><span className="row-actions"><button type="button" onClick={async () => {
            try { await api(`/admin/departments/${d.id}`, 'DELETE'); setFailure(''); reload(); } catch (e: any) { setFailure(e.message); }
          }}>Remove<span className="sr-only"> {d.name}</span></button></span></li>
        ))}</ul>
      </section>
      <section className="card pad">
        <h2>Add a department</h2>
        <Form submit="Add" reset onSubmit={async (v) => { await api('/admin/departments', 'POST', v); reload(); announce('Department added.'); }}>
          <Field label="Name"><input name="name" required maxLength={80} /></Field>
        </Form>
      </section>
    </div>
  );
}

function Inbox() {
  const { data, error, reload } = useData('/admin/inbox');
  if (!data) return <Loading error={error} />;
  const decide = async (url: string, status: string) => { await api(url, 'POST', { status }); reload(); announce('Updated.'); };
  return (
    <div className="grid">
      <section className="card pad">
        <h2>Account requests</h2>
        {data.requests.length ? <ul className="plain">{data.requests.map((r: any) => (
          <li key={r.id}><b>{r.name}</b><span className="muted">{r.email} · {formatTime(r.at)}</span><span>{r.message}</span>
            <Badge tone={r.status === 'new' ? 'warn' : 'quiet'}>{r.status[0].toUpperCase() + r.status.slice(1)}</Badge>
            {r.status === 'new' && <span className="row-actions">
              <button type="button" onClick={() => decide(`/admin/requests/${r.id}`, 'approved')}>Approve</button>
              <button type="button" onClick={() => decide(`/admin/requests/${r.id}`, 'declined')}>Decline</button>
            </span>}
            {r.status === 'approved' && <Link to="/people">Create the account under People</Link>}
          </li>
        ))}</ul> : <Empty>No requests.</Empty>}
      </section>
      <section className="card pad wide">
        <h2>Email delivery</h2>
        <p>{data.emailOn ? 'Email is switched on.' : 'Email is off (no SMTP server configured). Notices appear inside the system only. See “Email setup” in the README.'}</p>
        {data.outbox.length > 0 && <ul className="plain">{data.outbox.map((m: any) => (
          <li key={m.id}><span>{m.subject}</span><span className="muted">{m.toEmail} · {formatTime(m.at)} · {m.status}{m.error ? ` · ${m.error}` : ''}</span></li>
        ))}</ul>}
      </section>
    </div>
  );
}

function Audit() {
  const { data, error } = useData<any[]>('/admin/audit');
  if (!data) return <Loading error={error} />;
  return (
    <DataTable caption="Audit trail" rows={data} exportName="audit-trail" columns={[
      { label: 'When', value: (a) => a.at, filter: 'date', render: (a) => formatTime(a.at) },
      { label: 'Who', value: (a) => a.actor, filter: 'select' },
      { label: 'Action', value: (a) => a.action, filter: 'select' },
      { label: 'Detail', value: (a) => a.detail },
    ]} />
  );
}
