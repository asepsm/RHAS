/* eslint-disable @typescript-eslint/no-explicit-any */
// Butuh database uji yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { dayRange } from '../src/shared/dates.js';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
const uploads = mkdtempSync(join(tmpdir(), 'rhas-uji-'));
process.env.UPLOAD_DIR = uploads;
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
      rmSync(uploads, { recursive: true, force: true });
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
      const call = async (path: string, body?: unknown) => {
        const res = await fetch(base + path, {
          method: body ? 'POST' : 'GET',
          headers: { 'content-type': 'application/json', cookie },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: res.status, data: ((await res.json()) as { data?: any }).data };
      };
      return Object.assign(call, {
        raw: (path: string) => fetch(base + path, { headers: { cookie } }),
      });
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
    await t.test('foto bukti hanya untuk pemiliknya dan ikut terhapus', async () => {
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
      const photo = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
      const png = `data:image/jpeg;base64,${Buffer.from('bukan jpeg').toString('base64')}`;
      const send = (value: string) => staff('/activities', { title: 'Pasang alat', photo: value });
      assert.equal((await send(png)).status, 400);
      assert.equal((await send('data:image/svg+xml;base64,PHN2Zy8+')).status, 400);
      const big = Buffer.concat([jpeg, Buffer.alloc(2 * 1024 * 1024)]).toString('base64');
      assert.equal((await send(`data:image/jpeg;base64,${big}`)).status, 400);
      const created = (await send(photo)).data;
      assert.equal(created.hasPhoto, true);
      assert.equal('photoReference' in created, false);
      assert.equal(readdirSync(uploads).length, 1);
      const path = `/activities/${created.id}/photo`;
      const got = await staff.raw(path);
      assert.equal(got.headers.get('content-type'), 'image/jpeg');
      assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpeg);
      assert.equal((await other.raw(path)).status, 404);
      assert.equal((await fetch(base + path)).status, 401);
      // Admin/HRD boleh melihat, tapi tidak menghapus; Superadmin tidak punya layar ini
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
        new Date(created.occurredAt),
      );
      const team = (await hr(`/activities/team?date=${day}`)).data.rows;
      assert.deepEqual(
        team.map((row: any) => [row.employeeName, row.title, row.hasPhoto]),
        [['staf', 'Pasang alat', true]],
      );
      assert.equal((await hr.raw(path)).status, 200);
      assert.equal((await boss.raw(path)).status, 403);
      const elsewhere = await db.company.create({
        data: { code: `${tag}x`, name: 'PT Lain', timezone: 'Asia/Jakarta' },
      });
      const otherRole = await db.role.create({
        data: { companyId: elsewhere.id, code: 'HR_ADMIN', name: 'HR' },
      });
      await db.user.create({
        data: {
          email: `${tag}asing@uji.test`,
          passwordHash: await hashPassword(password),
          userRoleAsUser: { create: { roleId: otherRole.id } },
        },
      });
      const outsider = await session('asing');
      assert.equal((await outsider.raw(path)).status, 404);
      assert.deepEqual((await outsider(`/activities/team?date=${day}`)).data.rows, []);
      await db.userRole.deleteMany({ where: { roleId: otherRole.id } });
      await db.user.delete({ where: { email: `${tag}asing@uji.test` } });
      await db.role.delete({ where: { id: otherRole.id } });
      await db.company.delete({ where: { id: elsewhere.id } });
      assert.equal((await staff(`/activities/team?date=${day}`)).status, 403);
      assert.equal((await hr(`/activities/${created.id}/delete`, {})).status, 403);
      assert.equal((await staff(`/activities/${created.id}/delete`, {})).status, 200);
      assert.equal(readdirSync(uploads).length, 0);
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
