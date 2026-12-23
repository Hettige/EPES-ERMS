import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Badge, ErrorText, Field, Form, Loading, Modal, Options, PageHead, announce, fileSize, formatDate, formatTime, hue, isOffice, today, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';
import { CONFIDENTIALITY, RECORD_STATUSES, UPLOAD_TYPES } from '../../../shared/constants.ts';
import type { Confidentiality, RecordStatus } from '../../../shared/constants.ts';

const TONE = { pending: 'warn', active: 'good', disposed: 'quiet' } as const;

function RecordFields({ record = {}, lookups, people }: { record?: any; lookups: any; people: any[] }) {
  const user = useUser();
  const levels = Object.fromEntries(Object.entries(CONFIDENTIALITY).filter(([k]) => isOffice(user) || k !== 'restricted'));
  return (
    <>
      <Field label="Title" wide><input name="title" defaultValue={record.title} required maxLength={150} /></Field>
      <Field label="Category" hint="Sets how long the record is kept.">
        <select name="categoryId" required defaultValue={record.categoryId ?? ''}>
          <option value="" disabled>Choose a category</option>
          {lookups.categories.map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name} ({c.retentionYears} years)</option>)}
        </select>
      </Field>
      {user.role !== 'employee' && (
        <Field label="Belongs to">
          <select name="ownerId" defaultValue={record.ownerId ?? ''}>
            {isOffice(user) && <option value="">The organisation (no single person)</option>}
            <Options items={people.map((p) => ({ id: p.id, name: p.name }))} />
          </select>
        </Field>
      )}
      <Field label="Classification"><select name="confidentiality" defaultValue={record.confidentiality ?? 'internal'}><Options items={levels} /></select></Field>
      <Field label="Record date"><input name="recordDate" type="date" defaultValue={record.recordDate ?? today()} required /></Field>
      <Field label="Tags (optional)"><input name="tags" defaultValue={record.tags} maxLength={200} /></Field>
      <Field label="Description (optional)" wide><textarea name="description" rows={3} defaultValue={record.description} maxLength={1000} /></Field>
    </>
  );
}
const FileField = ({ label }: { label: string }) => (
  <Field label={label} hint={`${UPLOAD_TYPES.join(', ')} · up to 10 MB`} wide><input type="file" name="file" accept={UPLOAD_TYPES.join()} required /></Field>
);

export function Records() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data, error } = useData<any[]>('/records');
  const lookups = useData('/lookups');
  const people = useData<any[]>('/people');
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHead title="Records" sub="The electronic file: classified, versioned and kept according to the retention schedule.">
        <button type="button" className="primary" onClick={() => setParams({ new: '1' })}>File a record</button>
      </PageHead>
      <DataTable caption="Records" rows={data} exportName="records" card={(r) => (
        <Link className="tile record-tile" to={`/records/${r.id}`}>
          <span className={`file-icon t${hue(r.category)}`}><Icon name={r.confidentiality === 'restricted' ? 'lock' : 'records'} size={26} /></span>
          <small>{r.ref}</small>
          <b>{r.title}</b>
          <small>{r.owner ?? 'Organisation'} · {r.category}</small>
          <span className="chips">
            <Badge tone={TONE[r.status as RecordStatus]}>{RECORD_STATUSES[r.status as RecordStatus]}</Badge>
            <Badge tone="quiet">{CONFIDENTIALITY[r.confidentiality as Confidentiality]}</Badge>
            {r.legalHold && <Badge tone="bad">Legal hold</Badge>}
          </span>
          <span className="tile-foot"><small>v{r.version}</small><small>Keep until {formatDate(r.retainUntil)}</small></span>
        </Link>
      )} columns={[
        { label: 'Reference', value: (r) => r.ref, render: (r) => <span className="nowrap">{r.ref}</span> },
        { label: 'Title', value: (r) => `${r.title} ${r.tags}`, render: (r) => <><Link to={`/records/${r.id}`}>{r.title}</Link>{r.legalHold && <Badge tone="bad">Legal hold</Badge>}</> },
        { label: 'Category', value: (r) => r.category, filter: 'select' },
        { label: 'Person', value: (r) => r.owner ?? 'Organisation', filter: 'select' },
        { label: 'Classification', value: (r) => CONFIDENTIALITY[r.confidentiality as Confidentiality], filter: 'select' },
        { label: 'Status', value: (r) => RECORD_STATUSES[r.status as RecordStatus], filter: 'select', render: (r) => <Badge tone={TONE[r.status as RecordStatus]}>{RECORD_STATUSES[r.status as RecordStatus]}</Badge> },
        { label: 'Dated', value: (r) => r.recordDate, filter: 'date', render: (r) => <span className="nowrap">{formatDate(r.recordDate)}</span> },
        { label: 'Keep until', value: (r) => r.retainUntil, render: (r) => <>{formatDate(r.retainUntil)}{r.status === 'active' && !r.legalHold && r.retainUntil <= today() && <Badge tone="warn">Due</Badge>}</> },
      ]} />
      {params.get('new') && lookups.data && people.data && (
        <Modal title="File a record" onClose={() => setParams({})}>
          <Form submit="File record" onSubmit={async (_, form) => { const r = await api('/records', 'POST', form); announce('Record filed.'); navigate(`/records/${r.id}`); }}>
            <div className="form-grid"><FileField label="Document" /><RecordFields lookups={lookups.data} people={people.data} /></div>
          </Form>
        </Modal>
      )}
    </>
  );
}

