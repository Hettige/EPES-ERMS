import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from '../api.ts';
import { Field, Form, PageHead } from '../ui.tsx';
import { ThemeToggle } from '../theme.tsx';
import { Icon } from '../icons.tsx';
import type { IconName } from '../icons.tsx';
import { Brand } from '../App.tsx';
import { Forgot, Reset, SignIn } from './SignIn.tsx';
import type { User } from '../../../shared/constants.ts';

const SECTIONS = [['', 'Home'], ['#features', 'Features']];

export function PublicSite({ onLogin }: { onLogin: (u: User) => void }) {
  const { pathname, hash, key } = useLocation();
  // Bring the chosen section of the home page into view; any other page opens at the top.
  useEffect(() => {
    const section = hash && document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView({ behavior: 'smooth' });
    else window.scrollTo({ top: 0 });
  }, [pathname, hash, key]);

  return (
    <div className="public">
      <header className="public-bar">
        <Link to="/" className="home-link"><Brand /></Link>
        <nav aria-label="Main">
          {SECTIONS.map(([to, label]) => <Link key={label} to={`/${to}`} className={pathname === '/' && hash === to ? 'active' : undefined}>{label}</Link>)}
          <ThemeToggle />
          <Link className="button primary" to="/signin">Sign in</Link>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/services" element={<Navigate to="/#features" replace />} />
          <Route path="/join" element={<Join />} />
          <Route path="/signin" element={<SignIn onLogin={onLogin} />} />
          <Route path="/forgot" element={<Forgot />} />
          <Route path="/reset" element={<Reset />} />
          <Route path="*" element={<Navigate to="/signin" replace />} />
        </Routes>
      </main>
      <footer className="footer">
        <b>Employee Performance Evaluation and Electronic Records Management System</b>
        <p>Designed and built by <strong>Mithun Hettige</strong> as the individual final-year project of my degree.</p>
        <p>CIS6002 Software Engineering Dissertation Project · Cardiff Metropolitan University, UK</p>
      </footer>
    </div>
  );
}

const SERVICES: [string, string, IconName][] = [
  ['Performance appraisal', 'Self-assessment, manager review, confirmation and sign-off across twenty criteria.', 'star'],
  ['Electronic records', 'Classify, version and protect every document, with retention dates and legal holds.', 'records'],
  ['Employee files', 'A rich profile for each person: photo, job details, qualifications and experience.', 'people'],
  ['Task boards', 'Assign work, follow progress on a board and score the result.', 'board'],
  ['Reports and audit', 'One click to PDF, Excel or CSV, with a full trail of who did what.', 'chart'],
  ['Calendar and alerts', 'Deadlines, events and retention dates, with notifications and email.', 'bell'],
];

function Home() {
  return (
    <>
      <div className="hero">
        <div>
          <span className="pill">Performance · Records · Tasks</span>
          <h1>Employee performance and records, <em>in one system</em></h1>
          <p>Evaluate tasks and yearly performance, and keep every employee file and document, in one secure workspace.</p>
          <p className="row-actions">
            <Link className="button primary big" to="/signin">Open your workspace <Icon name="arrow" /></Link>
            <Link className="button big" to="/join">Ask for an account</Link>
          </p>
          <ul className="ticks"><li><Icon name="shield" /> Role-based access</li><li><Icon name="lock" /> Integrity checks</li><li><Icon name="clock" /> Full audit trail</li></ul>
        </div>
        <div className="mock" aria-hidden="true">
          <div className="mock-bar"><i /><i /><i /></div>
          <div className="mock-stats"><span className="t1"><b>128</b>Records</span><span className="t2"><b>42</b>People</span><span className="t3"><b>17</b>Tasks</span></div>
          <div className="mock-chart">{[45, 70, 52, 88, 64, 96, 78].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
          <div className="mock-row"><Icon name="records" /> Employment contract <span className="badge good">Active</span></div>
          <div className="mock-row"><Icon name="star" /> Annual review 2026 <span className="badge warn">Awaiting</span></div>
        </div>
      </div>
      <Services />
    </>
  );
}
function Services() {
  return (
    <section className="features" id="features">
      <h2>Everything in one place</h2>
      <p className="muted">Six tools that work together.</p>
      <ul>
        {SERVICES.map(([title, body, icon], i) => <li key={title} className={`t${i + 1}`}><span className="stat-icon"><Icon name={icon} size={26} /></span><h3>{title}</h3><p>{body}</p></li>)}
      </ul>
    </section>
  );
}

function Sent({ children }: { children: string }) { return <p role="status" className="success">{children}</p>; }

function Join() {
  const [sent, setSent] = useState(false);
  return (
    <div className="narrow card pad">
      <PageHead title="Ask for an account" sub="An administrator reviews each request." />
      {sent ? <Sent>Your request has been sent to the administrator.</Sent> : (
        <Form submit="Send request" onSubmit={async (v) => { await api('/public/access-requests', 'POST', v); setSent(true); }}>
          <Field label="First name"><input name="firstName" autoComplete="given-name" required /></Field>
          <Field label="Last name"><input name="lastName" autoComplete="family-name" required /></Field>
          <Field label="Work email"><input name="email" type="email" autoComplete="email" required /></Field>
          <Field label="Your department and role (optional)"><textarea name="message" rows={3} maxLength={500} /></Field>
        </Form>
      )}
    </div>
  );
}

