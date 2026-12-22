import { useState } from 'react';
import { api } from './api';
import { useForm } from './useForm';
import { useList } from './useList';

interface Office {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
}

export function Offices() {
  const { items, error, reload } = useList<Office>('/offices');
  const [editing, setEditing] = useState<Office | 'new'>();
  const [notice, setNotice] = useState('');

  if (editing) {
    return (
      <OfficeForm
        office={editing === 'new' ? undefined : editing}
        onCancel={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined);
          setNotice('Kantor disimpan.');
          void reload();
        }}
      />
    );
  }

  return (
    <section className="card">
      <h1>Kantor</h1>
      {notice && (
        <p className="ok" role="status">
          {notice}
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
      {items?.length === 0 && (
        <p className="muted">Belum ada kantor. Tambahkan agar pegawai bisa absen.</p>
      )}
      <ul className="list">
        {items?.map((office) => (
          <li key={office.id}>
            <button className="row" onClick={() => setEditing(office)}>
              <span>
                <b>{office.name}</b>
                <span className="muted">Radius {office.radiusMeters} m</span>
              </span>
              <span className={office.isActive ? 'ok' : 'warn'}>
                {office.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setEditing('new')}>
        Tambah kantor
      </button>
    </section>
  );
}

function OfficeForm({
  office,
  onSaved,
  onCancel,
}: {
  office?: Office;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [latitude, setLatitude] = useState(String(office?.latitude ?? ''));
  const [longitude, setLongitude] = useState(String(office?.longitude ?? ''));
  const [location, setLocation] = useState('');
  const { busy, submit, message } = useForm(async (values) => {
    await api(office ? `/offices/${office.id}` : '/offices', {
      ...values,
      isActive: values.isActive === 'on',
    });
    onSaved();
  });

  function useMyLocation() {
    if (!navigator.geolocation) return setLocation('Perangkat ini tidak mendukung lokasi.');
    setLocation('Mencari lokasi…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLatitude(coords.latitude.toFixed(7));
        setLongitude(coords.longitude.toFixed(7));
        setLocation(`Lokasi terisi, akurasi sekitar ${Math.round(coords.accuracy)} m.`);
      },
      () => setLocation('Lokasi tidak bisa dibaca. Izinkan akses lokasi, lalu coba lagi.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>{office ? 'Ubah kantor' : 'Tambah kantor'}</h1>
      <label>
        Nama kantor
        <input name="name" defaultValue={office?.name} required maxLength={100} />
      </label>
      <label>
        Latitude
        <input
          name="latitude"
          inputMode="text"
          value={latitude}
          required
          onChange={(event) => setLatitude(event.target.value)}
        />
      </label>
      <label>
        Longitude
        <input
          name="longitude"
          inputMode="text"
          value={longitude}
          required
          onChange={(event) => setLongitude(event.target.value)}
        />
      </label>
      <button type="button" className="btn alt" onClick={useMyLocation}>
        Gunakan lokasi saya saat ini
      </button>
      {location && (
        <p className="muted" role="status">
          {location}
        </p>
      )}
      <label>
        Radius (meter)
        <input
          name="radiusMeters"
          type="number"
          min={10}
          max={5000}
          required
          defaultValue={office?.radiusMeters ?? 100}
        />
      </label>
      <label className="check">
        <input name="isActive" type="checkbox" defaultChecked={office?.isActive ?? true} />
        Kantor aktif
      </label>
      {message}
      <button className="btn" disabled={busy}>
        {busy ? 'Menyimpan…' : 'Simpan kantor'}
      </button>
      <button type="button" className="btn alt" onClick={onCancel}>
        Batal
      </button>
    </form>
  );
}
