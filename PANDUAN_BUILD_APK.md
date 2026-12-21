# Panduan Build APK Android — Kamus Bahasa Fakfak-Indonesia

Aplikasi **Kamus Bahasa Fakfak-Indonesia** (*Lestarikan budaya Fakfak, kamus teks beserta audio*) sudah dirancang **offline-first**:
- Semua kata & file audio yang sudah diunduh tersimpan otomatis di **penyimpanan lokal HP (IndexedDB & localStorage)**.
- Saat HP terhubung internet, aplikasi otomatis **menyinkronkan kata terbaru dan mengunduh file audio baru** di latar belakang.
- Tombol **Masuk** (Admin / Kontributor) **tersembunyi** agar pengguna umum fokus memakai kamus:
  - **Ketuk logo atau judul `Kamus Bahasa Fakfak-Indonesia` 5 kali** → tombol **Masuk** muncul.
  - **Ketuk 5 kali lagi** → tombol **Masuk** tersembunyi kembali.

## 1. Hubungkan APK ke Backend Google Apps Script Anda
1. Pastikan `Setup.gs` & `Kode.gs` sudah dipasang dan di-*deploy* sebagai **Aplikasi web** (`Siapa saja`).
2. Salin **URL Web App** (`https://script.google.com/macros/s/.../exec`).
3. Di APK (setelah login Admin melalui ketuk 5× di logo), buka **Dashboard Admin → Sinkronisasi Offline APK**, tempel URL Web App, lalu klik **Simpan URL**.
4. Semua data kata dan file audio akan langsung diunduh ke penyimpanan offline HP Anda.

## 2. Build File `.apk` Otomatis (Tanpa Android Studio)
1. Buat repository baru di GitHub dan unggah seluruh isi folder ini (termasuk `.github/workflows/build-apk.yml`).
2. Buka tab **Actions** → pilih **Build Kamus Fakfak Android APK** → klik **Run workflow**.
3. Setelah selesai, unduh artifact **`Kamus-Fakfak-APK`** yang berisi `app-debug.apk`.
4. Kirim ke HP Android Anda dan instal. Izin mikrofon (`RECORD_AUDIO`) sudah otomatis diaktifkan agar rekam suara langsung bekerja di dalam APK.
