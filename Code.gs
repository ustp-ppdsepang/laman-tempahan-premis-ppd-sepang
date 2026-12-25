/**
 * RuangKita@PPDSepang — Sistem Tempahan Premis PPD Sepang
 * Google Apps Script Web App (dipasang pada Google Sheet tempahan sedia ada)
 *
 * Peraturan utama:
 *  1. Tiada tempahan bertindan bagi bilik yang sama pada tarikh yang sama
 *     (kecuali 12 Mac 2025: dibenarkan jika masa tidak bertindan).
 *  2. Jumlah peserta di PKG SALAK tidak melebihi 35 orang bagi satu tarikh (had parkir SK Salak).
 *
 * Semua data lama dalam tab "Form Responses 1" dibaca terus — tiada salinan berasingan.
 */

// ===================== TETAPAN =====================
var CONFIG = {
  // Biarkan '[UNTUK DIISI]' jika skrip dipasang melalui Extensions → Apps Script pada sheet tempahan
  // (sheet itu digunakan secara automatik). Isi ID sheet hanya jika skrip ini projek berasingan.
  SPREADSHEET_ID: '[UNTUK DIISI]',
  SHEET_NAME: 'Sheet1',   // jika tiada, tab pertama digunakan
  NAMA_SISTEM: 'RuangKita@PPDSepang',
  HAD_PESERTA_PKG_SALAK: 35,
  // false = bilik sama + tarikh sama terus disekat walaupun masa berbeza (KEPUTUSAN PPD)
  // true  = bilik sama + tarikh sama dibenarkan jika masa TIDAK bertindan
  SEMAK_MASA: false,
  // Tarikh pengecualian: bilik sama pada tarikh sama dibenarkan jika masa tidak bertindan
  TARIKH_PENGECUALIAN: ['2025-03-12'],
  FOLDER_SURAT: 'Surat Permohonan - RuangKita@PPDSepang',
  SAIZ_MAKS_SURAT_MB: 5,
  // Kaunter pertanyaan (bot): maklumat hubungan yang dipaparkan. Biarkan '' jika tiada.
  KONTAK_UNIT: 'Unit Sumber dan Teknologi Pendidikan (USTP), PPD Sepang',
  KONTAK_TELEFON: '',   // cth. '03-1234 5678'
  KONTAK_EMEL: '',      // cth. 'nama@moe-dl.edu.my'
  // Log masuk: domain e-mel DELIMa dan senarai e-mel admin (huruf kecil).
  // Disyorkan: simpan e-mel admin dalam Project Settings > Script Properties,
  // property ADMIN_EMEL (dipisahkan koma), supaya tidak hilang apabila kod ditampal semula.
  DOMAIN_DELIMA: 'moe-dl.edu.my',
  ADMIN_EMEL: [
    // '[UNTUK DIISI]@moe-dl.edu.my',
  ]
};

// Senarai premis rasmi. Bilik dalam data lama yang tiada di sini tetap dipaparkan.
var PREMIS = {
  'BILIK SEMINAR GEMILANG PURI': [],      // sama dengan "Bilik Mesyuarat Gemilang Puri"
  'BILIK MESYUARAT KAYANGAN BUDI': [],    // sama dengan "Bilik Seminar Kayangan Budi"
  'BILIK MESYUARAT PURNAMA SARI': [],
  'BILIK PERBINCANGAN MASDOR': [],
  'PKG SALAK': [
    'BILIK MESYUARAT (15 ORANG)',
    'BILIK SEMINAR (30 ORANG)',
    'BILIK RAKAMAN VIDEO',
    'BILIK RAKAMAN AUDIO',
    'RUANG REHAT',
    'RUANG RUJUKAN'
  ],
  'PKG SG PELEK': [
    'BILIK SEMINAR (50 ORANG)'   // PKG Sg Pelek hanya ada satu bilik
  ]
};

