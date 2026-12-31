// Adapter Turso (libSQL/SQLite cloud) lewat proxy server /api/turso.
// Token Turso hanya di env Vercel; browser hanya token sesi PIN.
import { buatAdapterProxy } from './proxyCloud.js'
const p = buatAdapterProxy({
  id: 'turso', label: 'Turso otomatis (server)', endpoint: '/api/turso',
  tokenKey: 'tk_turso_token', namaServer: 'Turso',
  pesanBelumKonfigurasi: 'Variabel TURSO_DATABASE_URL / TURSO_AUTH_TOKEN belum diisi di Vercel Environment Variables (Settings → Environment Variables), lalu deploy ulang.',
})
export const statusTurso = p.status
export const loginTurso = p.login
export const sidikTantanganTurso = p.sidikTantangan
export const sidikLoginTurso = p.sidikLogin
export const refreshTokenTurso = p.refreshToken
export default p.adapter
