/**
 * ============================================================
 * FILE 2: Kode.gs — Backend Super Cepat (Cache + Branding + Batch)
 * ============================================================
 */

const CACHE_KEY_ENTRIES = 'KAMUS_ENTRIES_JSON_V1';
const CACHE_KEY_BRANDING = 'KAMUS_BRANDING_JSON_V1';
const CACHE_TTL_SEC = 300; // 5 menit
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const KAMUS_HEADERS = [
  'id', 'kata_fakfak', 'arti_indonesia', 'pelafalan', 'dialek', 'kategori',
  'contoh_fakfak', 'contoh_indonesia', 'audio_file_id', 'audio_url', 'audio_nama',
  'status_verifikasi', 'sumber', 'dibuat_oleh', 'dibuat_pada', 'diperbarui_pada', 'dihapus'
];
const USER_HEADERS = ['id', 'username', 'nama', 'role', 'password_hash', 'salt', 'aktif', 'dibuat_pada'];

// ============================================================
// ENTRY POINT WEB APP & API JSON
// ============================================================

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.mode === 'ping') {
    const props = PropertiesService.getScriptProperties();
    return jsonOut_({
      ok: true,
      spreadsheetId: props.getProperty('SPREADSHEET_ID') || '',
      audioFolderId: props.getProperty('AUDIO_FOLDER_ID') || '',
      branding: getBrandingFast_(),
      serverTime: new Date().toISOString()
    });
  }
  const b = getBrandingFast_();
  const pageTitle = b.tab_title || b.app_title || 'Kamus Bahasa Fakfak – Indonesia';
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(pageTitle)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return jsonOut_(routeAction_(body.action, body));
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err.message || err) });
  }
}

