# HRSM01

Dashboard HR interaktif (replika UI Marlowe Labs) dalam satu file HTML tanpa dependensi. Empat area: People overview dengan konstelasi tim, Time off dengan kalender dan persetujuan cuti, Hiring pipeline dengan kanban drag-and-drop, dan Payroll dengan hitung mundur, donut biaya, dan waterfall gross-to-net. Tema terang dan gelap otomatis.

## Menjalankan

Cara tercepat: buka `index.html` langsung di browser.

Dengan server lokal (butuh Node.js 18+):

```bash
npm install
npm start
```

Lalu buka http://localhost:3000.

## Deploy ke GitHub Pages

1. Di GitHub: Settings → Pages → Source: **GitHub Actions**.
2. Setiap push ke `main` otomatis dipublish lewat `.github/workflows/pages.yml`.

## Struktur

| File | Fungsi |
| --- | --- |
| `index.html` | Seluruh aplikasi (HTML, CSS, JS) |
| `package.json` | Skrip server lokal (`serve`) |
| `.github/workflows/pages.yml` | Deploy otomatis ke GitHub Pages |

## Catatan

- Tidak ada library runtime. Satu-satunya sumber luar adalah font Figtree dari Google Fonts, dengan fallback font sistem jika offline.
- Semua data adalah contoh (dummy) dan belum terhubung ke backend.
