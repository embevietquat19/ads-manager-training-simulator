'use strict';
/**
 * license.js — Kiểm tra quyền (entitlement) với License Hub (server-to-server).
 *
 * Thuộc kế hoạch tích hợp License Hub (hub: https://license.digimar.site):
 * FBADS đăng nhập bằng username, nên map username -> email trong DB local
 * rồi gọi hub verify bằng email + product `fbads`.
 *
 * - Chỉ gọi từ server (không bao giờ gọi từ browser, không lộ secret).
 * - Timeout 3 giây, retry tối đa 1 lần (chỉ khi lỗi mạng / timeout / 5xx).
 * - Không lưu secret hay email đầy đủ vào log thường (chỉ log lý do + username).
 * - Khi LICENSE_ENFORCE=false (mặc định): không chặn đăng nhập — chạy như cũ.
 *
 * Hub endpoint (xem ke-hoach-tich-hop-license-hub.md mục 5.2):
 *   POST {LICENSE_HUB_URL}/api/entitlements/verify
 *   Header: Authorization: Bearer <LICENSE_CLIENT_SECRET>
 *   Body:   { email, product, deviceId? }
 *   Trả về: { ok, valid, reason?, role?, expiresAt?, expiresAtISO?, ... }
 *   reason khi valid=false: invalid | revoked | expired | device_limit |
 *   no_entitlement.
 */
const { db } = require('./db');

const HUB_URL = (process.env.LICENSE_HUB_URL || 'https://license.digimar.site').replace(
  /\/+$/,
  ''
);
const PRODUCT = process.env.LICENSE_PRODUCT || 'fbads';
const CLIENT_ID = process.env.LICENSE_CLIENT_ID || 'fbads';
const CLIENT_SECRET = process.env.LICENSE_CLIENT_SECRET || '';
const TIMEOUT_MS = Number(process.env.LICENSE_VERIFY_TIMEOUT_MS || 3000) || 3000;
const RECHECK_HOURS = Number(process.env.LICENSE_RECHECK_HOURS || 24);
const GRACE_HOURS = Number(process.env.LICENSE_GRACE_HOURS || 72);

/** true khi bật chặn đăng nhập theo license (mặc định tắt — chạy như cũ). */
function licenseEnforced() {
  return process.env.LICENSE_ENFORCE === 'true';
}
/** true khi bắt buộc mọi tài khoản phải có email đã map (sau migration). */
function licenseRequireEmail() {
  return process.env.LICENSE_REQUIRE_EMAIL === 'true';
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}
function validEmail(email) {
  const e = normalizeEmail(email);
  return e.length > 0 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

class LicenseHubError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'LicenseHubError';
    this.code = code; // unreachable | bad_response | hub_unauthorized | not_configured
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Gọi hub 1 lần (có timeout); ném LicenseHubError khi hub không trả lời được. */
async function callHubOnce(email, deviceId) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const body = { email, product: PRODUCT };
    if (deviceId) body.deviceId = deviceId;
    const res = await fetch(`${HUB_URL}/api/entitlements/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${CLIENT_SECRET}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      throw new LicenseHubError('bad_response', 'Hub tra ve JSON khong hop le');
    }
    if (res.status === 401 || res.status === 403) {
      throw new LicenseHubError(
        'hub_unauthorized',
        'Hub tu choi client secret (kiem tra LICENSE_CLIENT_ID/SECRET)'
      );
    }
    if (res.status === 429) {
      throw new LicenseHubError('unreachable', 'Hub gioi han toc do (429)');
    }
    if (res.status >= 500) {
      throw new LicenseHubError('unreachable', `Hub loi ${res.status}`);
    }
    if (!res.ok || !data || typeof data !== 'object') {
      throw new LicenseHubError('bad_response', `Hub tra ve HTTP ${res.status}`);
    }
    return data;
  } catch (e) {
    if (e instanceof LicenseHubError) throw e;
    if (e && e.name === 'AbortError') {
      throw new LicenseHubError('unreachable', `Hub timeout sau ${TIMEOUT_MS}ms`);
    }
    throw new LicenseHubError('unreachable', `Khong ket noi duoc hub: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeResult(data) {
  const valid = data.valid === true;
  return {
    valid,
    reason: valid ? 'ok' : data.reason || 'no_entitlement',
    role: typeof data.role === 'string' ? data.role : '',
    cohortId: typeof data.cohortId === 'string' ? data.cohortId : '',
    cohortName: typeof data.cohortName === 'string' ? data.cohortName : '',
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : null,
    expiresAtISO: typeof data.expiresAtISO === 'string' ? data.expiresAtISO : '',
    fbadsUsername:
      typeof data.fbadsUsername === 'string' ? data.fbadsUsername : '',
    daysRemaining: typeof data.daysRemaining === 'number' ? data.daysRemaining : null,
  };
}

/**
 * Verify entitlement theo email. Trả về kết quả đã chuẩn hoá.
 * Ném LicenseHubError khi hub không reachable / trả lời sai (để caller quyết
 * định fail-closed hay grace theo ngữ cảnh login mới hay session đang dùng).
 */
async function verifyEntitlementByEmail(email, deviceId) {
  const em = normalizeEmail(email);
  if (!validEmail(em)) return { valid: false, reason: 'invalid_email' };
  if (!CLIENT_SECRET) {
    throw new LicenseHubError(
      'not_configured',
      'Chua cau hinh LICENSE_CLIENT_SECRET'
    );
  }
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await callHubOnce(em, deviceId);
      return normalizeResult(data);
    } catch (e) {
      lastErr = e;
      // Chi retry khi loi tam thoi (mang/timeout/5xx/429); 401/403/bad JSON thi dung ngay.
      if (e instanceof LicenseHubError && e.code === 'unreachable' && attempt === 0) {
        await sleep(200);
        continue;
      }
      throw e;
    }
  }
  throw lastErr;
}