function apiCall(action, payload) {
  try {
    return routeAction_(action, payload || {});
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

function routeAction_(action, body) {
  const t0 = Date.now();
  let res;
  switch (action) {
    case 'ping':
      res = {
        ok: true,
        spreadsheetId: PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || '',
        audioFolderId: PropertiesService.getScriptProperties().getProperty('AUDIO_FOLDER_ID') || '',
        branding: getBrandingFast_()
      };
      break;
    case 'bootstrap':
      res = {
        ok: true,
        entries: getEntriesFast_(false),
        branding: getBrandingFast_(),
        serverTime: new Date().toISOString(),
        audioFolderId: PropertiesService.getScriptProperties().getProperty('AUDIO_FOLDER_ID') || ''
      };
      break;
    case 'login':
      res = login_(body.username, body.password);
      break;
    case 'getEntries':
      res = { ok: true, entries: getEntriesFast_(Boolean(body.includeDeleted)), serverTime: new Date().toISOString() };
      break;
    case 'getAudioData':
      res = getAudioData_(body.fileId);
      break;
    case 'saveEntry':
      res = withAuth_(body.token, (s) => withLock_(() => saveEntry_(body.entry, s)));
      break;
    case 'deleteEntry':
      res = withAuth_(body.token, (s) => withLock_(() => deleteEntry_(body.id, s)));
      break;
    case 'verifyEntry':
      res = withAdmin_(body.token, (s) => withLock_(() => verifyEntry_(body.id, body.status || 'terverifikasi', s)));
      break;
    case 'bulkImport':
      res = withAuth_(body.token, (s) => withLock_(() => bulkImport_(body.entries, body.duplicateMode || 'skip', s)));
      break;
    case 'saveBranding':
      res = withAdmin_(body.token, (s) => withLock_(() => saveBranding_(body.branding || {}, s)));
      break;
    case 'getUsers':
      res = withAdmin_(body.token, () => ({ ok: true, users: getUsersPublic_() }));
      break;
    case 'saveUser':
      res = withAdmin_(body.token, (s) => withLock_(() => saveUser_(body.user, s)));
      break;
    case 'deleteUser':
      res = withAdmin_(body.token, (s) => withLock_(() => deleteUser_(body.id, s)));
      break;
    case 'syncBatch':
      res = withAuth_(body.token, (s) => withLock_(() => syncBatch_(body.queue || [], s)));
      break;
    default:
      res = { ok: false, error: 'Aksi tidak dikenal: ' + action };
  }
  if (res && typeof res === 'object') res.ms = Date.now() - t0;
  return res;
}

// ============================================================
// KONEKSI CEPAT SPREADSHEET & CACHE
// ============================================================

let _cachedSS = null;
function getDB_() {
  if (_cachedSS) return _cachedSS;
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!ssId) throw new Error('Database belum disetup! Jalankan fungsi setupAplikasi() di file Setup.gs terlebih dahulu.');
  _cachedSS = SpreadsheetApp.openById(ssId);
  return _cachedSS;
}

function getAudioFolder_() {
  const folderId = PropertiesService.getScriptProperties().getProperty('AUDIO_FOLDER_ID');
  if (!folderId) throw new Error('Folder audio belum disetup. Jalankan setupAplikasi().');
  return DriveApp.getFolderById(folderId);
}

function getBrandingFast_() {
  const defaults = {
    app_title: 'Kamus Fakfak – Indonesia',
    app_subtitle: 'Cepat • Ringan • Google Sheets & Drive Audio',
    tab_title: 'Kamus Bahasa Fakfak – Indonesia',
    logo_data: '',
    logo_url: ''
  };
  const cache = CacheService.getScriptCache();
  const cached = cache.get(CACHE_KEY_BRANDING);
  if (cached) {
    try { return Object.assign({}, defaults, JSON.parse(cached)); } catch (e) {}
  }

  try {
    const sheet = getDB_().getSheetByName('Pengaturan');
    if (sheet && sheet.getLastRow() >= 2) {
      const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
      const map = {};
      rows.forEach((r) => { if (r[0]) map[String(r[0])] = String(r[1] || ''); });
      const b = {
        app_title: map.APP_TITLE || defaults.app_title,
        app_subtitle: map.APP_SUBTITLE || defaults.app_subtitle,
        tab_title: map.TAB_TITLE || map.APP_TITLE || defaults.tab_title,
        logo_data: map.APP_LOGO_DATA || '',
        logo_url: map.APP_LOGO_URL || ''
      };
      try {
        const json = JSON.stringify(b);
        if (json.length < 95000) cache.put(CACHE_KEY_BRANDING, json, CACHE_TTL_SEC);
      } catch (e) {}
      return b;
    }
  } catch (e) {}
  return defaults;
}

function setSettingKey_(sheet, key, value, desc) {
  if (sheet.getLastRow() >= 2) {
    const keys = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === key) {
        sheet.getRange(i + 2, 2, 1, 2).setValues([[value, desc || '']]);
        return;
      }
    }
  }
  sheet.appendRow([key, value, desc || '']);
}

function saveBranding_(branding, session) {
  const sheet = getDB_().getSheetByName('Pengaturan');
  if (!sheet) return { ok: false, error: 'Sheet Pengaturan tidak ditemukan.' };

  const appTitle = String(branding.app_title || 'Kamus Fakfak – Indonesia').trim();
  const appSubtitle = String(branding.app_subtitle || '').trim();
  const tabTitle = String(branding.tab_title || appTitle).trim();
  let logoData = String(branding.logo_data || '');
  let logoUrl = String(branding.logo_url || '');

  // Jika admin mengunggah logo baru (data URI base64), simpan juga ke Drive Folder Utama
  if (logoData && logoData.indexOf('data:image/') === 0 && branding.upload_new_logo) {
    try {
      const mimeMatch = logoData.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      const ext = mime.split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg');
      const rawB64 = logoData.replace(/^data:[^;]+;base64,/, '');
      const bytes = Utilities.base64Decode(rawB64);
      const rootId = PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID');
      const folder = rootId ? DriveApp.getFolderById(rootId) : getAudioFolder_();
      const file = folder.createFile(Utilities.newBlob(bytes, mime, 'logo_kamus_fakfak.' + ext));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      logoUrl = 'https://drive.google.com/uc?export=view&id=' + file.getId();
    } catch (e) {}
  }

  // Batas sel Google Sheets = 50.000 karakter; logo dikompres kecil di client agar aman
  const safeLogoData = logoData.length < 48000 ? logoData : '';

  setSettingKey_(sheet, 'APP_TITLE', appTitle, 'Judul header aplikasi');
  setSettingKey_(sheet, 'APP_SUBTITLE', appSubtitle, 'Subjudul header aplikasi');
  setSettingKey_(sheet, 'TAB_TITLE', tabTitle, 'Nama tab browser / link preview');
  setSettingKey_(sheet, 'APP_LOGO_DATA', safeLogoData, 'Logo terkompresi (offline-ready)');
  setSettingKey_(sheet, 'APP_LOGO_URL', logoUrl, 'Tautan logo Google Drive');

  CacheService.getScriptCache().remove(CACHE_KEY_BRANDING);
  log_('UBAH_BRANDING', session.username, 1, appTitle);

  return {
    ok: true,
    branding: {
      app_title: appTitle,
      app_subtitle: appSubtitle,
      tab_title: tabTitle,
      logo_data: safeLogoData,
      logo_url: logoUrl
    }
  };
}

