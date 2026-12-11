'use strict';
/**
 * test/license.test.js — Kiểm thử tích hợp License Hub (ke-hoach mục 13.3).
 *
 * Dùng hub MOCK (http server local) thay cho hub thật — endpoint
 * /api/entitlements/verify của hub thật thuộc giai đoạn Hub, chưa triển khai
 * xong nên chưa kiểm chứng được với hub thật.
 *
 * Chạy: npm test   (node --test test/)
 * Chỉ dùng dữ liệu test (DB SQLite tạm trong os.tmpdir), không chạm production.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_DIR = path.join(__dirname, '..');

// ---------------------------------------------------------------------------
// Mock License Hub
// ---------------------------------------------------------------------------
function startHub() {
  const state = {
    mode: 'valid', // valid | expired | revoked | no_entitlement | device_limit
    perEmail: {}, // email -> mode
    fail500Times: 0,
    calls: [], // { email, product, auth }
  };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      if (req.url !== '/api/entitlements/verify' || req.method !== 'POST') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'not_found' }));
      }
      let body = {};
      try {
        body = JSON.parse(raw || '{}');
      } catch (e) {
        body = {};
      }
      state.calls.push({
        email: body.email,
        product: body.product,
        auth: req.headers.authorization || '',
      });
      if (state.fail500Times > 0) {
        state.fail500Times -= 1;
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'server_error' }));
      }
      const auth = req.headers.authorization || '';
      if (auth !== 'Bearer test-secret') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
      }
      if (body.product !== 'fbads') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'bad_product' }));
      }
      const mode = state.perEmail[body.email] || state.mode;
      const now = Date.now();
      const base = { ok: true, product: 'fbads', email: body.email };
      if (mode === 'valid') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            ...base,
            valid: true,
            role: 'student',
            expiresAt: now + 30 * 24 * 60 * 60 * 1000,
            expiresAtISO: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
            daysRemaining: 30,
            fbadsUsername: 'hv01',
          })
        );
      }
      const reason = mode === 'device_limit' ? 'device_limit' : mode;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(
        JSON.stringify({
          ...base,
          valid: false,
          reason,
          expiresAt: mode === 'expired' ? now - 1000 : null,
          expiresAtISO:
            mode === 'expired' ? new Date(now - 1000).toISOString() : null,
        })
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        state,
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((r) => {
            server.close(() => r());
          }),
      });
    });
  });
}

// ---------------------------------------------------------------------------
// App server thật (spawn process riêng, DB tạm)
// ---------------------------------------------------------------------------
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function waitFor(fn, timeoutMs, getLog) {
  const start = Date.now();
  for (;;) {
    try {
      if (await fn()) return;
    } catch (e) {
      /* thử lại */
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timeout chờ server; log:\n${getLog ? getLog() : ''}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function startApp(envExtra) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbads-license-test-'));
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dataDir,
    NODE_ENV: 'test',
    ...envExtra,
  };
  const child = spawn('node', ['server.js'], {
    cwd: APP_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => {
    log += d;
  });
  child.stderr.on('data', (d) => {
    log += d;
  });
  const base = `http://127.0.0.1:${port}`;
  await waitFor(
    () => fetch(`${base}/api/auth/state`).then((r) => r.ok),
    15000,
    () => log
  );
  return {
    base,
    dataDir,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => {
          try {
            fs.rmSync(dataDir, { recursive: true, force: true });
          } catch (e) {
            /* bỏ qua */
          }
          resolve();
        });
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      }),
  };
}

/** Client HTTP giữ cookie phiên (adsim_sid). */
function makeClient(base) {
  let cookie = '';
  async function req(method, p, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + p, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    let j = null;
    try {
      j = await res.json();
    } catch (e) {
      j = null;
    }
    return { status: res.status, j };
  }
  return { req };
}

async function setupTeacher(client) {
  const r = await client.req('POST', '/api/auth/setup', {
    username: 'giaovien',
    displayName: 'Giáo viên',
    password: 'gvpass123',
  });
  assert.equal(r.status, 200, `setup teacher: ${JSON.stringify(r.j)}`);
  return r.j.user;
}

async function createStudent(client, username, email) {
  const body = {
    username,
    displayName: `Học viên ${username}`,
    password: 'hvpass123',
  };
  if (email !== undefined) body.email = email;
  return client.req('POST', '/api/admin/students', body);
}

