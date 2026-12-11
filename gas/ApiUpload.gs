// ApiUpload.gs — upload file ke Drive (gasUploadDrive). Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


// Upload file (foto produk / selfie absensi / kwitansi) ke Drive.
// Sheet HANYA menyimpan fileId/url — JANGAN data URL/base64.
// dataBase64 boleh berupa base64 murni atau data URL lengkap.
// F4 (toko-ringan-1): token WAJIB sebagai argumen pertama —
// gasUploadDrive(TOKEN, dataBase64, namaFile, mimeType, sharePublic);
// requireAuth_ admin/pegawai; sharePublic=true hanya admin (pegawai yang
// memintanya tetap mendapat file PRIVAT); mime wajib gambar
// (ALLOWED_IMAGE_MIME_) dan ukuran maks 2 MB — sama seperti jalur doPost
// 'upload' (Code.gs), yang tetap memvalidasi duluan sebelum memanggil ini.
function gasUploadDrive(token, dataBase64, namaFile, mimeType, sharePublic) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!dataBase64 || !namaFile) return { ok: false, error: 'Data file dan nama file wajib diisi.' };
  let b64 = String(dataBase64);
  const m = b64.match(/^data:([^;]+);base64,(.*)$/);
  if (m) { mimeType = mimeType || m[1]; b64 = m[2]; }
  if (ALLOWED_IMAGE_MIME_.indexOf(mimeType) === -1) return { ok: false, error: 'File harus gambar PNG, JPG, WebP, atau SVG.' };
  const approxBytes = Math.floor(b64.replace(/\s/g, '').length * 3 / 4);
  if (approxBytes > 2 * 1024 * 1024) return { ok: false, error: 'File terlalu besar (maks 2 MB).' };
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mimeType || 'application/octet-stream', namaFile);
  const folder = getOrCreateDriveFolder_(DRIVE_FOLDER_);
  const file = folder.createFile(blob);
  const id = file.getId();
  // sharePublic=true HANYA dipakai aksi HTTP 'upload' (foto produk, token
  // admin): file di-sharing "siapa pun yang punya link bisa lihat" supaya
  // URL gambarnya bisa dimuat <img> tanpa login Google. Pemanggil selfie
  // absensi / kwitansi (pegawai) tidak mengoper flag ini -> file tetap
  // privat seperti semula; pegawai yang memaksa sharePublic=true tetap
  // mendapat file privat.
  if (sharePublic && auth.session.role === 'admin') file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, fileId: id, url: 'https://drive.google.com/file/d/' + id + '/view' };
}


function getOrCreateDriveFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}
