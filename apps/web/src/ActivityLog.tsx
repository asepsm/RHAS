import { useState } from 'react';
import { clockTime, todayValue } from './dates';
import { Status } from './Status';
import { useData } from './useData';

export function ActivityLog() {
  const [date, setDate] = useState(todayValue);
  const { data, error, reload } = useData<{
    timeZone: string;
    rows: { id: string; at: string; actor: string; text: string }[];
  }>(`/activity-log?date=${date}`);
  return (
    <section className="card">
      <h1>Aktivitas</h1>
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
        empty="Tidak ada aktivitas di tanggal ini."
        retry={() => void reload()}
      />
      <ul className="list">
        {data?.rows.map((row) => (
          <li key={row.id} className="entry">
            <div className="split">
              <b>{row.actor}</b>
              <span className="muted">{clockTime(row.at, data.timeZone)}</span>
            </div>
            <div className="muted">{row.text}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
