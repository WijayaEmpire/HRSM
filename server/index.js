// Server HTTP tanpa dependensi: melayani frontend dan REST API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q, tx, getSettings, saveSettings, DEFAULTS, DB_FILE } from './db.js';
import * as auth from './auth.js';
import * as S from './stats.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(root, 'public');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);

/* ---------- validasi input ---------- */
const str = (v, name, { max = 200, req = true } = {}) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (req && !s) throw bad(`${name} wajib diisi`);
  if (s.length > max) throw bad(`${name} terlalu panjang (maks ${max})`);
  return s;
};
const date = (v, name, req = true) => {
  if (!v && !req) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw bad(`${name} harus berformat YYYY-MM-DD`);
  return v;
};
const int = (v, name, { min = 0, max = 1e13 } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) throw bad(`${name} harus bilangan bulat ${min}–${max}`);
  return n;
};
const oneOf = (v, list, name) => { if (!list.includes(v)) throw bad(`${name} tidak valid`); return v; };
const exists = (table, id, what) => { if (!q.get(`SELECT 1 AS x FROM ${table} WHERE id=?`, id)) throw new HttpError(404, `${what} tidak ditemukan`); };
const nowIso = () => new Date().toISOString();

/* ---------- rute ---------- */
const routes = [];
const route = (method, pattern, handler, { open = false } = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, handler, open });
};

/* sesi */
route('POST', '/api/login', ({ body, req, res, ip }) => {
  if (!auth.loginAllowed(ip)) throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi dalam 10 menit.');
  const email = String(body.email || '').trim().toLowerCase();
  const u = q.get('SELECT * FROM users WHERE email=?', email);
  if (!u || !auth.verifyPassword(String(body.password || ''), u.pass)) {
    auth.loginFailed(ip);
    throw new HttpError(401, 'Email atau password salah');
  }
  auth.loginOk(ip);
  res.setHeader('Set-Cookie', auth.sessionCookie(auth.makeToken(u.id), isSecure(req)));
  return { ok: true };
}, { open: true });
route('POST', '/api/logout', ({ req, res }) => {
  res.setHeader('Set-Cookie', auth.clearCookie(isSecure(req)));
  return { ok: true };
}, { open: true });
route('GET', '/api/meta', ({ user }) => S.metaData(user));
route('POST', '/api/password', ({ body, user }) => {
  const cur = q.get('SELECT * FROM users WHERE id=?', user.id);
  if (!auth.verifyPassword(String(body.current || ''), cur.pass)) throw bad('Password saat ini salah');
  const next = String(body.next || '');
  if (next.length < 8) throw bad('Password baru minimal 8 karakter');
  q.run('UPDATE users SET pass=? WHERE id=?', auth.hashPassword(next), user.id);
  return { ok: true };
});

/* pengaturan */
route('PUT', '/api/settings', ({ body }) => {
  const patch = {};
  for (const [k, v] of Object.entries(body)) {
    if (!(k in DEFAULTS)) continue;
    if (k === 'company_name') patch[k] = str(v, 'Nama perusahaan', { max: 80 });
    else if (k === 'payday') patch[k] = int(v, 'Tanggal gajian', { min: 1, max: 28 });
    else if (k === 'operating_balance') patch[k] = int(v, 'Saldo operasional', { min: 0 });
    else if (k.endsWith('_pct')) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100) throw bad(`${k} harus 0–100`);
      patch[k] = n;
    } else patch[k] = int(v, k, { min: 0, max: 365 });
  }
  saveSettings(patch);
  return getSettings();
});

/* karyawan */
const empFields = (b) => ({
  name: str(b.name, 'Nama', { max: 80 }),
  title: str(b.title, 'Jabatan', { max: 80 }),
  dept: str(b.dept, 'Departemen', { max: 60 }),
  office: str(b.office, 'Kantor', { max: 60, req: false }),
  email: str(b.email, 'Email', { max: 120, req: false }),
  start_date: date(b.start_date, 'Tanggal mulai'),
  salary: int(b.salary ?? 0, 'Gaji', { min: 0 }),
});
route('GET', '/api/people', () => S.peopleData());
route('POST', '/api/employees', ({ body }) => {
  const f = empFields(body);
  return q.run('INSERT INTO employees(name,title,dept,office,email,start_date,salary) VALUES(?,?,?,?,?,?,?)',
    f.name, f.title, f.dept, f.office, f.email, f.start_date, f.salary);
});
route('PATCH', '/api/employees/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('employees', id, 'Karyawan');
  if (body.offboard) {
    const d = date(body.end_date || S.today(), 'Tanggal keluar');
    q.run('UPDATE employees SET end_date=? WHERE id=?', d, id);
  } else if (body.reactivate) {
    q.run('UPDATE employees SET end_date=NULL WHERE id=?', id);
  } else {
    const f = empFields(body);
    q.run('UPDATE employees SET name=?,title=?,dept=?,office=?,email=?,start_date=?,salary=? WHERE id=?',
      f.name, f.title, f.dept, f.office, f.email, f.start_date, f.salary, id);
  }
  return { ok: true };
});
route('DELETE', '/api/employees/:id', ({ params }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('employees', id, 'Karyawan');
  q.run('DELETE FROM employees WHERE id=?', id);
  return { ok: true };
});

