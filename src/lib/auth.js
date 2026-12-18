// Autentikasi: PIN karyawan (login) + verifikasi wajah saat absen (lihat lib/face.js).
// Sidik jari DIHAPUS dari alur absen atas aturan toko: absensi
// karyawan memakai WAJAH + LOKASI. PIN hanya untuk login pegawai, bukan
// untuk verifikasi absen.
import { hashPin, isHashedPin } from './session.js'

// Verifikasi PIN karyawan (async karena PIN tersimpan sebagai hash SHA-256).
// `salt` = db.settings.pinSalt. PIN plaintext lama tetap diterima (kompatibel
// migrasi di session.js). Bila PIN tersimpan sudah hash tapi salt tidak
// diberikan, verifikasi gagal secara aman (return false).
export async function verifyPin(employee, pin, salt) {
  const clean = String(pin ?? '').trim()
  const stored = employee?.pin
  if (!clean || stored == null || stored === '') return false
  if (isHashedPin(stored)) {
    if (!salt) return false
    return (await hashPin(clean, salt)) === stored
  }
  return String(stored) === clean
}
