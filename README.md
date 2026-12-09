# HRSM01

Dashboard HR dengan backend sungguhan: **People, Time off, Hiring, Payroll**. Data disimpan di database SQLite dan semua halaman dihitung dari data itu, bukan dummy. Ada login, form input, dan tampilan terang/gelap otomatis.

Tanpa dependensi luar: backend memakai Node.js bawaan (`node:http`, `node:sqlite`). Tidak ada `npm install`.

## Mulai cepat

Butuh **Node.js 22.13 atau lebih baru**.

```bash
# 1. (opsional) isi data demo supaya dashboard tidak kosong
npm run seed

# 2. jalankan
ADMIN_EMAIL=anda@perusahaan.com ADMIN_PASSWORD='PasswordKuat123' npm start
```

Buka http://localhost:3000 dan login. Kalau `ADMIN_PASSWORD` tidak diisi, password acak dicetak **sekali** di terminal saat server pertama kali jalan.

Untuk data asli, lewati langkah `seed`: mulai dari kosong lalu tambahkan orang lewat tombol **Add person**.

| Perintah | Fungsi |
| --- | --- |
| `npm start` | Jalankan server |
| `npm run dev` | Jalankan dengan auto-reload |
| `npm run seed` | Isi data demo (`-- --force` untuk menimpa data HR yang ada) |
| `npm run create-user -- email password [nama]` | Tambah pengguna, atau ganti password |

## Yang bisa dilakukan

- **People:** tambah, ubah, offboard, hapus karyawan. KPI headcount, tenure, attrition, dan konstelasi tim dihitung otomatis dari data.
- **Time off:** kalender per bulan, request cuti, approve/decline, saldo cuti per orang, hari libur. Jatah cuti diatur di Settings.
- **Hiring:** buat posisi, tambah kandidat, geser antar tahap dengan drag-and-drop, tandai hired atau reject. Funnel dan time-to-hire dihitung dari riwayat.
- **Payroll:** gaji kotor dan bersih dari data karyawan, checklist run, review lalu catat payroll, daftar pembayaran mendatang, saldo rekening operasional.

## Pengaturan penting (ikon slider di sebelah kiri)

Persentase potongan (pajak, BPJS, pensiun) dan beban perusahaan **bukan aturan pajak resmi**: itu angka awal yang bisa kamu ubah. Sesuaikan dengan ketentuan perusahaanmu dan konsultasikan dengan akuntan atau konsultan pajak sebelum dipakai untuk menggaji sungguhan. Aplikasi ini mencatat dan menghitung estimasi, **tidak** mengirim uang atau melapor pajak.

## Deploy

Aplikasi ini server Node, jadi tidak bisa jalan di GitHub Pages. Pilih salah satu:

**Docker / VPS**

```bash
docker build -t hrsm01 .
docker run -d --name hrsm -p 3000:3000 \
  -e ADMIN_EMAIL=anda@perusahaan.com -e ADMIN_PASSWORD='PasswordKuat123' \
  -v hrsm-data:/data hrsm01
```

Volume `/data` menyimpan database. **Jangan hilangkan volume ini**, karena itu seluruh datamu.

**Railway / Render / Fly.io:** deploy dari repo ini (terdeteksi sebagai Dockerfile), pasang disk permanen di `/data`, lalu set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COOKIE_SECURE=1`, dan `TRUST_PROXY=1`. Pakai layanan yang menyediakan disk permanen. Disk sementara akan menghapus data tiap deploy.

Selalu akses lewat **HTTPS** di internet. Lihat `.env.example` untuk semua variabel.

## Backup

Seluruh data ada di satu file SQLite (`data/hrsm.db`, atau `/data/hrsm.db` di Docker). Hentikan server atau salin juga file `-wal` bila ada, lalu simpan salinannya secara berkala.

## Keamanan

Password di-hash dengan scrypt, sesi memakai cookie HttpOnly bertanda tangan, login dibatasi 10 percobaan per 10 menit, semua query memakai parameter (aman dari SQL injection), tampilan meng-escape input (aman dari XSS), dan permintaan ubah data memeriksa Origin. Semua pengguna yang login punya akses penuh, termasuk data gaji. Berikan akun hanya kepada orang yang boleh melihatnya.

## Struktur

```
server/index.js    server HTTP dan semua rute API
server/db.js       skema SQLite dan pengaturan
server/stats.js    perhitungan: headcount, attrition, kalender, funnel, payroll
server/auth.js     login, sesi, hash password
public/index.html  seluruh tampilan (satu file, tanpa build)
scripts/           seed data demo dan buat pengguna
```
