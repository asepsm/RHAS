import { useState } from 'react';
import type { Role } from './api';
import { clockTime, dayName, todayValue } from './dates';
import { Status } from './Status';
import { TeamActivities } from './TeamActivities';
import { useData } from './useData';

interface Times {
  leave: string | null;
  clockIn: string | null;
  clockOut: string | null;
}

const TABS = [
  ['mine', 'Saya'],
  ['team', 'Pegawai'],
  ['activities', 'Kegiatan'],
] as const;

function Line({ row, zone, open }: { row: Times; zone: string; open: boolean }) {
  const time = (value: string) => clockTime(value, zone);
  const [detail, label, tone] = row.clockIn
    ? row.clockOut
      ? [`${time(row.clockIn)} sampai ${time(row.clockOut)}`, 'Hadir', 'ok']
      : [`Masuk ${time(row.clockIn)}, belum pulang`, open ? 'Berjalan' : 'Tidak lengkap', 'warn']
    : row.leave
      ? [row.leave, 'Disetujui', 'ok']
      : ['Belum absen', '-', 'muted'];
  return (
    <>
      <span className="muted">{detail}</span>
      <span className={tone}>{label}</span>
    </>
  );
}

export function History({ role }: { role: Role }) {
  const [tab, setTab] = useState<'mine' | 'team' | 'activities'>('mine');
  return (
    <section className="card">
      <h1>Riwayat</h1>
      {role === 'HR_ADMIN' && (
        <div className="tabs">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              className={tab === key ? 'btn' : 'btn alt'}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === 'mine' ? <Mine /> : tab === 'team' ? <Team /> : <TeamActivities />}
    </section>
  );
}

function Mine() {
  const [month, setMonth] = useState(() => todayValue().slice(0, 7));
  const { data, error, reload } = useData<{
    timeZone: string;
    rows: (Times & { date: string })[];
  }>(`/history?month=${month}`);
  return (
    <>
      <label>
        Bulan
        <input
          type="month"
          value={month}
          onChange={(event) => event.target.value && setMonth(event.target.value)}
        />
      </label>
      <Status
        data={data}
        error={error}
        empty="Belum ada catatan di bulan ini."
        retry={() => void reload()}
      />
      <ul className="list">
        {data?.rows.map((row, index) => (
          <li key={`${row.date}-${index}`} className="entry">
            <b>{dayName(row.date)}</b>
            <div className="split">
              <Line row={row} zone={data.timeZone} open={row.date === todayValue()} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Team() {
  const [date, setDate] = useState(todayValue);
  const { data, error, reload } = useData<{
    timeZone: string;
    rows: (Times & { id: string; name: string })[];
  }>(`/history/team?date=${date}`);
  return (
    <>
      <label>
        Tanggal
        <input
          type="date"
          value={date}
          onChange={(event) => event.target.value && setDate(event.target.value)}
        />
      </label>
      <Status
        data={data}
        error={error}
        empty="Belum ada pegawai aktif."
        retry={() => void reload()}
      />
      <ul className="list">
        {data?.rows.map((row) => (
          <li key={row.id} className="entry">
            <b>{row.name}</b>
            <div className="split">
              <Line row={row} zone={data.timeZone} open={date === todayValue()} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
