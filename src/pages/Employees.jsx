import { useState } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { absensiTampil } from '../lib/absensiData.js'
import { activeContract, effectivePay, fmtDate } from '../lib/hr.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { changePegawaiPin, changeAdminPin, adminUsername, adminName, isRevokedSeedPin, migrateLegacyPins, verifikasiPinAdmin } from '../lib/session.js'
import { isAdminSession } from '../lib/permissions.js'
import { logAction } from '../lib/audit.js'
import { descriptorFromImage } from '../lib/face.js'
import FaceCaptureDialog from '../components/FaceCaptureDialog.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Briefcase, Hash, ScanFace, Fingerprint, UserRound, Pencil, Ban, CheckCircle2, Trash2 } from 'lucide-react'
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Label } from '@/components/ui/label.jsx'
import { normalizeRole, ROLE_LABELS } from '../lib/permissions.js'
import { buatIdCardCode, idCardCodeSah, idCardData } from '../lib/idCard.js'
import { IdCardView, IdCardPrintSheet, TombolCetakIdCard } from '../components/IdCard.jsx'
import { processProductPhotoFile } from '../lib/productPhoto.js'

const CONTRACT_TYPES = ['Tetap', 'Kontrak', 'Magang']
const EMPTY_FORM = {
  name: '', role: '', branchId: '', department: '', hireDate: '', contractType: 'Tetap',
  baseSalary: '', allowance: '', phone: '', address: '', username: '', pin: '',
  photo: '', emergencyName: '', emergencyPhone: '', emergencyRelation: '',
}
const toForm = emp => ({
  name: emp.name || '', role: emp.role || '', branchId: emp.branchId || '', department: emp.department || '',
  hireDate: emp.hireDate || '', contractType: emp.contractType || 'Tetap',
  baseSalary: emp.baseSalary ?? '', allowance: emp.allowance ?? '',
  phone: emp.phone || '', address: emp.address || '',
  username: emp.username || '', photo: emp.photo || '',
  emergencyName: emp.emergencyName || '', emergencyPhone: emp.emergencyPhone || '', emergencyRelation: emp.emergencyRelation || '',
  // PIN sengaja TIDAK dimuat ke form: PIN tersimpan sebagai hash SHA-256
  // (lihat session.js) — tidak boleh ditampilkan, dan memvalidasinya sebagai
  // PIN 4–6 angka akan membuat edit karyawan gagal total.
})

