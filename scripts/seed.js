// Mengisi database dengan data DEMO agar dashboard tidak kosong.
// Pemakaian: npm run seed        (hanya jalan kalau tabel karyawan masih kosong)
//            npm run seed -- --force   (hapus data HR lama lalu isi ulang)
import { q, tx, saveSettings } from '../server/db.js';
import { today, addDays, addMonths } from '../server/stats.js';

const force = process.argv.includes('--force');
if (q.get('SELECT COUNT(*) AS n FROM employees').n > 0 && !force) {
  console.error('Database sudah berisi karyawan. Pakai --force kalau memang mau menimpa.');
  process.exit(1);
}
const t = today();
const iso = () => new Date().toISOString();
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();

tx(() => {
  for (const tb of ['leaves', 'holidays', 'candidates', 'roles', 'payments', 'pay_runs', 'employees']) q.run(`DELETE FROM ${tb}`);
  q.run('UPDATE checklist SET done=0');
  q.run("UPDATE checklist SET done=1 WHERE label IN ('Timesheets locked','Bonuses & commissions','New hires added')");

  saveSettings({ company_name: 'Marlowe Labs', operating_balance: 2846120000 });

  const D = ['Engineering', 'Product', 'Go-to-market', 'Operations'];
  const people = [
    ['Aiko Tanaka', 'Senior Engineer', 0, 'Jakarta', -1830, 28000000], ['Tomas Ferreira', 'Platform Engineer', 0, 'Jakarta', -900, 26000000],
    ['Kofi Mensah', 'Account Executive', 2, 'Bandung', -700, 18000000], ['Jonas Berg', 'Support Lead', 3, 'Jakarta', -1200, 16000000],
    ['Arjun Mehta', 'Data Engineer', 0, 'Surabaya', -520, 24000000], ['Elena Petrova', 'Product Designer', 1, 'Jakarta', -1100, 22000000],
    ['Hana Kim', 'Product Manager', 1, 'Jakarta', -640, 30000000], ['Mateo Silva', 'Frontend Engineer', 0, 'Bandung', -430, 21000000],
    ['Lina Sato', 'UX Researcher', 1, 'Surabaya', -380, 19000000], ['Rafael Ortiz', 'Sales Manager', 2, 'Jakarta', -1500, 27000000],
    ['Diego Alvarez', 'Account Executive', 2, 'Surabaya', -300, 17000000], ['Pablo Ruiz', 'Sales Associate', 2, 'Bandung', 3, 12000000],
    ['Isaac Thompson', 'Sales Associate', 2, 'Jakarta', -220, 12500000], ['Grace Mbeki', 'Marketing Lead', 2, 'Jakarta', -980, 23000000],
    ['Priya Raman', 'Operations Manager', 3, 'Jakarta', -1300, 25000000], ['Leila Haddad', 'IT Support', 3, 'Bandung', -600, 14000000],
    ['Daniel Okoro', 'Finance Manager', 3, 'Jakarta', -1700, 29000000], ['Ines Duarte', 'Backend Engineer', 0, 'Surabaya', -470, 23000000],
    ['Ada Mensah', 'Product Engineer', 0, 'Jakarta', 5, 22000000], ['Oliver Grant', 'HR Generalist', 3, 'Jakarta', -1090, 17000000],
    ['Clara Jensen', 'Customer Success', 2, 'Bandung', -75, 13000000], ['Freya Holm', 'Designer', 1, 'Jakarta', -365, 18000000],
    ['Ethan Brooks', 'QA Engineer', 0, 'Surabaya', -260, 16000000], ['Noor Rahman', 'Ops Analyst', 3, 'Jakarta', -160, 13500000],
    ['Theo Laurent', 'Payroll Analyst', 3, 'Jakarta', -45, 14500000], ['Mira Kowalski', 'Backend Engineer', 0, 'Bandung', -20, 22500000],
  ];
  const ids = {};
  people.forEach(([name, title, d, office, off, salary]) => {
    ids[name] = q.run('INSERT INTO employees(name,title,dept,office,email,start_date,salary) VALUES(?,?,?,?,?,?,?)',
      name, title, D[d], office, name.toLowerCase().replace(/ /g, '.') + '@marlowe.example', addDays(t, off), salary).id;
  });
  // dua orang sudah keluar (untuk statistik attrition)
  ['Sofia Marin|Designer|1|Jakarta|-900|-120|17000000', 'Yuki Aoki|Engineer|0|Bandung|-700|-40|20000000'].forEach((s) => {
    const [n, ti, d, o, st, en, sal] = s.split('|');
    q.run('INSERT INTO employees(name,title,dept,office,start_date,end_date,salary) VALUES(?,?,?,?,?,?,?)', n, ti, D[+d], o, addDays(t, +st), addDays(t, +en), +sal);
  });

  const L = (name, type, a, b, status = 'approved', note = '', createdAgo = 5) =>
    q.run('INSERT INTO leaves(employee_id,type,start_date,end_date,status,note,created_at) VALUES(?,?,?,?,?,?,?)',
      ids[name], type, addDays(t, a), addDays(t, b), status, note, ago(createdAgo));
  L('Aiko Tanaka', 'vac', -3, 1); L('Tomas Ferreira', 'vac', 0, 4); L('Elena Petrova', 'sick', 0, 1);
  L('Rafael Ortiz', 'vac', -10, -6); L('Rafael Ortiz', 'per', 8, 8); L('Grace Mbeki', 'par', -20, 40);
  L('Jonas Berg', 'sick', -8, -8); L('Jonas Berg', 'vac', 6, 9); L('Mateo Silva', 'per', -6, -5); L('Arjun Mehta', 'sick', -1, 0);
  L('Kofi Mensah', 'per', -20, -19);
  L('Ines Duarte', 'vac', 3, 4, 'pending', 'Long weekend in the Algarve', 0.1);
  L('Kofi Mensah', 'per', 3, 3, 'pending', 'Moving apartments', 0.2);
  L('Mateo Silva', 'vac', 14, 18, 'pending', "Sister's wedding", 1);
  L('Arjun Mehta', 'per', 10, 10, 'pending', 'Speaking at a data meetup', 1);

  q.run('INSERT INTO holidays(date,name) VALUES(?,?)', addDays(t, 17), 'Hari libur nasional (contoh)');
  q.run('INSERT INTO holidays(date,name) VALUES(?,?)', addDays(t, 24), 'Hari libur kantor (contoh)');

  const roles = [['Staff Backend Engineer', 'Engineering', 34], ['Senior Product Designer', 'Product', 21], ['Account Executive, EMEA', 'Go-to-market', 40],
    ['ML Engineer', 'Engineering', 12], ['Payroll Specialist', 'Operations', 9], ['Customer Success Manager', 'Go-to-market', 6]];
  const rid = {};
  roles.forEach(([ti, d, age]) => { rid[ti] = q.run('INSERT INTO roles(title,dept,created_at) VALUES(?,?,?)', ti, d, ago(age)).id; });

  const C = (name, role, source, stage, rating, note, age) => {
    const reached = ['applied', 'screening', 'interview', 'offer', 'hired'].indexOf(stage);
    q.run('INSERT INTO candidates(name,role_id,source,stage,reached,rating,note,created_at,hired_at) VALUES(?,?,?,?,?,?,?,?,?)',
      name, rid[role], source, stage, reached, rating, note, ago(age), stage === 'hired' ? ago(Math.max(0, age - 22)) : null);
  };
  C('Amara Nwosu', 'Staff Backend Engineer', 'inbound', 'applied', 3.8, 'New application', 1);
  C('Felix Wagner', 'ML Engineer', 'sourced', 'applied', 4.1, 'New application', 2);
  C('Noor Haddad', 'Customer Success Manager', 'inbound', 'applied', 3.6, 'New application', 1);
  C('Theo Marin', 'Payroll Specialist', 'referral', 'applied', 4.0, 'New application', 3);
  C('Hana Park', 'Senior Product Designer', 'referral', 'screening', 4.4, 'Recruiter call · Tue', 6);
  C('Diego Santos', 'Account Executive, EMEA', 'sourced', 'screening', 3.9, 'Recruiter call · Wed', 8);
  C('Mira Novak', 'Staff Backend Engineer', 'inbound', 'screening', 4.2, 'Take-home sent', 5);
  C('Ethan Hall', 'Staff Backend Engineer', 'referral', 'interview', 4.6, 'Panel · Thu 14:00', 20);
  C('Lina Kato', 'Senior Product Designer', 'inbound', 'interview', 4.3, 'Portfolio · Wed 10:30', 15);
  C('Isaac Young', 'Account Executive, EMEA', 'sourced', 'interview', 4.0, 'Pitch exercise · Fri', 18);
  C('Omar Farouk', 'ML Engineer', 'referral', 'offer', 4.8, 'Offer sent', 25);
  C('Chloe Bernard', 'Senior Product Designer', 'sourced', 'offer', 4.7, 'Verbal yes · signing', 28);
  [['Rina Putri', 'Payroll Specialist', 70], ['Budi Hartono', 'Customer Success Manager', 55], ['Maya Sari', 'ML Engineer', 40],
   ['Andi Wijaya', 'Staff Backend Engineer', 100], ['Lucia Gomez', 'Account Executive, EMEA', 120], ['Kenji Ito', 'Senior Product Designer', 35], ['Nadia Rahma', 'Payroll Specialist', 85]]
    .forEach(([n, r, a]) => C(n, r, 'inbound', 'hired', 4.2, 'Hired', a));
  // sebagian pelamar gugur supaya funnel realistis
  for (let i = 0; i < 40; i++) {
    q.run('INSERT INTO candidates(name,role_id,source,stage,reached,rating,note,created_at,status) VALUES(?,?,?,?,?,?,?,?,?)',
      `Pelamar ${i + 1}`, rid[roles[i % 6][0]], ['inbound', 'sourced', 'referral'][i % 3], 'applied', i % 4 === 0 ? 1 : 0, 3 + (i % 10) / 10, '', ago(2 + (i * 2) % 85), 'rejected');
  }

  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 3), 'Pension contributions', 'tax', 'Employer match · 4%', 64180000, 'scheduled');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 4), 'Health insurance premium', 'insurance', '118 members', 118420000, 'approve');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 6), 'Contractor payouts', 'contractor', '8 contractors', 42800000, 'draft');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 11), 'Payroll tax remittance', 'tax', 'Federal & state', 171300000, 'scheduled');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 14), 'Q3 sales commissions', 'commission', '16 reps', 38950000, 'approve');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 17), 'Home-office stipends', 'stipend', '14 employees', 7000000, 'scheduled');
  q.run('INSERT INTO payments(due_date,title,kind,detail,amount,status) VALUES(?,?,?,?,?,?)', addDays(t, 21), 'Learning reimbursements', 'other', '9 claims', 6240000, 'draft');
});
console.log('Data demo siap. Jalankan: npm start');