// ---------------------------------------------------------------------------
// Unit: license.js với mock hub (chạy trong process test, DB tạm riêng)
// ---------------------------------------------------------------------------
test('unit: verifyEntitlementByEmail / verifyEntitlementByUsername', async (t) => {
  const hub = await startHub();
  t.after(() => hub.close());
  // DB tạm cho process test (license.js require db.js ngay khi load).
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbads-license-unit-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  process.env.DATA_DIR = dataDir;
  process.env.LICENSE_HUB_URL = hub.url;
  process.env.LICENSE_PRODUCT = 'fbads';
  process.env.LICENSE_CLIENT_ID = 'fbads';
  process.env.LICENSE_CLIENT_SECRET = 'test-secret';
  const license = require('../src/license');
  const { db } = require('../src/db');

  // valid
  const ok = await license.verifyEntitlementByEmail('hv01@example.com');
  assert.equal(ok.valid, true);
  assert.equal(ok.role, 'student');
  assert.equal(ok.fbadsUsername, 'hv01');
  assert.ok(ok.expiresAt > Date.now());
  assert.equal(hub.state.calls.at(-1).product, 'fbads');
  assert.equal(hub.state.calls.at(-1).auth, 'Bearer test-secret');

  // expired / revoked / no_entitlement
  hub.state.mode = 'expired';
  assert.equal((await license.verifyEntitlementByEmail('hv01@example.com')).reason, 'expired');
  hub.state.mode = 'revoked';
  assert.equal((await license.verifyEntitlementByEmail('hv01@example.com')).reason, 'revoked');
  hub.state.mode = 'no_entitlement';
  assert.equal(
    (await license.verifyEntitlementByEmail('hv01@example.com')).reason,
    'no_entitlement'
  );
  hub.state.mode = 'valid';

  // retry 1 lần khi hub 500 rồi trả valid
  hub.state.fail500Times = 1;
  const callsBefore = hub.state.calls.length;
  const retried = await license.verifyEntitlementByEmail('hv01@example.com');
  assert.equal(retried.valid, true);
  assert.equal(hub.state.calls.length - callsBefore, 2);

  // hub sập -> ném LicenseHubError unreachable
  await hub.close();
  await assert.rejects(
    license.verifyEntitlementByEmail('hv01@example.com'),
    (e) => e.code === 'unreachable'
  );

  // verify theo username: chưa map email -> mapped=false, không gọi hub
  db.prepare(
    "INSERT INTO users (username, display_name, password_hash, role, email) VALUES ('hv99', 'HV 99', 'x', 'student', '')"
  ).run();
  const unmapped = await license.verifyEntitlementByUsername('hv99');
  assert.equal(unmapped.mapped, false);
  assert.equal(unmapped.reason, 'unmapped');
  const unknown = await license.verifyEntitlementByUsername('khong-co');
  assert.equal(unknown.mapped, false);
  assert.equal(unknown.reason, 'unknown_user');
});

// ---------------------------------------------------------------------------
// Integration: LICENSE_ENFORCE=false — chạy như cũ, không gọi hub
// ---------------------------------------------------------------------------
test('integration: enforce=false thi login nhu cu, khong can hub', async (t) => {
  const hub = await startHub();
  t.after(() => hub.close());
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'false',
  });
  t.after(() => app.stop());
  await hub.close(); // hub sập hẳn mà login vẫn chạy
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);
  const c = await createStudent(teacher, 'hv01');
  assert.equal(c.status, 201, JSON.stringify(c.j));
  const student = makeClient(app.base);
  const login = await student.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(login.status, 200, JSON.stringify(login.j));
  assert.equal(login.j.licenseWarning, undefined);
  const me = await student.req('GET', '/api/auth/me');
  assert.equal(me.status, 200);
});

// ---------------------------------------------------------------------------
// Integration: enforce=true — login hợp lệ, hết hạn, chưa map, hub sập
// ---------------------------------------------------------------------------
test('integration: enforce=true — login hop le + chua map email', async (t) => {
  const hub = await startHub();
  t.after(() => hub.close());
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);

  // giáo viên chưa map email -> vẫn đăng nhập, kèm cảnh báo
  const tLogin = await teacher.req('POST', '/api/auth/login', {
    username: 'giaovien',
    password: 'gvpass123',
  });
  assert.equal(tLogin.status, 200, JSON.stringify(tLogin.j));
  assert.equal(tLogin.j.licenseWarning, 'license_unmapped');

  // tạo học viên có email -> login hợp lệ
  const c1 = await createStudent(teacher, 'hv01', 'hv01@example.com');
  assert.equal(c1.status, 201, JSON.stringify(c1.j));
  assert.equal(c1.j.student.email, 'hv01@example.com');
  assert.equal(c1.j.licenseWarning, undefined);
  const s1 = makeClient(app.base);
  const l1 = await s1.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(l1.status, 200, JSON.stringify(l1.j));

  // admin xem được trạng thái license đã check
  const list = await teacher.req('GET', '/api/admin/students');
  assert.equal(list.status, 200);
  const row = list.j.students.find((s) => s.username === 'hv01');
  assert.equal(row.email, 'hv01@example.com');
  assert.equal(row.licenseStatus, 'valid');
  assert.ok(row.licenseExpiresAt);

  // tạo học viên không có email -> cảnh báo email_missing, vẫn login được
  const c2 = await createStudent(teacher, 'hv02');
  assert.equal(c2.status, 201, JSON.stringify(c2.j));
  assert.equal(c2.j.licenseWarning, 'email_missing');
  const s2 = makeClient(app.base);
  const l2 = await s2.req('POST', '/api/auth/login', {
    username: 'hv02',
    password: 'hvpass123',
  });
  assert.equal(l2.status, 200, JSON.stringify(l2.j));
  assert.equal(l2.j.licenseWarning, 'license_unmapped');

  // email sai định dạng / trùng email
  const bad = await createStudent(teacher, 'hv03', 'khong-phai-email');
  assert.equal(bad.status, 400);
  assert.equal(bad.j.error, 'bad_email');
  const dup = await createStudent(teacher, 'hv04', 'hv01@example.com');
  assert.equal(dup.status, 400);
  assert.equal(dup.j.error, 'email_taken');
});

