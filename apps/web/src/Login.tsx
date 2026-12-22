import { useState, type FormEvent } from 'react';
import { api, type SessionUser } from './api';

export function Login({ onSignedIn }: { onSignedIn: (user: SessionUser) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api<SessionUser>('/auth/login', Object.fromEntries(form)));
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <header className="tall">
        <div className="brand">New Presensi</div>
        <div>Masuk untuk mencatat kehadiran</div>
      </header>
      <main className="overlap">
        <form className="card" onSubmit={submit}>
          <label>
            Email atau username
            <input name="login" autoComplete="username" autoCapitalize="none" required />
          </label>
          <label>
            Kata sandi
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn" disabled={busy}>
            {busy ? 'Memeriksa…' : 'Masuk'}
          </button>
        </form>
        <p className="muted">Lupa kata sandi? Hubungi Admin/HRD.</p>
      </main>
    </div>
  );
}