function getEntriesFast_(includeDeleted) {
  const cache = CacheService.getScriptCache();
  if (!includeDeleted) {
    const cached = cache.get(CACHE_KEY_ENTRIES);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) {}
    }
  }

  const sheet = getDB_().getSheetByName('Kamus');
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, KAMUS_HEADERS.length).getValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    const isDel = String(r[16] || '').toUpperCase() === 'YA';
    if (isDel && !includeDeleted) continue;
    list.push({
      id: String(r[0]),
      kata_fakfak: String(r[1] || ''),
      arti_indonesia: String(r[2] || ''),
      pelafalan: String(r[3] || ''),
      dialek: String(r[4] || 'Bahasa Iha'),
      kategori: String(r[5] || 'ungkapan'),
      contoh_fakfak: String(r[6] || ''),
      contoh_indonesia: String(r[7] || ''),
      audio_file_id: String(r[8] || ''),
      audio_url: String(r[9] || ''),
      audio_nama: String(r[10] || ''),
      status_verifikasi: String(r[11] || 'terverifikasi'),
      sumber: String(r[12] || ''),
      dibuat_oleh: String(r[13] || ''),
      dibuat_pada: String(r[14] || ''),
      diperbarui_pada: String(r[15] || ''),
      dihapus: isDel
    });
  }

  if (!includeDeleted) {
    try {
      const json = JSON.stringify(list);
      if (json.length < 95000) cache.put(CACHE_KEY_ENTRIES, json, CACHE_TTL_SEC);
    } catch (e) {}
  }
  return list;
}

function clearEntriesCache_() {
  try { CacheService.getScriptCache().remove(CACHE_KEY_ENTRIES); } catch (e) {}
}

// ============================================================
// AUTENTIKASI & ROLE
// ============================================================

function login_(username, password) {
  const uname = String(username || '').trim().toLowerCase();
  const pass = String(password || '');
  if (!uname || !pass) return { ok: false, error: 'Username dan password wajib diisi.' };
  const sheet = getDB_().getSheetByName('Pengguna');
  if (!sheet || sheet.getLastRow() < 2) return { ok: false, error: 'Sheet Pengguna belum tersedia.' };
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, USER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[1] || '').trim().toLowerCase() === uname) {
      if (String(r[6] || 'YA').toUpperCase() === 'TIDAK') return { ok: false, error: 'Akun dinonaktifkan.' };
      if (sha256_(pass, String(r[5])) !== String(r[4])) return { ok: false, error: 'Password salah.' };
      const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
      const user = { userId: String(r[0]), username: String(r[1]), nama: String(r[2]), role: String(r[3]), expiresAt: Date.now() + TOKEN_TTL_MS };
      PropertiesService.getScriptProperties().setProperty('TOK_' + token, JSON.stringify(user));
      return { ok: true, token: token, user: user };
    }
  }
  return { ok: false, error: 'Username tidak ditemukan.' };
}

function verifyToken_(token) {
  if (!token) return null;
  const raw = PropertiesService.getScriptProperties().getProperty('TOK_' + token);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (Date.now() > d.expiresAt) {
      PropertiesService.getScriptProperties().deleteProperty('TOK_' + token);
      return null;
    }
    return d;
  } catch (e) { return null; }
}

