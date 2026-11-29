// Verifikasi wajah di browser — @vladmandic/face-api.
// Model (tinyFaceDetector + faceLandmark68Net + faceRecognitionNet) di-bundle
// di public/models/ supaya jalan offline; tidak ada foto yang dikirim ke server.
// Yang disimpan per pegawai hanya deskriptor 128 angka (employees[].faceDescriptor),
// BUKAN foto mentah. Cocok bila jarak Euclidean < 0.6.
import * as faceapi from '@vladmandic/face-api'

export const FACE_MATCH_THRESHOLD = 0.6

let loaded = false
let loading = null

export async function loadFaceModels() {
  if (loaded) return
  if (!loading) {
    loading = (async () => {
      await faceapi.nets.tinyFaceDetector.loadFromUri('/models')
      await faceapi.nets.faceLandmark68Net.loadFromUri('/models')
      await faceapi.nets.faceRecognitionNet.loadFromUri('/models')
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
export async function descriptorFromImage(src) {
  await loadFaceModels()
  const img = await imgFromSrc(src)
  const det = await faceapi
    .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptor()
  return det ? det.descriptor : null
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
    return { cocok: false, distance: null, pesan: 'Wajah pegawai ini belum didaftarkan. Minta admin mendaftarkan wajah di menu Pegawai.' }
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
    pesan: `Wajah tidak cocok dengan yang terdaftar (jarak ${distance.toFixed(2)}, batas ${FACE_MATCH_THRESHOLD.toFixed(2)}). Absen ditolak — pastikan yang absen adalah pegawai yang bersangkutan.`,
  }
}