// Lajur sheet (indeks bermula 0) — ikut susunan Google Form asal
var COL = {
  TIMESTAMP: 0, NAMA: 1, TELEFON: 2, EMEL: 3, ORGANISASI: 4, UNIT: 5, DAERAH: 6,
  SESI: 7, TARIKH_MULA: 8, TARIKH_TAMAT: 9, MASA_MULA: 10, MASA_TAMAT: 11,
  TEMPAT: 12, BILIK_PKG: 13, TUJUAN: 14, PROGRAM: 15, PESERTA: 16, SURAT: 17, CATATAN: 18,
  STATUS: 19   // lajur T: diisi oleh admin, cth. "BATAL | sebab | oleh | tarikh". Kosong = aktif.
};

// ===================== WEB APP =====================
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(CONFIG.NAMA_SISTEM + ' | Tempahan Premis PPD Sepang')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Data untuk laman: semua tempahan (tanpa telefon & e-mel) + konfigurasi. */
function getAppData() {
  return {
    config: {
      nama: CONFIG.NAMA_SISTEM,
      hadSalak: CONFIG.HAD_PESERTA_PKG_SALAK,
      semakMasa: CONFIG.SEMAK_MASA,
      pengecualian: CONFIG.TARIKH_PENGECUALIAN,
      kontak: { unit: CONFIG.KONTAK_UNIT, telefon: CONFIG.KONTAK_TELEFON, emel: CONFIG.KONTAK_EMEL }
    },
    premis: PREMIS,
    pengguna: whoAmI(),
    tempahan: readBookings_(),
    dikemaskini: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'dd/MM/yyyy HH:mm')
  };
}

/** Hantar tempahan baharu. Disemak semula di pelayan dengan kunci supaya tiada dua tempahan serentak bertindan. */
function submitBooking(form) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { ok: false, errors: ['Sistem sedang sibuk. Sila cuba semula sebentar lagi.'] };
  }
  try {
    var b = sanitize_(form);
    var errors = validateBasic_(b);
    if (errors.length) return { ok: false, errors: errors };

    var existing = readBookings_();
    var check = checkRules_(b, existing);
    if (check.errors.length) return { ok: false, errors: check.errors };

    var suratUrl = '';
    if (form.surat && form.surat.data) {
      suratUrl = saveLetter_(form.surat, b);
    }

    var sh = getSheet_();
    var row = new Array(19);
    for (var i = 0; i < row.length; i++) row[i] = '';
    row[COL.TIMESTAMP] = new Date();
    row[COL.NAMA] = b.nama;
    row[COL.TELEFON] = "'" + b.telefon;
    row[COL.EMEL] = b.emel;
    row[COL.ORGANISASI] = b.organisasi;
    row[COL.UNIT] = b.unit;
    row[COL.DAERAH] = b.daerah;
    row[COL.SESI] = sesiFromTimes_(b.masaMula, b.masaTamat);
    row[COL.TARIKH_MULA] = toSheetDate_(b.tarikhMula);
    row[COL.TARIKH_TAMAT] = toSheetDate_(b.tarikhTamat);
    row[COL.MASA_MULA] = b.masaMula + ':00';
    row[COL.MASA_TAMAT] = b.masaTamat + ':00';
    row[COL.TEMPAT] = b.tempat;
    row[COL.BILIK_PKG] = b.bilik.join(', ');
    row[COL.TUJUAN] = b.tujuan;
    row[COL.PROGRAM] = b.program;
    row[COL.PESERTA] = b.peserta;
    row[COL.SURAT] = suratUrl;
    row[COL.CATATAN] = b.catatan;
    sh.appendRow(row);
    SpreadsheetApp.flush();
    var newId = sh.getLastRow();

    return {
      ok: true,
      id: newId,
      adaSurat: !!suratUrl,
      mula: b.tarikhMula,
      mesej: 'Tempahan berjaya direkodkan.',
      ringkasan: {
        program: b.program, tempat: b.tempat, bilik: b.bilik.join(', '),
        tarikh: b.tarikhMula === b.tarikhTamat ? b.tarikhMula : b.tarikhMula + ' hingga ' + b.tarikhTamat,
        masa: b.masaMula + ' - ' + b.masaTamat, peserta: b.peserta
      }
    };
  } catch (e) {
    return { ok: false, errors: ['Ralat sistem: ' + e.message] };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Muat naik surat permohonan SELEPAS tempahan dibuat (pilihan).
 * Pengesahan: e-mel rasmi mesti sama dengan e-mel semasa tempahan dibuat.
 * req = { id, mula, program, emel, surat:{name,type,data} }
 */
function uploadLetter(req) {
  req = req || {};
  if (!req.surat || !req.surat.data) return { ok: false, errors: ['Sila pilih fail surat.'] };
  var emel = String(req.emel || '').trim().toLowerCase();
  if (!emel) return { ok: false, errors: ['Sila masukkan e-mel rasmi yang digunakan semasa tempahan.'] };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, errors: ['Sistem sedang sibuk. Sila cuba semula.'] };
  try {
    var sh = getSheet_();
    var row = findBookingRow_(sh, req);
    if (!row) return { ok: false, errors: ['Tempahan tidak ditemui. Sila muat semula laman dan cuba lagi.'] };
    var rowEmel = String(sh.getRange(row, COL.EMEL + 1).getDisplayValue()).trim().toLowerCase();
    if (rowEmel !== emel && !whoAmI().admin) return { ok: false, errors: ['E-mel tidak sepadan dengan e-mel pemohon bagi tempahan ini.'] };
    var url = saveLetter_(req.surat, { tarikhMula: String(req.mula || ''), program: String(req.program || '') });
    sh.getRange(row, COL.SURAT + 1).setValue(url);
    SpreadsheetApp.flush();
    return { ok: true, mesej: 'Surat permohonan berjaya dimuat naik.' };
  } catch (e) {
    return { ok: false, errors: ['Ralat sistem: ' + e.message] };
  } finally {
    lock.releaseLock();
  }
}

