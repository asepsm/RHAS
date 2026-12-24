/* eslint-disable @typescript-eslint/no-explicit-any */
// Butuh database uji yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { distanceMeters, workDate } from '../src/modules/attendance/geo.js';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'rahasia-khusus-pengujian-0123456789';

test('jarak dan tanggal kerja', () => {
  const origin = { latitude: 0, longitude: 0 };
  const oneDegree = distanceMeters(origin, { latitude: 1, longitude: 0 });
  assert.ok(Math.abs(oneDegree - 111_195) < 10);
  // 23:30 UTC sudah hari berikutnya di Jakarta
  const date = workDate(new Date('2026-12-22T23:30:00Z'), 'Asia/Jakarta');
  assert.equal(date.toISOString(), '2026-12-23T00:00:00.000Z');
});

test('absen dengan geofence', { skip: !url && 'TEST_DATABASE_URL kosong' }, async (t) => {
  const { createApp } = await import('../src/app.js');
  const { db } = await import('../src/core/db.js');
  const { hashPassword } = await import('../src/modules/auth/password.js');

  const tag = `a${Date.now()}`;
  const password = 'kata-sandi-uji-1';
  const company = await db.company.create({
    data: { code: tag, name: 'PT Absen', timezone: 'Asia/Jakarta' },
  });
  const role = await db.role.create({
    data: { companyId: company.id, code: 'EMPLOYEE', name: 'Pegawai' },
  });
  const employee = await db.employee.create({
    data: { companyId: company.id, firstName: 'Uji', lastName: '', employmentStatus: 'active' },
  });
  await db.user.create({
    data: {
      email: `${tag}@uji.test`,
      employeeId: employee.id,
      passwordHash: await hashPassword(password),
      userRoleAsUser: { create: { roleId: role.id } },
    },
  });

  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  after(async () => {
    server.close();
    const own = { attendance: { employeeId: employee.id } };
    await db.attendanceEvent.deleteMany({ where: own });
    await db.attendance.deleteMany({ where: { employeeId: employee.id } });
    await db.userRole.deleteMany({ where: { roleId: role.id } });
    await db.user.deleteMany({ where: { employeeId: employee.id } });
    await db.employee.delete({ where: { id: employee.id } });
    await db.workLocation.deleteMany({ where: { companyId: company.id } });
    await db.role.delete({ where: { id: role.id } });
    await db.company.delete({ where: { id: company.id } });
    await db.$disconnect();
  });

  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ login: `${tag}@uji.test`, password }),
  });
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const call = async (path: string, body?: unknown) => {
    const res = await fetch(`${base}/attendance${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, ...((await res.json()) as { data?: any; message: string }) };
  };

  const inside = { latitude: -6.8, longitude: 107.3, accuracy: 8 };
  // sekitar 222 m di utara
  const outside = { ...inside, latitude: -6.798 };
  const clockIn = (position: object, extra = {}) =>
    call('/clock', { type: 'clock_in', ...position, ...extra });
  const clockOut = (position: object) => call('/clock', { type: 'clock_out', ...position });

  await t.test('tanpa kantor aktif ditolak', async () => {
    assert.equal((await clockIn(inside)).status, 422);
  });
  await db.workLocation.create({
    data: {
      companyId: company.id,
      code: 'K1',
      name: 'Pusat',
      latitude: -6.8,
      longitude: 107.3,
      radiusMeters: 100,
    },
  });
  await t.test('di luar radius ditolak walau klien mengaku di dalam', async () => {
    const reply = await clockIn(outside, { inside: true, distanceMeters: 0 });
    assert.equal(reply.status, 422);
    assert.match(reply.message, /luar radius/);
    assert.equal((await call('/check', outside)).data.inside, false);
  });
  await t.test('GPS tidak akurat ditolak', async () => {
    assert.equal((await clockIn({ ...inside, accuracy: 500 })).status, 422);
  });
  await t.test('Pulang sebelum Masuk ditolak', async () => {
    assert.equal((await clockOut(inside)).status, 409);
  });
  await t.test('dua ketukan bersamaan hanya tercatat sekali', async () => {
    const replies = await Promise.all([clockIn(inside), clockIn(inside)]);
    assert.deepEqual(replies.map((reply) => reply.status).sort(), [201, 409]);
    const events = await db.attendanceEvent.findMany({
      where: { attendance: { employeeId: employee.id } },
    });
    assert.equal(events.length, 1);
    assert.equal(events[0]!.distanceMeters!.toNumber(), 0);
  });
  await t.test('Pulang setelah lewat tengah malam menutup catatan kemarin', async () => {
    const yesterday = new Date(workDate(new Date(), 'Asia/Jakarta').getTime() - 86_400_000);
    await db.attendance.updateMany({
      where: { employeeId: employee.id },
      data: { workDate: yesterday },
    });
    const reply = await clockOut(inside);
    assert.equal(reply.status, 201);
    // Catatan kemarin sudah tertutup, jadi hari ini masih kosong
    assert.equal(reply.data.clockIn, null);
    const rows = await db.attendance.findMany({ where: { employeeId: employee.id } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.status, 'present');
  });
  await t.test('hari ini bisa Masuk lagi, tapi hanya sekali', async () => {
    assert.equal((await clockIn(inside)).status, 201);
    assert.equal((await clockIn(inside)).status, 409);
    assert.equal((await clockOut(inside)).status, 201);
    assert.equal((await clockOut(inside)).status, 409);
  });
});
