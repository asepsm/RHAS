// Membuat perusahaan, tiga peran, dan akun Superadmin pertama. Aman dijalankan ulang.
import 'dotenv/config';
import { db } from './core/db.js';
import { hashPassword } from './modules/auth/password.js';
import { ROLES, ROLE_NAMES } from './modules/auth/roles.js';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} belum diisi`);
  return value;
}

const name = required('SEED_COMPANY_NAME');
const code = required('SEED_COMPANY_CODE');
const email = required('SEED_ADMIN_EMAIL').toLowerCase();
const password = required('SEED_ADMIN_PASSWORD');
if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD minimal 10 karakter');

const company = await db.company.upsert({
  where: { code },
  update: {},
  create: { code, name, timezone: process.env.SEED_TIMEZONE || 'Asia/Jakarta' },
});

for (const role of ROLES) {
  await db.role.upsert({
    where: { companyId_code: { companyId: company.id, code: role } },
    update: {},
    create: { companyId: company.id, code: role, name: ROLE_NAMES[role] },
  });
}

const superadmin = await db.role.findUniqueOrThrow({
  where: { companyId_code: { companyId: company.id, code: 'SUPERADMIN' } },
});

if (await db.user.findUnique({ where: { email } })) {
  console.log(`Akun ${email} sudah ada, tidak diubah.`);
} else {
  await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      userRoleAsUser: { create: { roleId: superadmin.id } },
    },
  });
  console.log(`Superadmin ${email} dibuat.`);
}

await db.$disconnect();