/** Cari baris tempahan: guna nombor baris, sahkan program & tarikh; jika baris beralih, cari semula. */
function findBookingRow_(sh, req) {
  var prog = String(req.program || '').trim().toUpperCase();
  var mula = String(req.mula || '');
  var tz = 'Asia/Kuala_Lumpur';
  var matches = function (r) {
    if (r < 2 || r > sh.getLastRow()) return false;
    var rng = sh.getRange(r, 1, 1, 19);
    var v = rng.getValues()[0], d = rng.getDisplayValues()[0];
    return String(d[COL.PROGRAM]).trim().toUpperCase() === prog &&
      parseDate_(v[COL.TARIKH_MULA], d[COL.TARIKH_MULA], tz) === mula;
  };
  var id = parseInt(req.id, 10);
  if (id && matches(id)) return id;
  var all = readBookings_();
  for (var i = 0; i < all.length; i++) {
    if (all[i].program.toUpperCase() === prog && all[i].mula === mula) return all[i].id;
  }
  return 0;
}

/** Semakan pantas dari borang (tanpa simpan). */
function previewCheck(form) {
  var b = sanitize_(form);
  var errors = validateBasic_(b);
  if (errors.length) return { ok: false, errors: errors };
  var check = checkRules_(b, readBookings_());
  return { ok: check.errors.length === 0, errors: check.errors, info: check.info };
}

// ===================== LOG MASUK & ADMIN =====================
/** Pengguna semasa (akaun Google yang membuka laman). */
function whoAmI() {
  var emel = '';
  try { emel = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase(); } catch (e) {}
  var dom = '@' + CONFIG.DOMAIN_DELIMA.toLowerCase();
  return { emel: emel, delima: !!emel && emel.slice(-dom.length) === dom, admin: isAdmin_(emel), domain: CONFIG.DOMAIN_DELIMA };
}

