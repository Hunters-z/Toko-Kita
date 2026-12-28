import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
// Font self-hosted (@fontsource) — aplikasi React tanpa koneksi Google.
import '@fontsource/plus-jakarta-sans/400.css'
import '@fontsource/plus-jakarta-sans/500.css'
import '@fontsource/plus-jakarta-sans/600.css'
import '@fontsource/plus-jakarta-sans/700.css'
import '@fontsource/plus-jakarta-sans/800.css'
import '@fontsource/sora/500.css'
import '@fontsource/sora/600.css'
import '@fontsource/sora/700.css'
import '@fontsource/sora/800.css'
import './index.css'
import { initSync } from './lib/db.js'
import { initPwa } from './lib/pwa.js'
createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter><App/></BrowserRouter></React.StrictMode>
)
// Sinkron database ke backend jarak jauh (Supabase/MySQL) bila dikonfigurasi.
// Non-blocking: initSync() menarik + menggabung data di latar belakang lalu
// mengulang tiap 5 menit, dan tidak pernah throw. Bila adapter lokal
// (default), ini no-op.
initSync()
// PWA: prompt install + service worker (produksi saja).
initPwa()
