import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api, useData } from './api.ts';
import { Announcer, Avatar, Loading, Session, isOffice } from './ui.tsx';
import { ThemeToggle } from './theme.tsx';
import { Icon } from './icons.tsx';
import type { IconName } from './icons.tsx';
import { PublicSite } from './pages/Public.tsx';
import { ChangePassword } from './pages/SignIn.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { People, Profile } from './pages/People.tsx';
import { TaskDetail, Tasks } from './pages/Tasks.tsx';
import { AppraisalDetail, Appraisals } from './pages/Appraisals.tsx';
import { RecordDetail, Records } from './pages/Records.tsx';
import { Calendar } from './pages/Calendar.tsx';
import { Reports } from './pages/Reports.tsx';
import { Admin, Notifications } from './pages/Admin.tsx';
import { Account } from './pages/Account.tsx';
import { ROLES } from '../../shared/constants.ts';
import type { User } from '../../shared/constants.ts';

export const Brand = () => (
  <span className="brand"><img src="/icon.svg" alt="" width="42" height="42" /><span><b>EPES & ERMS</b><small>Performance and Records</small></span></span>
);
export const SkipLink = () => <a className="skip" href="#main">Skip to main content</a>;

export function App() {
  const [user, setUser] = useState<User | null>();
  const refresh = useCallback(() => { api<User>('/auth/me').then(setUser, () => setUser(null)); }, []);
  useEffect(() => {
    refresh();
    const out = () => setUser(null);
    window.addEventListener('signed-out', out);
    return () => window.removeEventListener('signed-out', out);
  }, [refresh]);

  if (user === undefined) return <Loading />;
  return (
    <>
      <SkipLink />
      {user ? (
        <Session.Provider value={{ user, refresh }}>
          {user.mustChange ? <ChangePassword /> : <Workspace />}
        </Session.Provider>
      ) : <PublicSite onLogin={setUser} />}
      <Announcer />
    </>
  );
}

function Workspace() {
  return (
    <Session.Consumer>
      {({ user }) => <Shell user={user} />}
    </Session.Consumer>
  );
}

function Shell({ user }: { user: User }) {
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const notices = useData<{ unread: number }>('/notifications');
  useEffect(() => { setMenu(false); notices.reload(); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const timer = setInterval(notices.reload, 30_000);
    window.addEventListener('notifications', notices.reload);
    return () => { clearInterval(timer); window.removeEventListener('notifications', notices.reload); };
  }, [notices.reload]);
  const unread = notices.data?.unread ?? 0;
  const links: [string, string, IconName][] = [
    ['/', 'Dashboard', 'home'], [user.role === 'employee' ? `/people/${user.id}` : '/people', user.role === 'employee' ? 'My profile' : 'People', 'people'],
    ['/records', 'Records', 'records'], ['/tasks', 'Tasks', 'tasks'], ['/appraisals', 'Appraisals', 'star'], ['/calendar', 'Calendar', 'calendar'],
    ['/reports', 'Reports', 'chart'], ...(isOffice(user) ? [['/admin', 'Administration', 'settings'] as [string, string, IconName]] : []),
  ];
  const current = links.find(([to]) => to !== '/' && pathname.startsWith(to))?.[1] ?? (pathname === '/' ? 'Dashboard' : pathname === '/account' ? 'My account' : 'Notifications');

  return (
    <div className="app">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <Link to="/" className="home-link"><Brand /></Link>
        <nav aria-label="Main">
          {links.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon name={icon} />{label}</NavLink>)}
        </nav>
        <div className="side-user">
          <Link to="/account"><Avatar person={user} /><span><b>{user.firstName} {user.lastName}</b><small>{ROLES[user.role]}</small></span></Link>
          <button type="button" className="icon-button" aria-label="Sign out" title="Sign out"
            onClick={async () => { await api('/auth/logout', 'POST'); window.dispatchEvent(new Event('signed-out')); }}><Icon name="logout" /></button>
        </div>
      </aside>
      {menu && <button type="button" className="scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
      <div className="content">
        <header className="topbar">
          <button type="button" className="icon-button menu-button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
          <span className="crumb">{current}</span>
          <ThemeToggle />
          <Link className="icon-button" to="/notifications" aria-label={`Notifications, ${unread} unread`}>
            <Icon name="bell" />{unread > 0 && <span className="count">{unread}</span>}
          </Link>
          <Link to="/account" aria-label="My account"><Avatar person={user} /></Link>
        </header>
        <main id="main" tabIndex={-1} key={pathname}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/people" element={<People />} />
          <Route path="/people/:id" element={<Profile />} />
          <Route path="/records" element={<Records />} />
          <Route path="/records/:id" element={<RecordDetail />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/tasks/:id" element={<TaskDetail />} />
          <Route path="/appraisals" element={<Appraisals />} />
          <Route path="/appraisals/:id" element={<AppraisalDetail />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/account" element={<Account />} />
          {isOffice(user) && <Route path="/admin/:section?" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </main>
      </div>
    </div>
  );
}
