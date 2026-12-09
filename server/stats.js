// Perhitungan turunan: statistik tim, kalender cuti, funnel hiring, payroll.
import { q, getSettings } from './db.js';

export const TZ = process.env.APP_TZ || 'Asia/Jakarta';
export const UTC_OFFSET = process.env.APP_UTC_OFFSET || '+07:00';

/* ---------- tanggal (string ISO YYYY-MM-DD) ---------- */
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
const ms = (s) => Date.parse(s + 'T00:00:00Z');
const iso = (m) => new Date(m).toISOString().slice(0, 10);
export const addDays = (s, n) => iso(ms(s) + n * 864e5);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
export function addMonths(s, n) {
  const d = new Date(ms(s));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
export const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export const weekday = (s) => new Date(ms(s)).getUTCDay(); // 0=Min
export const monthEnd = (ym) => `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}`;
export const addMonthsYM = (ym, n) => addMonths(ym + '-01', n).slice(0, 7);

export function workdays(start, end, holidays = new Set()) {
  let n = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w !== 0 && w !== 6 && !holidays.has(d)) n++;
  }
  return n;
}
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/* ---------- karyawan ---------- */
export function empStatus(e, t = today()) {
  if (e.end_date && e.end_date <= t) return 'left';
  if (e.start_date > t) return 'upcoming';
  return 'active';
}
const activeAt = (e, d) => e.start_date <= d && (!e.end_date || e.end_date > d);

export function listEmployees() {
  const t = today();
  return q.all('SELECT * FROM employees ORDER BY name COLLATE NOCASE').map((e) => ({ ...e, status: empStatus(e, t) }));
}

export function holidaySet() {
  return new Set(q.all('SELECT date FROM holidays').map((h) => h.date));
}

export function peopleData() {
  const t = today();
  const emps = listEmployees();
  const act = emps.filter((e) => e.status === 'active');
  const hc = (d) => emps.filter((e) => activeAt(e, d)).length;
  const pts = [...Array(10)].map((_, i) => (i === 9 ? t : addMonths(t, -(9 - i))));
  const hiresIn = (d) => emps.filter((e) => e.start_date <= d && e.start_date > addDays(d, -30)).length;
  const tenure = (d) => {
    const a = emps.filter((e) => activeAt(e, d));
    return a.length ? a.reduce((s, e) => s + daysBetween(e.start_date, d) / 365.25, 0) / a.length : 0;
  };
  const attr = (d) => {
    const n = hc(d);
    if (!n) return 0;
    const l = emps.filter((e) => e.end_date && e.end_date <= d && e.end_date > addMonths(d, -12)).length;
    return +((l / n) * 100).toFixed(1);
  };
  const q0 = addMonths(t, -3);
  const headcount = act.length;
  const hcPrev = hc(q0);
  const tenNow = tenure(t), tenPrev = tenure(addMonths(t, -12));

  const byDept = {}, byOffice = {};
  act.forEach((e) => {
    byDept[e.dept] = (byDept[e.dept] || 0) + 1;
    if (e.office) byOffice[e.office] = (byOffice[e.office] || 0) + 1;
  });
  const toList = (o) => Object.entries(o).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // kejadian 7 hari ke depan
  const win = [...Array(7)].map((_, i) => addDays(t, i));
  const items = [];
  emps.forEach((e) => {
    if (win.includes(e.start_date)) items.push({ kind: 'start', date: e.start_date, name: e.name, sub: `Joins ${e.dept}` });
    if (e.status === 'active') {
      const d = win.find((x) => x.slice(5) === e.start_date.slice(5) && x.slice(0, 4) > e.start_date.slice(0, 4));
      if (d) {
        const y = +d.slice(0, 4) - +e.start_date.slice(0, 4);
        items.push({ kind: 'anniv', date: d, name: e.name, sub: `${y} year${y > 1 ? 's' : ''} at ${getSettings().company_name}` });
      }
    }
  });
  q.all(`SELECT l.*, e.name FROM leaves l JOIN employees e ON e.id=l.employee_id
         WHERE l.status='approved' AND l.start_date BETWEEN ? AND ?`, t, addDays(t, 6)).forEach((l) => {
    items.push({ kind: 'leave', date: l.start_date, name: l.name, sub: `Starts ${LEAVE_NAME[l.type].toLowerCase()} leave` });
  });
  items.sort((a, b) => a.date.localeCompare(b.date));

  const startingThisWeek = emps.filter((e) => e.start_date > t && e.start_date <= addDays(t, 7)).length;
  const outToday = q.get(`SELECT COUNT(DISTINCT employee_id) AS n FROM leaves WHERE status='approved' AND start_date<=? AND end_date>=?`, t, t).n;

  return {
    employees: emps,
    stats: {
      headcount, headcountDelta: headcount - hcPrev,
      headcountPct: hcPrev ? +(((headcount - hcPrev) / hcPrev) * 100).toFixed(1) : 0,
      newHires30: hiresIn(t), newHiresPrev30: hiresIn(addDays(t, -30)), startingThisWeek,
      tenure: +tenNow.toFixed(1), tenureDelta: +(tenNow - tenPrev).toFixed(1),
      tenurePct: tenPrev ? Math.round(((tenNow - tenPrev) / tenPrev) * 100) : 0,
      attrition: attr(t), attritionPrev: attr(addMonths(t, -12)),
      outToday, onboarding: emps.filter((e) => e.status !== 'left' && daysBetween(e.start_date, t) <= 30 && e.start_date <= t).length,
      series: {
        headcount: pts.map(hc), hires: pts.map(hiresIn),
        tenure: pts.map((d) => +tenure(d).toFixed(2)), attrition: pts.map(attr),
      },
    },
    depts: toList(byDept), offices: toList(byOffice),
    recent: [...act].sort((a, b) => b.start_date.localeCompare(a.start_date)).slice(0, 3),
    thisWeek: items.slice(0, 8),
  };
}

