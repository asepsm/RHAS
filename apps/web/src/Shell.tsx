import { useEffect, useState, type FormEvent } from 'react';
import { api, type SessionUser } from './api';
import { Icon, LABELS, MENUS, ROLE_NAMES, type Page } from './menus';

function pageFromHash(pages: Page[]): Page {
  const hash = window.location.hash.slice(1) as Page;
  return pages.includes(hash) ? hash : 'dashboard';
}

export function Shell({ user, onSignedOut }: { user: SessionUser; onSignedOut: () => void }) {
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
          <Profile user={user} />
        ) : (
          <section className="card">
            <h1>{LABELS[page]}</h1>
            <p className="muted">Halaman ini belum tersedia.</p>
          </section>
        )}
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

function Profile({ user }: { user: SessionUser }) {
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setResult(undefined);
    try {
      await api('/auth/password', Object.fromEntries(new FormData(form)));
      form.reset();
      setResult({ ok: true, text: 'Kata sandi sudah diganti.' });
    } catch (failure) {
      setResult({ ok: false, text: (failure as Error).message });
    }
    setBusy(false);
  }

  return (
    <>
      <section className="card">
        <h1>Profil</h1>
        <div>
          <b>{user.name}</b>
          <div className="muted">{user.email}</div>
        </div>
      </section>
      <form className="card" onSubmit={submit}>
        <h2>Ganti kata sandi</h2>
        <label>
          Kata sandi lama
          <input name="currentPassword" type="password" autoComplete="current-password" required />
        </label>
        <label>
          Kata sandi baru (minimal 10 karakter)
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </label>
        {result && (
          <p className={result.ok ? 'ok' : 'error'} role="status">
            {result.text}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
        </button>
      </form>
    </>
  );
}
