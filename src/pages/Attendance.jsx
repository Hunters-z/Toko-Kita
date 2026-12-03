// Halaman Absensi untuk ADMIN — lihat semua pegawai, riwayat lengkap, catat izin.
// Mode 'admin' tetap dipakai di sini: manajer pun boleh MELIHAT halaman ini
// (modul HR di matriks peran), tapi persetujuan antrean verifikasi hanya
// oleh sesi admin — penjagaannya di putuskanVerifikasi AbsensiPanel.jsx
// (TK1-A3-F2): manajer tidak bisa menyetujui, apalagi rekamannya sendiri.
import Attendance from '../components/AbsensiPanel.jsx'

export default function AttendancePage() {
  return <Attendance mode="admin" />
}