function isAdmin_(emel) {
  emel = String(emel || '').trim().toLowerCase();
  if (!emel) return false;
  return adminList_().indexOf(emel) >= 0;
}

/** Senarai admin: CONFIG.ADMIN_EMEL + Script Property ADMIN_EMEL (dipisahkan koma/baris). */
function adminList_() {
  var list = CONFIG.ADMIN_EMEL.slice();
  try {
    var prop = PropertiesService.getScriptProperties().getProperty('ADMIN_EMEL') || '';
    list = list.concat(prop.split(/[,;\s]+/));
  } catch (e) {}
  return list.map(function (x) { return String(x).trim().toLowerCase(); }).filter(function (x) { return x.indexOf('@') > 0; });
}

function requireAdmin_() {
  var u = whoAmI();
  if (!u.admin) throw new Error('Akses admin ditolak. Log masuk dengan e-mel DELIMa yang didaftarkan sebagai admin.');
  return u;
}

/** Data penuh untuk admin: termasuk telefon, e-mel, pautan surat, catatan dan tempahan dibatalkan. */
function getAdminData() {
  requireAdmin_();
  return { tempahan: readBookings_({ full: true }) };
}

/** Admin membatalkan tempahan. req = { id, program, mula, sebab } */
function adminCancel(req) {
  req = req || {};
  var u;
  try { u = requireAdmin_(); } catch (e) { return { ok: false, errors: [e.message] }; }
  var sebab = String(req.sebab || '').trim().slice(0, 300);
  if (!sebab) return { ok: false, errors: ['Sila nyatakan sebab pembatalan.'] };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, errors: ['Sistem sedang sibuk. Sila cuba semula.'] };
  try {
    var sh = getSheet_();
    ensureStatusCol_(sh);
    var row = findBookingRow_(sh, req);
    if (!row) return { ok: false, errors: ['Tempahan tidak ditemui. Sila muat semula dan cuba lagi.'] };
    var masa = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'dd/MM/yyyy HH:mm');
    sh.getRange(row, COL.STATUS + 1).setValue('BATAL | ' + sebab + ' | ' + u.emel + ' | ' + masa);
    SpreadsheetApp.flush();
    return { ok: true, mesej: 'Tempahan telah dibatalkan. Bilik kini kosong untuk tarikh tersebut.' };
  } catch (e) {
    return { ok: false, errors: ['Ralat sistem: ' + e.message] };
  } finally {
    lock.releaseLock();
  }
}

/** Pastikan lajur STATUS (T) wujud dan berlabel. */
function ensureStatusCol_(sh) {
  if (sh.getMaxColumns() < COL.STATUS + 1) sh.insertColumnsAfter(sh.getMaxColumns(), COL.STATUS + 1 - sh.getMaxColumns());
  var h = sh.getRange(1, COL.STATUS + 1);
  if (!String(h.getValue()).trim()) h.setValue('STATUS');
}

// ===================== BACA DATA =====================
function getSheet_() {
  var id = CONFIG.SPREADSHEET_ID;
  var ss = (id && id.indexOf('UNTUK DIISI') < 0) ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Sheet tempahan tidak ditemui. Isi CONFIG.SPREADSHEET_ID dalam Code.gs.');
  var sh = ss.getSheetByName(CONFIG.SHEET_NAME) || ss.getSheets()[0];
  LOCALE_MDY_ = /^en_US/.test(ss.getSpreadsheetLocale());
  return sh;
}

