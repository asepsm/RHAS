import { useState } from 'react';
import { api, type Role } from './api';
import { ROLE_NAMES } from './menus';
import { useForm } from './useForm';
import { useList } from './useList';

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string | null;
  email: string;
  role: Role;
  isActive: boolean;
}

export function Employees({ actor }: { actor: Role }) {
  const { items, error, reload } = useList<Employee>('/employees');
  const [editing, setEditing] = useState<Employee | 'new'>();
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');

  function close(text?: string) {
    setEditing(undefined);
    setNotice(text ?? '');
    void reload();
  }

  if (editing === 'new') return <NewEmployee actor={actor} onDone={close} />;
  if (editing) return <EditEmployee employee={editing} onDone={close} />;

  const query = search.trim().toLowerCase();
  const shown = items?.filter((item) =>
    `${item.firstName} ${item.lastName} ${item.employeeNumber ?? ''}`.toLowerCase().includes(query),
  );

  return (
    <section className="card">
      <h1>Pegawai</h1>
      {notice && (
        <p className="ok" role="status">
          {notice}
        </p>
      )}
      <input
        aria-label="Cari pegawai"
        placeholder="Cari nama atau NIP"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {error && (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button className="btn alt" onClick={() => void reload()}>
            Coba lagi
          </button>
        </>
      )}
      {!items && !error && <p className="muted">Memuat…</p>}
      {shown?.length === 0 && (
        <p className="muted">{query ? 'Tidak ada yang cocok.' : 'Belum ada akun.'}</p>
      )}
      <ul className="list">
        {shown?.map((item) => (
          <li key={item.id}>
            <button className="row" onClick={() => setEditing(item)}>
              <span>
                <b>
                  {item.firstName} {item.lastName}
                </b>
                <span className="muted">
                  {[ROLE_NAMES[item.role], item.employeeNumber].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={item.isActive ? 'ok' : 'warn'}>
                {item.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setEditing('new')}>
        Tambah pegawai
      </button>
    </section>
  );
}

function ProfileFields({ employee }: { employee?: Employee }) {
  return (
    <>
      <label>
        Nama depan
        <input name="firstName" defaultValue={employee?.firstName} required maxLength={100} />
      </label>
      <label>
        Nama belakang (opsional)
        <input name="lastName" defaultValue={employee?.lastName} maxLength={100} />
      </label>
      <label>
        NIP (opsional)
        <input name="employeeNumber" defaultValue={employee?.employeeNumber ?? ''} maxLength={40} />
      </label>
    </>
  );
}

function NewPassword({ label }: { label: string }) {
  return (
    <label>
      {label} (minimal 10 karakter)
      <input name="password" type="password" autoComplete="new-password" minLength={10} required />
    </label>
  );
}

function NewEmployee({ actor, onDone }: { actor: Role; onDone: (notice?: string) => void }) {
  const { busy, submit, message } = useForm(async (values) => {
    await api('/employees', values);
    onDone('Akun dibuat.');
  });
  return (
    <form className="card" onSubmit={submit}>
      <h1>Tambah pegawai</h1>
      <ProfileFields />
      <label>
        Email
        <input name="email" type="email" autoComplete="off" required />
      </label>
      {actor === 'SUPERADMIN' ? (
        <label>
          Peran
          <select name="role" defaultValue="EMPLOYEE">
            <option value="EMPLOYEE">{ROLE_NAMES.EMPLOYEE}</option>
            <option value="HR_ADMIN">{ROLE_NAMES.HR_ADMIN}</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="role" value="EMPLOYEE" />
      )}
      <NewPassword label="Kata sandi awal" />
      {message}
      <button className="btn" disabled={busy}>
        {busy ? 'Menyimpan…' : 'Buat akun'}
      </button>
      <button type="button" className="btn alt" onClick={() => onDone()}>
        Batal
      </button>
    </form>
  );
}

function EditEmployee({
  employee,
  onDone,
}: {
  employee: Employee;
  onDone: (notice?: string) => void;
}) {
  const edit = useForm(async (values) => {
    await api(`/employees/${employee.id}`, { ...values, isActive: values.isActive === 'on' });
    onDone('Data pegawai disimpan.');
  });
  const reset = useForm(async (values) => {
    await api(`/employees/${employee.id}/password`, values);
    return 'Kata sandi diganti. Sampaikan ke pegawai.';
  });
  return (
    <>
      <form className="card" onSubmit={edit.submit}>
        <h1>Ubah data</h1>
        <p className="muted">
          {employee.email} · {ROLE_NAMES[employee.role]}
        </p>
        <ProfileFields employee={employee} />
        <label className="check">
          <input name="isActive" type="checkbox" defaultChecked={employee.isActive} />
          Akun aktif
        </label>
        {edit.message}
        <button className="btn" disabled={edit.busy}>
          {edit.busy ? 'Menyimpan…' : 'Simpan data'}
        </button>
        <button type="button" className="btn alt" onClick={() => onDone()}>
          Kembali
        </button>
      </form>
      <form className="card" onSubmit={reset.submit}>
        <h2>Atur ulang kata sandi</h2>
        <NewPassword label="Kata sandi baru" />
        {reset.message}
        <button className="btn alt" disabled={reset.busy}>
          Ganti kata sandi
        </button>
      </form>
    </>
  );
}
