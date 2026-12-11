# Panduan Host Gratis ke GitHub Pages + Supabase (Online 24 Jam + PIN Tim)

Aplikasi **TeamWork Tracker** sudah siap di-host gratis di **GitHub Pages** dengan database **Supabase** dan proteksi **PIN Tim** (disimpan di `sessionStorage`, jadi cukup masukkan PIN sekali per sesi browser).

---

## Langkah 1 — Setup Database Gratis di Supabase
1. Buka **https://supabase.com** lalu login/daftar (gratis, bisa pakai akun GitHub).
2. Klik **New Project**:
   - Name: `teamwork-tracker`
   - Region: **Southeast Asia (Singapore)**
   - Buat database password lalu klik **Create new project** (tunggu ~1 menit).
3. Pindahkan semua data asli Anda dari IIS ke Supabase:
   - Buka menu **SQL Editor** di sidebar kiri Supabase → klik **New query**.
   - Buka file lokal `supabase-migrate.sql` (sudah berisi **5 member, 9 client, dan 20 task** terbaru dari IIS Anda).
   - Copy seluruh isi `supabase-migrate.sql`, paste ke SQL Editor Supabase, lalu klik **Run**.
   *(Jika nanti ada tambahan data di IIS sebelum migrasi, jalankan `node scripts/export-to-supabase.mjs` untuk membuat ulang `supabase-migrate.sql`.)*
4. Ambil kunci API Supabase:
   - Buka **Project Settings → API** (atau tombol **Connect → App Frameworks**).
   - Catat **Project URL** (`https://xxxx.supabase.co`) dan **anon / publishable key**.

---

## Langkah 2 — Buat Repository GitHub & Masukkan Secrets
1. Buka **https://github.com/new** dan buat repository baru (misal: `teamwork-tracker`).
2. Di halaman repository GitHub, buka **Settings → Secrets and variables → Actions → New repository secret**, lalu tambahkan **4 secret**:
   - `VITE_SUPABASE_URL` → isi dengan **Project URL** Supabase.
   - `VITE_SUPABASE_ANON_KEY` → isi dengan **anon / publishable key** Supabase.
   - `VITE_APP_PIN` → isi dengan **PIN Team Member (Non-Admin)**.
   - `VITE_ADMIN_PIN` → isi dengan **PIN Admin** (bisa lihat, tambah, edit, hapus semua termasuk task admin).
3. Aktifkan GitHub Pages:
   - Buka **Settings → Pages**.
   - Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.

---

## Langkah 3 — Push Kode ke GitHub
Buka PowerShell di folder proyek `c:\Users\komang.ba\Documents\AntiGrafity\PlanerMigration`, lalu jalankan:

```powershell
git init
git add .
git commit -m "Deploy TeamWork Tracker to GitHub Pages"
git branch -M main
git remote add origin https://github.com/<USERNAME_GITHUB_ANDA>/<NAMA_REPO>.git
git push -u origin main
```

*(Catatan: `.gitignore` sudah otomatis mengecualikan `data/`, `.env`, dan `supabase-migrate.sql` agar file database & rahasia tidak ikut ter-upload ke repository GitHub.)*

---

## Langkah 4 — Selesai!
- Buka tab **Actions** di GitHub dan tunggu workflow **Deploy TeamWork Tracker to GitHub Pages** selesai (sekitar 1–2 menit, tanda centang hijau).
- Aplikasi langsung bisa diakses online 24 jam di:
  `https://<USERNAME_GITHUB_ANDA>.github.io/<NAMA_REPO>/`
- Saat pertama kali membuka tab browser, tim cukup memasukkan **PIN** sekali — selama sesi browser terbuka tidak perlu memasukkan PIN lagi (dan ada tombol ikon **Gembok** di pojok kanan atas jika ingin mengunci sesi secara manual).
