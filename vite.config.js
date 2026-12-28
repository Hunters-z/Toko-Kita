import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { pwaPlugin } from './scripts/pwa.mjs'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'

// Model face-api (tinyFaceDetector + faceLandmark68Net + faceRecognitionNet)
// TIDAK ada di repo: shard biner ~7 MB di-gitignore (public/models/*-shard*),
// disalin dari paket npm lewat postinstall/prebuild
// (scripts/copy-face-models.mjs). Bila model hilang, build harus GAGAL
// dengan pesan jelas — bukan sukses diam-diam lalu absensi wajah rusak di
// produksi (TK1-B3-F1). Hanya jalan saat build (apply: 'build'), bukan dev.
const MODEL_FILES = [
  'tiny_face_detector_model-weights_manifest.json',
  'tiny_face_detector_model-shard1',
  'face_landmark_68_model-weights_manifest.json',
  'face_landmark_68_model-shard1',
  'face_recognition_model-weights_manifest.json',
  'face_recognition_model-shard1',
  'face_recognition_model-shard2',
]

function faceModelsCheck() {
  return {
    name: 'face-models-check',
    apply: 'build',
    buildStart() {
      const hilang = MODEL_FILES.filter((f) => {
        const p = path.resolve(__dirname, 'public/models', f)
        try {
          return !existsSync(p) || statSync(p).size === 0
        } catch {
          return true
        }
      })
      if (hilang.length) {
        throw new Error(
          `[face-models-check] Model pengenalan wajah hilang/kosong di public/models/: ${hilang.join(', ')}. ` +
            'Jalankan: npm install (postinstall menyalin model dari @vladmandic/face-api) ' +
            'atau node scripts/copy-face-models.mjs, lalu build ulang. ' +
            'Tanpa model ini absensi wajah rusak — build dihentikan dengan sengaja.',
        )
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), faceModelsCheck(), pwaPlugin()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: { rollupOptions: { output: { manualChunks: { charts: ['recharts'], vendor: ['react','react-dom','react-router-dom'] } } } }
})