function readBookings_(opt) {
  opt = opt || {};
  var sh = getSheet_();
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  var ncol = Math.min(COL.STATUS + 1, sh.getMaxColumns());
  var rng = sh.getRange(2, 1, lastRow - 1, ncol);
  var vals = rng.getValues();
  var disp = rng.getDisplayValues();
  var tz = 'Asia/Kuala_Lumpur';
  var out = [];
  for (var r = 0; r < vals.length; r++) {
    var v = vals[r], d = disp[r];
    if (!String(d[COL.NAMA]).trim() && !String(d[COL.TEMPAT]).trim()) continue;
    var status = String(d[COL.STATUS] || '').trim();
    var batal = /^BATAL/i.test(status);
    if (batal && !opt.full) continue;   // tempahan dibatalkan tidak menghalang tempahan baharu
    var mula = parseDate_(v[COL.TARIKH_MULA], d[COL.TARIKH_MULA], tz);
    var tamat = parseDate_(v[COL.TARIKH_TAMAT], d[COL.TARIKH_TAMAT], tz) || mula;
    if (!mula) continue;
    if (tamat < mula) { var t = mula; mula = tamat; tamat = t; }
    var mm = parseTime_(d[COL.MASA_MULA], d[COL.SESI], true);
    var mt = parseTime_(d[COL.MASA_TAMAT], d[COL.SESI], false);
    if (mm && mt && toMin_(mt) <= toMin_(mm)) mt = addHours_(mt, 12) ; // cth. 8:00 - 5:00
    var tempat = normTempat_(d[COL.TEMPAT]);
    var bilik = splitRooms_(d[COL.BILIK_PKG], tempat);
    // Data lama: tempat PKG Salak tetapi bilik "Bilik Seminar PKG Sg Pelek" → disahkan sebagai PKG Sg Pelek
    if (tempat === 'PKG SALAK' && bilik.length === 1 && bilik[0] === BILIK_SGPELEK_LAMA_) {
      tempat = 'PKG SG PELEK'; bilik = ['BILIK SEMINAR (50 ORANG)'];
    }
    var rec = {
      id: r + 2,
      ts: parseTimestamp_(v[COL.TIMESTAMP], d[COL.TIMESTAMP], tz),
      nama: String(d[COL.NAMA]).trim(),
      org: String(d[COL.ORGANISASI]).trim(),
      unit: String(d[COL.UNIT]).trim(),
      sesi: String(d[COL.SESI]).trim(),
      mula: mula, tamat: tamat,
      masaMula: mm || '08:00', masaTamat: mt || '17:00',
      tempat: tempat,
      bilik: bilik,
      tujuan: String(d[COL.TUJUAN]).trim().toUpperCase(),
      program: String(d[COL.PROGRAM]).trim(),
      peserta: parseInt(String(d[COL.PESERTA]).replace(/[^0-9]/g, ''), 10) || 0,
      surat: !!String(d[COL.SURAT]).trim()   // ada/tiada sahaja; pautan tidak didedahkan
    };
    if (opt.full) {
      rec.telefon = String(d[COL.TELEFON]).replace(/^'/, '').trim();
      rec.emel = String(d[COL.EMEL]).trim();
      rec.daerah = String(d[COL.DAERAH]).trim();
      rec.suratUrl = String(d[COL.SURAT]).trim();
      rec.catatan = String(d[COL.CATATAN]).trim();
      rec.status = batal ? 'BATAL' : 'AKTIF';
      rec.statusNota = batal ? status.replace(/^BATAL\s*\|?\s*/i, '') : '';
    }
    out.push(rec);
  }
  return out;
}

var LOCALE_MDY_ = false; // true jika sheet guna format bulan/hari/tahun (locale en_US)

function parseDate_(val, disp, tz) {
  if (val instanceof Date && !isNaN(val)) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  var s = String(disp || val || '').trim();
  var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    var y = +m[3]; if (y < 100) y += 2000; if (y > 2400) y -= 543; // tahun Buddha (locale Thai)
    var dd = LOCALE_MDY_ ? m[2] : m[1], mo = LOCALE_MDY_ ? m[1] : m[2];
    return y + '-' + pad_(mo) + '-' + pad_(dd);
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]);
  return '';
}

