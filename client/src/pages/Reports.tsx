import { useState } from 'react';
import { useData } from '../api.ts';
import { Empty, ErrorText, Field, Options, PageHead, isOffice, useUser } from '../ui.tsx';
import { Icon } from '../icons.tsx';
import type { IconName } from '../icons.tsx';

const ICONS: Record<string, IconName> = { people: 'people', tasks: 'tasks', appraisals: 'star', records: 'records', audit: 'shield' };

export function Reports() {
  const user = useUser();
  const types: Record<string, string> = {
    people: 'Employee register / data sheet', tasks: 'Task report', appraisals: 'Performance appraisals', records: 'Records register',
    ...(isOffice(user) ? { audit: 'Audit trail' } : {}),
  };
  const [type, setType] = useState('people');
  const [filters, setFilters] = useState({ from: '', to: '', department: '', person: '' });
  const lookups = useData('/lookups');
  const people = useData<any[]>('/people');
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  const { data, error } = useData(`/reports/${type}?${query}`);
  const set = (key: string) => (e: { target: { value: string } }) => setFilters({ ...filters, [key]: e.target.value });
  const link = (format: string) => `/api/reports/${type}?${query}${query ? '&' : ''}format=${format}`;

  return (
    <>
      <PageHead title="Reports" sub="Choose a report, narrow it with the filters, then download it." />
      <div className="report-types" role="group" aria-label="Report">
        {Object.entries(types).map(([key, label], i) => (
          <button key={key} type="button" className={`t${i + 1}`} aria-pressed={type === key} onClick={() => setType(key)}><span className="stat-icon"><Icon name={ICONS[key]} size={24} /></span>{label}</button>
        ))}
      </div>
      <section className="card pad">
        <div className="form-grid">
          <Field label="Person" hint="Choose one for a detailed sheet."><select value={filters.person} onChange={set('person')}><option value="">Everyone</option><Options items={(people.data ?? []).map((p) => ({ id: p.id, name: p.name }))} /></select></Field>
          {type !== 'audit' && <Field label="Department"><select value={filters.department} onChange={set('department')}><option value="">All</option><Options items={lookups.data?.departments ?? []} /></select></Field>}
          <Field label="From date"><input type="date" value={filters.from} onChange={set('from')} /></Field>
          <Field label="To date"><input type="date" value={filters.to} onChange={set('to')} /></Field>
        </div>
        <div className="row-actions">
          <a className="button primary" href={link('pdf')}><Icon name="download" size={18} />Download PDF</a>
          <a className="button" href={link('xlsx')}>Download Excel</a>
          <a className="button" href={link('csv')}>Download CSV</a>
          <button type="button" onClick={() => setFilters({ from: '', to: '', department: '', person: '' })}>Clear filters</button>
        </div>
      </section>
      <ErrorText>{error}</ErrorText>
      {data && (
        <section className="card pad" aria-label="Report preview">
          <h2>{data.title}</h2>
          <p className="muted">Generated {data.generatedAt} by {data.generatedBy}{data.filters.length ? ` · ${data.filters.join(' · ')}` : ''}</p>
          <dl className="figures small">{data.summary.map(([k, v]: [string, string]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {data.sections.map((s: any) => (
            <div key={s.title}>
              <h3>{s.title}</h3>
              {s.rows.length ? (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={s.title}>
                  <table>
                    <thead><tr>{s.columns.map((c: string) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                    <tbody>{s.rows.slice(0, 100).map((row: any[], i: number) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              ) : <Empty>No records match these filters.</Empty>}
              {s.rows.length > 100 && <p className="muted">The preview shows 100 of {s.rows.length} rows. Downloads contain all of them.</p>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
