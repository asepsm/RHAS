import type { Role } from './api';

const paths = {
  dashboard: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  riwayat: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  kegiatan: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  approval: 'M9 12l2 2 4-4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  pegawai:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 7M18 15c3 1 4 3 4 6',
  aktivitas: 'M3 12h4l3-8 4 16 3-8h4',
  kantor: 'M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4',
  profil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9c0-4 4-6 8-6s8 2 8 6',
};

export type Page = keyof typeof paths;

export const LABELS: Record<Page, string> = {
  dashboard: 'Dashboard',
  riwayat: 'Riwayat',
  kegiatan: 'Kegiatan',
  approval: 'Approval',
  pegawai: 'Pegawai',
  aktivitas: 'Aktivitas',
  kantor: 'Kantor',
  profil: 'Profil',
};

export const MENUS: Record<Role, Page[]> = {
  EMPLOYEE: ['dashboard', 'riwayat', 'kegiatan', 'profil'],
  HR_ADMIN: ['dashboard', 'riwayat', 'approval', 'pegawai', 'profil'],
  SUPERADMIN: ['dashboard', 'aktivitas', 'pegawai', 'kantor', 'profil'],
};

export const ROLE_NAMES: Record<Role, string> = {
  EMPLOYEE: 'Pegawai',
  HR_ADMIN: 'Admin/HRD',
  SUPERADMIN: 'Superadmin',
};

export function Icon({ name }: { name: Page }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
