# Catatan Skema (tambahan atas database-blueprint.md)

Sumber skema: `apps/api/prisma/schema.prisma`.

## Tambahan di luar blueprint

| Tambahan                                    | Alasan                                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `work_location.radius_meters` (default 100) | Batas geofence absensi                                                                                      |
| `attendance_event.distance_meters`          | Jarak hasil hitungan server                                                                                 |
| `leave_request.reason`                      | Alasan izin/cuti                                                                                            |
| `user.username` (unik, opsional)            | Login selain email                                                                                          |
| Tabel `activity`                            | Menu Kegiatan                                                                                               |
| Tabel `face_enrollment`                     | Data wajah terdaftar. Ini data biometrik: wajib ada persetujuan pegawai (`consented_at`) dan akses dibatasi |

## Aturan yang ditambahkan manual di migrasi

- Satu akun aktif per pegawai.
- Satu data wajah aktif per pegawai.
- Radius kantor harus lebih dari 0.
- Satu `approval_request` hanya untuk satu objek: cuti **atau** koreksi absensi.

## Aturan approval (diterapkan di service, belum dibuat)

- Pengajuan pegawai disetujui Admin/HRD.
- Pengajuan Admin/HRD disetujui Superadmin.

Peran awal: `EMPLOYEE`, `HR_ADMIN`, `SUPERADMIN` (diisi pada tahap login).

## Menjalankan migrasi di server

Isi `DATABASE_URL` di `apps/api/.env`, lalu dari `apps/api`:

```bash
pnpm db:migrate
pnpm build
```