/* cuti */
route('GET', '/api/leaves', ({ url }) => {
  const ym = url.searchParams.get('month') || S.today().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw bad('month harus YYYY-MM');
  return S.leavesData(ym);
});
route('GET', '/api/leaves/balance', ({ url }) => {
  const id = int(url.searchParams.get('employee_id'), 'employee_id', { min: 1 });
  exists('employees', id, 'Karyawan');
  return S.balanceFor(id);
});
route('POST', '/api/leaves', ({ body }) => {
  const employee_id = int(body.employee_id, 'Karyawan', { min: 1 });
  exists('employees', employee_id, 'Karyawan');
  const type = oneOf(body.type, ['vac', 'sick', 'per', 'par'], 'Jenis cuti');
  const start = date(body.start_date, 'Tanggal mulai'), end = date(body.end_date, 'Tanggal selesai');
  if (end < start) throw bad('Tanggal selesai harus setelah tanggal mulai');
  const status = oneOf(body.status || 'pending', ['pending', 'approved'], 'Status');
  const note = str(body.note, 'Catatan', { max: 200, req: false });
  return q.run('INSERT INTO leaves(employee_id,type,start_date,end_date,status,note,created_at) VALUES(?,?,?,?,?,?,?)',
    employee_id, type, start, end, status, note, nowIso());
});
route('PATCH', '/api/leaves/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('leaves', id, 'Pengajuan');
  q.run('UPDATE leaves SET status=? WHERE id=?', oneOf(body.status, ['approved', 'rejected', 'pending'], 'Status'), id);
  return { ok: true };
});
route('DELETE', '/api/leaves/:id', ({ params }) => {
  q.run('DELETE FROM leaves WHERE id=?', int(params.id, 'id', { min: 1 }));
  return { ok: true };
});
route('POST', '/api/holidays', ({ body }) => q.run('INSERT INTO holidays(date,name) VALUES(?,?)',
  date(body.date, 'Tanggal'), str(body.name, 'Nama hari libur', { max: 80 })));
route('DELETE', '/api/holidays/:id', ({ params }) => {
  q.run('DELETE FROM holidays WHERE id=?', int(params.id, 'id', { min: 1 }));
  return { ok: true };
});

/* hiring */
route('GET', '/api/hiring', ({ url }) => {
  const r = Number(url.searchParams.get('range') || 90);
  return S.hiringData(r === 30 ? 30 : 90);
});
route('POST', '/api/roles', ({ body }) => q.run('INSERT INTO roles(title,dept,created_at) VALUES(?,?,?)',
  str(body.title, 'Posisi', { max: 80 }), str(body.dept, 'Departemen', { max: 60, req: false }), nowIso()));
route('PATCH', '/api/roles/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('roles', id, 'Posisi');
  q.run('UPDATE roles SET status=? WHERE id=?', oneOf(body.status, ['open', 'closed'], 'Status'), id);
  return { ok: true };
});
route('POST', '/api/candidates', ({ body }) => {
  const stage = oneOf(body.stage || 'applied', S.STAGES, 'Tahap');
  let role_id = null;
  if (body.role_id) { role_id = int(body.role_id, 'Posisi', { min: 1 }); exists('roles', role_id, 'Posisi'); }
  const rating = body.rating === '' || body.rating == null ? null : Number(body.rating);
  if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) throw bad('Rating harus 0–5');
  const now = nowIso();
  return q.run('INSERT INTO candidates(name,role_id,source,stage,reached,rating,note,created_at,hired_at) VALUES(?,?,?,?,?,?,?,?,?)',
    str(body.name, 'Nama', { max: 80 }), role_id, oneOf(body.source || 'inbound', ['inbound', 'sourced', 'referral'], 'Sumber'),
    stage, S.STAGES.indexOf(stage), rating, str(body.note, 'Catatan', { max: 120, req: false }), now, stage === 'hired' ? now : null);
});
route('PATCH', '/api/candidates/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  const c = q.get('SELECT * FROM candidates WHERE id=?', id);
  if (!c) throw new HttpError(404, 'Kandidat tidak ditemukan');
  tx(() => {
    if (body.stage !== undefined) {
      const stage = oneOf(body.stage, S.STAGES, 'Tahap');
      const idx = S.STAGES.indexOf(stage);
      q.run('UPDATE candidates SET stage=?, reached=?, status=\'active\', hired_at=? WHERE id=?',
        stage, Math.max(c.reached, idx), stage === 'hired' ? (c.hired_at || nowIso()) : null, id);
    }
    if (body.status !== undefined) q.run('UPDATE candidates SET status=? WHERE id=?', oneOf(body.status, ['active', 'rejected'], 'Status'), id);
    if (body.note !== undefined) q.run('UPDATE candidates SET note=? WHERE id=?', str(body.note, 'Catatan', { max: 120, req: false }), id);
  });
  return { ok: true };
});
route('DELETE', '/api/candidates/:id', ({ params }) => {
  q.run('DELETE FROM candidates WHERE id=?', int(params.id, 'id', { min: 1 }));
  return { ok: true };
});

