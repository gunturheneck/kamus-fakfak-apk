# Panduan Instalasi Kamus Bahasa Fakfak – Indonesia (Web + Android APK)

Paket ini berisi sistem kamus dua arah (**Fakfak ↔ Indonesia**) yang bersifat **semi-online (offline-first)** dengan database **Google Spreadsheet**, penyimpanan file suara MP3/rekaman di **Google Drive**, serta workflow otomatis untuk membangun file **APK Android** tanpa perlu menginstal Android Studio.

## Struktur File
- `Kode.gs` — Backend Google Apps Script (API JSON, auth role admin/kontributor, input kolektif, upload audio ke Google Drive).
- `www/index.html` — Aplikasi frontend lengkap (pencarian dua arah, rekam suara mikrofon, input kolektif CSV/tempel Excel, dashboard admin, penyimpanan IndexedDB & antrean sinkronisasi).
- `www/manifest.json` & `www/sw.js` — Dukungan Progressive Web App (PWA).
- `package.json`, `capacitor.config.json`, `.github/workflows/build-apk.yml` — Konfigurasi build APK Android otomatis lewat GitHub Actions.

---

## 1. Setup Backend Google Spreadsheet & Google Drive
1. Buat Google Spreadsheet baru di Google Drive (mis. beri nama **Database Kamus Fakfak**).
2. Buka menu **Ekstensi → Apps Script**.
3. Hapus kode bawaan di `Kode.gs`, lalu tempel seluruh isi file `Kode.gs` dari paket ini. Klik **Simpan**.
4. Pada dropdown fungsi di toolbar atas, pilih **`setupDatabase`** lalu klik **Jalankan**.
   - Berikan izin akses Google Sheets dan Google Drive saat diminta.
   - Fungsi ini otomatis membuat 5 sheet: `Kamus`, `Pengguna`, `Kategori`, `Log_Sinkronisasi`, `Pengaturan`.
   - Fungsi ini juga otomatis membuat folder **`Audio_Kamus_Fakfak`** di Google Drive Anda dan menyimpan ID/URL foldernya di sheet `Pengaturan`.
5. Klik **Deploy → Deployment baru**:
   - Pilih jenis: **Aplikasi web**
   - Jalankan sebagai: **Saya** (pemilik script)
   - Yang memiliki akses: **Siapa saja**
6. Salin **URL Aplikasi Web** (`https://script.google.com/macros/s/.../exec`).

> **Penting saat memperbarui `Kode.gs` di kemudian hari:**
> Gunakan **Deploy → Kelola deployment → Edit (ikon pensil) → Versi baru** agar URL Web App tidak berubah pada HP yang sudah terinstal.

---

## 2. Akun Default
- **Admin:** username `admin` / password `admin123` (bisa tambah/edit/hapus kata, verifikasi, input kolektif, kelola user, pengaturan API).
- **Kontributor:** username `kontributor` / password `kontri123` (bisa tambah kata, rekam audio, input kolektif; status kata menunggu verifikasi admin).
- **Pengguna Umum:** tidak perlu login untuk mencari kata, memfilter kategori, dan memutar audio.

> Segera ganti password akun default melalui menu **Dashboard Admin → Kelola Pengguna** setelah berhasil terhubung ke Spreadsheet Anda.

---

## 3. Menghubungkan Aplikasi Web / APK ke Backend
1. Buka `www/index.html` di browser atau buka APK yang sudah terinstal.
2. Masuk sebagai **Admin**.
3. Buka tab **Dashboard → Konfigurasi Backend**.
4. Tempel **URL Aplikasi Web** dari langkah 1, lalu klik **Simpan & Tes Koneksi**.
5. Klik tombol **Sinkronisasi** di kanan atas untuk menarik dan mengirim data secara dua arah.

---

## 4. Build File APK Android (Tanpa Android Studio)
1. Buat repository baru di GitHub dan unggah seluruh isi folder proyek ini (termasuk folder `.github/workflows/build-apk.yml`).
2. Buka tab **Actions** pada repository GitHub Anda.
3. Pilih workflow **Build Kamus Fakfak Android APK** lalu klik **Run workflow** (atau otomatis berjalan saat Anda push ke branch `main`).
4. Setelah proses selesai (sekitar 2–4 menit), buka hasil run tersebut dan unduh artifact **`Kamus-Fakfak-APK`** yang berisi `app-debug.apk`.
5. Kirim file `.apk` ke HP Android Anda lalu instal. Izin mikrofon (`RECORD_AUDIO`) sudah otomatis ditambahkan agar fitur rekam suara bekerja di APK.
