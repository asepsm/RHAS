import { useEffect, useState } from 'react';
import { Activities } from './Activities';
import { ActivityLog } from './ActivityLog';
import { api, type SessionUser } from './api';
import { Approvals } from './Approvals';
import { Dashboard } from './Dashboard';
import { Employees } from './Employees';
import { History } from './History';
import { Icon, LABELS, MENUS, ROLE_NAMES, type Page } from './menus';
import { Offices } from './Offices';
import { Profile } from './Profile';

function pageFromHash(pages: Page[]): Page {
  const hash = window.location.hash.slice(1) as Page;
  return pages.includes(hash) ? hash : 'dashboard';
}

export function Shell({
  user,
  onSignedOut,
  onChanged,
}: {
  user: SessionUser;
  onSignedOut: () => void;
  onChanged: () => void;
}) {
  const pages = MENUS[user.role];
  const [page, setPage] = useState(() => pageFromHash(pages));
  const [error, setError] = useState('');

  useEffect(() => {
    const update = () => setPage(pageFromHash(MENUS[user.role]));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [user.role]);

  async function signOut() {
    try {
      await api('/auth/logout', {});
      window.location.hash = '';
      onSignedOut();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <div className="app">
      <header className="tall">
        <div className="top">
          <div>
            <div className="brand">New Presensi</div>
            <div className="small">{user.companyName}</div>
          </div>
          <button className="out" onClick={signOut}>
            Keluar
          </button>
        </div>
        <div>
          <div className="small">{ROLE_NAMES[user.role]}</div>
          <b className="name">{user.name}</b>
        </div>
      </header>
      <main className="overlap">
        {error && (
          <p className="error card" role="alert">
            {error}
          </p>
        )}
        {page === 'profil' ? (
          <Profile user={user} onChanged={onChanged} />
        ) : page === 'dashboard' ? (
          <Dashboard role={user.role} />
        ) : page === 'approval' ? (
          <Approvals actor={user.role} />
        ) : page === 'riwayat' ? (
          <History role={user.role} />
        ) : page === 'kegiatan' ? (
          <Activities />
        ) : page === 'aktivitas' ? (
          <ActivityLog />
        ) : page === 'kantor' ? (
          <Offices />
        ) : page === 'pegawai' ? (
          <Employees actor={user.role} />
        ) : null}
      </main>
      <nav aria-label="Menu utama">
        {pages.map((item) => (
          <a key={item} href={`#${item}`} aria-current={item === page ? 'page' : undefined}>
            <Icon name={item} />
            {LABELS[item]}
          </a>
        ))}
      </nav>
    </div>
  );
}
