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

Peran awal: `EMPLOYEE`, `HR_ADMIN`, `SUPERADMIN` (dibuat oleh `pnpm db:seed`).

## Menjalankan di server (aaPanel Node Project)

1. Salin `.env.example` ke `apps/api/.env`, isi nilainya, dan set `NODE_ENV=production`.
2. Dari folder utama: `pnpm install` lalu `pnpm build`.
3. Dari `apps/api`: `pnpm db:migrate`, lalu `pnpm db:seed` (sekali saja).
4. Di aaPanel, direktori proyek `apps/api`, perintah jalan `pnpm start`.

API dan web disajikan bersama di `127.0.0.1:9023`. Dengan `NODE_ENV=production`, login hanya bekerja lewat HTTPS (Cloudflare Tunnel).

## Login

- Sesi berupa cookie `HttpOnly`, berlaku 12 jam. Ganti kata sandi mengakhiri sesi lain.
- Gagal login dibatasi 5 kali per akun per alamat IP dalam 15 menit.

## Hak akses data

| Data              | Superadmin | Admin/HRD | Pegawai |
| ----------------- | ---------- | --------- | ------- |
| Kantor dan radius | kelola     | -         | -       |
| Profil perusahaan | kelola     | -         | -       |
| Akun Admin/HRD    | kelola     | -         | -       |
| Akun Pegawai      | kelola     | kelola    | -       |

Setiap perubahan dicatat di `audit_log` (tanpa kata sandi). Akun dan kantor tidak dihapus, hanya dinonaktifkan.

## Aturan absen

- Jarak dan radius dihitung di server. Waktu absen memakai jam server.
- GPS dengan akurasi lebih buruk dari 100 m ditolak.
- Satu kali Masuk dan satu kali Pulang per tanggal kerja (zona waktu perusahaan).
- Absen Masuk yang belum ditutup masih bisa Pulang sampai 16 jam (shift lewat tengah malam).
- Jadwal dan shift belum dipakai: keterlambatan belum dihitung.
- Koordinat dikirim oleh HP, sehingga aplikasi GPS palsu belum bisa dideteksi.
- Verifikasi wajah belum aktif.

## Aturan izin/cuti

- Jenis awal: Cuti Tahunan, Izin, Sakit.
- Jumlah hari dihitung sebagai hari kalender (hari libur belum diatur). Sisa kuota belum dihitung.
- Paling lama 90 hari per pengajuan; tanggal mulai paling lama 30 hari lalu; tanggal tidak boleh bertumpuk.
- Pengaju bisa membatalkan selama masih menunggu.
- Tidak ada yang bisa memutuskan pengajuannya sendiri. Perusahaan perlu minimal satu Admin/HRD agar pengajuan pegawai bisa diputuskan.
- Koreksi absen belum dibuat.

## Riwayat, kegiatan, dan aktivitas

- Pegawai dan Admin/HRD melihat riwayat sendiri per bulan. Admin/HRD juga melihat kehadiran semua pegawai per tanggal.
- Kegiatan dicatat oleh Pegawai; hanya bisa dihapus pemiliknya pada hari yang sama.
- Aktivitas (Superadmin) menampilkan absen dan perubahan data per tanggal, maksimal 200 baris. Login tidak dicatat.

## Foto bukti kegiatan

- Opsional, satu foto per kegiatan. Aplikasi memperkecilnya (sisi terpanjang 1280 px) dan membuang data tersembunyi sebelum dikirim.
- Server hanya menerima JPEG, paling besar 2 MB, dan menyimpannya di `apps/api/uploads` (ubah dengan `UPLOAD_DIR`).
- Foto bisa dibuka pemiliknya dan Admin/HRD perusahaan yang sama (Riwayat, tab Kegiatan). Superadmin tidak.
- Folder foto harus ikut dicadangkan bersama database, dan jangan ditimpa saat memperbarui aplikasi.
