// Verifikasi wajah di browser — @vladmandic/face-api.
// Model (tinyFaceDetector + faceLandmark68Net + faceRecognitionNet) di-bundle
// di public/models/ supaya jalan offline; tidak ada foto yang dikirim ke server.
// Yang disimpan per karyawan hanya deskriptor 128 angka (employees[].faceDescriptor),
// BUKAN foto mentah. Cocok bila jarak Euclidean < FACE_MATCH_THRESHOLD.
//
// Ambang 0,45 — ambang 0,25 terbukti menolak wajah asli paduka di HP (jarak 0,39, 2026-12-20); 0,45 masih di bawah ambang umum face-api 0,6. Pengukuran lama 0,25 — diukur 2026-11-29 di browser dgn foto tes ini:
// wajah-sama maks 0,11 (jpg vs webp 0,06–0,09; varian terang/gelap/ukuran
// 0,05–0,11; descriptor lama-vs-baru 0,07–0,08), beda-orang min 0,35
// (A–B 0,59; A–C 0,35–0,37; B–C 0,53–0,55). Ambang 0,5 TIDAK cukup: A–C
// 0,35 < 0,5 sehingga orang C tetap diterima sebagai A. Semua foto tes
// AI-generated — uji foto orang nyata di HP tetap diperlukan sebelum ambang
// ini dianggap final.
export const FACE_MATCH_THRESHOLD = 0.45

// Sisi terpanjang gambar sebelum deteksi (px). Tiny detector (inputSize 320)
// tidak stabil pada gambar ~1000px ke atas: foto webp A 1600px yang sudah
// dikompres aplikasi ke 1024px gagal terdeteksi ("Tidak ada wajah"), padahal
// wajah frontal jelas — setelah di-downscale ke 640px wajah terdeteksi dan
// deskriptornya berjarak 0,03 dari foto jpg orang yang sama.
const DETEKSI_MAKS_SISI = 640

import * as faceapi from '@vladmandic/face-api'

let loaded = false
let loading = null

export async function loadFaceModels() {
  if (loaded) return
  if (!loading) {
    loading = (async () => {
      try {
        await faceapi.nets.tinyFaceDetector.loadFromUri('/models')
        await faceapi.nets.faceLandmark68Net.loadFromUri('/models')
        await faceapi.nets.faceRecognitionNet.loadFromUri('/models')
      } catch (err) {
        // Pesan jelas, bukan error generik: model tidak ada di /models.
        // Shard biner model TIDAK ikut repo (di-gitignore) — disalin dari
        // paket npm lewat postinstall/prebuild (scripts/copy-face-models.mjs).
        // Pesan ini diteruskan ke pengguna oleh verifikasiWajah() di bawah.
        throw new Error(
          'Model pengenalan wajah tidak bisa dimuat dari /models. ' +
          'Kemungkinan model belum disalin (jalankan npm install lalu build ulang) ' +
          'atau server tidak menyajikan folder public/models. ' +
          'Absensi wajah tidak bisa dipakai sampai model tersedia. (' + (err?.message || 'model') + ')',
        )
      }
      loaded = true
    })().catch(err => { loading = null; throw err })
  }
  return loading
}

function imgFromSrc(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Foto tidak bisa dibaca. Ambil ulang fotonya.'))
    img.src = src
  })
}

// Deskriptor 128 angka dari satu foto, atau null bila tidak ada wajah terdeteksi.
// Gambar besar di-downscale dulu ke maks. 640px (lihat DETEKSI_MAKS_SISI):
// detector kecil tidak stabil pada gambar ~1000px ke atas.
export async function descriptorFromImage(src) {
  await loadFaceModels()
  const img = await imgFromSrc(src)
  let target = img
  const sisi = Math.max(img.width, img.height)
  if (sisi > DETEKSI_MAKS_SISI) {
    const skala = DETEKSI_MAKS_SISI / sisi
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * skala)
    c.height = Math.round(img.height * skala)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    target = c
  }
  const opsi = new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.4 })
  const det = await faceapi.detectSingleFace(target, opsi).withFaceLandmarks().withFaceDescriptor()
  if (!det) return null
  // Rata-rata deskriptor asli + cermin: mengurangi variasi pose/kamera depan
  // HP yang membuat wajah sama berjarak jauh. Pendaftaran memakai jalur sama.
  try {
    const w = target.width || img.width, h = target.height || img.height
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d'); ctx.translate(w, 0); ctx.scale(-1, 1); ctx.drawImage(target, 0, 0)
    const det2 = await faceapi.detectSingleFace(c, opsi).withFaceLandmarks().withFaceDescriptor()
    if (det2) return Float32Array.from(det.descriptor, (v, i) => (v + det2.descriptor[i]) / 2)
  } catch { /* cermin gagal: pakai deskriptor asli */ }
  return det.descriptor
}

// Jarak Euclidean antara dua deskriptor (0 = wajah yang sama persis).
export function jarakWajah(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity
  let s = 0
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d }
  return Math.sqrt(s)
}

function bulat2(n) { return n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100 }

// Bandingkan foto dengan deskriptor terdaftar pegawai.
// { cocok, distance, pesan } — pesan berbahasa Indonesia, siap ditampilkan.
export async function verifikasiWajah(src, terdaftar) {
  if (!terdaftar || !terdaftar.length) {
    return { cocok: false, distance: null, pesan: 'Wajah karyawan ini belum didaftarkan. Minta admin mendaftarkan wajah di menu Karyawan.' }
  }
  let desc
  try {
    desc = await descriptorFromImage(src)
  } catch (err) {
    return { cocok: false, distance: null, pesan: 'Pengenalan wajah gagal dimuat. Periksa koneksi lalu coba lagi. (' + (err?.message || 'model') + ')' }
  }
  if (!desc) {
    return { cocok: false, distance: null, pesan: 'Tidak ada wajah terdeteksi di foto. Pastikan seluruh wajah terlihat jelas dan cukup cahaya, lalu ambil ulang.' }
  }
  const distance = jarakWajah(desc, terdaftar)
  if (distance < FACE_MATCH_THRESHOLD) return { cocok: true, distance: bulat2(distance), pesan: '' }
  return {
    cocok: false,
    distance: bulat2(distance),
    pesan: `Wajah tidak cocok dengan yang terdaftar (jarak ${distance.toFixed(2)}, batas ${FACE_MATCH_THRESHOLD.toFixed(2)}). Absen ditolak — pastikan yang absen adalah karyawan yang bersangkutan.`,
  }
}