/* ---------- cuti ---------- */
export const LEAVE_NAME = { vac: 'Vacation', sick: 'Sick', per: 'Personal', par: 'Parental' };

export function leavesData(ym) {
  const t = today();
  const hol = holidaySet();
  const first = `${ym}-01`, last = monthEnd(ym), n = daysInMonth(ym);
  const emps = listEmployees();
  const byId = Object.fromEntries(emps.map((e) => [e.id, e]));
  const decorate = (l) => ({ ...l, name: byId[l.employee_id]?.name || '?', days: workdays(l.start_date, l.end_date, hol) });

  const inMonth = q.all(`SELECT * FROM leaves WHERE status IN ('approved','pending') AND start_date<=? AND end_date>=?
                         ORDER BY start_date`, last, first).map(decorate);
  const pending = q.all(`SELECT * FROM leaves WHERE status='pending' ORDER BY created_at DESC`).map(decorate);

  const approved = inMonth.filter((l) => l.status === 'approved');
  const capacity = [];
  for (let i = 1; i <= n; i++) {
    const d = `${ym}-${String(i).padStart(2, '0')}`;
    const w = weekday(d);
    if (w === 0 || w === 6 || hol.has(d)) { capacity.push(0); continue; }
    capacity.push(new Set(approved.filter((l) => l.start_date <= d && l.end_date >= d).map((l) => l.employee_id)).size);
  }

  const activeEmps = emps.filter((e) => e.status === 'active');
  const withLeave = new Set(inMonth.map((l) => l.employee_id));
  const rows = [...activeEmps.filter((e) => withLeave.has(e.id)), ...activeEmps.filter((e) => !withLeave.has(e.id))].slice(0, 14);

  const wk = weekday(t) === 0 ? 6 : weekday(t) - 1;
  const mon = addDays(t, -wk), sun = addDays(mon, 6);
  const outToday = q.get(`SELECT COUNT(DISTINCT employee_id) AS n FROM leaves WHERE status='approved' AND start_date<=? AND end_date>=?`, t, t).n;
  const thisWeek = q.get(`SELECT COUNT(DISTINCT employee_id) AS n FROM leaves WHERE status='approved' AND start_date<=? AND end_date>=?`, sun, mon).n;
  const outNames = q.all(`SELECT DISTINCT e.name FROM leaves l JOIN employees e ON e.id=l.employee_id
                          WHERE l.status='approved' AND l.start_date<=? AND l.end_date>=? LIMIT 8`, t, t).map((r) => r.name);

  const byType = { vac: 0, sick: 0, per: 0, par: 0 };
  approved.forEach((l) => { byType[l.type]++; });

  return {
    month: ym, today: t, daysInMonth: n, firstWeekday: weekday(first),
    leaves: inMonth, pending, capacity, rows: rows.map((e) => ({ id: e.id, name: e.name, title: e.title })),
    holidays: q.all('SELECT * FROM holidays WHERE date BETWEEN ? AND ? ORDER BY date', first, last),
    upcomingHolidays: q.all('SELECT * FROM holidays WHERE date>=? ORDER BY date LIMIT 3', t),
    stats: { outToday, thisWeek, pending: pending.length, outNames }, byType,
  };
}

