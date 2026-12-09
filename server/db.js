// Database layer: SQLite bawaan Node (node:sqlite), tanpa library luar.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DB_FILE = process.env.DB_PATH || path.join(root, 'data', 'hrsm.db');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

export const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pass TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  dept TEXT NOT NULL,
  office TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT,
  salary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS leaves (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('vac','sick','per','par')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS leaves_range ON leaves(start_date, end_date);
CREATE TABLE IF NOT EXISTS holidays (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  dept TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'inbound' CHECK (source IN ('inbound','sourced','referral')),
  stage TEXT NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied','screening','interview','offer','hired')),
  reached INTEGER NOT NULL DEFAULT 0,
  rating REAL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  hired_at TEXT
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  due_date TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  detail TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('scheduled','approve','draft'))
);
CREATE TABLE IF NOT EXISTS checklist (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  pos INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pay_runs (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL UNIQUE,
  gross INTEGER NOT NULL,
  net INTEGER NOT NULL DEFAULT 0,
  employees INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`);

export const q = {
  all: (sql, ...p) => db.prepare(sql).all(...p),
  get: (sql, ...p) => db.prepare(sql).get(...p),
  run: (sql, ...p) => {
    const r = db.prepare(sql).run(...p);
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  },
};

let txDepth = 0;
export function tx(fn) {
  if (txDepth > 0) return fn(); // sudah di dalam transaksi
  db.exec('BEGIN');
  txDepth++;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  finally { txDepth--; }
}

/* ---------- settings ---------- */
export const DEFAULTS = {
  company_name: 'My Company',
  payday: 25,               // tanggal gajian tiap bulan (1-28)
  allow_vac: 12,            // jatah cuti tahunan (hari kerja)
  allow_sick: 10,
  allow_per: 3,
  tax_pct: 5,               // potongan karyawan, % dari gaji kotor
  social_pct: 1,
  pension_pct: 3,
  benefits_pct: 2,
  employer_benefits_pct: 10, // beban perusahaan di luar gaji, % dari gaji kotor
  employer_tax_pct: 8,
  tth_target_days: 30,
  operating_balance: 0,
};
const TEXT_KEYS = new Set(['company_name']);

export function getSettings() {
  const out = { ...DEFAULTS };
  for (const r of q.all('SELECT key, value FROM settings')) {
    if (!(r.key in DEFAULTS)) continue;
    out[r.key] = TEXT_KEYS.has(r.key) ? r.value : Number(r.value);
  }
  return out;
}
export function saveSettings(patch) {
  tx(() => {
    for (const [k, v] of Object.entries(patch)) {
      q.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
    }
  });
}
export function getSecret() {
  const r = q.get("SELECT value FROM settings WHERE key='session_secret'");
  if (r) return r.value;
  const s = globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID();
  q.run("INSERT INTO settings(key,value) VALUES('session_secret',?)", s);
  return s;
}

if (!q.get('SELECT 1 AS x FROM checklist LIMIT 1')) {
  ['Timesheets locked', 'Bonuses & commissions', 'New hires added', 'Manager approvals']
    .forEach((l, i) => q.run('INSERT INTO checklist(label,done,pos) VALUES(?,0,?)', l, i));
}