/**
 * Verify theo username FBADS: tra map username -> email trong DB local trước,
 * rồi gọi hub bằng email. Trả về { mapped: false, reason: 'unmapped' } khi
 * tài khoản chưa có email (giai đoạn migration).
 */
async function verifyEntitlementByUsername(username, deviceId) {
  const row = db
    .prepare('SELECT id, username, email FROM users WHERE username = ?')
    .get(String(username || '').trim());
  if (!row) return { mapped: false, reason: 'unknown_user' };
  const email = normalizeEmail(row.email);
  if (!email) return { mapped: false, reason: 'unmapped' };
  const result = await verifyEntitlementByEmail(email, deviceId);
  return { mapped: true, userId: row.id, username: row.username, email, ...result };
}

// --- Lưu kết quả check vào DB local (để recheck/grace dùng lại) ---

function toSqliteDatetime(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}
function parseSqliteDatetime(s) {
  if (!s) return null;
  const t = Date.parse(String(s).replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? t : null;
}
function expiresAtToSqlite(result) {
  if (result.expiresAtISO) return result.expiresAtISO.slice(0, 19).replace('T', ' ');
  if (result.expiresAt) return toSqliteDatetime(result.expiresAt);
  return '';
}

function recordLicenseCheck(userId, result) {
  const nowStr = toSqliteDatetime(Date.now());
  const status = result.valid ? 'valid' : result.reason || 'no_entitlement';
  db.prepare(
    `UPDATE users
        SET license_checked_at = ?, license_expires_at = ?, license_status = ?
      WHERE id = ?`
  ).run(nowStr, expiresAtToSqlite(result), status, userId);
}

/** true khi đã quá LICENSE_RECHECK_HOURS kể từ lần check license cuối. */
function isRecheckDue(user) {
  const last = parseSqliteDatetime(user.license_checked_at);
  if (last === null) return true;
  return Date.now() - last > RECHECK_HOURS * 60 * 60 * 1000;
}

/** Số ms grace còn lại (tính từ lần check thành công cuối). Hết grace -> 0. */
function graceRemainingMs(user) {
  const last = parseSqliteDatetime(user.license_checked_at);
  if (last === null || user.license_status !== 'valid') return 0;
  const remain = last + GRACE_HOURS * 60 * 60 * 1000 - Date.now();
  return remain > 0 ? remain : 0;
}

/** true khi hạn license đã lưu trong DB đã qua (không cần gọi hub cũng biết). */
function isKnownExpired(user) {
  const exp = parseSqliteDatetime(user.license_expires_at);
  return exp !== null && exp <= Date.now();
}

/**
 * Cổng kiểm tra cho ĐĂNG NHẬP MỚI (sau khi đã kiểm tra mật khẩu local).
 * Trả về { allowed, reason?, warning?, result?, cached? }.
 * - Hub unreachable ở login mới -> fail-closed (license_unavailable, HTTP 503),
 *   trừ khi lần check hợp lệ gần nhất còn trong chu kỳ recheck (cache tươi).
 */
async function checkLicenseForLogin(user) {
  if (!licenseEnforced()) return { allowed: true };
  const email = normalizeEmail(user.email);
  if (!email) {
    // eslint-disable-next-line no-console
    console.warn(`[license] license_unmapped username=${user.username}`);
    if (licenseRequireEmail()) {
      return { allowed: false, reason: 'license_unmapped' };
    }
    return { allowed: true, warning: 'license_unmapped' };
  }
  // Cache tươi: lần check hợp lệ gần nhất còn trong chu kỳ recheck.
  if (
    user.license_status === 'valid' &&
    !isRecheckDue(user) &&
    !isKnownExpired(user)
  ) {
    return { allowed: true, cached: true };
  }
  let result;
  try {
    result = await verifyEntitlementByEmail(email);
  } catch (e) {
    // Login mới, hub không reachable -> fail-closed (ke-hoach muc 7.4).
    // eslint-disable-next-line no-console
    console.warn(`[license] hub unreachable at login username=${user.username}: ${e.message}`);
    return { allowed: false, reason: 'license_unavailable' };
  }
  recordLicenseCheck(user.id, result);
  if (result.valid) return { allowed: true, result };
  return { allowed: false, reason: `license_${result.reason}`, result };
}

/**
 * Cổng kiểm tra cho PHIÊN ĐANG DÙNG (recheck mỗi LICENSE_RECHECK_HOURS).
 * Trả về { allowed, error?, warning? }.
 * - Hết hạn/bị khóa/không có quyền -> chặn, hủy session (401 license_*).
 * - Hub lỗi mạng nhưng còn trong grace 72h kể từ lần check thành công cuối
 *   -> cho tiếp tục, ghi log.
 */
async function recheckLicenseForSession(user) {
  if (!licenseEnforced()) return { allowed: true };
  const email = normalizeEmail(user.email);
  if (!email) {
    // eslint-disable-next-line no-console
    console.warn(`[license] license_unmapped (session) username=${user.username}`);
    return { allowed: true, warning: 'license_unmapped' };
  }
  if (isKnownExpired(user)) {
    return { allowed: false, error: 'license_expired' };
  }
  if (!isRecheckDue(user)) return { allowed: true };
  let result;
  try {
    result = await verifyEntitlementByEmail(email);
  } catch (e) {
    if (graceRemainingMs(user) > 0) {
      // eslint-disable-next-line no-console
      console.warn(
        `[license] hub unreachable, session continues in grace username=${user.username}`
      );
      return { allowed: true, warning: 'license_grace' };
    }
    // eslint-disable-next-line no-console
    console.warn(`[license] hub unreachable, grace het username=${user.username}: ${e.message}`);
    return { allowed: false, error: 'license_unavailable' };
  }
  recordLicenseCheck(user.id, result);
  if (result.valid) return { allowed: true, result };
  if (result.reason === 'expired' || result.reason === 'revoked') {
    return { allowed: false, error: 'license_expired', result };
  }
  return { allowed: false, error: `license_${result.reason}`, result };
}

module.exports = {
  HUB_URL,
  PRODUCT,
  CLIENT_ID,
  TIMEOUT_MS,
  RECHECK_HOURS,
  GRACE_HOURS,
  licenseEnforced,
  licenseRequireEmail,
  normalizeEmail,
  validEmail,
  LicenseHubError,
  verifyEntitlementByEmail,
  verifyEntitlementByUsername,
  recordLicenseCheck,
  isRecheckDue,
  graceRemainingMs,
  isKnownExpired,
  checkLicenseForLogin,
  recheckLicenseForSession,
  toSqliteDatetime,
  parseSqliteDatetime,
};
