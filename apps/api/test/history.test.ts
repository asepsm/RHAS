/* eslint-disable @typescript-eslint/no-explicit-any */
// Butuh database uji yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { dayRange } from '../src/shared/dates.js';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'rahasia-khusus-pengujian-0123456789';

test('rentang tanggal mengikuti zona waktu', () => {
  const range = dayRange(new Date('2026-12-23T00:00:00Z'), 'Asia/Jakarta');
  assert.equal(range.gte.toISOString(), '2026-12-22T17:00:00.000Z');
  assert.equal(range.lt.toISOString(), '2026-12-23T17:00:00.000Z');
});

test(
  'riwayat, kegiatan, dan aktivitas',
  { skip: !url && 'TEST_DATABASE_URL kosong' },
  async (t) => {
    const { createApp } = await import('../src/app.js');
    const { db } = await import('../src/core/db.js');
    const { hashPassword } = await import('../src/modules/auth/password.js');

    const tag = `h${Date.now()}`;
    const password = 'kata-sandi-uji-1';
    const company = await db.company.create({
      data: { code: tag, name: 'PT Riwayat', timezone: 'Asia/Jakarta' },
    });
    const companyId = company.id;

    async function account(name: string, code: string) {
      const role = await db.role.upsert({
        where: { companyId_code: { companyId, code } },
        update: {},
        create: { companyId, code, name: code },
      });
      const employee =
        code === 'SUPERADMIN'
          ? null
          : await db.employee.create({
              data: { companyId, firstName: name, lastName: '', employmentStatus: 'active' },
            });
      await db.user.create({
        data: {
          email: `${tag}${name}@uji.test`,
          employeeId: employee?.id,
          passwordHash: await hashPassword(password),
          userRoleAsUser: { create: { roleId: role.id } },
        },
      });
      return employee?.id ?? '';
    }
    await account('boss', 'SUPERADMIN');
    await account('hr', 'HR_ADMIN');
    const staffId = await account('staf', 'EMPLOYEE');
    await account('lain', 'EMPLOYEE');
    await db.attendance.create({
      data: {
        employeeId: staffId,
        workDate: new Date('2026-11-02T00:00:00Z'),
        status: 'partial',
        attendanceEventAsAttendance: {
          create: { eventType: 'clock_in', occurredAt: new Date('2026-11-02T01:00:00Z') },
        },
      },
    });

    const server = createApp().listen(0, '127.0.0.1');
    await new Promise((ok) => server.once('listening', ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

    after(async () => {
      server.close();
      const own = { employee: { companyId } };
      await db.activity.deleteMany({ where: own });
      await db.attendanceEvent.deleteMany({ where: { attendance: own } });
      await db.attendance.deleteMany({ where: own });
      await db.userRole.deleteMany({ where: { role: { companyId } } });
      await db.user.deleteMany({ where: { email: { startsWith: tag } } });
      await db.employee.deleteMany({ where: { companyId } });
      await db.role.deleteMany({ where: { companyId } });
      await db.company.delete({ where: { id: companyId } });
      await db.$disconnect();
    });

    async function session(name: string) {
      const login = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: `${tag}${name}@uji.test`, password }),
      });
      const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
      return async (path: string, body?: unknown) => {
        const res = await fetch(base + path, {
          method: body ? 'POST' : 'GET',
          headers: { 'content-type': 'application/json', cookie },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: res.status, data: ((await res.json()) as { data?: any }).data };
      };
    }
    const boss = await session('boss');
    const hr = await session('hr');
    const staff = await session('staf');
    const other = await session('lain');

    await t.test('pegawai hanya melihat riwayatnya sendiri', async () => {
      assert.equal((await staff('/history?month=2026-11')).data.rows.length, 1);
      assert.equal((await other('/history?month=2026-11')).data.rows.length, 0);
      assert.equal((await staff('/history?month=2026-13')).status, 400);
      assert.equal((await staff('/history/team?date=2026-11-02')).status, 403);
    });
    await t.test('Admin/HRD melihat kehadiran semua pegawai', async () => {
      const rows = (await hr('/history/team?date=2026-11-02')).data.rows;
      assert.deepEqual(
        rows.map((row: any) => [row.name, Boolean(row.clockIn)]),
        [
          ['lain', false],
          ['staf', true],
        ],
      );
    });
    await t.test('kegiatan hanya bisa dihapus pemiliknya', async () => {
      assert.equal((await staff('/activities', { title: 'a' })).status, 400);
      const id = (await staff('/activities', { title: 'Kunjungan pelanggan' })).data.id;
      assert.equal((await staff('/activities')).data.rows.length, 1);
      assert.equal((await other(`/activities/${id}/delete`, {})).status, 404);
      assert.equal((await staff(`/activities/${id}/delete`, {})).status, 200);
      assert.equal((await hr('/activities')).status, 403);
    });
    await t.test('aktivitas hanya untuk Superadmin, sesuai tanggal', async () => {
      assert.equal((await hr('/activity-log?date=2026-11-02')).status, 403);
      const rows = (await boss('/activity-log?date=2026-11-02')).data.rows;
      assert.deepEqual(
        rows.map((row: any) => [row.actor, row.text]),
        [['staf', 'Absen Masuk']],
      );
      assert.equal((await boss('/activity-log?date=2026-11-03')).data.rows.length, 0);
    });
  },
);
