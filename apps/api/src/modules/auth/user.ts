import { db } from '../../core/db.js';
import { ROLES, type RoleCode } from './roles.js';

const include = {
  employee: { include: { company: true } },
  userRoleAsUser: { include: { role: { include: { company: true } } } },
} as const;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: RoleCode;
  companyId: string;
  companyName: string;
  employeeId: string | null;
}

export function findByLogin(login: string) {
  return db.user.findFirst({
    where: { OR: [{ email: login }, { username: login }] },
    include,
  });
}

export function findById(id: string) {
  return db.user.findUnique({ where: { id }, include });
}

type UserRecord = NonNullable<Awaited<ReturnType<typeof findById>>>;

/** Mengembalikan null bila akun tidak boleh dipakai. */
export function toSessionUser(user: UserRecord): SessionUser | null {
  const { employee } = user;
  if (!user.isActive) return null;
  if (employee && employee.employmentStatus === 'terminated') return null;

  const roles = user.userRoleAsUser
    .map((entry) => entry.role)
    .filter((role) => role.isActive && !role.deletedAt);
  const code = ROLES.find((candidate) => roles.some((role) => role.code === candidate));
  const role = roles.find((entry) => entry.code === code);
  if (!code || !role) return null;

  const company = role.company;
  if (!company.isActive || company.deletedAt) return null;
  if (employee && employee.companyId !== company.id) return null;

  return {
    id: user.id,
    email: user.email,
    name: employee ? `${employee.firstName} ${employee.lastName}`.trim() : user.email,
    role: code,
    companyId: company.id,
    companyName: company.name,
    employeeId: employee?.id ?? null,
  };
}
