// Butuh database uji kosong yang sudah dimigrasi: TEST_DATABASE_URL
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'rahasia-khusus-pengujian-0123456789';

test('login, peran, dan sesi', { skip: !url && 'TEST_DATABASE_URL kosong' }, async (t) => {
  const { createApp } = await import('../src/app.js');
  const { db } = await import('../src/core/db.js');
  const { hashPassword } = await import('../src/modules/auth/password.js');
  const express = (await import('express')).default;
  const { requireAuth, requireRole } = await import('../src/modules/auth/session.js');

  const tag = `t${Date.now()}`;
  const password = 'kata-sandi-uji-1';
  const company = await db.company.create({
    data: { code: tag, name: 'PT Uji', timezone: 'Asia/Jakarta' },
  });
  const role = await db.role.create({
    data: { companyId: company.id, code: 'EMPLOYEE', name: 'Pegawai' },
  });
  const user = await db.user.create({
    data: {
      email: `${tag}@uji.test`,
      passwordHash: await hashPassword(password),
      userRoleAsUser: { create: { roleId: role.id } },
    },
  });

  const app = createApp();
  const guarded = express();
  guarded.get('/admin', requireAuth, requireRole('HR_ADMIN'), (_req, res) => {
    res.send('ok');
  });
  guarded.use(
    (e: { statusCode: number }, _q: unknown, res: import('express').Response, _n: unknown) => {
      res.status(e.statusCode).end();
    },
  );

  const servers = [app, guarded].map((a) => a.listen(0, '127.0.0.1'));
  await Promise.all(servers.map((s) => new Promise((ok) => s.once('listening', ok))));
  const [base, guardedBase] = servers.map(
    (s) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`,
  );

  after(async () => {
    servers.forEach((s) => s.close());
    await db.userRole.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.role.delete({ where: { id: role.id } });
    await db.company.delete({ where: { id: company.id } });
    await db.$disconnect();
  });

  const post = (path: string, body: unknown, cookie = '') =>
    fetch(`${base}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
  const me = (cookie: string) => fetch(`${base}/api/auth/me`, { headers: { cookie } });
  const cookieOf = (res: Response) => res.headers.get('set-cookie')!.split(';')[0]!;
  let cookie = '';

  await t.test('tanpa sesi ditolak', async () => {
    assert.equal((await me('')).status, 401);
    assert.equal((await me('rhas_session=palsu')).status, 401);
  });
  await t.test('kata sandi salah ditolak, yang benar diterima', async () => {
    assert.equal((await post('/login', { login: user.email, password: 'salah' })).status, 401);
    const res = await post('/login', { login: user.email.toUpperCase(), password });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie')!, /HttpOnly.*SameSite=Strict/i);
    cookie = cookieOf(res);
    const body = (await (await me(cookie)).json()) as { data: Record<string, unknown> };
    assert.equal(body.data.role, 'EMPLOYEE');
    assert.equal(body.data.companyName, 'PT Uji');
    assert.equal('passwordHash' in body.data, false);
  });
  await t.test('pegawai tidak bisa membuka rute admin', async () => {
    assert.equal((await fetch(`${guardedBase}/admin`, { headers: { cookie } })).status, 403);
  });
  await t.test('ganti kata sandi mematikan sesi lama', async () => {
    const res = await post(
      '/password',
      { currentPassword: password, newPassword: 'kata-sandi-uji-2' },
      cookie,
    );
    assert.equal(res.status, 200);
    assert.equal((await me(cookie)).status, 401);
    cookie = cookieOf(res);
    assert.equal((await me(cookie)).status, 200);
  });
  await t.test('akun nonaktif langsung keluar', async () => {
    await db.user.update({ where: { id: user.id }, data: { isActive: false } });
    assert.equal((await me(cookie)).status, 401);
  });
  await t.test('percobaan gagal berulang dibatasi', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await post('/login', { login: 'x@uji.test', password: 'salah' })).status);
    }
    assert.equal(statuses.at(-1), 429);
  });
});