function withAuth_(token, fn) {
  const s = verifyToken_(token);
  if (!s) return { ok: false, error: 'Sesi berakhir. Silakan masuk kembali.', code: 'AUTH_REQUIRED' };
  return fn(s);
}

function withAdmin_(token, fn) {
  const s = verifyToken_(token);
  if (!s) return { ok: false, error: 'Sesi berakhir. Silakan masuk kembali.', code: 'AUTH_REQUIRED' };
  if (s.role !== 'admin') return { ok: false, error: 'Aksi ini khusus Admin.' };
  return fn(s);
}

// ============================================================
// CRUD KAMUS
// ============================================================

function trashDriveFileSafe_(fileId) {
  if (!fileId) return false;
  try {
    DriveApp.getFileById(String(fileId)).setTrashed(true);
    try { CacheService.getScriptCache().remove('AUD_' + fileId); } catch (e) {}
    return true;
  } catch (e) {
    return false;
  }
}

function buildWordAudioName_(kata, originalName, mimeType) {
  const base = String(kata || 'audio')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'audio';
  let ext = 'mp3';
  if (originalName && String(originalName).indexOf('.') !== -1) {
    const rawExt = String(originalName).split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (['mp3', 'm4a', 'wav', 'ogg', 'webm', 'aac'].indexOf(rawExt) !== -1) ext = rawExt;
  } else if (mimeType) {
    const m = String(mimeType).toLowerCase();
    if (m.indexOf('webm') !== -1) ext = 'webm';
    else if (m.indexOf('ogg') !== -1) ext = 'ogg';
    else if (m.indexOf('wav') !== -1) ext = 'wav';
    else if (m.indexOf('mp4') !== -1 || m.indexOf('m4a') !== -1) ext = 'm4a';
    else ext = 'mp3';
  }
  return base + '.' + ext;
}

function getAudioData_(fileId) {
  const fid = String(fileId || '').trim();
  if (!fid) return { ok: false, error: 'ID file audio kosong.' };
  const cache = CacheService.getScriptCache();
  const cKey = 'AUD_' + fid;
  const cached = cache.get(cKey);
  if (cached) return { ok: true, dataUrl: cached, cached: true };

  try {
    const file = DriveApp.getFileById(fid);
    const blob = file.getBlob();
    const mime = blob.getContentType() || 'audio/mpeg';
    const b64 = Utilities.base64Encode(blob.getBytes());
    const dataUrl = 'data:' + mime + ';base64,' + b64;
    if (dataUrl.length < 95000) {
      try { cache.put(cKey, dataUrl, 21600); } catch (e) {} // cache 6 jam
    }
    return { ok: true, dataUrl: dataUrl, mimeType: mime, fileName: file.getName() };
  } catch (e) {
    return { ok: false, error: 'Gagal memuat file audio dari Drive: ' + (e.message || e) };
  }
}

