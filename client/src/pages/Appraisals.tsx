import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Badge, ErrorText, Field, Form, Loading, PageHead, announce, formatDate, Ring, hue } from '../ui.tsx';
import { APPRAISAL_STATUSES, CRITERIA, SCALE, grade } from '../../../shared/constants.ts';
import type { AppraisalStatus } from '../../../shared/constants.ts';

const TONE = { draft: 'quiet', submitted: 'warn', returned: 'bad', confirmed: 'good' } as const;
const Status = ({ value }: { value: AppraisalStatus }) => <Badge tone={TONE[value]}>{APPRAISAL_STATUSES[value]}</Badge>;

export function Appraisals() {
  const { data, error } = useData<any[]>('/appraisals');
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHead title="Appraisals" sub="Annual review against twenty criteria: self-assessment, manager's evaluation, confirmation, acknowledgement." />
      <DataTable caption="Appraisals" rows={data} exportName="appraisals" empty="No appraisals yet. An administrator opens a cycle under Administration."
        card={(a) => (
          <Link className="tile appraisal-tile" to={`/appraisals/${a.id}`}>
            <Ring value={a.total} />
            <span>
              <b>{a.name}</b>
              <small>{a.cycle} · {a.department ?? 'No department'}</small>
              <span className="chips"><Status value={a.status} />{a.total !== null && <span className={`grade t${hue(grade(a.total))}`}>{grade(a.total)}</span>}</span>
            </span>
          </Link>
        )}
        columns={[
          { label: 'Employee', value: (a) => a.name, render: (a) => <Link to={`/appraisals/${a.id}`}>{a.name}<span className="sr-only">, {a.cycle}</span></Link> },
          { label: 'Cycle', value: (a) => a.cycle, filter: 'select' },
          { label: 'Department', value: (a) => a.department ?? '', filter: 'select' },
          { label: 'Status', value: (a) => APPRAISAL_STATUSES[a.status as AppraisalStatus], filter: 'select', render: (a) => <Status value={a.status} /> },
          { label: 'Total', value: (a) => a.total ?? '', render: (a) => (a.total === null ? '—' : `${a.total}/100`) },
          { label: 'Grade', value: (a) => (a.total === null ? '' : grade(a.total)), filter: 'select' },
        ]} />
    </>
  );
}

/** Twenty criteria, each a group of radio buttons so it works fully from the keyboard. */
function ScoreForm({ appraisal, initial, comment, label, onSave }: {
  appraisal: any; initial: number[] | null; comment: string; label: 'self' | 'manager'; onSave: (body: any) => Promise<void>;
}) {
  const [scores, setScores] = useState<(number | undefined)[]>(initial ?? Array(CRITERIA.length).fill(undefined));
  const [note, setNote] = useState(comment);
  const [error, setError] = useState('');
  const answered = scores.filter((s) => s !== undefined).length;
  const total = scores.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  async function save(submit: boolean) {
    setError('');
    if (answered < CRITERIA.length) return setError(`Score every criterion. ${CRITERIA.length - answered} still to do.`);
    try { await onSave({ scores, comment: note, submit }); } catch (e: any) { setError(e.message); }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(true); }} className="score-form">
      <p className="muted">0 = {SCALE[0]} … 5 = {SCALE[5]}.</p>
      {CRITERIA.map((c, i) => (
        <fieldset key={c}>
          <legend>{i + 1}. {c}{label === 'manager' && appraisal.selfScores && <small> (self: {appraisal.selfScores[i]})</small>}</legend>
          <div>
            {SCALE.map((meaning, v) => (
              <label key={v} title={meaning}><input type="radio" name={`${label}-${i}`} checked={scores[i] === v}
                onChange={() => setScores(scores.map((s, j) => (j === i ? v : s)))} /><span>{v}<span className="sr-only">, {meaning}</span></span></label>
            ))}
          </div>
        </fieldset>
      ))}
      <Field label="Overall comment" wide><textarea rows={3} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></Field>
      <p role="status"><b>{answered} of {CRITERIA.length} scored · total {total}/100 · {grade(total)}</b></p>
      <ErrorText>{error}</ErrorText>
      <div className="row-actions">
        {label === 'manager' && <button type="button" onClick={() => save(false)}>Save draft</button>}
        <button className="primary">{label === 'manager' ? 'Submit for confirmation' : 'Save self-assessment'}</button>
      </div>
    </form>
  );
}

