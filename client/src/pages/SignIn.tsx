import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { Field, Form, PageHead, useUser, Session } from '../ui.tsx';
import { useContext } from 'react';
import type { User } from '../../../shared/constants.ts';
import { Icon } from '../icons.tsx';

export function SignIn({ onLogin }: { onLogin: (u: User) => void }) {
  const navigate = useNavigate();
  return (
    <div className="signin">
      <aside>
        <h2>Welcome back</h2>
        <p>Your records, tasks and reviews are waiting.</p>
        <ul><li><Icon name="records" /> Every document in its place</li><li><Icon name="board" /> Work tracked from start to score</li><li><Icon name="shield" /> Access controlled by role</li></ul>
      </aside>
      <div>
      <PageHead title="Sign in" sub="Use your username or work email address." />
      <Form submit="Sign in" onSubmit={async (v) => { const u = await api<User>('/auth/login', 'POST', v); navigate('/'); onLogin(u); }}>
        <Field label="Username or email"><input name="username" autoComplete="username" required /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
      </Form>
      <p><Link to="/forgot">I forgot my password</Link></p>
      <p><Link to="/join">Ask for an account</Link></p>
      </div>
    </div>
  );
}

export function Forgot() {
  const [done, setDone] = useState('');
  return (
    <div className="narrow card pad">
      <PageHead title="Reset your password" sub="Enter the email address on your account." />
      {done ? <p role="status" className="success">{done}</p> : (
        <Form submit="Continue" onSubmit={async (v) => {
          const r = await api('/auth/forgot', 'POST', v);
          setDone(r.emailed ? 'If that address belongs to an account, a reset link is on its way. It works for one hour.'
            : 'If that address belongs to an account, your administrator has been asked to issue a temporary password.');
        }}>
          <Field label="Email address"><input name="email" type="email" autoComplete="email" required /></Field>
        </Form>
      )}
      <p><Link to="/signin">Back to sign in</Link></p>
    </div>
  );
}

const RULE = 'At least 8 characters, with a lower-case letter, a capital letter and a number.';
function match(v: Record<string, string>) { if (v.next !== v.confirm) throw new Error('The two new passwords do not match.'); }
export const NewPasswordFields = () => (
  <>
    <Field label="New password" hint={RULE}><input name="next" type="password" autoComplete="new-password" required /></Field>
    <Field label="Repeat the new password"><input name="confirm" type="password" autoComplete="new-password" required /></Field>
  </>
);

export function Reset() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  return (
    <div className="narrow card pad">
      <PageHead title="Choose a new password" />
      {done ? <p role="status" className="success">Your password is changed. <Link to="/signin">Sign in</Link></p> : (
        <Form submit="Save password" onSubmit={async (v) => { match(v); await api('/auth/reset', 'POST', { ...v, token: params.get('token') }); setDone(true); }}>
          <NewPasswordFields />
        </Form>
      )}
    </div>
  );
}

/** Shown until a temporary password has been replaced. */
export function ChangePassword() {
  const user = useUser();
  const { refresh } = useContext(Session);
  return (
    <main id="main" tabIndex={-1}>
      <div className="narrow card pad">
        <PageHead title="Set your own password" sub={`Welcome, ${user.firstName}. Replace the temporary password before you continue.`} />
        <Form submit="Save and continue" onSubmit={async (v) => { match(v); await api('/auth/password', 'PUT', v); refresh(); }}>
          <Field label="Temporary password"><input name="current" type="password" autoComplete="current-password" required /></Field>
          <NewPasswordFields />
        </Form>
      </div>
    </main>
  );
}