function saveEntry_(entry, session) {
  if (!entry || !entry.kata_fakfak || !entry.arti_indonesia) {
    return { ok: false, error: 'Kata Fakfak dan arti Indonesia wajib diisi.' };
  }
  const sheet = getDB_().getSheetByName('Kamus');
  const now = new Date().toISOString();

  let id = String(entry.id || '').trim();
  const isNew = !id || id.indexOf('OFF-') === 0;
  let rowIndex = -1;

  if (!isNew && sheet.getLastRow() >= 2) {
    const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === id) { rowIndex = i + 2; break; }
    }
  }

  const prev = (rowIndex !== -1) ? sheet.getRange(rowIndex, 1, 1, KAMUS_HEADERS.length).getValues()[0] : null;
  const oldFileId = prev ? String(prev[8] || '') : '';

  let audioFileId = prev ? String(prev[8] || '') : String(entry.audio_file_id || '');
  let audioUrl = prev ? String(prev[9] || '') : String(entry.audio_url || '');
  let audioNama = prev ? String(prev[10] || '') : String(entry.audio_nama || '');

  // Jika user menekan "Hapus Audio" pada kata ini -> hapus file lama di Drive
  if (entry.remove_audio) {
    if (oldFileId) trashDriveFileSafe_(oldFileId);
    audioFileId = '';
    audioUrl = '';
    audioNama = '';
  }

  // Jika ada audio baru (upload/rekam ulang) -> hapus file lama dulu, lalu simpan baru dengan nama kata Fakfak
  if (entry.audio_base64) {
    if (oldFileId) trashDriveFileSafe_(oldFileId);
    const targetName = buildWordAudioName_(entry.kata_fakfak, entry.audio_nama, entry.audio_mime);
    const up = uploadAudioBlob_(targetName, entry.audio_mime || 'audio/mpeg', entry.audio_base64);
    audioFileId = up.fileId;
    audioUrl = up.url;
    audioNama = up.fileName;
  }

  if (isNew || rowIndex === -1) {
    id = genId_('KF');
    const row = [
      id, String(entry.kata_fakfak).trim(), String(entry.arti_indonesia).trim(),
      String(entry.pelafalan || '').trim(), String(entry.dialek || 'Bahasa Iha').trim(),
      String(entry.kategori || 'ungkapan').trim(), String(entry.contoh_fakfak || '').trim(),
      String(entry.contoh_indonesia || '').trim(), audioFileId, audioUrl, audioNama,
      session.role === 'admin' ? 'terverifikasi' : 'menunggu',
      String(entry.sumber || session.nama).trim(), session.username, now, now, 'TIDAK'
    ];
    sheet.appendRow(row);
    clearEntriesCache_();
    log_('TAMBAH', session.username, 1, id + ': ' + entry.kata_fakfak + (audioNama ? ' [' + audioNama + ']' : ''));
    return { ok: true, id: id, tempId: isNew ? entry.id : '', entry: toObj_(KAMUS_HEADERS, row) };
  }

  const updated = [
    id, String(entry.kata_fakfak).trim(), String(entry.arti_indonesia).trim(),
    String(entry.pelafalan !== undefined ? entry.pelafalan : prev[3]).trim(),
    String(entry.dialek || prev[4] || 'Bahasa Iha').trim(),
    String(entry.kategori || prev[5] || 'ungkapan').trim(),
    String(entry.contoh_fakfak !== undefined ? entry.contoh_fakfak : prev[6]).trim(),
    String(entry.contoh_indonesia !== undefined ? entry.contoh_indonesia : prev[7]).trim(),
    audioFileId, audioUrl, audioNama,
    session.role === 'admin' ? (entry.status_verifikasi || prev[11] || 'terverifikasi') : (prev[11] || 'menunggu'),
    String(entry.sumber || prev[12] || session.nama).trim(), prev[13] || session.username, prev[14] || now, now, 'TIDAK'
  ];
  sheet.getRange(rowIndex, 1, 1, KAMUS_HEADERS.length).setValues([updated]);
  clearEntriesCache_();
  log_('EDIT', session.username, 1, id + ': ' + entry.kata_fakfak + (audioNama ? ' [' + audioNama + ']' : ''));
  return { ok: true, id: id, entry: toObj_(KAMUS_HEADERS, updated) };
}

function deleteEntry_(id, session) {
  const sheet = getDB_().getSheetByName('Kamus');
  if (!sheet || sheet.getLastRow() < 2) return { ok: false, error: 'Data tidak ditemukan.' };
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, KAMUS_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      const audioFileId = String(rows[i][8] || '');
      if (audioFileId) trashDriveFileSafe_(audioFileId);
      sheet.getRange(i + 2, 9, 1, 3).setValues([['', '', '']]);
      sheet.getRange(i + 2, 16, 1, 2).setValues([[new Date().toISOString(), 'YA']]);
      clearEntriesCache_();
      log_('HAPUS', session.username, 1, id + (audioFileId ? ' (audio dihapus)' : ''));
      return { ok: true, id: id };
    }
  }
  return { ok: false, error: 'ID tidak ditemukan: ' + id };
}