function parseTimestamp_(val, disp, tz) {
  if (val instanceof Date && !isNaN(val)) return Utilities.formatDate(val, tz, 'yyyy-MM-dd HH:mm');
  var s = String(disp || '').trim();
  var dt = parseDate_('', s, tz);
  var t = s.match(/(\d{1,2}):(\d{2})/);
  return dt ? dt + (t ? ' ' + pad_(t[1]) + ':' + t[2] : '') : '';
}

/** Masa dalam data lama tidak boleh dipercayai untuk pagi/petang (cth. "5:00:00 AM" sebenarnya 5 petang).
 *  Peraturan: PM dikekalkan; jam 1:00 - 6:59 (AM atau tanpa tanda) dianggap petang. */
function parseTime_(disp, sesi, isStart) {
  var s = String(disp || '').trim().toUpperCase();
  var m = s.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return '';
  var h = +m[1], mi = +m[2];
  var pm = /PM|PTG|PETANG/.test(s), am = /AM/.test(s);
  if (pm && h < 12) h += 12;
  else if (am && h === 12) h = 0;
  else if (h >= 1 && h <= 6) h += 12;                    // 1:00 - 6:59 dianggap petang
  else if (!isStart && h === 7 && /MALAM/.test(String(sesi).toUpperCase())) h += 12;
  return pad_(h) + ':' + pad_(mi);
}