export function balanceFor(empId) {
  const s = getSettings(), t = today(), y = t.slice(0, 4);
  const hol = holidaySet();
  const used = { vac: 0, sick: 0, per: 0 };
  q.all(`SELECT * FROM leaves WHERE employee_id=? AND status='approved' AND start_date<=? AND end_date>=?`, empId, `${y}-12-31`, `${y}-01-01`).forEach((l) => {
    if (!(l.type in used)) return;
    const a = l.start_date < `${y}-01-01` ? `${y}-01-01` : l.start_date;
    const b = l.end_date > `${y}-12-31` ? `${y}-12-31` : l.end_date;
    used[l.type] += workdays(a, b, hol);
  });
  return {
    vac: { used: used.vac, total: s.allow_vac }, sick: { used: used.sick, total: s.allow_sick }, per: { used: used.per, total: s.allow_per },
    accrual: +(s.allow_vac / 12).toFixed(2), year: +y,
  };
}

/* ---------- hiring ---------- */
export const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired'];

export function hiringData(range = 90) {
  const t = today(), s = getSettings();
  const since = addDays(t, -range);
  const roles = q.all("SELECT * FROM roles WHERE status='open' ORDER BY created_at");
  const cands = q.all(`SELECT c.*, r.title AS role_title FROM candidates c LEFT JOIN roles r ON r.id=c.role_id ORDER BY c.created_at`);
  const dateOf = (c) => c.created_at.slice(0, 10);

  const inRange = cands.filter((c) => dateOf(c) >= since);
  const counts = [0, 1, 2, 3, 4].map((i) => inRange.filter((c) => c.reached >= i).length);
  const rates = [0, 1, 2, 3].map((i) => (counts[i] ? Math.round((counts[i + 1] / counts[i]) * 100) : 0));

  const hired = cands.filter((c) => c.stage === 'hired' && c.hired_at);
  const dur = (c) => Math.max(0, daysBetween(dateOf(c), c.hired_at.slice(0, 10)));
  const months = [...Array(6)].map((_, i) => {
    const ym = addMonthsYM(t.slice(0, 7), -(5 - i));
    const m = median(hired.filter((c) => c.hired_at.slice(0, 7) === ym).map(dur));
    return { ym, days: m === null ? null : Math.round(m) };
  });
  const recent = hired.filter((c) => c.hired_at.slice(0, 10) >= addDays(t, -90)).map(dur);
  const cur = median(recent.length ? recent : hired.map(dur));
  const six = hired.filter((c) => c.hired_at.slice(0, 10) >= addMonths(t, -6)).map(dur);

  const active = cands.filter((c) => c.status === 'active' && c.stage !== 'hired')
    .map((c) => ({ ...c, age: daysBetween(dateOf(c), t) }));
  const rolesOut = roles.map((r) => {
    const applicants = cands.filter((c) => c.role_id === r.id && c.status === 'active').length;
    const days = daysBetween(r.created_at.slice(0, 10), t);
    return { ...r, applicants, days, hot: days > s.tth_target_days };
  });
  const src = { referral: 0, sourced: 0, inbound: 0 };
  active.forEach((c) => { src[c.source]++; });

  return {
    range, funnel: { counts, rates }, candidates: active, roles: rolesOut,
    tth: {
      months, current: cur === null ? null : Math.round(cur), target: s.tth_target_days,
      onTimePct: six.length ? Math.round((six.filter((d) => d <= s.tth_target_days).length / six.length) * 100) : null,
      hires: hired.length,
    },
    sources: src, interviewing: active.filter((c) => c.stage === 'interview').slice(0, 3),
    offers: active.filter((c) => c.stage === 'offer').length,
    totalApplicants: rolesOut.reduce((a, r) => a + r.applicants, 0),
  };
}

/* ---------- payroll ---------- */
function costFor(emps, s) {
  const gross = emps.reduce((a, e) => a + e.salary, 0);
  const pct = (p) => Math.round((gross * p) / 100);
  const ded = [
    { key: 'tax', label: 'Income tax', pct: s.tax_pct, amount: pct(s.tax_pct) },
    { key: 'social', label: 'Social security', pct: s.social_pct, amount: pct(s.social_pct) },
    { key: 'pension', label: 'Pension', pct: s.pension_pct, amount: pct(s.pension_pct) },
    { key: 'benefits', label: 'Benefits', pct: s.benefits_pct, amount: pct(s.benefits_pct) },
  ];
  const net = gross - ded.reduce((a, d) => a + d.amount, 0);
  const benefits = pct(s.employer_benefits_pct), taxes = pct(s.employer_tax_pct);
  return { gross, ded, net, benefits, taxes, total: gross + benefits + taxes, count: emps.length };
}

