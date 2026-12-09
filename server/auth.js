// Autentikasi: password di-hash dengan scrypt, sesi lewat cookie bertanda tangan HMAC.
import crypto from 'node:crypto';
import { q, getSecret } from './db.js';

const SECRET = process.env.SESSION_SECRET || getSecret();
const MAX_AGE = 7 * 24 * 3600; // 7 hari

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const h = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  const want = Buffer.from(hashHex, 'hex');
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}

const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
export function makeToken(userId) {
  const body = Buffer.from(JSON.stringify({ u: userId, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
  return `${body}.${sign(body)}`;
}
export function readToken(token) {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const want = sign(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p.u;
  } catch { return null; }
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function sessionCookie(token, secure) {
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
}
export const clearCookie = (secure) => `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`;

export function userFromRequest(req) {
  const id = readToken(parseCookies(req.headers.cookie).sid);
  if (!id) return null;
  return q.get('SELECT id, email, name FROM users WHERE id=?', id) || null;
}

/* batasi percobaan login: 10x per 10 menit per IP */
const tries = new Map();
export function loginAllowed(ip) {
  const now = Date.now();
  const t = tries.get(ip);
  if (!t || t.reset < now) return true;
  return t.count < 10;
}
export function loginFailed(ip) {
  const now = Date.now();
  const t = tries.get(ip);
  if (!t || t.reset < now) tries.set(ip, { count: 1, reset: now + 600000 });
  else t.count++;
}
export function loginOk(ip) { tries.delete(ip); }

export function upsertUser(email, password, name = '') {
  const hash = hashPassword(password);
  const ex = q.get('SELECT id FROM users WHERE email=?', email);
  if (ex) { q.run('UPDATE users SET pass=?, name=COALESCE(NULLIF(?,\'\'),name) WHERE id=?', hash, name, ex.id); return ex.id; }
  return q.run('INSERT INTO users(email,name,pass) VALUES(?,?,?)', email, name || email.split('@')[0], hash).id;
}

/** Buat admin pertama kali kalau belum ada pengguna. */
export function ensureAdmin() {
  if (q.get('SELECT 1 AS x FROM users LIMIT 1')) return null;
  const email = (process.env.ADMIN_EMAIL || 'admin@hrsm.local').toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  upsertUser(email, password, 'Admin');
  return { email, password, generated };
}
