import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { initSync } from './lib/db.js'
createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter><App/></BrowserRouter></React.StrictMode>
)
// Sinkron database ke backend jarak jauh (Supabase/MySQL) bila dikonfigurasi.
// Non-blocking: initSync() menarik + menggabung data di latar belakang lalu
// mengulang tiap 5 menit, dan tidak pernah throw. Bila adapter lokal
// (default), ini no-op.
initSync()