/* payroll */
route('GET', '/api/payroll', () => S.payrollData());
route('POST', '/api/payroll/run', () => S.runPayroll());
route('PATCH', '/api/checklist/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('checklist', id, 'Item');
  q.run('UPDATE checklist SET done=? WHERE id=?', body.done ? 1 : 0, id);
  return { ok: true };
});
route('POST', '/api/payments', ({ body }) => q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)',
  date(body.due_date, 'Tanggal jatuh tempo'), str(body.title, 'Judul', { max: 80 }),
  oneOf(body.kind || 'other', ['payroll', 'tax', 'insurance', 'contractor', 'commission', 'stipend', 'other'], 'Jenis'),
  str(body.detail, 'Detail', { max: 120, req: false }), int(body.amount, 'Jumlah', { min: 0 }),
  oneOf(body.status || 'draft', ['draft', 'approve', 'scheduled'], 'Status')));
route('PATCH', '/api/payments/:id', ({ params, body }) => {
  const id = int(params.id, 'id', { min: 1 });
  exists('payments', id, 'Pembayaran');
  q.run('UPDATE payments SET status=? WHERE id=?', oneOf(body.status, ['draft', 'approve', 'scheduled'], 'Status'), id);
  return { ok: true };
});
route('DELETE', '/api/payments/:id', ({ params }) => {
  q.run('DELETE FROM payments WHERE id=?', int(params.id, 'id', { min: 1 }));
  return { ok: true };
});
route('POST', '/api/payments/approve-all', () => ({ changes: q.run("UPDATE payments SET status='scheduled' WHERE status='approve'").changes }));

/* ---------- server ---------- */
const isSecure = (req) => process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Permintaan terlalu besar')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const b = JSON.parse(Buffer.concat(chunks).toString()); resolve(b && typeof b === 'object' ? b : {}); }
      catch { reject(bad('JSON tidak valid')); }
    });
    req.on('error', reject);
  });
}
const send = (res, status, data, headers = {}) => {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': typeof data === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...headers });
  res.end(body);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      if (url.pathname === '/healthz') return send(res, 200, { ok: true });
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return send(res, 200, fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'));
      }
      if (url.pathname === '/favicon.ico') { res.writeHead(204, SEC); return res.end(); }
      throw new HttpError(404, 'Not found');
    }

    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) throw new HttpError(routes.some((x) => x.re.test(url.pathname)) ? 405 : 404, 'Endpoint tidak ditemukan');

    if (req.method !== 'GET') { // proteksi CSRF: cek Origin dan wajib JSON
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Origin tidak diizinkan');
      const ct = req.headers['content-type'] || '';
      if (req.headers['content-length'] && Number(req.headers['content-length']) > 0 && !ct.includes('application/json')) throw new HttpError(415, 'Gunakan application/json');
    }
    const user = auth.userFromRequest(req);
    if (!user && !r.open) throw new HttpError(401, 'Silakan login');

    const m = url.pathname.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const body = req.method === 'GET' ? {} : await readBody(req);
    const out = await r.handler({ req, res, url, params, body, user, ip });
    send(res, req.method === 'POST' && out?.id ? 201 : 200, out ?? { ok: true });
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(res, status, { error: status === 500 ? 'Terjadi kesalahan pada server' : e.message });
  }
});

export function start(port = PORT) {
  const adm = auth.ensureAdmin();
  return new Promise((resolve) => server.listen(port, HOST, () => {
    console.log(`HRSM berjalan di http://localhost:${port}  (database: ${DB_FILE})`);
    if (adm) {
      console.log('\nAkun admin pertama dibuat:');
      console.log(`  email    : ${adm.email}`);
      console.log(`  password : ${adm.generated ? adm.password + '   (acak, catat sekarang, tidak ditampilkan lagi)' : '(dari ADMIN_PASSWORD)'}\n`);
    }
    resolve(server);
  }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();
