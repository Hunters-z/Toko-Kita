import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { animate } from 'animejs'

// Transisi halaman (Anime.js): halaman masuk bergeser dari kanan
// (28px) sambil memudar, 300ms, tiap pindah rute di shell
// admin/karyawan. Diam total bila pengguna memilih
// prefers-reduced-motion. Modal/dialog tetap memakai animasi
// bawaan komponen UI (tailwindcss-animate), tidak diubah.
export default function PageTransition({ children }) {
  const ref = useRef(null)
  const { pathname } = useLocation()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const anim = animate(el, {
      opacity: [0, 1],
      translateX: [28, 0],
      duration: 300,
      ease: 'outCubic',
      // Bersihkan transform sesudah selesai: transform yang tertinggal
      // menjadikan wrapper ini containing block, sehingga modal
      // position:fixed di dalam halaman jadi relatif ke halaman
      // (turun ke bawah/tertutup navbar), bukan ke layar.
      onComplete: () => { el.style.transform = '' },
    })
    return () => anim.cancel()
  }, [pathname])

  return <div ref={ref} className="min-w-0">{children}</div>
}
