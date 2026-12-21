/**
 * ============================================================
 * FILE 1: Setup.gs — Inisialisasi Otomatis Database & Folder
 * ============================================================
 * CARA PAKAI:
 * 1. Buka Google Apps Script baru (script.google.com) -> Proyek Baru.
 * 2. Buat file bernama "Setup.gs" lalu tempel seluruh kode ini.
 * 3. Ganti nilai ROOT_FOLDER_ID di bawah dengan ID Folder Utama
 *    Google Drive Anda (bagian akhir URL folder Drive).
 *    Contoh URL: https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp...
 *    Maka ID-nya: 1AbCdEfGhIjKlMnOp...
 * 4. Pilih fungsi "setupAplikasi" di toolbar atas -> klik Jalankan.
 * 5. Berikan izin akses Drive & Sheets saat diminta.
 *
 * Hasil otomatis:
 * - Membuat Spreadsheet "Database_Kamus_Fakfak" di dalam folder utama
 * - Membuat 5 sheet: Kamus, Pengguna, Kategori, Log_Sinkronisasi, Pengaturan
 * - Membuat akun default: admin/admin123 dan kontributor/kontri123
 * - Membuat subfolder "Audio_Kamus_Fakfak" untuk file MP3 / rekaman suara
 * - Menyimpan semua ID penting ke ScriptProperties agar akses SANGAT CEPAT
 */

const CONFIG_SETUP = {
  // >>> TEMPEL ID FOLDER UTAMA GOOGLE DRIVE ANDA DI SINI <<<
  ROOT_FOLDER_ID: 'GANTI_DENGAN_ID_FOLDER_UTAMA_GOOGLE_DRIVE_ANDA',

  SPREADSHEET_NAME: 'Database_Kamus_Fakfak',
  AUDIO_FOLDER_NAME: 'Audio_Kamus_Fakfak',
  APP_NAME: 'Kamus Bahasa Fakfak – Indonesia'
};