export function RecordDetail() {
  const user = useUser();
  const rid = Number(useParams().id);
  const { data: r, error, reload } = useData(`/records/${rid}`);
  const lookups = useData('/lookups');
  const people = useData<any[]>('/people');
  const [dialog, setDialog] = useState<'edit' | 'version' | 'hold' | 'dispose'>();
  const [failure, setFailure] = useState('');
  if (!r) return <Loading error={error} />;
  const done = (message: string) => { setDialog(undefined); setFailure(''); reload(); announce(message); };
  async function act(run: () => Promise<string>) {
    try { done(await run()); } catch (e: any) { setFailure(e.message); }
  }

  return (
    <>
      <PageHead title={r.title} sub={`${r.ref} · ${r.category}`}>
        {r.canAddVersion && <button type="button" className="primary" onClick={() => setDialog('version')}>Add new version</button>}
        {r.canEdit && <button type="button" onClick={() => setDialog('edit')}>Edit details</button>}
        {r.canManage && r.status === 'pending' && <button type="button" className="primary" onClick={() => act(async () => { await api(`/records/${rid}/verify-filing`, 'POST', {}); return 'Record verified.'; })}>Verify filing</button>}
        {r.canManage && r.status !== 'disposed' && <button type="button" onClick={() => setDialog('hold')}>{r.legalHold ? 'Release legal hold' : 'Place legal hold'}</button>}
        {user.role === 'admin' && r.status !== 'disposed' && !r.legalHold && <button type="button" className="danger" onClick={() => setDialog('dispose')}>Dispose</button>}
      </PageHead>
      <ErrorText>{failure}</ErrorText>
      {r.legalHold && <p className="notice bad">Legal hold: this record cannot be disposed of.</p>}
      {r.status === 'disposed' && <p className="notice">Disposed on {formatDate(r.disposedOn)}: {r.disposalReason}. The files were destroyed; this description and history remain.</p>}

      <div className="grid">
        <section className="card pad">
          <h2>Description</h2>
          {r.description && <p className="prewrap">{r.description}</p>}
          <dl className="details">
            <div><dt>Status</dt><dd><Badge tone={TONE[r.status as RecordStatus]}>{RECORD_STATUSES[r.status as RecordStatus]}</Badge></dd></div>
            <div><dt>Belongs to</dt><dd>{r.ownerId ? <Link to={`/people/${r.ownerId}`}>{r.owner}</Link> : 'Organisation'}</dd></div>
            <div><dt>Classification</dt><dd>{CONFIDENTIALITY[r.confidentiality as Confidentiality]}</dd></div>
            <div><dt>Record date</dt><dd>{formatDate(r.recordDate)}</dd></div>
            <div><dt>Keep until</dt><dd>{formatDate(r.retainUntil)}</dd></div>
            <div><dt>Tags</dt><dd>{r.tags || '—'}</dd></div>
          </dl>
        </section>
        <section className="card pad">
          <h2>Versions</h2>
          <ul className="plain">{r.versions.map((v: any) => (
            <li key={v.id}>
              <b>Version {v.version}: {v.fileName}</b>
              <span className="muted">{fileSize(v.size)} · {v.uploadedBy} · {formatTime(v.at)} · {v.note}</span>
              <span className="muted hash">SHA-256 {v.sha256}</span>
              {r.status !== 'disposed' && <span className="row-actions">
                <a className="button" href={`/api/records/${rid}/versions/${v.version}/download`}>Download<span className="sr-only"> version {v.version}</span></a>
                <button type="button" onClick={() => act(async () => {
                  const { intact } = await api(`/records/${rid}/versions/${v.version}/verify`, 'POST', {});
                  if (!intact) throw new Error(`Version ${v.version} failed the integrity check. Tell the records office.`);
                  return `Version ${v.version} is intact: it matches the fingerprint taken when it was filed.`;
                })}>Check integrity<span className="sr-only"> of version {v.version}</span></button>
              </span>}
            </li>
          ))}</ul>
        </section>
        <section className="card pad wide">
          <h2>History of this record</h2>
          <ul className="plain">{r.history.map((h: any) => (
            <li key={h.id}><span>{h.action.replace('record-', '')}: {h.detail}</span><span className="muted">{h.actor ?? 'System'} · {formatTime(h.at)}</span></li>
          ))}</ul>
        </section>
      </div>

      {dialog === 'edit' && lookups.data && people.data && (
        <Modal title="Edit record details" onClose={() => setDialog(undefined)}>
          <Form submit="Save changes" onSubmit={async (v) => { await api(`/records/${rid}`, 'PUT', v); done('Record saved.'); }}>
            <div className="form-grid"><RecordFields record={r} lookups={lookups.data} people={people.data} /></div>
          </Form>
        </Modal>
      )}
      {dialog === 'version' && (
        <Modal title="Add a new version" onClose={() => setDialog(undefined)}>
          <Form submit="Upload version" onSubmit={async (_, form) => { await api(`/records/${rid}/versions`, 'POST', form); done('New version filed.'); }}>
            <FileField label="Document" />
            <Field label="What changed?"><input name="note" required maxLength={300} /></Field>
          </Form>
        </Modal>
      )}
      {dialog === 'hold' && (
        <Modal title={r.legalHold ? 'Release legal hold' : 'Place legal hold'} onClose={() => setDialog(undefined)}>
          <Form submit="Confirm" onSubmit={async (v) => { await api(`/records/${rid}/hold`, 'POST', { hold: !r.legalHold, reason: v.reason }); done('Legal hold updated.'); }}>
            <Field label="Reason"><input name="reason" required maxLength={300} /></Field>
          </Form>
        </Modal>
      )}
      {dialog === 'dispose' && (
        <Modal title="Dispose of this record" onClose={() => setDialog(undefined)}>
          <Form submit="Destroy the files" onSubmit={async (v) => { await api(`/records/${rid}/dispose`, 'POST', v); done('Record disposed of.'); }}>
            <p>Every version is destroyed permanently. This cannot be undone.</p>
            <Field label="Reason and authority for disposal"><input name="reason" required maxLength={300} /></Field>
            <label className="check"><input type="checkbox" required /> I understand that the files cannot be recovered.</label>
          </Form>
        </Modal>
      )}
    </>
  );
}