test('integration: enforce=true — het han / bi khoa / khong co quyen thi chan', async (t) => {
  const hub = await startHub();
  t.after(() => hub.close());
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);

  hub.state.perEmail = {
    'het-han@example.com': 'expired',
    'bi-khoa@example.com': 'revoked',
    'khong-co@example.com': 'no_entitlement',
    'gioi-han@example.com': 'device_limit',
  };
  const cases = [
    ['hv-exp', 'het-han@example.com', 'license_expired'],
    ['hv-rev', 'bi-khoa@example.com', 'license_revoked'],
    ['hv-no', 'khong-co@example.com', 'license_no_entitlement'],
    ['hv-dev', 'gioi-han@example.com', 'license_device_limit'],
  ];
  for (const [username, email, err] of cases) {
    const c = await createStudent(teacher, username, email);
    assert.equal(c.status, 201, JSON.stringify(c.j));
    const s = makeClient(app.base);
    const l = await s.req('POST', '/api/auth/login', {
      username,
      password: 'hvpass123',
    });
    assert.equal(l.status, 403, `${username}: ${JSON.stringify(l.j)}`);
    assert.equal(l.j.error, err);
  }
  // trạng thái license đã lưu: hết hạn ghi 'expired'
  const list = await teacher.req('GET', '/api/admin/students');
  const row = list.j.students.find((s) => s.username === 'hv-exp');
  assert.equal(row.licenseStatus, 'expired');
});

test('integration: enforce=true — hub sap thi login moi fail-closed (503)', async (t) => {
  const hub = await startHub();
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);
  const c = await createStudent(teacher, 'hv01', 'hv01@example.com');
  assert.equal(c.status, 201);
  await hub.close(); // hub sập trước khi học viên đăng nhập
  const s = makeClient(app.base);
  const l = await s.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(l.status, 503, JSON.stringify(l.j));
  assert.equal(l.j.error, 'license_unavailable');
});

// ---------------------------------------------------------------------------
// Integration: recheck phiên (RECHECK_HOURS=0 để recheck mỗi request)
// ---------------------------------------------------------------------------
test('integration: recheck — het han thi 401 license_expired, session bi huy', async (t) => {
  const hub = await startHub();
  t.after(() => hub.close());
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
    LICENSE_RECHECK_HOURS: '0',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);
  await createStudent(teacher, 'hv01', 'hv01@example.com');
  const s = makeClient(app.base);
  const l = await s.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(l.status, 200);
  const me1 = await s.req('GET', '/api/auth/me');
  assert.equal(me1.status, 200, 'recheck hop le van dung duoc');

  hub.state.mode = 'expired';
  const me2 = await s.req('GET', '/api/auth/me');
  assert.equal(me2.status, 401, JSON.stringify(me2.j));
  assert.equal(me2.j.error, 'license_expired');
  const me3 = await s.req('GET', '/api/auth/me');
  assert.equal(me3.status, 401);
  assert.equal(me3.j.error, 'unauthorized', 'session da bi huy sau khi het han');
});

test('integration: recheck — hub sap trong grace 72h thi van dung duoc', async (t) => {
  const hub = await startHub();
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
    LICENSE_RECHECK_HOURS: '0',
    LICENSE_GRACE_HOURS: '72',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);
  await createStudent(teacher, 'hv01', 'hv01@example.com');
  const s = makeClient(app.base);
  const l = await s.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(l.status, 200);
  await hub.close(); // hub sập khi session đang dùng
  const me = await s.req('GET', '/api/auth/me');
  assert.equal(me.status, 200, `trong grace van dung duoc: ${JSON.stringify(me.j)}`);
});

test('integration: recheck — hub sap va het grace thi 401 license_unavailable', async (t) => {
  const hub = await startHub();
  const app = await startApp({
    LICENSE_HUB_URL: hub.url,
    LICENSE_CLIENT_SECRET: 'test-secret',
    LICENSE_ENFORCE: 'true',
    LICENSE_RECHECK_HOURS: '0',
    LICENSE_GRACE_HOURS: '0',
  });
  t.after(() => app.stop());
  const teacher = makeClient(app.base);
  await setupTeacher(teacher);
  await createStudent(teacher, 'hv01', 'hv01@example.com');
  const s = makeClient(app.base);
  const l = await s.req('POST', '/api/auth/login', {
    username: 'hv01',
    password: 'hvpass123',
  });
  assert.equal(l.status, 200);
  await hub.close();
  const me = await s.req('GET', '/api/auth/me');
  assert.equal(me.status, 401, JSON.stringify(me.j));
  assert.equal(me.j.error, 'license_unavailable');
});
