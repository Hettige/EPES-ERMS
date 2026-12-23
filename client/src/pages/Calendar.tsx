import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { Empty, ErrorText, Field, Form, Modal, Options, PageHead, announce, formatDate, isOffice, today, useUser } from '../ui.tsx';

const iso = (d: Date) => d.toLocaleDateString('en-CA');
const at = (s: string) => new Date(`${s}T00:00:00`);
const KINDS = { event: 'Event', task: 'Task deadline', cycle: 'Appraisal cycle', retention: 'Retention' } as const;

export function Calendar() {
  const user = useUser();
  const [params] = useSearchParams();
  const asked = params.get('month');
  const [selected, setSelected] = useState(asked && !today().startsWith(asked) ? `${asked}-01` : today());
  const month = selected.slice(0, 7);
  const { data, error, reload } = useData<any[]>(`/calendar?month=${month}`);
  const lookups = useData('/lookups');
  const [adding, setAdding] = useState(false);
  const grid = useRef<HTMLTableElement>(null);
  const focus = useRef(false);
  useEffect(() => {
    if (focus.current) grid.current?.querySelector<HTMLElement>(`[data-date="${selected}"]`)?.focus();
    focus.current = false;
  }, [selected]);

  const move = (days: number) => { const d = at(selected); d.setDate(d.getDate() + days); focus.current = true; setSelected(iso(d)); };
  const shiftMonth = (n: number) => { const d = at(`${month}-01`); d.setMonth(d.getMonth() + n); setSelected(iso(d)); };
  function keys(e: KeyboardEvent) {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (steps[e.key]) { e.preventDefault(); move(steps[e.key]); }
  }

  const first = at(`${month}-01`);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return iso(d); });
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7)).filter((w) => w.some((d) => d.startsWith(month)));
  const on = (d: string) => (data ?? []).filter((i) => i.date === d);
  const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHead title="Calendar" sub="Events, task deadlines, appraisal cycles and retention dates.">
        {user.role !== 'employee' && <button type="button" className="primary" onClick={() => setAdding(true)}>Add event</button>}
      </PageHead>
      <ErrorText>{error}</ErrorText>
      <div className="calendar-layout">
        <section className="card pad">
          <div className="calendar-head">
            <button type="button" onClick={() => shiftMonth(-1)}>← Previous</button>
            <h2 aria-live="polite">{title}</h2>
            <button type="button" onClick={() => setSelected(today())}>Today</button>
            <button type="button" onClick={() => shiftMonth(1)}>Next →</button>
          </div>
          <table className="calendar" ref={grid} onKeyDown={keys}>
            <caption className="sr-only">{title}. Use the arrow keys to move between days.</caption>
            <thead><tr>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <th key={d} scope="col" abbr={d}>{d.slice(0, 3)}</th>)}</tr></thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0]}>
                  {week.map((d) => (
                    <td key={d} className={d.startsWith(month) ? '' : 'other'}>
                      <button type="button" data-date={d} tabIndex={d === selected ? 0 : -1} aria-pressed={d === selected}
                        aria-current={d === today() ? 'date' : undefined} onClick={() => setSelected(d)}>
                        <span className="day">{Number(d.slice(8))}</span>
                        <span className="sr-only"> {at(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}, {on(d).length} item{on(d).length === 1 ? '' : 's'}. </span>
                        {on(d).slice(0, 2).map((i) => <span key={i.key} className={`chip ${i.kind}`}>{i.title}</span>)}
                        {on(d).length > 2 && <span className="chip more">+{on(d).length - 2} more</span>}
                        {on(d).length > 0 && <span className="dot" aria-hidden="true">{on(d).length}</span>}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card pad" aria-live="polite">
          <h2>{formatDate(selected)}</h2>
          {on(selected).length ? <ul className="plain">{on(selected).map((i) => (
            <li key={i.key}>
              <span className={`chip ${i.kind}`}>{KINDS[i.kind as keyof typeof KINDS]}</span>
              {i.link ? <Link to={i.link}>{i.title}</Link> : <b>{i.time ? `${i.time} · ` : ''}{i.title}</b>}
              <span className="muted">{[i.location, i.description, i.department].filter(Boolean).join(' · ')}</span>
              {i.canRemove && <span className="row-actions"><button type="button" onClick={async () => {
                if (confirm(`Remove "${i.title}"?`)) { await api(`/events/${i.id}`, 'DELETE'); reload(); announce('Event removed.'); }
              }}>Remove</button></span>}
            </li>
          ))}</ul> : <Empty>Nothing on this day.</Empty>}
        </section>
      </div>
      {adding && lookups.data && (
        <Modal title="Add event" onClose={() => setAdding(false)}>
          <Form submit="Add event" onSubmit={async (v) => { await api('/events', 'POST', v); setAdding(false); setSelected(v.date); reload(); announce('Event added.'); }}>
            <div className="form-grid">
              <Field label="Title" wide><input name="title" required maxLength={120} /></Field>
              <Field label="Date"><input name="date" type="date" defaultValue={selected} required /></Field>
              <Field label="Time (optional)"><input name="time" type="time" /></Field>
              <Field label="Location (optional)"><input name="location" maxLength={120} /></Field>
              {isOffice(user) && <Field label="For"><select name="departmentId"><option value="">Everyone</option><Options items={lookups.data.departments} /></select></Field>}
              <Field label="Details (optional)" wide><textarea name="description" rows={3} maxLength={500} /></Field>
            </div>
          </Form>
        </Modal>
      )}
    </>
  );
}
