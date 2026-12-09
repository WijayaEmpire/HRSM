// Pemakaian: npm run create-user -- email@contoh.com PasswordBaru [Nama]
// Membuat pengguna baru, atau mengganti password kalau emailnya sudah ada.
import { upsertUser } from '../server/auth.js';

const [email, password, name] = process.argv.slice(2);
if (!email || !password) {
  console.error('Pemakaian: npm run create-user -- <email> <password> [nama]');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password minimal 8 karakter.');
  process.exit(1);
}
upsertUser(email.trim().toLowerCase(), password, name || '');
console.log(`Pengguna ${email} siap dipakai.`);
