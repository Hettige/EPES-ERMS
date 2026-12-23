import { Link } from 'react-router-dom';
import { api } from '../api.ts';
import { Field, Form, PageHead, announce, useUser } from '../ui.tsx';
import { NewPasswordFields } from './SignIn.tsx';
import { ROLES } from '../../../shared/constants.ts';

export function Account() {
  const user = useUser();
  return (
    <>
      <PageHead title="My account" sub={`${user.username} · ${ROLES[user.role]}`}>
        <Link className="button" to={`/people/${user.id}`}>My profile and picture</Link>
      </PageHead>
      <section className="card pad narrow-card">
        <h2>Change password</h2>
        <Form submit="Change password" reset onSubmit={async (v) => {
          if (v.next !== v.confirm) throw new Error('The two new passwords do not match.');
          await api('/auth/password', 'PUT', v);
          announce('Password changed. Other sessions have been signed out.');
        }}>
          <Field label="Current password"><input name="current" type="password" autoComplete="current-password" required /></Field>
          <NewPasswordFields />
        </Form>
      </section>
    </>
  );
}