function normTempat_(s) {
  s = String(s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (s === 'BILIK MESYUARAT MASDOR') return 'BILIK PERBINCANGAN MASDOR';
  if (s === 'BILIK MESYUARAT GEMILANG PURI') return 'BILIK SEMINAR GEMILANG PURI'; // bilik yang sama
  if (s === 'BILIK SEMINAR KAYANGAN BUDI') return 'BILIK MESYUARAT KAYANGAN BUDI';  // bilik yang sama
  if (/PKG\s*(SG|SUNGAI)\s*PELEK/.test(s)) return 'PKG SG PELEK';
  if (/PKG\s*SALAK/.test(s)) return 'PKG SALAK';
  return s;
}

function splitRooms_(s, tempat) {
  s = String(s || '').toUpperCase().trim();
  if (tempat === 'PKG SG PELEK') return ['BILIK SEMINAR (50 ORANG)']; // satu-satunya bilik
  if (!s) return [];
  var parts = s.split(/,|&/).map(function (x) { return x.trim().replace(/\s+/g, ' '); }).filter(String);
  if (tempat === 'PKG SALAK') {
    // PKG Salak tiada Bilik Seminar (50 orang) — disahkan sebagai Bilik Seminar (30 orang)
    parts = parts.map(function (p) { return p === 'BILIK SEMINAR (50 ORANG)' ? 'BILIK SEMINAR (30 ORANG)' : p; });
  }
  return parts.filter(function (p, i, a) { return a.indexOf(p) === i; });
}

// ===================== SEMAKAN =====================
function sanitize_(f) {
  f = f || {};
  var up = function (x) { return String(x || '').trim().replace(/\s+/g, ' ').toUpperCase(); };
  return {
    nama: up(f.nama), telefon: String(f.telefon || '').replace(/[^0-9+]/g, ''),
    emel: String(f.emel || '').trim().toLowerCase(), organisasi: up(f.organisasi),
    unit: up(f.unit), daerah: up(f.daerah || 'SEPANG'),
    tarikhMula: String(f.tarikhMula || ''), tarikhTamat: String(f.tarikhTamat || f.tarikhMula || ''),
    masaMula: String(f.masaMula || ''), masaTamat: String(f.masaTamat || ''),
    tempat: normTempat_(f.tempat),
    bilik: (f.bilik || []).map(up).filter(String),
    tujuan: up(f.tujuan), program: up(f.program),
    peserta: parseInt(f.peserta, 10) || 0, catatan: String(f.catatan || '').trim()
  };
}

function validateBasic_(b) {
  var e = [];
  if (!b.nama) e.push('Nama pegawai wajib diisi.');
  if (!/^\+?\d{9,12}$/.test(b.telefon)) e.push('Nombor telefon tidak sah.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.emel)) e.push('E-mel rasmi tidak sah.');
  if (!b.unit) e.push('Bahagian/Sektor/Unit/Sekolah wajib diisi.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.tarikhMula) || !/^\d{4}-\d{2}-\d{2}$/.test(b.tarikhTamat)) e.push('Tarikh tidak sah.');
  else if (b.tarikhTamat < b.tarikhMula) e.push('Tarikh tamat tidak boleh lebih awal daripada tarikh mula.');
  else if (b.tarikhMula < Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd')) e.push('Tarikh mula sudah berlalu.');
  if (!/^\d{2}:\d{2}$/.test(b.masaMula) || !/^\d{2}:\d{2}$/.test(b.masaTamat)) e.push('Masa tidak sah.');
  else if (b.masaTamat <= b.masaMula) e.push('Masa tamat mesti selepas masa mula.');
  if (!PREMIS.hasOwnProperty(b.tempat)) e.push('Sila pilih premis yang sah.');
  else if (PREMIS[b.tempat].length && !b.bilik.length) e.push('Sila pilih sekurang-kurangnya satu bilik/ruang di ' + b.tempat + '.');
  if (!b.tujuan) e.push('Tujuan penggunaan wajib dipilih.');
  if (!b.program) e.push('Nama program wajib diisi.');
  if (b.peserta < 1) e.push('Bilangan peserta mesti sekurang-kurangnya 1.');
  return e;
}

/** Peraturan tindanan bilik + had 35 peserta PKG Salak. Fungsi sama digunakan di pelayar (Index.html). */
function checkRules_(b, existing) {
  var errors = [], info = [];
  var newRooms = roomKeys_(b.tempat, b.bilik);
  var days = dateList_(b.tarikhMula, b.tarikhTamat);

  existing.forEach(function (x) {
    if (x.tamat < b.tarikhMula || x.mula > b.tarikhTamat) return;
    if (!(x.masaMula < b.masaTamat && b.masaMula < x.masaTamat) && (CONFIG.SEMAK_MASA || onlyExceptionDays_(x, b))) return;
    var clash = roomKeys_(x.tempat, x.bilik).filter(function (k) { return newRooms.indexOf(k) > -1; });
    if (clash.length) {
      errors.push('BERTINDAN: ' + clash.map(labelKey_).join(', ') + ' telah ditempah pada ' +
        fmtRange_(x.mula, x.tamat) + ' (' + x.masaMula + '-' + x.masaTamat + ') untuk "' + x.program + '" oleh ' + x.nama + '.');
    }
  });

  if (b.tempat === 'PKG SALAK') {
    days.forEach(function (day) {
      var sum = 0;
      existing.forEach(function (x) { if (x.tempat === 'PKG SALAK' && x.mula <= day && x.tamat >= day) sum += x.peserta; });
      var total = sum + b.peserta;
      if (total > CONFIG.HAD_PESERTA_PKG_SALAK) {
        errors.push('HAD PARKIR PKG SALAK: ' + fmtDate_(day) + ' sudah ada ' + sum + ' peserta. Baki tempat: ' +
          Math.max(0, CONFIG.HAD_PESERTA_PKG_SALAK - sum) + ' orang (had ' + CONFIG.HAD_PESERTA_PKG_SALAK + ' orang sehari kerana had parkir SK Salak).');
      } else {
        info.push('PKG Salak ' + fmtDate_(day) + ': ' + total + '/' + CONFIG.HAD_PESERTA_PKG_SALAK + ' peserta selepas tempahan ini.');
      }
    });
  }
  return { errors: errors, info: info };
}

/** Benar jika hari pertindihan antara dua tempahan hanyalah tarikh pengecualian. */
function onlyExceptionDays_(x, b) {
  var a = x.mula > b.tarikhMula ? x.mula : b.tarikhMula;
  var z = x.tamat < b.tarikhTamat ? x.tamat : b.tarikhTamat;
  return dateList_(a, z).every(function (d) { return CONFIG.TARIKH_PENGECUALIAN.indexOf(d) > -1; });
}

var BILIK_SGPELEK_LAMA_ = 'BILIK SEMINAR PKG SG PELEK (50 ORANG)';

/** Kunci bilik untuk semakan pertindanan. Bilik Sg Pelek yang tercatat di bawah PKG Salak dikira di PKG Sg Pelek. */
function roomKeys_(tempat, bilik) {
  if (!bilik || !bilik.length) return [tempat];
  return bilik.map(function (r) {
    return r === BILIK_SGPELEK_LAMA_ ? 'PKG SG PELEK › BILIK SEMINAR (50 ORANG)' : tempat + ' › ' + r;
  });
}
function labelKey_(k) { return k; }

// ===================== UTILITI =====================
function pad_(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
function toMin_(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
function addHours_(t, h) { var p = t.split(':'); return pad_(Math.min(23, +p[0] + h)) + ':' + p[1]; }
function dateList_(a, b) {
  var out = [], d = new Date(a + 'T00:00:00Z'), e = new Date(b + 'T00:00:00Z');
  while (d <= e && out.length < 62) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
var BULAN_ = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
function fmtDate_(iso) { var p = iso.split('-'); return (+p[2]) + ' ' + BULAN_[+p[1] - 1] + ' ' + p[0]; }
function fmtRange_(a, b) { return a === b ? fmtDate_(a) : fmtDate_(a) + ' hingga ' + fmtDate_(b); }
function toSheetDate_(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
function sesiFromTimes_(a, b) {
  var s = toMin_(a), e = toMin_(b);
  if (e <= 13 * 60 + 30) return 'PAGI';
  if (s >= 12 * 60 && e <= 19 * 60) return 'PETANG';
  if (s >= 19 * 60) return 'MALAM';
  return 'PAGI - PETANG';
}

function saveLetter_(file, b) {
  var bytes = Utilities.base64Decode(file.data);
  if (bytes.length > CONFIG.SAIZ_MAKS_SURAT_MB * 1024 * 1024) throw new Error('Saiz surat melebihi ' + CONFIG.SAIZ_MAKS_SURAT_MB + 'MB.');
  var it = DriveApp.getFoldersByName(CONFIG.FOLDER_SURAT);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.FOLDER_SURAT);
  var name = b.tarikhMula + ' - ' + b.program.slice(0, 60) + ' - ' + (file.name || 'surat');
  var f = folder.createFile(Utilities.newBlob(bytes, file.type || 'application/pdf', name));
  return f.getUrl();
}

/** Jalankan sekali dari editor untuk semak data lama dibaca dengan betul. */
function ujiBacaData() {
  var d = readBookings_();
  Logger.log('Jumlah rekod dibaca: ' + d.length);
  Logger.log(JSON.stringify(d.slice(0, 3), null, 2));
  var salak = {};
  d.forEach(function (x) {
    if (x.tempat !== 'PKG SALAK') return;
    dateList_(x.mula, x.tamat).forEach(function (day) { salak[day] = (salak[day] || 0) + x.peserta; });
  });
  var lebih = Object.keys(salak).filter(function (k) { return salak[k] > CONFIG.HAD_PESERTA_PKG_SALAK; }).sort();
  Logger.log('Tarikh PKG Salak melebihi had dalam data lama: ' + lebih.length);
  lebih.forEach(function (k) { Logger.log(k + ' : ' + salak[k] + ' peserta'); });
}
