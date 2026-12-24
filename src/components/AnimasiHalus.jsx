import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

gsap.registerPlugin(ScrollTrigger)

// true bila pengguna memilih gerak dikurangi di sistemnya. Semua
// animasi di berkas ini (dan pemakai helper ini) mati total saat
// true; elemen tetap terlihat apa adanya, tidak disembunyikan CSS.
export function kurangiGerak() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Rute publik = semua rute selain area admin dan karyawan. Gulir
// halus Lenis hanya untuk etalase publik; area kerja (admin/
// karyawan) memakai gulir bawaan agar tabel/modal tidak terganggu.
function rutePublik(pathname) {
  return !pathname.startsWith('/admin') && !pathname.startsWith('/karyawan')
}

// Animasi halus global, dipasang sekali di App:
// 1) Lenis: gulir halus jendela (window) di rute publik saja.
//    Area gulir di dalam modal/laci ditandai data-lenis-prevent
//    supaya tetap menggulir sendiri, tidak ikut digerakkan Lenis.
// 2) GSAP + ScrollTrigger: elemen bertanda data-reveal muncul
//    memudar + naik 16px saat masuk layar, sekali saja, lalu
//    transform dibersihkan (clearProps) supaya tidak tertinggal
//    menjadi containing block bagi elemen position:fixed.
// Keduanya mati total saat prefers-reduced-motion: reduce.
export default function AnimasiHalus() {
  const { pathname } = useLocation()
  const publik = rutePublik(pathname)

  useEffect(() => {
    if (!publik || kurangiGerak()) return undefined
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.1,
      prevent: (node) => Boolean(node.closest?.('[data-lenis-prevent]')),
    })
    return () => lenis.destroy()
  }, [publik])

  useEffect(() => {
    if (kurangiGerak()) return undefined
    let ctx
    // rAF: tunggu DOM rute baru benar-benar terpasang (halaman
    // admin/karyawan dimuat lazy) sebelum mencari [data-reveal].
    const raf = requestAnimationFrame(() => {
      ctx = gsap.context(() => {
        gsap.utils.toArray('[data-reveal]').forEach((el, i) => {
          gsap.fromTo(el,
            { opacity: 0, y: 16 },
            {
              opacity: 1,
              y: 0,
              duration: 0.5,
              ease: 'power3.out',
              // Stagger ringan berputar 0-3 langkah agar elemen
              // yang jauh di bawah tidak menunggu terlalu lama.
              delay: (i % 4) * 0.06,
              clearProps: 'transform',
              scrollTrigger: { trigger: el, start: 'top 88%', once: true },
            })
        })
      })
      ScrollTrigger.refresh()
    })
    return () => {
      cancelAnimationFrame(raf)
      // revert mengembalikan elemen ke keadaan semula (terlihat)
      // dan membunuh ScrollTrigger rute lama.
      ctx?.revert()
    }
  }, [pathname])

  return null
}
