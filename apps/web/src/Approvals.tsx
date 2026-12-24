import { useState } from 'react';
import { api, type Role } from './api';
import { period, type LeaveItem } from './leave';
import { useList } from './useList';

export function Approvals({ actor }: { actor: Role }) {
  const { items, error, reload } = useList<LeaveItem>('/approvals');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();

  async function decide(item: LeaveItem, decision: 'approved' | 'rejected') {
    let notes = '';
    if (decision === 'rejected') {
      const answer = window.prompt(`Alasan menolak ${item.employeeName} (boleh kosong)`);
      if (answer === null) return;
      notes = answer;
    }
    setBusy(true);
    setResult(undefined);
    try {
      await api(`/approvals/${item.id}`, { decision, notes });
      setResult({
        ok: true,
        text: `${item.employeeName}: ${decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
      });
    } catch (failure) {
      setResult({ ok: false, text: (failure as Error).message });
    }
    await reload();
    setBusy(false);
  }

  return (
    <section className="card">
      <h1>{actor === 'SUPERADMIN' ? 'Menunggu persetujuan' : 'Approval'}</h1>
      <p className="muted">
        {actor === 'SUPERADMIN'
          ? 'Pengajuan Admin/HRD.'
          : 'Pengajuan pegawai. Cuti Admin/HRD disetujui oleh Superadmin.'}
      </p>
      {result && (
        <p className={result.ok ? 'ok' : 'error'} role="status">
          {result.text}
        </p>
      )}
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
      {items?.length === 0 && <p className="muted">Tidak ada yang menunggu.</p>}
      <ul className="list">
        {items?.map((item) => (
          <li key={item.id} className="entry">
            <b>{item.employeeName}</b>
            <div className="muted">
              {item.type}, {period(item)}
            </div>
            <div>{item.reason}</div>
            <div className="two">
              <button
                className="btn no"
                disabled={busy}
                onClick={() => void decide(item, 'rejected')}
              >
                Tolak
              </button>
              <button className="btn" disabled={busy} onClick={() => void decide(item, 'approved')}>
                Setujui
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