function setupAplikasi() {
  const rootId = String(CONFIG_SETUP.ROOT_FOLDER_ID || '').trim();
  if (!rootId || rootId.indexOf('GANTI_DENGAN_') === 0) {
    throw new Error('Silakan isi CONFIG_SETUP.ROOT_FOLDER_ID dengan ID folder Google Drive Anda terlebih dahulu.');
  }

  let rootFolder;
  try {
    rootFolder = DriveApp.getFolderById(rootId);
  } catch (e) {
    throw new Error('Folder Drive dengan ID "' + rootId + '" tidak ditemukan atau tidak memiliki izin akses.');
  }

  const props = PropertiesService.getScriptProperties();

  // 1. Buat atau gunakan ulang Subfolder Audio di dalam Folder Utama
  let audioFolder = null;
  const savedAudioId = props.getProperty('AUDIO_FOLDER_ID');
  if (savedAudioId) {
    try { audioFolder = DriveApp.getFolderById(savedAudioId); } catch (e) { audioFolder = null; }
  }
  if (!audioFolder) {
    const foundAudio = rootFolder.getFoldersByName(CONFIG_SETUP.AUDIO_FOLDER_NAME);
    audioFolder = foundAudio.hasNext()
      ? foundAudio.next()
      : rootFolder.createFolder(CONFIG_SETUP.AUDIO_FOLDER_NAME);
    audioFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }

  // 2. Buat atau gunakan ulang Spreadsheet Database di dalam Folder Utama
  let ss = null;
  const savedSsId = props.getProperty('SPREADSHEET_ID');
  if (savedSsId) {
    try { ss = SpreadsheetApp.openById(savedSsId); } catch (e) { ss = null; }
  }
  if (!ss) {
    const foundSs = rootFolder.getFilesByName(CONFIG_SETUP.SPREADSHEET_NAME);
    if (foundSs.hasNext()) {
      ss = SpreadsheetApp.open(foundSs.next());
    } else {
      ss = SpreadsheetApp.create(CONFIG_SETUP.SPREADSHEET_NAME);
      const ssFile = DriveApp.getFileById(ss.getId());
      ssFile.moveTo(rootFolder);
    }
  }

  // 3. Simpan semua ID ke ScriptProperties (akses instan tanpa search Drive)
  props.setProperties({
    ROOT_FOLDER_ID: rootId,
    SPREADSHEET_ID: ss.getId(),
    AUDIO_FOLDER_ID: audioFolder.getId(),
    APP_NAME: CONFIG_SETUP.APP_NAME
  });

  // 4. Buat semua Sheet beserta Header & Data Awal
  const kamusHeaders = [
    'id', 'kata_fakfak', 'arti_indonesia', 'pelafalan', 'dialek', 'kategori',
    'contoh_fakfak', 'contoh_indonesia', 'audio_file_id', 'audio_url', 'audio_nama',
    'status_verifikasi', 'sumber', 'dibuat_oleh', 'dibuat_pada', 'diperbarui_pada', 'dihapus'
  ];
  const userHeaders = ['id', 'username', 'nama', 'role', 'password_hash', 'salt', 'aktif', 'dibuat_pada'];
  const katHeaders = ['kode', 'nama', 'deskripsi'];
  const logHeaders = ['waktu', 'aksi', 'user', 'jumlah', 'keterangan'];
  const setHeaders = ['kunci', 'nilai', 'keterangan'];

  const sKamus = ensureSheetSetup_(ss, 'Kamus', kamusHeaders);
  const sUser = ensureSheetSetup_(ss, 'Pengguna', userHeaders);
  const sKat = ensureSheetSetup_(ss, 'Kategori', katHeaders);
  ensureSheetSetup_(ss, 'Log_Sinkronisasi', logHeaders);
  const sSet = ensureSheetSetup_(ss, 'Pengaturan', setHeaders);

  // Hapus Sheet1 bawaan jika kosong dan tidak terpakai
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    try { ss.deleteSheet(defaultSheet); } catch (e) {}
  }

  // Akun Default
  if (sUser.getLastRow() === 1) {
    const now = new Date().toISOString();
    const s1 = Utilities.getUuid();
    const s2 = Utilities.getUuid();
    sUser.getRange(2, 1, 2, userHeaders.length).setValues([
      ['USR-001', 'admin', 'Administrator Kamus', 'admin', sha256Setup_('admin123', s1), s1, 'YA', now],
      ['USR-002', 'kontributor', 'Kontributor Bahasa', 'kontributor', sha256Setup_('kontri123', s2), s2, 'YA', now]
    ]);
  }

  // Kategori Default
  if (sKat.getLastRow() === 1) {
    const kats = [
      ['salam', 'Salam', 'Ucapan selamat dan sapaan harian'],
      ['sapaan', 'Sapaan', 'Kata ganti dan sapaan keluarga'],
      ['kata_kerja', 'Kata Kerja', 'Aktivitas dan tindakan sehari-hari'],
      ['kata_sifat', 'Kata Sifat', 'Sifat, jumlah, dan keadaan'],
      ['tumbuhan', 'Tumbuhan', 'Tanaman, buah, dan hasil hutan Fakfak'],
      ['hewan', 'Hewan', 'Satwa darat dan laut'],
      ['budaya', 'Budaya', 'Istilah adat, tradisi, dan benda khas'],
      ['tempat', 'Tempat', 'Lokasi dan bangunan'],
      ['ungkapan', 'Ungkapan', 'Frasa pendek dan kalimat sehari-hari']
    ];
    sKat.getRange(2, 1, kats.length, 3).setValues(kats);
  }

  // Pengaturan Default
  if (sSet.getLastRow() === 1) {
    sSet.getRange(2, 1, 4, 3).setValues([
      ['ROOT_FOLDER_ID', rootId, 'ID folder utama Google Drive'],
      ['SPREADSHEET_ID', ss.getId(), 'ID Spreadsheet database'],
      ['AUDIO_FOLDER_ID', audioFolder.getId(), 'ID subfolder audio Google Drive'],
      ['AUDIO_FOLDER_URL', audioFolder.getUrl(), 'Tautan subfolder audio']
    ]);
  }

  // Seed Kosakata Awal (Hanya jika sheet Kamus kosong)
  if (sKamus.getLastRow() === 1) {
    const now = new Date().toISOString();
    const seeds = [
      ['KF-001', 'rereda pohi', 'selamat pagi', 're-re-da po-hi', 'Bahasa Iha', 'salam', 'Rereda pohi, Nia.', 'Selamat pagi, Bapak.', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-002', 'wewengka pohi', 'selamat siang', 'we-weng-ka po-hi', 'Bahasa Iha', 'salam', 'Wewengka pohi, No.', 'Selamat siang, Mama.', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-003', 'nimbit-nimbit pohi', 'selamat sore', 'nim-bit nim-bit po-hi', 'Bahasa Iha', 'salam', '', '', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-004', 'nahnaha pohi', 'selamat malam', 'nah-na-ha po-hi', 'Bahasa Iha', 'salam', '', '', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-005', 'tomang', 'noken / tas tradisional khas Fakfak', 'to-mang', 'Fakfak Umum (KBBI)', 'budaya', 'Mama bawa tomang ke pasar.', 'Mama membawa noken ke pasar.', '', '', '', 'terverifikasi', 'KBBI / Fakfak', 'admin', now, now, 'TIDAK'],
      ['KF-006', 'mondou', 'sukun hutan', 'mon-dou', 'Fakfak Umum (KBBI)', 'tumbuhan', 'Mondou makanan pokok tempo dulu di Jazirah Onim.', 'Sukun hutan menjadi makanan pokok masa lampau.', '', '', '', 'terverifikasi', 'KBBI / Fakfak', 'admin', now, now, 'TIDAK'],
      ['KF-007', 'hengki', 'pala', 'heng-ki', 'Bahasa Iha', 'tumbuhan', '', '', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-008', 'wiri', 'rumah', 'wi-ri', 'Bahasa Iha', 'tempat', 'On ma wiri wahangké.', 'Saya mau pulang ke rumah.', '', '', '', 'terverifikasi', 'Referensi Bahasa Iha', 'admin', now, now, 'TIDAK'],
      ['KF-009', 'heir', 'ikan', 'heir', 'Fakfak Umum', 'hewan', '', '', '', '', '', 'terverifikasi', 'Wikikamus Bahasa Fakfak', 'admin', now, now, 'TIDAK'],
      ['KF-010', 'mbiar', 'anjing', 'mbi-ar', 'Fakfak Umum', 'hewan', '', '', '', '', '', 'terverifikasi', 'Wikikamus Bahasa Fakfak', 'admin', now, now, 'TIDAK']
    ];
    sKamus.getRange(2, 1, seeds.length, kamusHeaders.length).setValues(seeds);
  }

  // Bersihkan cache lama agar langsung segar
  CacheService.getScriptCache().remove('KAMUS_ENTRIES_JSON_V1');

  const hasil = {
    ok: true,
    rootFolderName: rootFolder.getName(),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    audioFolderId: audioFolder.getId(),
    audioFolderUrl: audioFolder.getUrl(),
    pesan: 'Setup selesai! Lanjutkan ke Deploy -> Deployment baru -> Aplikasi web.'
  };
  Logger.log(JSON.stringify(hasil, null, 2));
  return hasil;
}

function ensureSheetSetup_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#065f46')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function sha256Setup_(password, salt) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + '::' + String(password),
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}
