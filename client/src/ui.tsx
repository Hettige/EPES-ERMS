import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { User } from '../../shared/constants.ts';
import { Icon } from './icons.tsx';
import type { IconName } from './icons.tsx';

/** A stable colour (1 to 6) for a name or code. */
export const hue = (s: string) => ([...s].reduce((n, c) => n + c.charCodeAt(0), 0) % 6) + 1;

export const Stat = ({ icon, tone, label, value }: { icon: IconName; tone: number; label: ReactNode; value: ReactNode }) => (
  <div className={`stat t${tone}`}><span className="stat-icon"><Icon name={icon} size={24} /></span><dl><dt>{label}</dt><dd>{value}</dd></dl></div>
);

/** A circular meter for a share of a maximum. */
export const Ring = ({ value, max = 100, label, size = 92 }: { value: number | null; max?: number; label?: string; size?: number }) => (
  <span className="ring" style={{ width: size, height: size }} role="img" aria-label={value === null ? 'No score yet' : `${value} of ${max}`}>
    <svg viewBox="0 0 36 36">
      <circle cx="18" cy="18" r="15.9" className="ring-track" />
      {!!value && <circle cx="18" cy="18" r="15.9" className="ring-fill" strokeDasharray={`${(value / max) * 100} 100`} />}
    </svg>
    <span><b>{value ?? '—'}</b>{label && <small>{label}</small>}</span>
  </span>
);

export const Session = createContext<{ user: User; refresh: () => void }>(null!);
export const useUser = () => useContext(Session).user;
export const isOffice = (u: User) => u.role === 'admin' || u.role === 'officer';

/** Announces a short message to sighted users and screen readers. */
export const announce = (message: string) => window.dispatchEvent(new CustomEvent('announce', { detail: message }));
export function Announcer() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      setMessage((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(''), 6000);
    };
    window.addEventListener('announce', show);
    return () => window.removeEventListener('announce', show);
  }, []);
  return <div className="announcer" role="status" aria-live="polite">{message && <p>{message}</p>}</div>;
}

export const formatDate = (s?: string | null) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const formatTime = (s: string) => `${formatDate(s)}, ${s.slice(11, 16)}`;
export const today = () => new Date().toLocaleDateString('en-CA');
export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const Badge = ({ tone, children }: { tone: 'good' | 'warn' | 'bad' | 'info' | 'quiet'; children: ReactNode }) => (
  <span className={`badge ${tone}`}>{children}</span>
);
const TASK_TONE = { assigned: 'info', in_progress: 'info', submitted: 'warn', completed: 'good', evaluated: 'good', archived: 'quiet', cancelled: 'quiet' } as const;
export const taskTone = (s: keyof typeof TASK_TONE) => TASK_TONE[s];

export const Avatar = ({ person, size }: { person: { id: number; firstName: string; lastName: string; photo: boolean }; size?: 'large' }) => (
  person.photo
    ? <img className={`avatar ${size ?? ''}`} src={`/api/people/${person.id}/photo`} alt="" />
    : <span className={`avatar t${hue(person.firstName + person.lastName)} ${size ?? ''}`} aria-hidden="true">{(person.firstName[0] ?? '') + (person.lastName[0] ?? '')}</span>
);

/** Page heading: sets the document title and receives focus after navigation. */
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = `${title} · EPES & ERMS`; }, [title]);
  useEffect(() => { if (window.history.state?.idx > 0) ref.current?.focus(); }, []);
  return (
    <header className="page-head">
      <div><h1 ref={ref} tabIndex={-1}>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
export const ErrorText = ({ children }: { children?: string }) => (children ? <p className="error" role="alert">{children}</p> : null);
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Loading = ({ error }: { error?: string }) => (error ? <ErrorText>{error}</ErrorText> : <p className="muted" role="status">Loading…</p>);

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (!ref.current!.open) ref.current!.showModal();
    ref.current!.querySelector<HTMLElement>('input, select, textarea')?.focus();
    return () => opener?.focus();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={heading}>
      <div className="dialog-head">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

/** A form that shows server errors and prevents double submission. */
export function Form({ onSubmit, children, submit, reset }: {
  onSubmit: (values: Record<string, string>, data: FormData) => Promise<unknown>; children: ReactNode; submit: string; reset?: boolean;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true); setError('');
    try {
      await onSubmit(Object.fromEntries(data) as Record<string, string>, data);
      if (reset) form.reset();
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={handle}>
      {children}
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : submit}</button>
    </form>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span>{label}</span>
      {hint && <small>{hint}</small>}
      {children}
    </label>
  );
}
export const Options = ({ items }: { items: readonly string[] | Record<string, string> | { id: number; name: string }[] }) => (
  <>{(Array.isArray(items) ? items.map((v) => (typeof v === 'string' ? [v, v] : [String(v.id), v.name])) : Object.entries(items))
    .map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>
);

/** Labelled horizontal bars: the label and number are text, the bar is decoration. */
export function Bars({ data, max, empty = 'Nothing to show yet.' }: { data: [string, number][]; max?: number; empty?: string }) {
  if (!data.length) return <Empty>{empty}</Empty>;
  const top = max ?? Math.max(1, ...data.map(([, v]) => v));
  return (
    <ul className="bars">
      {data.map(([label, value]) => (
        <li key={label}>
          <span>{label}</span>
          <span className="track" aria-hidden="true"><span style={{ width: `${(value / top) * 100}%` }} /></span>
          <b>{value}</b>
        </li>
      ))}
    </ul>
  );
}
