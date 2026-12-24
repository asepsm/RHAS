/* eslint-disable @typescript-eslint/no-explicit-any */
// Butuh database uji yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'rahasia-khusus-pengujian-0123456789';

type Reply = { status: number; data: any };

test('kantor, pegawai, dan perusahaan', { skip: !url && 'TEST_DATABASE_URL kosong' }, async (t) => {
  const { createApp } = await import('../src/app.js');
  const { db } = await import('../src/core/db.js');
  const { hashPassword } = await import('../src/modules/auth/password.js');

  const tag = `m${Date.now()}`;
  const password = 'kata-sandi-uji-1';
  const companies: string[] = [];

  async function superadmin(suffix: string) {
    const company = await db.company.create({
      data: { code: tag + suffix, name: `PT ${suffix}`, timezone: 'Asia/Jakarta' },
    });
    companies.push(company.id);
    const role = await db.role.create({
      data: { companyId: company.id, code: 'SUPERADMIN', name: 'Superadmin' },
    });
    const email = `${tag}${suffix}@uji.test`;
    await db.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        userRoleAsUser: { create: { roleId: role.id } },
      },
    });
    return email;
  }

  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  after(async () => {
    server.close();
    const inTest = { email: { startsWith: tag } };
    await db.auditLog.deleteMany({ where: { actorUser: inTest } });
    await db.userRole.deleteMany({ where: { user: inTest } });
    await db.user.deleteMany({ where: inTest });
    const where = { companyId: { in: companies } };
    await db.employee.deleteMany({ where });
    await db.workLocation.deleteMany({ where });
    await db.role.deleteMany({ where });
    await db.company.deleteMany({ where: { id: { in: companies } } });
    await db.$disconnect();
  });

  async function session(email: string, secret = password) {
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: email, password: secret }),
    });
    const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    return async (path: string, body?: unknown): Promise<Reply> => {
      const res = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', cookie },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, data: ((await res.json()) as { data?: any }).data };
    };
  }

  const boss = await session(await superadmin('a'));
  const other = await session(await superadmin('b'));
  const person = (name: string, role: string) => ({
    firstName: name,
    email: `${tag}${name}@uji.test`,
    password,
    role,
  });
  const office = { name: 'Pusat', latitude: -6.8, longitude: 107.3, radiusMeters: 100 };
  let officeId = '';
  let staffId = '';
  let adminId = '';

  await t.test('superadmin menambah dan mengubah kantor', async () => {
    assert.equal((await boss('/offices', { ...office, latitude: 100 })).status, 400);
    assert.equal((await boss('/offices', { ...office, latitude: '' })).status, 400);
    const created = await boss('/offices', office);
    assert.equal(created.status, 201);
    officeId = created.data.id;
    const updated = await boss(`/offices/${officeId}`, { ...office, radiusMeters: '150' });
    assert.equal(updated.data.radiusMeters, 150);
    assert.equal(updated.data.latitude, -6.8);
  });
  await t.test('perusahaan lain tidak melihat atau mengubahnya', async () => {
    assert.deepEqual((await other('/offices')).data, []);
    assert.equal((await other(`/offices/${officeId}`, office)).status, 404);
  });
  await t.test('superadmin membuat Admin/HRD dan pegawai', async () => {
    const admin = await boss('/employees', person('admin', 'HR_ADMIN'));
    assert.equal(admin.status, 201);
    adminId = admin.data.id;
    staffId = (await boss('/employees', person('staf', 'EMPLOYEE'))).data.id;
    assert.equal((await boss('/employees', person('staf', 'EMPLOYEE'))).status, 409);
    assert.equal((await boss('/employees', person('x', 'SUPERADMIN'))).status, 403);
    assert.equal((await other(`/employees/${staffId}`, { firstName: 'Z' })).status, 404);
  });
  await t.test('Admin/HRD hanya boleh mengelola pegawai', async () => {
    const hr = await session(`${tag}admin@uji.test`);
    const list = (await hr('/employees')).data as { id: string }[];
    assert.deepEqual(
      list.map((row) => row.id),
      [staffId],
    );
    assert.equal((await hr('/employees', person('y', 'HR_ADMIN'))).status, 403);
    assert.equal((await hr(`/employees/${adminId}/password`, { password })).status, 403);
    assert.equal((await hr('/offices')).status, 403);
    assert.equal((await hr('/company')).status, 403);
  });
  await t.test('pegawai tidak boleh membuka data pegawai', async () => {
    const staff = await session(`${tag}staf@uji.test`);
    assert.equal((await staff('/employees')).status, 403);
    await boss(`/employees/${staffId}/password`, { password: 'kata-sandi-baru-9' });
    assert.equal((await staff('/auth/me')).status, 401);
    const again = await session(`${tag}staf@uji.test`, 'kata-sandi-baru-9');
    assert.equal((await again('/auth/me')).data.name, 'staf');
    await boss(`/employees/${staffId}`, { firstName: 'staf', isActive: false });
    assert.equal((await again('/auth/me')).status, 401);
  });
  await t.test('nama perusahaan bisa diubah dan tercatat', async () => {
    const saved = await boss('/company', { name: 'PT Baru', timezone: 'Asia/Makassar' });
    assert.equal(saved.data.name, 'PT Baru');
    assert.equal((await boss('/company', { name: 'PT', timezone: 'Salah/Zona' })).status, 400);
    const logs = await db.auditLog.count({ where: { actorUser: { email: `${tag}a@uji.test` } } });
    assert.equal(logs, 7);
  });
});
