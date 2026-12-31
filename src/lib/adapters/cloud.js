// Adapter Supabase otomatis lewat proxy server /api/cloud.
// Kunci hanya di env Vercel; browser hanya token sesi PIN.
import { buatAdapterProxy } from './proxyCloud.js'
const p = buatAdapterProxy({
  id: 'cloud', label: 'Supabase otomatis (server)', endpoint: '/api/cloud',
  tokenKey: 'tk_cloud_token', namaServer: 'Supabase',
  pesanBelumKonfigurasi: 'Variabel SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi di Vercel Environment Variables (Settings → Environment Variables), lalu deploy ulang.',
})
export const statusCloud = p.status
export const loginCloud = p.login
export const sidikTantanganCloud = p.sidikTantangan
export const sidikLoginCloud = p.sidikLogin
export const refreshTokenCloud = p.refreshToken
export default p.adapter