function verifyEntry_(id, status, session) {
  const sheet = getDB_().getSheetByName('Kamus');
  if (!sheet || sheet.getLastRow() < 2) return { ok: false, error: 'Data tidak ditemukan.' };
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      sheet.getRange(i + 2, 12).setValue(status);
      sheet.getRange(i + 2, 16).setValue(new Date().toISOString());
      clearEntriesCache_();
      log_('VERIFIKASI', session.username, 1, id + ' -> ' + status);
      return { ok: true, id: id, status: status };
    }
  }
  return { ok: false, error: 'Entri tidak ditemukan.' };
}

function bulkImport_(entries, duplicateMode, session) {
  if (!Array.isArray(entries) || entries.length === 0) return { ok: false, error: 'Data kosong.' };
  const sheet = getDB_().getSheetByName('Kamus');
  const now = new Date().toISOString();
  const lastRow = sheet.getLastRow();
  const allRows = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, KAMUS_HEADERS.length).getValues() : [];
  const keyMap = {};
  for (let i = 0; i < allRows.length; i++) keyMap[dedupKey_(allRows[i][1], allRows[i][4])] = i;

  const toAppend = [];
  let created = 0, updated = 0, skipped = 0, dirty = false;

  for (let i = 0; i < entries.length; i++) {
    const it = entries[i];
    const kata = String(it.kata_fakfak || '').trim();
    const arti = String(it.arti_indonesia || '').trim();
    if (!kata || !arti) { skipped++; continue; }
    const dialek = String(it.dialek || 'Bahasa Iha').trim();
    const key = dedupKey_(kata, dialek);
    if (keyMap[key] !== undefined) {
      if (duplicateMode === 'update') {
        const idx = keyMap[key];
        allRows[idx][2] = arti;
        if (it.pelafalan) allRows[idx][3] = String(it.pelafalan).trim();
        if (it.kategori) allRows[idx][5] = String(it.kategori).trim();
        allRows[idx][15] = now; allRows[idx][16] = 'TIDAK';
        dirty = true; updated++;
      } else { skipped++; }
      continue;
    }
    toAppend.push([
      genId_('KF'), kata, arti, String(it.pelafalan || '').trim(), dialek,
      String(it.kategori || 'ungkapan').trim(), String(it.contoh_fakfak || '').trim(),
      String(it.contoh_indonesia || '').trim(), '', '', '',
      session.role === 'admin' ? 'terverifikasi' : 'menunggu',
      String(it.sumber || 'Input Kolektif').trim(), session.username, now, now, 'TIDAK'
    ]);
    created++;
  }
  if (dirty && allRows.length > 0) sheet.getRange(2, 1, allRows.length, KAMUS_HEADERS.length).setValues(allRows);
  if (toAppend.length > 0) sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, KAMUS_HEADERS.length).setValues(toAppend);
  clearEntriesCache_();
  log_('IMPOR_KOLEKTIF', session.username, created + updated, 'baru:' + created + ' ubah:' + updated + ' lewati:' + skipped);
  return { ok: true, created: created, updated: updated, skipped: skipped };
}

function syncBatch_(queue, session) {
  const results = [];
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    if (q.op === 'save') {
      const r = saveEntry_(q.payload, session);
      results.push({ queueId: q.queueId, ok: r.ok, id: r.id, entry: r.entry });
    } else if (q.op === 'delete') {
      const r = deleteEntry_(q.payload.id, session);
      results.push({ queueId: q.queueId, ok: r.ok });
    }
  }
  clearEntriesCache_();
  return { ok: true, results: results, branding: getBrandingFast_(), serverTime: new Date().toISOString() };
}

function getUsersPublic_() {
  const sheet = getDB_().getSheetByName('Pengguna');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, USER_HEADERS.length).getValues().map(function (r) {
    return { id: String(r[0]), username: String(r[1]), nama: String(r[2]), role: String(r[3]), aktif: String(r[6]) !== 'TIDAK' };
  });
}

