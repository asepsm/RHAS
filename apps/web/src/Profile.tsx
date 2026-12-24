import { useEffect, useState } from 'react';
import { api, type SessionUser } from './api';
import { useForm } from './useForm';

export function Profile({ user, onChanged }: { user: SessionUser; onChanged: () => void }) {
  const password = useForm(async (values) => {
    await api('/auth/password', values);
    document.querySelector<HTMLFormElement>('#password')?.reset();
    return 'Kata sandi sudah diganti.';
  });

  return (
    <>
      <section className="card">
        <h1>Profil</h1>
        <div>
          <b>{user.name}</b>
          <div className="muted">{user.email}</div>
        </div>
      </section>
      {user.role === 'SUPERADMIN' && <CompanyForm onSaved={onChanged} />}
      <form id="password" className="card" onSubmit={password.submit}>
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
        {password.message}
        <button className="btn" disabled={password.busy}>
          {password.busy ? 'Menyimpan…' : 'Simpan kata sandi'}
        </button>
      </form>
    </>
  );
}

function CompanyForm({ onSaved }: { onSaved: () => void }) {
  const [company, setCompany] = useState<{ name: string; timezone: string }>();
  const [error, setError] = useState('');
  const { busy, submit, message } = useForm(async (values) => {
    await api('/company', values);
    onSaved();
    return 'Profil perusahaan disimpan.';
  });

  useEffect(() => {
    api<{ name: string; timezone: string }>('/company').then(setCompany, (failure: Error) =>
      setError(failure.message),
    );
  }, []);

  if (!company) {
    return <p className={error ? 'card error' : 'card muted'}>{error || 'Memuat…'}</p>;
  }
  const zones = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'];
  return (
    <form className="card" onSubmit={submit}>
      <h2>Profil perusahaan</h2>
      <label>
        Nama perusahaan
        <input name="name" defaultValue={company.name} required maxLength={100} />
      </label>
      <label>
        Zona waktu
        <select name="timezone" defaultValue={company.timezone}>
          {[...new Set([company.timezone, ...zones])].map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>
      {message}
      <button className="btn" disabled={busy}>
        {busy ? 'Menyimpan…' : 'Simpan perusahaan'}
      </button>
    </form>
  );
}
