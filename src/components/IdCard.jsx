// ID Card staf CR80 (85,6 x 54 mm) — preview di layar memakai
// komponen + ukuran yang sama persis dengan hasil cetak. Lembar A4
// massal: 2 kolom x 4 baris per halaman, garis potong putus-putus,
// jarak aman 10 mm dari tepi kertas (lihat .idcard-sheet di index.css).
// Barcode hanya ID karyawan (lihat lib/idCard.js) — bukan kredensial.
import { createPortal } from 'react-dom'
import { barcodeBars } from '../lib/idCard.js'
import { Button } from '@/components/ui/button.jsx'
import { Printer } from 'lucide-react'

export function IdCardView({ data: kartu }) {
  const { bars, width } = barcodeBars(kartu.id)
  return (
    <div
      className="idcard"
      role="img"
      aria-label={`ID Card ${kartu.nama}, ${kartu.peran}, ID ${kartu.id}`}
      style={{
        width: '85.6mm', height: '54mm', maxWidth: '100%',
        aspectRatio: '85.6 / 54',
      }}
    >
      <div className="idcard-head">
        <img src={kartu.logo} alt="" className="idcard-logo" />
        <div className="idcard-toko">
          <strong>{kartu.toko}</strong>
          <span>Kartu Identitas Staf</span>
        </div>
        <span className="idcard-peran">{kartu.peran}</span>
      </div>
      <div className="idcard-body">
        {kartu.foto
          ? <img src={kartu.foto} alt="" className="idcard-foto" />
          : <div className="idcard-foto idcard-inisial" aria-hidden="true">{kartu.inisial}</div>}
        <div className="idcard-isi">
          <strong className="idcard-nama">{kartu.nama}</strong>
          <span className="idcard-jabatan">{kartu.peran}{kartu.cabang ? ` · ${kartu.cabang}` : ''}</span>
          <span className="idcard-idlabel">ID Karyawan</span>
          <span className="idcard-id">{kartu.id}</span>
        </div>
        <div className="idcard-barcode">
          <svg viewBox={`0 0 ${width} 24`} preserveAspectRatio="none" aria-hidden="true">
            {bars.map((b, i) => <rect key={i} x={b.x} y="0" width={b.w} height="24" fill="#0f172a" />)}
          </svg>
          <span>{kartu.id}</span>
        </div>
      </div>
      <div className="idcard-kaki">Barcode hanya pengenal ID — bukan alat login/absen.</div>
    </div>
  )
}

/** Lembar cetak A4 (tersembunyi di layar, satu-satunya yang tercetak). */
export function IdCardPrintSheet({ cards: kartuList = [] }) {
  const halaman = []
  for (let i = 0; i < kartuList.length; i += 8) halaman.push(kartuList.slice(i, i + 8))
  // Portal ke body: di luar shell aplikasi, supaya CSS print bisa
  // menyembunyikan seluruh aplikasi dan hanya lembar ini tercetak.
  return createPortal(
    <div className="idcard-sheet" aria-hidden="true">
      {halaman.map((isi, h) => (
        <div key={h} className="idcard-page">
          {isi.map((kartu, i) => <IdCardView key={`${kartu.id}-${i}`} data={kartu} />)}
        </div>
      ))}
    </div>,
    document.body,
  )
}

export function TombolCetakIdCard({ label = 'Cetak ID Card', disabled = false }) {
  return (
    <Button type="button" disabled={disabled} onClick={() => window.print()} className="gap-2">
      <Printer size={16} /> {label}
    </Button>
  )
}
