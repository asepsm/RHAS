/** Pesan memuat, gagal, atau kosong untuk daftar. */
export function Status({
  data,
  error,
  empty,
  retry,
}: {
  data?: { rows: unknown[] };
  error: string;
  empty: string;
  retry: () => void;
}) {
  if (error) {
    return (
      <>
        <p className="error" role="alert">
          {error}
        </p>
        <button className="btn alt" onClick={retry}>
          Coba lagi
        </button>
      </>
    );
  }
  if (!data) return <p className="muted">Memuat…</p>;
  return data.rows.length ? null : <p className="muted">{empty}</p>;
}