export function AppraisalDetail() {
  const aid = Number(useParams().id);
  const { data: a, error, reload } = useData(`/appraisals/${aid}`);
  if (!a) return <Loading error={error} />;
  const done = (message: string) => { reload(); announce(message); window.scrollTo(0, 0); };
  const marks = a.scores ?? a.selfScores;

  return (
    <>
      <PageHead title={`${a.cycle}: ${a.name}`} sub={<>{a.code} · {a.designation} · {a.department} · <Link to={`/people/${a.userId}`}>profile</Link></>} />
      <div className="score-hero card"><Ring value={a.total} size={110} label="/100" /><div><Status value={a.status} /><h2>{a.total !== null ? grade(a.total) : 'Not scored yet'}</h2><p className="muted">{a.evaluator ? `Evaluated by ${a.evaluator}` : 'Waiting for evaluation'}</p></div></div>
      {a.status === 'returned' && a.returnReason && <p className="notice bad">Returned: {a.returnReason}</p>}

      {a.canConfirm && (
        <section className="card pad">
          <h2>Decision</h2>
          <p>Confirming locks the appraisal and archives this cycle's evaluated tasks.</p>
          <p><button type="button" className="primary" onClick={async () => { await api(`/appraisals/${aid}/decision`, 'POST', { confirm: true }); done('Appraisal confirmed.'); }}>Confirm appraisal</button></p>
          <Form submit="Return to manager" onSubmit={async (v) => { await api(`/appraisals/${aid}/decision`, 'POST', { confirm: false, reason: v.reason }); done('Returned to the manager.'); }}>
            <Field label="Reason for returning it"><input name="reason" required maxLength={500} /></Field>
          </Form>
        </section>
      )}
      {a.canAcknowledge && (
        <section className="card pad">
          <h2>Acknowledge</h2>
          <Form submit="I have read this appraisal" onSubmit={async (v) => { await api(`/appraisals/${aid}/acknowledge`, 'POST', v); done('Acknowledged.'); }}>
            <Field label="Your response (optional)"><textarea name="comment" rows={3} maxLength={1000} /></Field>
          </Form>
        </section>
      )}

      {a.canEvaluate && (
        <section className="card pad">
          <h2>Manager's evaluation</h2>
          <ScoreForm key={a.status} label="manager" appraisal={a} initial={a.scores} comment={a.comment}
            onSave={async (body) => { await api(`/appraisals/${aid}/evaluation`, 'PUT', body); done(body.submit ? 'Submitted for confirmation.' : 'Draft saved.'); }} />
        </section>
      )}
      {a.canSelfAssess && (
        <details className="card pad" open={!a.selfScores}>
          <summary><h2>Self-assessment</h2></summary>
          <ScoreForm label="self" appraisal={a} initial={a.selfScores} comment={a.selfComment}
            onSave={async (body) => { await api(`/appraisals/${aid}/self`, 'PUT', body); done('Self-assessment saved.'); }} />
        </details>
      )}

      {!a.canEvaluate && marks && (
        <section className="card pad">
          <h2>Criteria</h2>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Criteria marks">
            <table>
              <thead><tr><th scope="col">Criterion</th><th scope="col">Self</th><th scope="col">Manager</th><th scope="col">Manager's rating</th></tr></thead>
              <tbody>{CRITERIA.map((c, i) => (
                <tr key={c}><th scope="row">{c}</th><td>{a.selfScores?.[i] ?? '—'}</td><td>{a.scores?.[i] ?? '—'}</td><td>{a.scores ? SCALE[a.scores[i]] : '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card pad">
        <h2>Comments and sign-off</h2>
        <dl className="details">
          <div><dt>Manager's comment</dt><dd className="prewrap">{a.comment || '—'}</dd></div>
          <div><dt>Evaluator</dt><dd>{a.evaluator ? `${a.evaluator} · ${a.evaluatorCode} · ${a.evaluatorDesignation}` : '—'}</dd></div>
          <div><dt>Employee's self-assessment comment</dt><dd className="prewrap">{a.selfComment || '—'}</dd></div>
          <div><dt>Confirmed</dt><dd>{formatDate(a.confirmedOn)}</dd></div>
          <div><dt>Acknowledged</dt><dd>{formatDate(a.acknowledgedOn)}{a.ackComment ? ` · ${a.ackComment}` : ''}</dd></div>
        </dl>
        <h3>Tasks evaluated in this period</h3>
        {a.tasks.length ? <ul className="plain">{a.tasks.map((t: any) => (
          <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.title}</Link><span className="muted">{t.total}/100 · {formatDate(t.evaluatedOn)}</span></li>
        ))}</ul> : <p className="muted">None in this period.</p>}
      </section>
    </>
  );
}
