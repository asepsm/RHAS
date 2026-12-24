import { useState } from 'react';
import { api } from './api';
import { period, type LeaveItem } from './leave';
import { useForm } from './useForm';
import { useList } from './useList';

const STATUS = {
  draft: ['Draf', 'muted'],
  pending: ['Menunggu', 'warn'],
  approved: ['Disetujui', 'ok'],
  rejected: ['Ditolak', 'error'],
  cancelled: ['Dibatalkan', 'muted'],
} as const;

export function Leave({ onBack }: { onBack: () => void }) {
  const types = useList<{ id: string; name: string }>('/leave/types');
  const requests = useList<LeaveItem>('/leave');
  const [start, setStart] = useState('');
  const [error, setError] = useState('');
  const form = useForm(async (values) => {
    await api('/leave', values);
    await requests.reload();
    document.querySelector<HTMLFormElement>('#leave')?.reset();
    setStart('');
    return 'Pengajuan terkirim.';
  });

  async function cancel(item: LeaveItem) {
    if (!window.confirm(`Batalkan ${item.type}, ${period(item)}?`)) return;
    setError('');
    try {
      await api(`/leave/${item.id}/cancel`, {});
    } catch (failure) {
      setError((failure as Error).message);
    }
    await requests.reload();
  }

  return (
    <>
      <form id="leave" className="card" onSubmit={form.submit}>
        <h1>Ajukan Izin/Cuti</h1>
        <label>
          Jenis
          <select name="leaveTypeId" required>
            {types.items?.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <div className="two">
          <label>
            Mulai
            <input
              name="startDate"
              type="date"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label>
            Selesai
            <input name="endDate" type="date" min={start} required />
          </label>
        </div>
        <label>
          Alasan
          <textarea name="reason" required minLength={3} maxLength={500} />
        </label>
        {types.error && <p className="error">{types.error}</p>}
        {form.message}
        <button className="btn" disabled={form.busy || !types.items}>
          {form.busy ? 'Mengirim…' : 'Kirim pengajuan'}
        </button>
        <button type="button" className="btn alt" onClick={onBack}>
          Kembali
        </button>
      </form>
      <section className="card">
        <h2>Pengajuan saya</h2>
        {(requests.error || error) && (
          <p className="error" role="alert">
            {requests.error || error}
          </p>
        )}
        {requests.items?.length === 0 && <p className="muted">Belum ada pengajuan.</p>}
        <ul className="list">
          {requests.items?.map((item) => (
            <li key={item.id} className="entry">
              <div className="split">
                <b>{item.type}</b>
                <span className={STATUS[item.status][1]}>{STATUS[item.status][0]}</span>
              </div>
              <div className="muted">{period(item)}</div>
              {item.notes && <div className="muted">Catatan: {item.notes}</div>}
              {item.status === 'pending' && (
                <button className="link" onClick={() => void cancel(item)}>
                  Batalkan
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
