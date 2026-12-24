import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { motion, MotionConfig, useAnimationControls } from 'motion/react'
import { kurangiGerak } from './AnimasiHalus.jsx'
import { MOTION_EASE_OUT } from '../lib/motion.js'

// Transisi halaman (Motion): halaman masuk bergeser dari kanan
// (20px) sambil memudar, 280ms ease-out, tiap pindah rute di shell
// admin/karyawan. Diam total bila pengguna memilih
// prefers-reduced-motion (MotionConfig reducedMotion="user"
// ditambah cek kurangiGerak agar tidak ada geseran sama sekali).
// Tanpa key/remount: isi halaman tidak dipasang ulang, hanya
// wrapper-nya yang dianimasikan. Modal/dialog tetap memakai
// animasi bawaan komponen UI (tailwindcss-animate), tidak diubah.
export default function PageTransition({ children }) {
  const ref = useRef(null)
  const controls = useAnimationControls()
  const { pathname } = useLocation()

  useEffect(() => {
    if (kurangiGerak()) return undefined
    let batal = false
    controls.set({ opacity: 0, x: 20 })
    controls.start({
      opacity: 1,
      x: 0,
      transition: { duration: 0.28, ease: MOTION_EASE_OUT },
    }).then(() => {
      // Bersihkan transform sesudah selesai: transform yang
      // tertinggal menjadikan wrapper ini containing block,
      // sehingga modal position:fixed di dalam halaman jadi
      // relatif ke halaman (turun ke bawah/tertutup navbar),
      // bukan ke layar.
      if (!batal && ref.current) ref.current.style.transform = ''
    })
    return () => { batal = true; controls.stop() }
  }, [pathname, controls])

  return (
    <MotionConfig reducedMotion="user">
      <motion.div ref={ref} className="min-w-0" initial={false} animate={controls}>
        {children}
      </motion.div>
    </MotionConfig>
  )
}
