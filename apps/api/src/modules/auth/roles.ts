// Urutan dari yang tertinggi
export const ROLES = ['SUPERADMIN', 'HR_ADMIN', 'EMPLOYEE'] as const;
export type RoleCode = (typeof ROLES)[number];

export const ROLE_NAMES: Record<RoleCode, string> = {
  SUPERADMIN: 'Superadmin',
  HR_ADMIN: 'Admin/HRD',
  EMPLOYEE: 'Pegawai',
};
