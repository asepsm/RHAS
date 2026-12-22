/* eslint-disable @typescript-eslint/no-explicit-any */
// Butuh database uji yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'rahasia-khusus-pengujian-0123456789';

test('izin, cuti, dan approval', { skip: !url && 'TEST_DATABASE_URL kosong' }, async (t) => {
  const { createApp } = await import('../src/app.js');
  const { db } = await import('../src/core/db.js');
  const { hashPassword } = await import('../src/modules/auth/password.js');

  const tag = `l${Date.now()}`;
  const password = 'kata-sandi-uji-1';
  const company = await db.company.create({
    data: { code: tag, name: 'PT Izin', timezone: 'Asia/Jakarta' },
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
  }
  await account('boss', 'SUPERADMIN');
  await account('hr', 'HR_ADMIN');
  await account('staf', 'EMPLOYEE');
  await account('lain', 'EMPLOYEE');

  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  after(async () => {
    server.close();
    const mine = { email: { startsWith: tag } };
    const leave = { employee: { companyId } };
    await db.auditLog.deleteMany({ where: { actorUser: mine } });
    await db.approvalStep.deleteMany({ where: { approvalRequest: { leaveRequest: leave } } });
    await db.approvalRequest.deleteMany({ where: { leaveRequest: leave } });
    await db.leaveRequest.deleteMany({ where: leave });
    await db.leaveType.deleteMany({ where: { companyId } });
    await db.userRole.deleteMany({ where: { user: mine } });
    await db.user.deleteMany({ where: mine });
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

  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const types = (await staff('/leave/types')).data as { id: string }[];
  const request = (from: number, to = from) => ({
    leaveTypeId: types[0]!.id,
    startDate: day(from),
    endDate: day(to),
    reason: 'Keperluan keluarga',
  });
  let staffLeave = '';
  let hrLeave = '';

  await t.test('tiga jenis awal dan validasi tanggal', async () => {
    assert.equal(types.length, 3);
    assert.equal((await staff('/leave', request(5, 3))).status, 400);
    assert.equal((await staff('/leave', request(-40))).status, 400);
    assert.equal((await staff('/leave', { ...request(5), startDate: '2027-02-30' })).status, 400);
    assert.equal((await boss('/leave', request(5))).status, 403);
  });
  await t.test('tanggal yang bertumpuk ditolak, juga bila dikirim bersamaan', async () => {
    const replies = await Promise.all([
      staff('/leave', request(5, 6)),
      staff('/leave', request(6, 7)),
    ]);
    assert.deepEqual(replies.map((reply) => reply.status).sort(), [201, 409]);
    const made = replies.find((reply) => reply.status === 201)!;
    staffLeave = made.data.id;
    assert.equal(made.data.days, 2);
    hrLeave = (await hr('/leave', request(10))).data.id;
  });
  await t.test('tiap pengajuan hanya sampai ke penyetuju yang benar', async () => {
    const ids = async (who: typeof hr) =>
      ((await who('/approvals')).data as { id: string }[]).map((row) => row.id);
    assert.deepEqual(await ids(hr), [staffLeave]);
    assert.deepEqual(await ids(boss), [hrLeave]);
    assert.equal((await staff('/approvals')).status, 403);
    assert.equal((await hr(`/approvals/${hrLeave}`, { decision: 'approved' })).status, 409);
    assert.equal((await boss(`/approvals/${staffLeave}`, { decision: 'approved' })).status, 409);
  });
  await t.test('keputusan hanya berlaku sekali', async () => {
    const replies = await Promise.all([
      hr(`/approvals/${staffLeave}`, { decision: 'approved' }),
      hr(`/approvals/${staffLeave}`, { decision: 'rejected' }),
    ]);
    assert.deepEqual(replies.map((reply) => reply.status).sort(), [200, 409]);
    const saved = (await staff('/leave')).data[0];
    const step = await db.approvalStep.findFirstOrThrow({
      where: { approvalRequest: { leaveRequestId: staffLeave } },
    });
    assert.equal(step.status, saved.status);
    assert.equal((await staff(`/leave/${staffLeave}/cancel`, {})).status, 409);
  });
  await t.test('Superadmin memutuskan pengajuan Admin/HRD', async () => {
    const reply = await boss(`/approvals/${hrLeave}`, { decision: 'rejected', notes: 'Padat' });
    assert.equal(reply.status, 200);
    const saved = (await hr('/leave')).data[0];
    assert.equal(saved.status, 'rejected');
    assert.equal(saved.notes, 'Padat');
  });
  await t.test('pengajuan sendiri bisa dibatalkan, milik orang lain tidak', async () => {
    const id = (await staff('/leave', request(20))).data.id;
    assert.equal((await other(`/leave/${id}/cancel`, {})).status, 409);
    assert.equal((await staff(`/leave/${id}/cancel`, {})).status, 200);
    assert.deepEqual((await hr('/approvals')).data, []);
  });
});
