import { useState } from 'react';
import { api } from './api';
import { clockTime } from './dates';
import { Status } from './Status';
import { useData } from './useData';
import { useForm } from './useForm';

interface Today {
  timeZone: string;
  rows: { id: string; title: string; description: string | null; occurredAt: string }[];
}

export function Activities() {
  const { data, error, reload } = useData<Today>('/activities');
  const [failure, setFailure] = useState('');
  const form = useForm(async (values) => {
    await api('/activities', values);
    document.querySelector<HTMLFormElement>('#activity')?.reset();
    await reload();
    return 'Kegiatan disimpan.';
  });

  async function remove(id: string, title: string) {
    if (!window.confirm(`Hapus kegiatan "${title}"?`)) return;
    setFailure('');
    try {
      await api(`/activities/${id}/delete`, {});
    } catch (caught) {
      setFailure((caught as Error).message);
    }
    await reload();
  }

  return (
    <>
      <form id="activity" className="card" onSubmit={form.submit}>
        <h1>Kegiatan</h1>
        <label>
          Judul kegiatan
          <input
            name="title"
            placeholder="Contoh: kunjungan pelanggan"
            required
            minLength={3}
            maxLength={120}
          />
        </label>
        <label>
          Uraian (opsional)
          <textarea name="description" maxLength={1000} />
        </label>
        {form.message}
        <button className="btn" disabled={form.busy}>
          {form.busy ? 'Menyimpan…' : 'Simpan kegiatan'}
        </button>
      </form>
      <section className="card">
        <h2>Hari ini</h2>
        {failure && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
        <Status
          data={data}
          error={error}
          empty="Belum ada kegiatan hari ini."
          retry={() => void reload()}
        />
        <ul className="list">
          {data?.rows.map((row) => (
            <li key={row.id} className="entry">
              <div className="split">
                <b>{row.title}</b>
                <span className="muted">{clockTime(row.occurredAt, data.timeZone)}</span>
              </div>
              {row.description && <div>{row.description}</div>}
              <button className="link" onClick={() => void remove(row.id, row.title)}>
                Hapus
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
