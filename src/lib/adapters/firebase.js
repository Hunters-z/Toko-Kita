// Adapter Firebase (Cloud Firestore) lewat proxy server /api/firebase.
// Service account hanya di env Vercel; browser hanya token sesi PIN
// dan tidak pernah bicara ke googleapis.com.
import { buatAdapterProxy } from './proxyCloud.js'
const p = buatAdapterProxy({
  id: 'firebase', label: 'Firebase otomatis (server)', endpoint: '/api/firebase',
  tokenKey: 'tk_firebase_token', namaServer: 'Firebase',
  pesanBelumKonfigurasi: 'Variabel FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY belum diisi di Vercel Environment Variables (Settings → Environment Variables), lalu deploy ulang.',
})
export const statusFirebase = p.status
export const loginFirebase = p.login
export const sidikTantanganFirebase = p.sidikTantangan
export const sidikLoginFirebase = p.sidikLogin
export const refreshTokenFirebase = p.refreshToken
export default p.adapter
