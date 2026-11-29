// Menyalin model face-api dari paket npm @vladmandic/face-api ke public/models/.
//
// Kenapa skrip ini ada: absensi wajah memuat model dari /models (lihat
// src/lib/face.js). File shard binernya ~7 MB dan sengaja TIDAK ada di repo
// (diabaikan .gitignore) — clone baru dari GitHub tidak punya model sehingga
// absensi wajah rusak. Skrip ini menyalinnya dari paket npm yang sudah
// terpasang, jadi `npm install` (postinstall) sudah cukup.
//
// Tata letak yang dihasilkan sama persis dengan yang dipakai aplikasi:
// paket npm menyimpan tiap model sebagai satu file .bin, sedangkan loader
// face-api membaca manifest yang merujuk file shard. Skrip ini memotong
// .bin menjadi shard 4 MiB (persis seperti hasil konverter tfjs) dan
// menulis manifest dengan path shard tersebut. Manifest yang sudah ada dan
// sudah benar dibiarkan apa adanya (tidak ditulis ulang).
//
// Idempotent: file yang sudah ada dengan isi yang sama dilewati.
// Node stdlib saja — tanpa dependensi tambahan.
//
// Pakai:  node scripts/copy-face-models.mjs
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SRC_DIR = join(ROOT, 'node_modules', '@vladmandic', 'face-api', 'model')
const DEST_DIR = join(ROOT, 'public', 'models')

// Ukuran shard yang dipakai konverter tfjs (4 MiB). Potongan .bin sepanjang
// ini menghasilkan file yang sama persis dengan shard yang selama ini
// dipakai aplikasi (mis. face_recognition: 4.194.304 + 2.249.728).
const SHARD_SIZE = 4 * 1024 * 1024

const MODELS = [
  'tiny_face_detector_model',
  'face_landmark_68_model',
  'face_recognition_model',
]

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function fail(msg) {
  console.error(`copy-face-models: ${msg}`)
  process.exit(1)
}

function writeIfChanged(path, buf, label) {
  if (existsSync(path) && sha256(readFileSync(path)) === sha256(buf)) {
    console.log(`  lewati (sudah ada): ${label}`)
    return false
  }
  writeFileSync(path, buf)
  console.log(`  tulis: ${label} (${buf.length} byte)`)
  return true
}

function main() {
  if (!existsSync(SRC_DIR)) {
    fail(
      `paket @vladmandic/face-api tidak ditemukan di node_modules.\n` +
      `  Jalankan dulu: npm install\n` +
      `  (mencari di ${SRC_DIR})`,
    )
  }
  mkdirSync(DEST_DIR, { recursive: true })

  let written = 0
  for (const name of MODELS) {
    const binPath = join(SRC_DIR, `${name}.bin`)
    const npmManifestPath = join(SRC_DIR, `${name}-weights_manifest.json`)
    if (!existsSync(binPath) || !existsSync(npmManifestPath)) {
      fail(`file model ${name} tidak lengkap di paket npm (mencari ${name}.bin + manifest). Coba: npm install ulang @vladmandic/face-api`)
    }

    const bin = readFileSync(binPath)
    const npmManifest = JSON.parse(readFileSync(npmManifestPath, 'utf8'))
    if (!Array.isArray(npmManifest) || npmManifest.length !== 1 || !Array.isArray(npmManifest[0].paths) || npmManifest[0].paths.length !== 1) {
      fail(`struktur manifest ${name} di paket npm tidak seperti yang diharapkan (1 grup, 1 path). Periksa versi @vladmandic/face-api.`)
    }

    // Potong .bin menjadi shard 4 MiB.
    const shards = []
    for (let off = 0; off < bin.length; off += SHARD_SIZE) {
      shards.push(bin.subarray(off, Math.min(off + SHARD_SIZE, bin.length)))
    }
    const shardNames = shards.map((_, i) => `${name}-shard${i + 1}`)

    console.log(`${name}: ${bin.length} byte -> ${shards.length} shard`)
    shardNames.forEach((shardName, i) => {
      if (writeIfChanged(join(DEST_DIR, shardName), shards[i], shardName)) written++
    })

    // Manifest: pakai isi manifest npm, hanya path-nya diganti ke nama shard.
    // Bila manifest tujuan sudah ada dengan path + bobot yang sama, biarkan.
    const manifestPath = join(DEST_DIR, `${name}-weights_manifest.json`)
    const targetManifest = JSON.parse(JSON.stringify(npmManifest))
    targetManifest[0].paths = shardNames
    const targetText = JSON.stringify(targetManifest)
    let manifestOk = false
    if (existsSync(manifestPath)) {
      try {
        const cur = JSON.parse(readFileSync(manifestPath, 'utf8'))
        manifestOk =
          Array.isArray(cur) && cur.length === 1 &&
          JSON.stringify(cur[0].paths) === JSON.stringify(shardNames) &&
          JSON.stringify(cur[0].weights) === JSON.stringify(npmManifest[0].weights)
      } catch { manifestOk = false }
    }
    if (manifestOk) {
      console.log(`  lewati (sudah ada): ${name}-weights_manifest.json`)
    } else if (writeIfChanged(manifestPath, Buffer.from(targetText, 'utf8'), `${name}-weights_manifest.json`)) {
      written++
    }
  }

  console.log(written === 0
    ? 'copy-face-models: semua model sudah lengkap, tidak ada yang disalin.'
    : `copy-face-models: selesai, ${written} file ditulis ke public/models/.`)
}

main()