function saveUser_(user, session) {
  if (!user || !user.username || !user.nama) return { ok: false, error: 'Username dan nama wajib diisi.' };
  const sheet = getDB_().getSheetByName('Pengguna');
  const uname = String(user.username).trim().toLowerCase();
  const origId = String(user.original_id || '').trim();
  const desiredId = String(user.id || '').trim();
  const rows = sheet.getLastRow() >= 2 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, USER_HEADERS.length).getValues() : [];

  let editRowIndex = -1;
  for (let i = 0; i < rows.length; i++) {
    const rowId = String(rows[i][0] || '').trim();
    const rowUser = String(rows[i][1] || '').trim().toLowerCase();
    if (origId && rowId === origId) {
      editRowIndex = i;
      continue;
    }
    if (rowUser === uname) return { ok: false, error: 'Username "' + uname + '" sudah dipakai user lain.' };
    if (desiredId && rowId === desiredId) return { ok: false, error: 'User ID "' + desiredId + '" sudah dipakai user lain.' };
  }

  // Mode EDIT user yang sudah ada (termasuk ganti User ID, username, nama, role, password, aktif)
  if (editRowIndex !== -1) {
    const existing = rows[editRowIndex];
    const finalId = desiredId || String(existing[0]);
    const salt = user.password ? Utilities.getUuid() : String(existing[5]);
    const hash = user.password ? sha256_(user.password, salt) : String(existing[4]);
    const aktif = user.aktif === false ? 'TIDAK' : 'YA';
    const updatedRow = [
      finalId,
      uname,
      String(user.nama).trim(),
      String(user.role || existing[3] || 'kontributor'),
      hash,
      salt,
      aktif,
      existing[7] || new Date().toISOString()
    ];
    sheet.getRange(editRowIndex + 2, 1, 1, USER_HEADERS.length).setValues([updatedRow]);
    log_('EDIT_USER', session.username, 1, finalId + ' (' + uname + ')');
    return { ok: true, id: finalId, users: getUsersPublic_() };
  }

  // Mode TAMBAH user baru
  const newId = desiredId || genId_('USR');
  const salt = Utilities.getUuid();
  const aktif = user.aktif === false ? 'TIDAK' : 'YA';
  sheet.appendRow([newId, uname, String(user.nama).trim(), String(user.role || 'kontributor'), sha256_(user.password || '123456', salt), salt, aktif, new Date().toISOString()]);
  log_('TAMBAH_USER', session.username, 1, newId + ' (' + uname + ')');
  return { ok: true, id: newId, users: getUsersPublic_() };
}

function deleteUser_(id, session) {
  if (id === session.userId) return { ok: false, error: 'Tidak bisa menghapus akun sendiri.' };
  const sheet = getDB_().getSheetByName('Pengguna');
  if (!sheet || sheet.getLastRow() < 2) return { ok: false, error: 'User tidak ditemukan.' };
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      sheet.deleteRow(i + 2);
      log_('HAPUS_USER', session.username, 1, id);
      return { ok: true, users: getUsersPublic_() };
    }
  }
  return { ok: false, error: 'User tidak ditemukan.' };
}

function uploadAudioBlob_(fileName, mimeType, base64Data) {
  const folder = getAudioFolder_();
  const clean = String(base64Data).replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(clean);
  const safe = safeName_(fileName);
  const file = folder.createFile(Utilities.newBlob(bytes, mimeType || 'audio/webm', safe));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const fid = file.getId();
  return { fileId: fid, fileName: safe, url: 'https://drive.google.com/uc?export=download&id=' + fid };
}

function log_(aksi, user, jml, ket) {
  try { getDB_().getSheetByName('Log_Sinkronisasi').appendRow([new Date().toISOString(), aksi, user, jml, ket || '']); } catch (e) {}
}
function sha256_(pw, salt) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + '::' + String(pw), Utilities.Charset.UTF_8);
  return b.map((x) => { const v = (x < 0 ? x + 256 : x).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}
function genId_(p) { return p + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(Math.random() * 900 + 100); }
function dedupKey_(a, b) { return String(a || '').trim().toLowerCase() + '||' + String(b || '').trim().toLowerCase(); }
function safeName_(s) { return String(s || 'audio').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80); }
function toObj_(h, r) { const o = {}; for (let i = 0; i < h.length; i++) o[h[i]] = r[i] !== undefined ? r[i] : ''; return o; }
function withLock_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(15000);
  try { return fn(); } finally { l.releaseLock(); }
}
function jsonOut_(p) {
  return ContentService.createTextOutput(JSON.stringify(p)).setMimeType(ContentService.MimeType.JSON);
}