export function payrollData() {
  const t = today(), s = getSettings();
  const emps = listEmployees();
  const act = emps.filter((e) => e.status === 'active');
  const cost = costFor(act, s);

  const pd = String(Math.min(28, Math.max(1, s.payday))).padStart(2, '0');
  let ym = t.slice(0, 7);
  const ran = (m) => !!q.get('SELECT 1 AS x FROM pay_runs WHERE month=?', m);
  let date = `${ym}-${pd}`;
  while (date < t || ran(ym)) { ym = addMonthsYM(ym, 1); date = `${ym}-${pd}`; }

  const prevEnd = monthEnd(addMonthsYM(t.slice(0, 7), -1));
  const prev = costFor(emps.filter((e) => activeAt(e, prevEnd)), s);

  const byDept = {};
  act.forEach((e) => { byDept[e.dept] = (byDept[e.dept] || 0) + e.salary; });

  const trend = [...Array(6)].map((_, i) => {
    const m = addMonthsYM(t.slice(0, 7), -(5 - i));
    const c = costFor(emps.filter((e) => activeAt(e, i === 5 ? t : monthEnd(m))), s);
    return { ym: m, gross: c.gross, net: c.net };
  });

  const checklist = q.all('SELECT * FROM checklist ORDER BY pos').map((c) => ({ ...c, done: !!c.done }));
  const allDone = checklist.every((c) => c.done);
  const payments = q.all('SELECT * FROM payments WHERE due_date>=? ORDER BY due_date, id', addDays(t, -3));
  const upcoming = [
    { id: 'run', virtual: true, due_date: date, title: `${monthLabel(ym)} payroll`, kind: 'payroll',
      detail: `${cost.count} employees${allDone ? '' : ' · estimate'}`, amount: cost.gross, status: allDone ? 'approve' : 'draft' },
    ...payments,
  ].sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 10);

  return {
    summary: {
      employees: cost.count, gross: cost.gross, net: cost.net, deductions: cost.ded, benefits: cost.benefits, taxes: cost.taxes,
      total: cost.total, perEmployee: cost.count ? Math.round(cost.total / cost.count) : 0, vsPrev: cost.total - prev.total,
      vsPrevPct: prev.total ? +(((cost.total - prev.total) / prev.total) * 100).toFixed(1) : 0,
    },
    next: { date, ym, ts: Date.parse(`${date}T09:00:00${UTC_OFFSET}`), label: monthLabel(ym) },
    checklist, allDone, payments: upcoming,
    upcomingTotal: upcoming.reduce((a, p) => a + p.amount, 0),
    needApproval: upcoming.filter((p) => p.status === 'approve' && !p.virtual).length,
    operating: { balance: s.operating_balance, covers: cost.gross ? +(s.operating_balance / cost.gross).toFixed(1) : 0 },
    trend, byDept: Object.entries(byDept).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    people: act.map((e) => ({ id: e.id, name: e.name, title: e.title, salary: e.salary })),
  };
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (ym) => MONTHS[+ym.slice(5, 7) - 1];

export function runPayroll() {
  const d = payrollData();
  if (!d.allDone) throw Object.assign(new Error('Checklist belum lengkap'), { status: 400 });
  if (!d.summary.employees) throw Object.assign(new Error('Belum ada karyawan aktif'), { status: 400 });
  q.run('INSERT INTO pay_runs(month,gross,net,employees) VALUES(?,?,?,?)', d.next.ym, d.summary.gross, d.summary.net, d.summary.employees);
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)',
    d.next.date, `${d.next.label} payroll`, 'payroll', `${d.summary.employees} employees`, d.summary.gross, 'scheduled');
  q.run('UPDATE checklist SET done=0');
  return { month: d.next.ym, gross: d.summary.gross };
}

export function metaData(user) {
  const t = today(), s = getSettings();
  const n = (sql, ...p) => q.get(sql, ...p).n;
  return {
    user, today: t, settings: s, tz: TZ,
    counts: {
      employees: n("SELECT COUNT(*) AS n FROM employees WHERE start_date<=? AND (end_date IS NULL OR end_date>?)", t, t),
      pendingLeaves: n("SELECT COUNT(*) AS n FROM leaves WHERE status='pending'"),
      openRoles: n("SELECT COUNT(*) AS n FROM roles WHERE status='open'"),
      candidates: n("SELECT COUNT(*) AS n FROM candidates WHERE status='active' AND stage!='hired'"),
      paymentsToApprove: n("SELECT COUNT(*) AS n FROM payments WHERE status='approve'"),
    },
    employees: q.all("SELECT id, name FROM employees WHERE start_date<=? AND (end_date IS NULL OR end_date>?) ORDER BY name COLLATE NOCASE", t, t),
    openRoles: q.all("SELECT id, title FROM roles WHERE status='open' ORDER BY title"),
    depts: q.all("SELECT DISTINCT dept AS name FROM employees ORDER BY dept").map((r) => r.name),
    offices: q.all("SELECT DISTINCT office AS name FROM employees WHERE office!='' ORDER BY office").map((r) => r.name),
  };
}
