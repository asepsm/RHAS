import { useState } from 'react';
import { clockTime, todayValue } from './dates';
import { Status } from './Status';
import { useData } from './useData';

interface TeamDay {
  timeZone: string;
  rows: {
    id: string;
    employeeName: string;
    title: string;
    description: string | null;
    occurredAt: string;
    hasPhoto: boolean;
  }[];
}

export function TeamActivities() {
  const [date, setDate] = useState(todayValue);
  const { data, error, reload } = useData<TeamDay>(`/activities/team?date=${date}`);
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
        empty="Belum ada kegiatan di tanggal ini."
        retry={() => void reload()}
      />
      <ul className="list">
        {data?.rows.map((row) => (
          <li key={row.id} className="entry">
            <div className="split">
              <b>{row.employeeName}</b>
              <span className="muted">{clockTime(row.occurredAt, data.timeZone)}</span>
            </div>
            <div>{row.title}</div>
            {row.description && <div className="muted">{row.description}</div>}
            {row.hasPhoto ? (
              <a href={`/api/activities/${row.id}/photo`} target="_blank" rel="noreferrer">
                <img
                  className="photo"
                  src={`/api/activities/${row.id}/photo`}
                  alt={`Foto bukti ${row.employeeName}: ${row.title}`}
                  loading="lazy"
                />
              </a>
            ) : (
              <div className="muted">Tanpa foto</div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
