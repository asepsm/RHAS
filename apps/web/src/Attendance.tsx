import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

interface Today {
  now: string;
  timeZone: string;
  clockIn: string | null;
  clockOut: string | null;
}

interface Office {
  name: string;
  radiusMeters: number;
  distanceMeters: number;
  inside: boolean;
}

const MAX_ACCURACY = 100;

const toPosition = ({ coords }: GeolocationPosition) => ({
  latitude: coords.latitude,
  longitude: coords.longitude,
  accuracy: coords.accuracy,
});

const gpsError = (error: GeolocationPositionError) =>
  error.code === error.PERMISSION_DENIED
    ? 'Akses lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser.'
    : 'Lokasi belum bisa dibaca. Pastikan GPS aktif.';

/** Posisi saat tombol ditekan (paling lama berumur 5 detik). */
const freshPosition = () =>
  new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    }),
  );

export function Attendance() {
  const [today, setToday] = useState<Today>();
  const [offset, setOffset] = useState(0);
  const [tick, setTick] = useState(Date.now());
  const [accuracy, setAccuracy] = useState<number>();
  const [office, setOffice] = useState<Office | null>();
  const [gps, setGps] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const lastCheck = useRef(0);

  const apply = useCallback((data: Today) => {
    setToday(data);
    // Jam mengikuti server, bukan jam HP
    setOffset(new Date(data.now).getTime() - Date.now());
  }, []);

  const load = useCallback(() => {
    api<Today>('/attendance/today').then(apply, (failure: Error) =>
      setResult({ ok: false, text: failure.message }),
    );
  }, [apply]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    // Muat ulang saat aplikasi dibuka lagi, misalnya keesokan harinya
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!navigator.geolocation) {
      setGps('Perangkat ini tidak mendukung lokasi.');
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setGps('');
        setAccuracy(position.coords.accuracy);
        if (Date.now() - lastCheck.current < 5000) return;
        lastCheck.current = Date.now();
        api<Office | null>('/attendance/check', toPosition(position)).then(
          (found) => {
            setOffice(found);
            // Pesan gagal yang lama dihapus setelah posisi masuk radius
            if (found?.inside) setResult((previous) => (previous?.ok ? previous : undefined));
          },
          (failure: Error) => setGps(failure.message),
        );
      },
      (error) => setGps(gpsError(error)),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  async function clock(type: 'clock_in' | 'clock_out') {
    setBusy(true);
    setResult(undefined);
    try {
      const position = await freshPosition().catch((error: GeolocationPositionError) => {
        throw new Error(gpsError(error));
      });
      apply(await api<Today>('/attendance/clock', { type, ...toPosition(position) }));
      setResult({ ok: true, text: `Absen ${type === 'clock_in' ? 'Masuk' : 'Pulang'} tercatat.` });
    } catch (failure) {
      setResult({ ok: false, text: (failure as Error).message });
      load();
    }
    setBusy(false);
  }

  if (!today) {
    return (
      <section className="card">
        <p className={result ? 'error' : 'muted'}>{result?.text ?? 'Memuat…'}</p>
        {result && (
          <button className="btn" onClick={load}>
            Coba lagi
          </button>
        )}
      </section>
    );
  }

  const zone = { timeZone: today.timeZone };
  const now = new Date(tick + offset);
  const time = (value: string | Date) =>
    new Intl.DateTimeFormat('id-ID', { ...zone, hour: '2-digit', minute: '2-digit' }).format(
      new Date(value),
    );
  const accurate = accuracy !== undefined && accuracy <= MAX_ACCURACY;

  return (
    <section className="card hero">
      <div className="date">
        <b>{new Intl.DateTimeFormat('id-ID', { ...zone, weekday: 'long' }).format(now)}</b>
        <span>{new Intl.DateTimeFormat('id-ID', { ...zone, dateStyle: 'long' }).format(now)}</span>
      </div>
      <div className="clock">{time(now)}</div>
      <dl className="status">
        <div>
          <dt>GPS</dt>
          <dd className={accurate ? 'ok' : 'warn'}>
            {accuracy === undefined ? 'Mencari' : `±${Math.round(accuracy)} m`}
          </dd>
        </div>
        <div>
          <dt>Wajah</dt>
          <dd className="muted">Belum aktif</dd>
        </div>
        <div>
          <dt>Radius</dt>
          <dd className={office?.inside ? 'ok' : 'warn'}>
            {office ? `${office.distanceMeters} / ${office.radiusMeters} m` : '-'}
          </dd>
        </div>
      </dl>
      <div className="two">
        <button
          className="punch"
          disabled={busy || !!today.clockIn}
          onClick={() => clock('clock_in')}
        >
          Masuk
          <small>{today.clockIn ? time(today.clockIn) : 'Belum absen'}</small>
        </button>
        <button
          className="punch"
          disabled={busy || !today.clockIn || !!today.clockOut}
          onClick={() => clock('clock_out')}
        >
          Pulang
          <small>
            {today.clockOut
              ? time(today.clockOut)
              : today.clockIn
                ? 'Belum absen'
                : 'Setelah masuk'}
          </small>
        </button>
      </div>
      {result && (
        <p className={result.ok ? 'ok' : 'error'} role="status">
          {result.text}
        </p>
      )}
      <p className={gps || (office && !office.inside) ? 'pill away' : 'pill'}>
        {gps ||
          (office === undefined
            ? 'Mendeteksi kantor…'
            : office === null
              ? 'Belum ada kantor aktif'
              : office.inside
                ? `Kantor terdeteksi: ${office.name}`
                : `Di luar radius ${office.name}`)}
      </p>
    </section>
  );
}
