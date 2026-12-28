// Slip gaji format A Biru Klasik (pilihan paduka 28 Des 2026, bukan gabungan):
// pita biru penuh di atas berisi nama toko + SLIP GAJI + periode, badan putih,
// karyawan, ringkasan absensi yang jelas, rincian bergaris, bar total biru pucat.
// PDF ditulis langsung (A4) tanpa dependensi tambahan; teks dinormalisasi
// ke Latin-1 untuk font standar Helvetica bawaan PDF.
const BIRU = '#2563eb'
const BIRU_MUDA = '#dbeafe'
const BIRU_PUCAT = '#eff6ff'
const GARIS = '#dbe3ee'
const TEKS = '#111827'
const ABU = '#64748b'
const MERAH = '#dc2626'
const WARNA_STAT = { hijau: '#16a34a', kuning: '#d97706', biru: BIRU, abu: '#64748b' }
const statParts = stat => Array.isArray(stat) ? { label: stat[0], value: stat[1], note: stat[2] || '', tone: stat[3] || 'biru' } : stat

const clean = value => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[—–·]/g, '-').replace(/×/g, 'x').replace(/−/g, '-')
  .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
const esc = value => clean(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
const textWidth = (value, size) => clean(value).length * size * 0.52
const rgb = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ')

export function buatSlipGajiPdf({ shopName, period, employee, role, contractLabel, stats = [], rows, totalLabel, totalValue }) {
  const W = 595, H = 842, M = 48, CW = W - M * 2
  const ops = []
  const rect = (x, y, w, h, hex) => ops.push(`${rgb(hex)} rg ${x} ${y} ${w} ${h} re f`)
  const line = (x1, y1, x2) => ops.push(`${rgb(GARIS)} RG 1 w ${x1} ${y1} m ${x2} ${y1} l S`)
  const text = (value, x, y, size = 11, bold = false, hex = TEKS, align = 'left') => {
    const tx = align === 'right' ? x - textWidth(value, size) : x
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(hex)} rg ${tx.toFixed(1)} ${y} Td (${esc(value)}) Tj ET`)
  }

  rect(0, 0, W, H, '#ffffff')
  // Pita biru klasik penuh selebar halaman.
  rect(0, H - 132, W, 132, BIRU)
  text(shopName || 'Toko Kita', M, H - 62, 27, true, '#ffffff')
  text('SLIP GAJI', M, H - 94, 13, true, BIRU_MUDA)
  text(period, W - M, H - 72, 17, true, '#ffffff', 'right')

  let y = H - 182
  text('KARYAWAN', M, y, 10, true, ABU)
  text(employee, M, y - 30, 21, true)
  text([role, contractLabel].filter(Boolean).join('  |  '), M, y - 54, 11.5, false, ABU)
  y -= 84
  line(M, y, W - M)

  // Ringkasan absensi jelas: label berwarna, angka besar, keterangan.
  if (stats.length) {
    y -= 28
    text('RINGKASAN ABSENSI', M, y, 10, true, ABU)
    y -= 16
    const sw = CW / stats.length
    stats.forEach((stat, i) => {
      const { label, value, note, tone } = statParts(stat)
      const warna = WARNA_STAT[tone] || BIRU
      const x = M + i * sw
      rect(x, y - 4, 30, 4, warna)
      text(String(label).toUpperCase(), x, y - 22, 10, true, warna)
      text(value, x, y - 46, 16, true)
      if (note) text(note, x, y - 64, 8.5, false, ABU)
    })
    y -= 88
    line(M, y, W - M)
  }

  for (const [label, value, negative] of rows) {
    y -= 30
    text(label, M, y, 12, false, '#334155')
    if (value) text(value, W - M, y, 12, true, negative ? MERAH : TEKS, 'right')
    y -= 14
    line(M, y, W - M)
  }
  y -= 16
  rect(M, y - 58, CW, 58, BIRU_PUCAT)
  text(totalLabel, M + 20, y - 37, 14, true)
  text(totalValue, W - M - 20, y - 39, 20, true, BIRU, 'right')

  text('Dokumen ini dibuat otomatis dari data absensi dan kontrak karyawan.', M, 54, 9.5, false, ABU)

  const stream = ops.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.forEach(off => { pdf += `${String(off).padStart(10, '0')} 00000 n \n` })
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([pdf], { type: 'application/pdf' })
}

// Gambar slip untuk dibagikan (WhatsApp), format A sama dengan PDF.
export function buatSlipGajiPng({ shopName, period, employee, role, contractLabel, stats = [], rows, totalLabel, totalValue }) {
  const W = 1080, H = 1400, M = 84, CW = W - M * 2
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const x = canvas.getContext('2d')
  const teks = (value, tx, ty, font, warna, align = 'left') => {
    x.font = font; x.fillStyle = warna; x.textAlign = align
    x.fillText(value, tx, ty); x.textAlign = 'left'
  }
  const garis = y => { x.strokeStyle = GARIS; x.lineWidth = 2; x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke() }
  const F = (berat, ukuran) => `${berat} ${ukuran}px system-ui, sans-serif`

  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H)
  x.fillStyle = BIRU; x.fillRect(0, 0, W, 230)
  teks(shopName || 'Toko Kita', M, 108, F(700, 62), '#ffffff')
  teks('SLIP GAJI', M, 164, F(700, 32), BIRU_MUDA)
  teks(period, W - M, 126, F(700, 40), '#ffffff', 'right')

  let y = 322
  teks('KARYAWAN', M, y, F(700, 26), ABU)
  teks(employee || '-', M, y + 62, F(700, 54), TEKS)
  teks([role, contractLabel].filter(Boolean).join('  |  '), M, y + 112, F(400, 32), ABU)
  y += 156; garis(y)

  if (stats.length) {
    y += 52
    teks('RINGKASAN ABSENSI', M, y, F(700, 26), ABU)
    y += 28
    const sw = CW / stats.length
    stats.forEach((stat, i) => {
      const { label, value, note, tone } = statParts(stat)
      const warna = WARNA_STAT[tone] || BIRU
      const kx = M + i * sw
      x.fillStyle = warna; x.fillRect(kx, y, 58, 8)
      teks(String(label).toUpperCase(), kx, y + 42, F(700, 27), warna)
      teks(value, kx, y + 92, F(700, 42), TEKS)
      if (note) teks(note, kx, y + 128, F(400, 23), ABU)
    })
    y += 166; garis(y)
  }

  for (const [label, value, negative] of rows) {
    y += 58
    teks(label, M, y, F(400, 34), '#334155')
    if (value) teks(value, W - M, y, F(700, 34), negative ? MERAH : TEKS, 'right')
    y += 26; garis(y)
  }
  y += 30
  x.fillStyle = BIRU_PUCAT; x.fillRect(M, y, CW, 104)
  teks(totalLabel, M + 36, y + 68, F(700, 38), TEKS)
  teks(totalValue, W - M - 36, y + 72, F(700, 54), BIRU, 'right')
  teks('Dibuat otomatis dari data absensi dan kontrak karyawan.', M, H - 56, F(400, 27), ABU)
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}

const escHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Cetak langsung dari browser, format A sama dengan PDF/gambar.
export function cetakSlipGaji(data) {
  const w = window.open('', '_blank', 'width=820,height=1000')
  if (!w) return false
  const stats = (data.stats || []).map(stat => {
    const { label, value, note, tone } = statParts(stat)
    const warna = WARNA_STAT[tone] || BIRU
    return `<div class="stat"><div class="stat-bar" style="background:${warna}"></div><div class="stat-label" style="color:${warna}">${escHtml(String(label).toUpperCase())}</div><div class="stat-value">${escHtml(value)}</div>${note ? `<div class="stat-note">${escHtml(note)}</div>` : ''}</div>`
  }).join('')
  const rows = data.rows.map(([label, value, negative]) =>
    `<tr><td>${escHtml(label)}</td><td class="n${negative ? ' neg' : ''}">${escHtml(value)}</td></tr>`).join('')
  w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Slip gaji ${escHtml(data.employee)} ${escHtml(data.period)}</title>
<style>@page{size:A4;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:system-ui,sans-serif;color:${TEKS};margin:0}.head{background:${BIRU};color:#fff;padding:36px 48px;display:flex;justify-content:space-between;align-items:center}h1{margin:0;font-size:34px}.sub{color:${BIRU_MUDA};font-weight:700;letter-spacing:.06em;margin-top:6px}.period{font-size:20px;font-weight:700}.body{padding:36px 48px}.label{color:${ABU};font-weight:700;font-size:12px;letter-spacing:.08em}.name{font-size:30px;font-weight:700;margin:6px 0}.meta{color:${ABU}}hr{border:0;border-top:1px solid ${GARIS};margin:26px 0}.stats{display:flex;gap:16px}.stat{flex:1}.stat-bar{width:42px;height:6px;margin-bottom:10px}.stat-label{font-weight:700;font-size:12px;letter-spacing:.06em}.stat-value{font-size:24px;font-weight:700;margin-top:4px}.stat-note{color:${ABU};font-size:12px;margin-top:3px}table{width:100%;border-collapse:collapse}td{padding:14px 0;border-bottom:1px solid ${GARIS};color:#334155}.n{text-align:right;font-weight:700;color:${TEKS}}.neg{color:${MERAH}}.total{background:${BIRU_PUCAT};display:flex;justify-content:space-between;align-items:center;padding:22px 24px;margin-top:22px;font-size:18px;font-weight:700}.total b{color:${BIRU};font-size:28px}.note{color:${ABU};font-size:12px;margin-top:40px}</style></head>
<body><div class="head"><div><h1>${escHtml(data.shopName)}</h1><div class="sub">SLIP GAJI</div></div><div class="period">${escHtml(data.period)}</div></div>
<div class="body"><div class="label">KARYAWAN</div><div class="name">${escHtml(data.employee)}</div><div class="meta">${escHtml([data.role, data.contractLabel].filter(Boolean).join('  |  '))}</div>
<hr>${stats ? `<div class="label">RINGKASAN ABSENSI</div><div class="stats" style="margin-top:16px">${stats}</div><hr>` : ''}
<table>${rows}</table>
<div class="total"><span>${escHtml(data.totalLabel)}</span><b>${escHtml(data.totalValue)}</b></div>
<p class="note">Dokumen ini dibuat otomatis dari data absensi dan kontrak karyawan.</p></div></body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 250)
  return true
}

export function nomorWhatsApp(phone) {
  let n = String(phone || '').replace(/\D/g, '')
  if (n.startsWith('0')) n = `62${n.slice(1)}`
  return n.length >= 10 ? n : ''
}