export default function Employees() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState(EMPTY_FORM)
  const [msg, setMsg] = useState('')
  const [editId, setEditId] = useState(null)
  const [edit, setEdit] = useState(EMPTY_FORM)
  const [loginId, setLoginId] = useState(null)
  const [enrollEmp, setEnrollEmp] = useState(null) // karyawan yang sedang didaftarkan wajahnya
  const [login, setLogin] = useState({ username: '', oldPin: '', newPin: '' })
  const [editAdmin, setEditAdmin] = useState(null) // {name, username, oldPin, newPin}
  const [hapusEmp, setHapusEmp] = useState(null) // karyawan yang menunggu konfirmasi hapus
  const [idCardPilih, setIdCardPilih] = useState(() => new Set()) // id karyawan terpilih cetak massal (admin saja)
  const [idCardPreview, setIdCardPreview] = useState(null) // data kartu pratinjau A4 (admin saja)

  const flash = t => { setMsg(t); setTimeout(() => setMsg(''), 5000) }
  // Simpan dengan re-base ke DB segar (pola POS/Invoices): perubahan
  // digabung di atas DB terbaru dari localStorage supaya perubahan modul
  // lain sejak mount tidak tertimpa. Pemanggil tetap membangun `next`
  // dari DB segar (lihat add/simpanEdit/dst).
  const persist = next => { const fresh = loadDB(); const merged = { ...fresh, ...next }; saveDB(merged); setDb(merged) }
  const departments = [...new Set(db.employees.map(e => e.department).filter(Boolean))]
  // TK1-A2-F1: hanya sesi admin yang boleh mengatur peran/jabatan.
  // Manajer boleh membuka halaman ini (matriks hr: lihat/ubah) tapi tidak
  // boleh menambah nama peran atau mengubah jabatan siapa pun — termasuk
  // dirinya sendiri. Render memakai nilai ini; fungsi data di bawah
  // memeriksa sesi SEGAR lagi supaya penegakan tidak hanya di UI.
  const isAdmin = isAdminSession(db)
  // Pilihan jabatan selalu memuat role bawaan walau settings lama belum
  // termigrasi; Gudang lama = Gudang biasa (bukan Admin Gudang).
  const pilihanJabatan = [...new Set([...(db.settings.roles || []), 'Kasir', 'Crew', 'Gudang', 'Admin Gudang', 'Manajer'])]
  const penjelasanRole = role => ({
    crew: 'Crew: hanya fitur karyawan miliknya (absen wajah+GPS, izin, slip, profil, ID Card, Pengaturan Saya) + Stock Opname cabang ditetapkan. Tanpa Inventory/POS.',
    gudang: 'Gudang: hanya Stock Opname cabang ditetapkan + fitur karyawan miliknya. Tanpa Inventory/POS.',
    'admin-gudang': 'Admin Gudang: Inventory + Stock Opname cabang ditetapkan + fitur karyawan miliknya. Tanpa POS/keuangan/pengaturan toko/data karyawan lain.',
    kasir: 'Kasir: POS + fitur karyawan miliknya. Tanpa Inventory/Opname.',
    manajer: 'Manajer: modul manajer + fitur karyawan miliknya. Tanpa Inventory/Opname (hanya Admin utama + Admin Gudang).',
  })[normalizeRole(role)] || ''

  const validPin = pin => /^\d{4,6}$/.test(String(pin || ''))
  const usernameTaken = (username, exceptId) => {
    const u = String(username || '').trim().toLowerCase()
    // Cek di DB segar, bukan state mount-time.
    return !!u && (u === adminUsername(loadDB()) && exceptId !== 'admin' ? true : loadDB().employees.some(x => x.id !== exceptId && x.username && x.username.toLowerCase() === u))
  }

  const add = async e => {
    e.preventDefault()
    if (!form.name.trim()) { flash('Nama karyawan wajib diisi.'); return }
    if (usernameTaken(form.username)) { flash('Username sudah dipakai karyawan lain. Pilih nama pengguna berbeda.'); return }
    if (!validPin(form.pin)) { flash('PIN harus 4–6 angka.'); return }
    if (isRevokedSeedPin(form.pin)) { flash('PIN ini sudah pernah tersebar sebagai PIN awal. Pakai PIN lain.'); return }
    // TK1-A2-F1: jabatan hanya boleh diisi sesi admin — karyawan yang
    // menambah karyawan lain tidak bisa menyelipkan jabatan lewat form.
    const bolehAturJabatan = isAdminSession(loadDB())
    const rec = {
      ...form, role: bolehAturJabatan ? form.role : '',
      ...(bolehAturJabatan ? {} : { branchId: '', baseSalary: 0, allowance: 0 }),
      name: form.name.trim(), username: form.username.trim(),
      baseSalary: Number(form.baseSalary || 0), allowance: Number(form.allowance || 0),
      id: 'e' + Date.now(), faceDescriptor: null, active: true, idCardCode: buatIdCardCode(),
    }
    // Re-base ke DB segar (pola POS/Invoices).
    const fresh = loadDB()
    const nextDb = { ...fresh, employees: [...fresh.employees, rec] }
    // Simpan bisa gagal (mis. penyimpanan perangkat penuh) — sebelumnya
    // gagalnya diam-diam: form tetap terisi tanpa pesan apa pun sehingga
    // terlihat seperti "tidak bisa tambah" (ditemukan 2026-12-10).
    try { persist(nextDb) } catch (err) {
      flash('Gagal menyimpan karyawan: ' + (err?.message || 'penyimpanan perangkat bermasalah.'))
      return
    }
    logAction({
      action: 'buat', entity: 'pegawai', entityId: rec.id,
      detail: `Karyawan "${rec.name}" (${rec.role || 'tanpa peran'}) ditambahkan`,
      before: null,
      after: { name: rec.name, role: rec.role, department: rec.department, baseSalary: rec.baseSalary, allowance: rec.allowance, username: rec.username },
    })
    // PIN awal langsung di-hash (SHA-256) — tidak tersimpan plaintext.
    // Migrasi jalan di atas DB segar (bukan nextDb) supaya saveDB di
    // dalamnya tidak menulis kembali snapshot lama. Gagal hash tidak
    // boleh membatalkan karyawan yang sudah tersimpan — dicoba lagi saat
    // login/muat berikutnya.
    try { await migrateLegacyPins(loadDB()) } catch { /* abaikan: PIN tetap tersimpan, migrasi dicoba lagi nanti */ }
    setDb(loadDB())
    setForm(EMPTY_FORM)
    flash(`${rec.name} terdaftar. Ia bisa login di halaman Absen dengan username dan PIN ini.`)
  }

  const mulaiEdit = emp => { setEditId(emp.id); setEdit(toForm(emp)); setLoginId(null) }
  const simpanEdit = e => {
    e.preventDefault()
    if (!edit.name.trim()) { flash('Nama karyawan wajib diisi.'); return }
    if (usernameTaken(edit.username, editId)) { flash('Username sudah dipakai karyawan lain. Pilih nama pengguna berbeda.'); return }
    // PIN tidak disentuh di sini (tidak ada di state edit) — ganti PIN lewat
    // tombol "Akses login" yang memakai changePegawaiPin. Buang kunci pin
    // dari state form (EMPTY_FORM memilikinya untuk form tambah) supaya
    // PIN tersimpan tidak tertimpa string kosong.
    const { pin: _pin, ...editData } = edit
    // Re-base ke DB segar (pola POS/Invoices).
    const fresh = loadDB()
    const lama = fresh.employees.find(x => x.id === editId)
    // TK1-A2-F1: jabatan hanya boleh diubah sesi admin — bila bukan admin,
    // jabatan lama dipertahankan apa pun isi form (penegakan di fungsi data).
    const bolehUbahJabatan = isAdminSession(loadDB())
    const next = {
      ...fresh, employees: fresh.employees.map(x => x.id === editId ? {
        ...x, ...editData, role: bolehUbahJabatan ? edit.role : lama?.role || '',
        name: edit.name.trim(), username: bolehUbahJabatan ? edit.username.trim() : lama?.username || '',
        ...(bolehUbahJabatan ? {} : { branchId: lama?.branchId || '', department: lama?.department || '', contractType: lama?.contractType || 'Tetap', hireDate: lama?.hireDate || '' }),
        baseSalary: bolehUbahJabatan ? Number(edit.baseSalary || 0) : Number(lama?.baseSalary || 0),
        allowance: bolehUbahJabatan ? Number(edit.allowance || 0) : Number(lama?.allowance || 0),
      } : x),
    }
    try { persist(next) } catch (err) {
      flash('Gagal menyimpan perubahan: ' + (err?.message || 'penyimpanan perangkat bermasalah.'))
      return
    }
    setEditId(null)
    const baru = next.employees.find(x => x.id === editId)
    logAction({
      action: 'ubah', entity: 'pegawai', entityId: editId,
      detail: `Data karyawan "${baru?.name || editId}" diubah`,
      before: lama ? { name: lama.name, role: lama.role, department: lama.department, baseSalary: lama.baseSalary, allowance: lama.allowance, username: lama.username, phone: lama.phone } : null,
      after: baru ? { name: baru.name, role: baru.role, department: baru.department, baseSalary: baru.baseSalary, allowance: baru.allowance, username: baru.username, phone: baru.phone } : null,
    })
    flash('Data karyawan tersimpan.')
  }

  const toggleActive = emp => {
    if (!isAdminSession(loadDB())) { flash('Hanya Admin utama yang boleh mengaktifkan/menonaktifkan karyawan.'); return }
    // Re-base ke DB segar (pola POS/Invoices).
    const fresh = loadDB()
    const next = { ...fresh, employees: fresh.employees.map(x => x.id === emp.id ? { ...x, active: x.active === false ? true : false } : x) }
    persist(next)
    const aktifLagi = emp.active === false
    logAction({
      action: 'ubah', entity: 'pegawai', entityId: emp.id,
      detail: `Karyawan "${emp.name}" ${aktifLagi ? 'diaktifkan kembali' : 'dinonaktifkan'}`,
      before: { name: emp.name, active: emp.active !== false },
      after: { name: emp.name, active: aktifLagi },
    })
    flash(emp.active === false ? `${emp.name} diaktifkan kembali.` : `${emp.name} dinonaktifkan. Tidak lagi muncul di daftar absen dan gaji.`)
  }

  // PIN tidak pernah ditampilkan atau diisi ulang dari data tersimpan
  // (nilainya hash SHA-256). Karyawan yang sudah punya PIN diganti lewat
  // changePegawaiPin (butuh PIN lama); yang belum punya PIN diberi PIN awal
  // yang langsung di-hash.
  const mulaiLogin = emp => { setLoginId(emp.id); setLogin({ username: emp.username || '', oldPin: '', newPin: '' }); setEditId(null) }
  const simpanLogin = async () => {
    // Karyawan dibaca dari DB segar (bukan state mount-time): PIN yang
    // dicek/diubah harus yang terbaru.
    const emp = loadDB().employees.find(x => x.id === loginId)
    if (!emp) return
    const bersih = login.username.trim()
    if (!bersih) { flash('Username wajib diisi untuk akses login.'); return }
    if (usernameTaken(bersih, loginId)) { flash('Username sudah dipakai karyawan lain. Pilih nama pengguna berbeda.'); return }
    if (!/^[a-zA-Z0-9._-]{3,}$/.test(bersih)) { flash('Username minimal 3 karakter, boleh huruf, angka, titik, garis bawah.'); return }
    if (emp.pin) {
      if (!login.oldPin || !login.newPin) { flash('Isi PIN lama dan PIN baru untuk mengganti PIN.'); return }
      // changePegawaiPin menerima DB segar: ia menyimpan DB itu kembali
      // setelah mengganti PIN (hash baru).
      const hasil = await changePegawaiPin(loadDB(), loginId, login.oldPin, login.newPin)
      if (!hasil.ok) { flash(hasil.error || 'Ganti PIN gagal.'); return }
      // Username diubah di atas DB segar sesudah PIN baru tersimpan,
      // supaya hash PIN baru tidak tertimpa data karyawan lama.
      const fresh = loadDB()
      persist({ ...fresh, employees: fresh.employees.map(x => x.id === loginId ? { ...x, username: bersih } : x) })
      setLoginId(null)
      flash('Username dan PIN karyawan tersimpan.')
    } else {
      if (!validPin(login.newPin)) { flash('PIN awal harus 4–6 angka.'); return }
      if (isRevokedSeedPin(login.newPin)) { flash('PIN ini sudah pernah tersebar sebagai PIN awal. Pakai PIN lain.'); return }
      // PIN awal dari admin langsung berlaku: samakan dengan setPegawaiPin
      // di GAS — flag paksa-ganti-PIN lama (mis. dari data lama/restore)
      // dibersihkan supaya karyawan tidak dipaksa mengganti PIN yang baru
      // saja diterimanya.
      // Re-base ke DB segar (pola POS/Invoices).
      const fresh = loadDB()
      const nextDb = { ...fresh, employees: fresh.employees.map(x => x.id === loginId ? { ...x, username: bersih, pin: login.newPin, mustChangePin: false } : x) }
      persist(nextDb)
      // Migrasi jalan di atas DB segar (bukan nextDb) supaya saveDB di
      // dalamnya tidak menulis kembali snapshot lama.
      await migrateLegacyPins(loadDB())
      setDb(loadDB())
      setLoginId(null)
      flash('Akses login karyawan tersimpan. Sampaikan PIN awal ini ke karyawan dan minta ia segera menggantinya.')
    }
  }

  // Pendaftaran wajah: foto dicek harus mengandung satu wajah terdeteksi,
  // lalu hanya deskriptor 128 angkanya yang disimpan (BUKAN foto mentah).
  // Karyawan tanpa deskriptor tidak bisa absen wajah.
  const cekWajahDaftar = async photo => {
    let desc = null
    try { desc = await descriptorFromImage(photo) } catch (err) { return { cocok: false, pesan: 'Pengenalan wajah gagal dimuat. Periksa koneksi lalu coba lagi.' } }
    if (!desc) return { cocok: false, pesan: 'Tidak ada wajah terdeteksi di foto. Pastikan seluruh wajah terlihat jelas dan cukup cahaya, lalu ambil ulang.' }
    return { cocok: true, descriptor: Array.from(desc) }
  }
  const simpanWajah = async (photo, hasil) => {
    if (!enrollEmp || !hasil?.descriptor) return
    // Re-base ke DB segar (pola POS/Invoices).
    const fresh = loadDB()
    persist({ ...fresh, employees: fresh.employees.map(x => x.id === enrollEmp.id ? { ...x, faceDescriptor: hasil.descriptor } : x) })
    flash(`Wajah terdaftar untuk ${enrollEmp.name}. Ia kini bisa absen dengan verifikasi wajah.`)
    setEnrollEmp(null)
  }

  // Hapus karyawan: hanya sesi admin. Baris karyawan (termasuk akses
  // login + deskriptor wajah) dibuang, tetapi data terkait lama
  // (absensi, kontrak, izin, klaim, gaji) TIDAK ikut dihapus.
  // Penanda deletedEmployees ikut tersinkron ke cloud supaya
  // karyawan tidak hidup lagi saat perangkat lain menarik data lama;
  // namanya tetap terbaca di riwayat. Akun admin bukan baris karyawan
  // dan tidak punya tombol hapus.
  const hapusKaryawan = () => {
    if (!hapusEmp) return
    if (!isAdminSession(loadDB())) { flash('Hanya admin yang boleh menghapus karyawan.'); setHapusEmp(null); return }
    if (hapusEmp.id === 'admin') { flash('Akun admin tidak bisa dihapus dari daftar karyawan.'); setHapusEmp(null); return }
    const fresh = loadDB()
    const emp = fresh.employees.find(x => x.id === hapusEmp.id)
    if (!emp) { setHapusEmp(null); setDb(fresh); flash('Karyawan itu sudah tidak ada di daftar.'); return }
    const penanda = { id: emp.id, name: emp.name || 'Tanpa nama', deletedAt: new Date().toISOString() }
    const next = {
      ...fresh,
      employees: fresh.employees.filter(x => x.id !== emp.id),
      deletedEmployees: [...(fresh.deletedEmployees || []).filter(x => String(x.id) !== String(emp.id)), penanda],
    }
    try { persist(next) } catch (err) {
      flash('Gagal menghapus karyawan: ' + (err?.message || 'penyimpanan perangkat bermasalah.'))
      return
    }
    if (editId === emp.id) setEditId(null)
    if (loginId === emp.id) setLoginId(null)
    if (enrollEmp?.id === emp.id) setEnrollEmp(null)
    setHapusEmp(null)
    logAction({
      action: 'hapus', entity: 'pegawai', entityId: emp.id,
      detail: `Karyawan "${emp.name || 'Tanpa nama'}" dihapus; riwayat absensi/kontrak/izin/klaim tetap tersimpan`,
      before: { name: emp.name, role: emp.role, department: emp.department, username: emp.username },
      after: null,
    })
    flash(`${emp.name || 'Karyawan'} dihapus. Akses loginnya tidak berlaku lagi; riwayat lama tetap tersimpan dan ikut tersinkron.`)
  }

  const simpanAdmin = async e => {
    e.preventDefault()
    if (!isAdminSession(loadDB())) { flash('Hanya admin yang boleh mengubah akun admin.'); return }
    const username = editAdmin.username.trim().toLowerCase()
    if (!/^[a-zA-Z0-9._-]{3,}$/.test(username)) { flash('Username admin minimal 3 karakter, boleh huruf, angka, titik, garis bawah.'); return }
    if (loadDB().employees.some(x => x.username && x.username.toLowerCase() === username)) { flash('Username sudah dipakai karyawan lain. Pilih nama pengguna berbeda.'); return }
    // Ganti username admin = perubahan kredensial: wajib PIN lama,
    // bukan hanya sesi admin yang sedang terbuka.
    if (username !== adminUsername(loadDB()) && !(await verifikasiPinAdmin(loadDB(), editAdmin.oldPin))) {
      flash('PIN lama wajib diisi dan benar untuk mengganti username admin.'); return
    }
    if (editAdmin.newPin) {
      const hasil = await changeAdminPin(loadDB(), editAdmin.oldPin, editAdmin.newPin)
      if (!hasil.ok) { flash(hasil.error); return }
    }
    const fresh = loadDB()
    persist({ ...fresh, settings: { ...fresh.settings, adminName: editAdmin.name.trim() || 'Admin', adminUsername: username } })
    setEditAdmin(null)
    logAction({ action:'ubah', entity:'pegawai', entityId:'admin', detail:`Akun admin diubah (username ${username})`, before:null, after:{ username } })
    flash('Akun admin tersimpan. Login portal berikutnya pakai username ini; ikut tersinkron ke Supabase.')
  }

  // ---- ID Card (admin utama saja untuk orang lain/massal) ----
  const pastikanKodeIdCard = (fresh, ids) => {
    // Buat kode acak untuk yang belum punya (termasuk admin utama);
    // kode lama yang sah dipertahankan. Mengembalikan DB baru.
    let next = fresh
    if (ids.includes('admin') && !idCardCodeSah(next.settings?.adminIdCardCode))
      next = { ...next, settings: { ...next.settings, adminIdCardCode: buatIdCardCode() } }
    if (next.employees?.some(e => ids.includes(e.id) && !idCardCodeSah(e.idCardCode)))
      next = { ...next, employees: next.employees.map(e => ids.includes(e.id) && !idCardCodeSah(e.idCardCode) ? { ...e, idCardCode: buatIdCardCode() } : e) }
    return next
  }
  const siapkanCetakIdCard = ids => {
    if (!isAdminSession(loadDB())) { flash('Hanya Admin utama yang boleh mencetak ID Card karyawan lain / massal.'); return }
    if (!ids.length) { flash('Pilih minimal satu karyawan untuk dicetak.'); return }
    const fresh = pastikanKodeIdCard(loadDB(), ids)
    persist(fresh)
    const kartu = ids.map(id => id === 'admin'
      ? idCardData(fresh, null, { admin: true, adminName: adminName(fresh) })
      : idCardData(fresh, fresh.employees.find(e => e.id === id))).filter(k => k.id)
    setIdCardPreview(kartu)
    flash(`${kartu.length} ID Card siap — pratinjau lembar A4 di bawah, lalu Cetak / simpan PDF.`)
  }
  const gantiKodeIdCard = emp => {
    if (!isAdminSession(loadDB())) { flash('Hanya Admin utama yang boleh mengganti kode ID Card karyawan.'); return }
    if (!confirm(`Buat kode ID Card baru untuk ${emp.name}? Barcode kartu lama langsung tidak berlaku sebagai pengenal.`)) return
    const fresh = loadDB()
    if (emp.id === 'admin') persist({ ...fresh, settings: { ...fresh.settings, adminIdCardCode: buatIdCardCode() } })
    else persist({ ...fresh, employees: fresh.employees.map(x => x.id === emp.id ? { ...x, idCardCode: buatIdCardCode() } : x) })
    setIdCardPreview(null)
    flash(`Kode ID Card ${emp.name} diganti. Cetak ulang kartunya.`)
  }
  const unggahFotoKaryawan = async (e, setFormFn) => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await processProductPhotoFile(file)
      setFormFn(f => ({ ...f, photo: dataUrl }))
      flash('Foto profil siap — simpan form untuk menerapkannya. Foto ini bukan data biometrik wajah.')
    } catch (err) { flash('Foto gagal diproses: ' + err.message) }
  }

  // rekap hari ini
  const today = new Date().toDateString()
  const absensi = absensiTampil(db) // riwayat lokal + terakhir cloud (tanpa foto)
  const todayAtt = absensi.filter(a => a.checkIn && new Date(a.checkIn).toDateString() === today && a.status !== 'verifikasi')

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-5">
        <Icon as={Briefcase} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Karyawan</h1>
      </div>
      {msg && <div className="card p-3.5 mb-4 text-[13px] font-semibold">{msg}</div>}
      {/* TK1-A2-F1: kartu ini hanya untuk sesi admin. Sebelumnya manajer
          bisa menambah nama peran bebas (mis. mengandung "admin") lalu
          menetapkannya ke dirinya sendiri dan naik menjadi admin penuh. */}
      {isAdmin && (
      <Card title="Pengaturan Peran (Role)">
        <div className="flex gap-2">
          <Input placeholder="Nama Peran baru" id="newRole" className="min-w-0 flex-1 max-w-md" />
          <Button onClick={() => {
            // Penegakan di fungsi data, bukan hanya UI: tombol hanya
            // dirender untuk admin, tapi handler tetap memeriksa sesi segar.
            // Nama peran apa pun kini aman — normalizeRole() tidak pernah
            // menurunkan 'admin' dari teks jabatan (lihat permissions.js).
            if (!isAdminSession(loadDB())) { flash('Hanya admin yang boleh menambah peran.'); return }
            const r = document.getElementById('newRole').value.trim()
            if (!r) return
            // Re-base ke DB segar (pola POS/Invoices).
            const fresh = loadDB()
            const daftar = fresh.settings.roles || ['Kasir', 'Gudang', 'Manager']
            if (daftar.some(x => String(x).toLowerCase() === r.toLowerCase())) { flash('Peran itu sudah ada.'); return }
            persist({ ...fresh, settings: { ...fresh.settings, roles: [...daftar, r] } })
            document.getElementById('newRole').value = ''
          }}>Tambah Peran</Button>
        </div>
      </Card>
      )}

      {isAdmin && (
      <Card title="ID Card staf — cetak satu / massal (Admin utama)">
        <p className="text-[12px] text-muted-foreground mb-3">Semua role staf bisa mencetak ID Card miliknya sendiri dari menu ID Card Saya. Di sini Admin utama mencetak satu orang atau massal (centang karyawan di daftar, atau pilih semua). Kartu CR80 85,6 × 54 mm, lembar A4 bergaris potong. Barcode hanya kode ID acak yang bisa diganti — bukan PIN/token/login, tidak bisa dipakai login/absen.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setIdCardPilih(new Set(db.employees.filter(e => e.active !== false).map(e => e.id)))}>Pilih semua karyawan aktif</Button>
          <Button size="sm" variant="outline" onClick={() => setIdCardPilih(new Set())}>Kosongkan pilihan</Button>
          <Button size="sm" onClick={() => siapkanCetakIdCard([...idCardPilih])}>Siapkan {idCardPilih.size} terpilih</Button>
          <Button size="sm" variant="outline" onClick={() => siapkanCetakIdCard(['admin', ...db.employees.filter(e => e.active !== false).map(e => e.id)])}>Siapkan semua + Admin</Button>
          {idCardPreview?.length > 0 && <TombolCetakIdCard />}
        </div>
        {idCardPreview?.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-slate-50 dark:bg-slate-900 p-3">
            <div className="text-[12px] font-semibold mb-2">Pratinjau lembar A4 — {idCardPreview.length} kartu (contoh persis hasil cetak, garis putus-putus = garis potong)</div>
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(2, 85.6mm)', width: 'max-content' }}>
              {idCardPreview.map((k, i) => <IdCardView key={i} data={k} />)}
            </div>
          </div>
        )}
      </Card>
      )}
      {idCardPreview?.length > 0 && <IdCardPrintSheet cards={idCardPreview} />}

      <Card title="Daftar karyawan">
        <div className="py-3 border-b border-line">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-slate-900 text-white grid place-items-center font-semibold text-xs">{adminName(db).slice(0,2).toUpperCase()}</div>
            <div>
              <b className="text-[14px]">{adminName(db)}</b> <Badge>Admin</Badge>
              <div className="text-[12px] text-muted-foreground">Kategori Admin · username: <b>{adminUsername(db)}</b> · login portal membuka menu admin{db.settings?.adminSidikJariCreds?.length ? ` · sidik jari login ${db.settings.adminSidikJariCreds.length} perangkat` : ''}</div>
            </div>
            <div className="ml-auto">
              <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7 gap-1" onClick={() => setEditAdmin({ name: adminName(db), username: adminUsername(db), oldPin:'', newPin:'' })}><Icon as={Pencil} size="sm" strokeWidth={1.5} /> Ubah admin</Button>
              {isAdmin && <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => siapkanCetakIdCard(['admin'])}>ID Card admin</Button>}
              {isAdmin && <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => gantiKodeIdCard({ id: 'admin', name: adminName(db) })}>Kode ID baru</Button>}
              {db.settings?.adminSidikJariCreds?.length > 0 && (
                <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => { if (!isAdminSession(loadDB())) { flash('Hanya admin yang boleh me-reset sidik jari admin.'); return } if (confirm('Hapus semua sidik jari login admin? Admin harus mendaftarkan ulang perangkatnya di Pengaturan untuk login portal dengan sidik jari.')) { const fresh = loadDB(); persist({ ...fresh, settings: { ...fresh.settings, adminSidikJariCreds: [] } }) } }}>Reset sidik jari admin</Button>
              )}
            </div>
          </div>
          {editAdmin && (
            <form onSubmit={simpanAdmin} className="mt-3 space-y-3">
              <div className="form-grid">
                <Input label="Nama admin" value={editAdmin.name} onChange={e=>setEditAdmin({...editAdmin,name:e.target.value})} required />
                <Input label="Username admin" value={editAdmin.username} onChange={e=>setEditAdmin({...editAdmin,username:e.target.value})} required />
                <p className="text-[11px] text-muted-foreground">Username admin wajib diisi untuk login portal. Ganti dari bawaan supaya akun admin tidak mudah ditebak; username lama langsung tidak berlaku dan sesi lama mati.</p>
                <Input label="PIN lama (wajib bila ganti username/PIN)" type="password" inputMode="numeric" value={editAdmin.oldPin} onChange={e=>setEditAdmin({...editAdmin,oldPin:e.target.value})} placeholder="PIN saat ini" />
                <Input label="PIN baru (kosongkan bila tetap)" type="password" inputMode="numeric" value={editAdmin.newPin} onChange={e=>setEditAdmin({...editAdmin,newPin:e.target.value})} placeholder="PIN baru 4–6 angka" />
                <Button size="sm" type="submit">Simpan admin</Button>
                <Button size="sm" variant="outline" type="button" onClick={()=>setEditAdmin(null)}>Batal</Button>
              </div>
            </form>
          )}
        </div>
        {db.employees?.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada karyawan. Tambahkan karyawan pertama lewat formulir di bawah.</p>}
        {db.employees?.map(emp => {
          const att = todayAtt.find(a => a.employeeId === emp.id)
          const inactive = emp.active === false
          const contract = activeContract(emp.id)
          const pay = effectivePay(emp)
          return (
            <div key={emp.id} className={'py-3 border-b border-line last:border-0' + (inactive ? ' opacity-60' : '')}>
              <div className="flex flex-wrap items-center gap-3">
                {isAdmin && <input type="checkbox" aria-label={`Pilih ${emp.name} untuk cetak ID Card massal`} className="h-4 w-4 shrink-0" checked={idCardPilih.has(emp.id)} onChange={e => setIdCardPilih(prev => { const n = new Set(prev); e.target.checked ? n.add(emp.id) : n.delete(emp.id); return n })} />}
                {emp.photo
                  ? <img src={emp.photo} alt="" className="w-10 h-10 rounded-full object-cover border border-line" />
                  : <div className="w-10 h-10 rounded-full bg-blue-600 text-white grid place-items-center font-semibold text-xs">{(emp.name || '?').slice(0, 2).toUpperCase()}</div>}
                <div>
                  <b className="text-[14px]">{emp.name || 'Tanpa nama'}</b>
                  <div className="text-[12px] text-muted-foreground">{emp.role}{(db.branches||[]).find(b=>b.id===emp.branchId) ? ` · ${(db.branches||[]).find(b=>b.id===emp.branchId).name}` : ''}{emp.department ? ` · ${emp.department}` : ''}{emp.hireDate ? ` · masuk ${fmtDate(emp.hireDate)}` : ''}</div>
                  <div className="text-[12px] text-muted-foreground">
                    {contract ? `Kontrak ${contract.type} aktif · ${rp(pay.baseSalary)} + tunjangan ${rp(pay.allowance)}`
                      : pay.baseSalary > 0 ? `Gaji pokok ${rp(pay.baseSalary)} + tunjangan ${rp(pay.allowance)}` : 'Belum ada data gaji'}
                    {emp.phone ? ` · ${emp.phone}` : ''}
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2 flex-wrap">
                  {inactive
                    ? <Badge variant="outline">Nonaktif</Badge>
                    : att ? <span className="pill bg-mint-soft text-emerald-700">Hadir {new Date(att.checkIn).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                      : <span className="pill bg-amber-soft text-amber-700">Belum absen</span>}
                  {emp.faceDescriptor?.length
                    ? <span className="pill bg-mint-soft text-emerald-700 flex items-center gap-1"><Icon as={ScanFace} size="sm" strokeWidth={1.5} /> Wajah terdaftar</span>
                    : <span className="pill bg-amber-soft text-amber-700">Wajah belum terdaftar</span>}
                  <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => setEnrollEmp(emp)}>{emp.faceDescriptor?.length ? 'Ubah wajah' : 'Daftar wajah'}</Button>
                  {emp.sidikJariCreds?.length > 0 && (<>
                    <span className="pill bg-mint-soft text-emerald-700 flex items-center gap-1"><Icon as={Fingerprint} size="sm" strokeWidth={1.5} /> Sidik jari login {emp.sidikJariCreds.length} perangkat</span>
                    <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => { if (!isAdminSession(loadDB())) { flash('Hanya admin yang boleh me-reset sidik jari karyawan.'); return } if (confirm(`Hapus semua sidik jari terdaftar ${emp.name}? Ia harus mendaftarkan ulang perangkatnya untuk login portal dengan sidik jari.`)) { const fresh = loadDB(); persist({ employees: fresh.employees.map(x => x.id === emp.id ? { ...x, sidikJariCreds: [] } : x) }) } }}>Reset sidik jari</Button>
                  </>)}
                  {isAdmin && <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => siapkanCetakIdCard([emp.id])}>ID Card</Button>}
                  {isAdmin && <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7" onClick={() => gantiKodeIdCard(emp)}>Kode ID baru</Button>}
                  <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7 gap-1" onClick={() => mulaiEdit(emp)}><Icon as={Pencil} size="sm" strokeWidth={1.5} /> Ubah</Button>
                  <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7 gap-1" onClick={() => mulaiLogin(emp)}><Icon as={UserRound} size="sm" strokeWidth={1.5} /> Akses login</Button>
                  <Button size="sm" variant={inactive ? 'default' : 'destructive'} className="rounded-lg text-[11px] h-7 gap-1" onClick={() => toggleActive(emp)}>
                    <Icon as={inactive ? CheckCircle2 : Ban} size="sm" strokeWidth={1.5} /> {inactive ? 'Aktifkan' : 'Nonaktifkan'}
                  </Button>
                  {isAdmin && (
                    <Button size="sm" variant="outline" className="rounded-lg text-[11px] h-7 gap-1 text-red-600 border-red-200 hover:bg-red-50" onClick={() => setHapusEmp(emp)}>
                      <Icon as={Trash2} size="sm" strokeWidth={1.5} /> Hapus
                    </Button>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground mt-1 pl-[52px]">
                {emp.username ? <>Username: <b className="text-muted-foreground">{emp.username}</b> · login aktif</> : 'Belum punya akses login. Atur lewat tombol Akses login'}
                {emp.address ? <> · {emp.address}</> : ''}
              </div>
            </div>
          )
        })}
      </Card>

      {/* Ubah data karyawan */}
      {editId && (() => {
        const emp = db.employees.find(x => x.id === editId)
        const pay = effectivePay(emp)
        return (
          <form onSubmit={simpanEdit} className="mt-4 card p-5 space-y-3">
            <h3 className="font-disp font-semibold text-[14px]">Ubah data — {emp.name || 'Tanpa nama'}</h3>
            {activeContract(emp.id) && <p className="text-[12px] text-amber-700 bg-amber-soft rounded-lg px-3 py-2">Karyawan ini punya kontrak aktif. Gaji yang dipakai di Slip Gaji mengikuti kontrak ({rp(pay.baseSalary)} + tunjangan {rp(pay.allowance)}). Ubah gaji lewat menu Kontrak.</p>}
            <div className="form-grid">
              <Input label="Nama" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} required />
              {/* TK1-A2-F1: editor jabatan hanya untuk sesi admin. Bukan
                  admin: jabatan tampil sebagai teks saja, dan simpanEdit
                  mempertahankan jabatan lama apa pun isi form. */}
              {isAdmin ? (
              <div className="space-y-1.5">
                <Label>Jabatan</Label>
                <Select value={edit.role} onValueChange={v => setEdit({ ...edit, role: v })}>
                  <SelectTrigger className="w-44"><SelectValue placeholder="Pilih Jabatan" /></SelectTrigger>
                  <SelectContent>
                    {pilihanJabatan.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
                {penjelasanRole(edit.role) && <p className="text-[11px] text-muted-foreground max-w-xs">{penjelasanRole(edit.role)}</p>}
              </div>
              ) : (
              <div className="space-y-1.5">
                <Label>Jabatan</Label>
                <div className="text-[13px] h-10 flex items-center">{edit.role || '—'}</div>
              </div>
              )}
              <div className="space-y-1.5"><Label>Cabang</Label><Select value={edit.branchId || '__none__'} onValueChange={v => setEdit({ ...edit, branchId: v === '__none__' ? '' : v })}><SelectTrigger className="w-44"><SelectValue placeholder="Pilih cabang" /></SelectTrigger><SelectContent><SelectItem value="__none__">Belum ditetapkan</SelectItem>{(db.branches||[]).map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select></div>
              <Input label="Departemen" value={edit.department} onChange={e => setEdit({ ...edit, department: e.target.value })} placeholder="cth. Operasional" list="dept-list" />
              <datalist id="dept-list">{departments.map(d => <option key={d} value={d} />)}</datalist>
              <Input label="Tanggal masuk" type="date" value={edit.hireDate} onChange={e => setEdit({ ...edit, hireDate: e.target.value })} />
              <div className="space-y-1.5">
                <Label>Status kontrak</Label>
                <Select value={edit.contractType} onValueChange={v => setEdit({ ...edit, contractType: v })}>
                  <SelectTrigger className="w-44"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>{CONTRACT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Input label="Gaji pokok (Rp/bulan)" type="number" value={edit.baseSalary} onChange={e => setEdit({ ...edit, baseSalary: e.target.value })} />
              <Input label="Tunjangan (Rp/bulan)" type="number" value={edit.allowance} onChange={e => setEdit({ ...edit, allowance: e.target.value })} />
              <Input label="Nomor HP" value={edit.phone} onChange={e => setEdit({ ...edit, phone: e.target.value })} placeholder="cth. 0812-3456-7890" />
              <Input label="Alamat" value={edit.address} onChange={e => setEdit({ ...edit, address: e.target.value })} placeholder="Alamat tinggal" />
              <div className="space-y-1.5">
                <Label>Foto profil (ID Card, bukan biometrik)</Label>
                <div className="flex items-center gap-2">
                  {edit.photo ? <img src={edit.photo} alt="Foto profil" className="h-12 w-10 rounded-lg border border-line object-cover" /> : <span className="flex h-12 w-10 items-center justify-center rounded-lg border border-line bg-slate-100 text-[11px] text-muted-foreground">Inisial</span>}
                  <label className="cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold">Unggah foto<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => unggahFotoKaryawan(e, setEdit)} /></label>
                  {edit.photo && <Button size="sm" variant="outline" type="button" onClick={() => setEdit({ ...edit, photo: '' })}>Hapus</Button>}
                </div>
              </div>
              <Input label="Kontak darurat (nama)" value={edit.emergencyName} onChange={e => setEdit({ ...edit, emergencyName: e.target.value })} />
              <Input label="Kontak darurat (HP)" value={edit.emergencyPhone} onChange={e => setEdit({ ...edit, emergencyPhone: e.target.value })} placeholder="cth. 0812-3456-7890" />
              <Input label="Hubungan kontak darurat" value={edit.emergencyRelation} onChange={e => setEdit({ ...edit, emergencyRelation: e.target.value })} placeholder="cth. Ibu / Suami / Istri" />
              <Button size="sm" type="submit">Simpan perubahan</Button>
              <Button size="sm" variant="outline" type="button" onClick={() => setEditId(null)}>Batal</Button>
            </div>
          </form>
        )
      })()}

      {/* Atur username + PIN karyawan */}
      {loginId && (() => {
        const emp = db.employees.find(x => x.id === loginId)
        return (
          <form onSubmit={e => { e.preventDefault(); simpanLogin() }} className="mt-4 card p-5 space-y-3">
            <h3 className="font-disp font-semibold text-[14px]">Akses login — {emp.name || 'Tanpa nama'}</h3>
            <div className="form-grid">
              <Input label="Username" value={login.username} onChange={e => setLogin({ ...login, username: e.target.value })} placeholder="cth. rina" required />
              {emp.pin ? (
                <>
                  <Input label="PIN lama" type="password" inputMode="numeric" value={login.oldPin} onChange={e => setLogin({ ...login, oldPin: e.target.value })} placeholder="PIN saat ini" required />
                  <Input label="PIN baru (4–6 angka)" type="password" inputMode="numeric" value={login.newPin} onChange={e => setLogin({ ...login, newPin: e.target.value })} placeholder="PIN baru" required />
                </>
              ) : (
                <Input label="PIN awal (4–6 angka)" type="password" inputMode="numeric" value={login.newPin} onChange={e => setLogin({ ...login, newPin: e.target.value })} placeholder="cth. 5678" required />
              )}
              <Button size="sm" type="submit">Simpan akses</Button>
              <Button size="sm" variant="outline" type="button" onClick={() => setLoginId(null)}>Batal</Button>
            </div>
            <p className="text-[11px] text-muted-foreground">PIN tidak pernah ditampilkan, hanya bisa diganti. {emp.pin ? 'Masukkan PIN lama karyawan untuk menggantinya dengan PIN baru.' : 'Karyawan memakai username dan PIN awal ini untuk login di halaman Absen.'}</p>
          </form>
        )
      })()}

      {/* Tambah karyawan */}
      <form onSubmit={add} className="mt-4 card p-5 space-y-3">
        <h3 className="font-disp font-semibold text-[14px]">Tambah karyawan</h3>
        <div className="form-grid">
          <Input label="Nama" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          {/* TK1-A2-F1: editor jabatan hanya untuk sesi admin. Bukan admin:
              karyawan baru tersimpan tanpa jabatan; admin yang menetapkannya. */}
          {isAdmin ? (
          <div className="space-y-1.5">
            <Label>Jabatan</Label>
            <Select value={form.role} onValueChange={v => setForm({ ...form, role: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih Jabatan" /></SelectTrigger>
              <SelectContent>
                {pilihanJabatan.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
            {penjelasanRole(form.role) && <p className="text-[11px] text-muted-foreground max-w-xs">{penjelasanRole(form.role)}</p>}
          </div>
          ) : (
          <div className="space-y-1.5">
            <Label>Jabatan</Label>
            <div className="text-[12px] text-muted-foreground h-10 flex items-center">Diisi admin.</div>
          </div>
          )}
          <div className="space-y-1.5"><Label>Cabang</Label><Select value={form.branchId || '__none__'} onValueChange={v => setForm({ ...form, branchId: v === '__none__' ? '' : v })}><SelectTrigger className="w-44"><SelectValue placeholder="Pilih cabang" /></SelectTrigger><SelectContent><SelectItem value="__none__">Belum ditetapkan</SelectItem>{(db.branches||[]).map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select></div>
              <Input label="Departemen" value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} placeholder="cth. Operasional" list="dept-list-add" />
          <datalist id="dept-list-add">{departments.map(d => <option key={d} value={d} />)}</datalist>
          <Input label="Tanggal masuk" type="date" value={form.hireDate} onChange={e => setForm({ ...form, hireDate: e.target.value })} />
          <div className="space-y-1.5">
            <Label>Status kontrak</Label>
            <Select value={form.contractType} onValueChange={v => setForm({ ...form, contractType: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>{CONTRACT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input label="Gaji pokok (Rp/bulan)" type="number" value={form.baseSalary} onChange={e => setForm({ ...form, baseSalary: e.target.value })} />
          <Input label="Tunjangan (Rp/bulan)" type="number" value={form.allowance} onChange={e => setForm({ ...form, allowance: e.target.value })} />
          <Input label="Nomor HP" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="cth. 0812-3456-7890" />
          <Input label="Alamat" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Alamat tinggal" />
          <div className="space-y-1.5">
            <Label>Foto profil (ID Card, bukan biometrik)</Label>
            <div className="flex items-center gap-2">
              {form.photo ? <img src={form.photo} alt="Foto profil" className="h-12 w-10 rounded-lg border border-line object-cover" /> : <span className="flex h-12 w-10 items-center justify-center rounded-lg border border-line bg-slate-100 text-[11px] text-muted-foreground">Inisial</span>}
              <label className="cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold">Unggah foto<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => unggahFotoKaryawan(e, setForm)} /></label>
              {form.photo && <Button size="sm" variant="outline" type="button" onClick={() => setForm({ ...form, photo: '' })}>Hapus</Button>}
            </div>
          </div>
          <Input label="Kontak darurat (nama)" value={form.emergencyName} onChange={e => setForm({ ...form, emergencyName: e.target.value })} />
          <Input label="Kontak darurat (HP)" value={form.emergencyPhone} onChange={e => setForm({ ...form, emergencyPhone: e.target.value })} placeholder="cth. 0812-3456-7890" />
          <Input label="Hubungan kontak darurat" value={form.emergencyRelation} onChange={e => setForm({ ...form, emergencyRelation: e.target.value })} placeholder="cth. Ibu / Suami / Istri" />
          <Input label="Username" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} placeholder="cth. doni" />
          <Input label="PIN login (4–6 angka)" type="password" inputMode="numeric" value={form.pin} onChange={e => setForm({ ...form, pin: e.target.value })} placeholder="cth. 5678" required />
          <Button size="sm" type="submit">Tambah karyawan</Button>
        </div>
      </form>
      <p className="text-[11px] text-muted-foreground mt-2">Isi username dan PIN agar karyawan bisa login sendiri di halaman Absen. PIN awal langsung disimpan ter-hash (SHA-256) di perangkat ini dan tidak pernah ditampilkan lagi. Daftarkan wajah tiap karyawan lewat tombol "Daftar wajah" — absen hanya verifikasi wajah, selalu + lokasi. Sidik jari hanya untuk login portal, didaftarkan karyawan sesudah login PIN di Pengaturan Saya (admin di Pengaturan), dan hanya deskriptor wajah (128 angka) yang disimpan, bukan foto mentah. Karyawan nonaktif tidak muncul di daftar absen dan gaji.</p>

      <div className="mt-4 card p-5">
        <h3 className="font-disp font-semibold text-[14px] mb-3">Riwayat absensi terbaru</h3>
        {absensi.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada absensi. Karyawan absen lewat menu Absen.</p>}
        {[...absensi].sort((x, y) => String(y.checkIn || y.date).localeCompare(String(x.checkIn || x.date))).slice(0, 15).map(a => (
          <div key={a.id} className="flex gap-3 py-2 text-[13px] border-b border-line last:border-0">
            <b>{db.employees.find(e => e.id === a.employeeId)?.name || db.deletedEmployees?.find(e => String(e.id) === String(a.employeeId))?.name || '?'}</b>
            <span className="text-muted-foreground">{a.status === 'izin' ? `izin ${a.date}` : `masuk ${new Date(a.checkIn).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</span>
            {a.checkOut && <span className="text-muted-foreground">· pulang {new Date(a.checkOut).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>}
            <span className="ml-auto text-[11px] pill bg-ocean-soft text-ocean-ink flex items-center gap-1">{a.method === 'sidik-jari' ? <><Icon as={Fingerprint} size="sm" strokeWidth={1.5} /> Sidik jari</> : a.status === 'izin' ? 'Izin' : a.status === 'verifikasi' ? 'Perlu verifikasi' : <><Icon as={ScanFace} size="sm" strokeWidth={1.5} /> Wajah</>}</span>
          </div>
        ))}
      </div>
      {/* Konfirmasi hapus karyawan */}
      <AlertDialog open={!!hapusEmp} onOpenChange={o => { if (!o) setHapusEmp(null) }}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus karyawan {hapusEmp?.name || ''}?</AlertDialogTitle>
            <AlertDialogDescription>
              Karyawan ini dibuang dari daftar dan akses loginnya tidak berlaku lagi.
              Riwayat absensi, kontrak, izin/cuti, klaim, dan gaji lama tetap tersimpan.
              Akun admin tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan dari aplikasi,
              dan penghapusan ikut tersinkron ke cloud.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={hapusKaryawan}>Ya, hapus karyawan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Dialog pendaftaran wajah karyawan */}
      {enrollEmp && (
        <FaceCaptureDialog
          open
          onOpenChange={o => { if (!o) setEnrollEmp(null) }}
          title={`Daftar wajah — ${enrollEmp.name}`}
          description="Ambil foto wajah karyawan dari depan, seluruh wajah terlihat jelas dan cukup cahaya. Hanya deskriptor wajah yang disimpan, bukan fotonya."
          cekWajah={cekWajahDaftar}
          onSubmit={simpanWajah}
        />
      )}
    </div>
  )
}
