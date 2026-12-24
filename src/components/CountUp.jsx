import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { rp } from '../lib/store.js'
import { kurangiGerak } from './AnimasiHalus.jsx'

// Angka statistik menghitung naik ke nilai NYATA (GSAP), maks 0,9 detik.
// format: 'rp' = Rupiah (rp dari store), selain itu bilangan bulat id-ID.
// Diam langsung di nilai akhir bila prefers-reduced-motion. Nilai negatif
// dihitung dari 0 ke nilai aslinya (tidak dipalsukan jadi positif).
// Pembaca layar membaca nilai akhir (aria-label), bukan angka berjalan.
export default function CountUp({ value, format = 'int', suffix = '' }) {
  const target = Number.isFinite(value) ? value : 0
  const [shown, setShown] = useState(0)
  const shownRef = useRef(0)

  useEffect(() => {
    if (kurangiGerak() || shownRef.current === target) {
      shownRef.current = target
      setShown(target)
      return undefined
    }
    const obj = { v: shownRef.current }
    const anim = gsap.to(obj, {
      v: target,
      duration: 0.9,
      ease: 'power3.out',
      onUpdate: () => {
        shownRef.current = obj.v
        setShown(obj.v)
      },
      onComplete: () => {
        shownRef.current = target
        setShown(target)
      },
    })
    return () => anim.kill()
  }, [target])

  const fmt = (n) => (format === 'rp' ? rp(n) : Math.round(n).toLocaleString('id-ID')) + suffix
  return (
    <span aria-label={fmt(target)}>
      <span aria-hidden="true">{fmt(shown)}</span>
    </span>
  )
}
