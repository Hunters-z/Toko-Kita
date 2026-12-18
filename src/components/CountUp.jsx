import { useEffect, useRef, useState } from 'react'
import { animate } from 'animejs'
import { rp } from '../lib/store.js'

// Angka statistik menghitung naik ke nilai NYATA (Anime.js), maks 900ms.
// format: 'rp' = Rupiah (rp dari store), selain itu bilangan bulat id-ID.
// Diam langsung di nilai akhir bila prefers-reduced-motion. Nilai negatif
// dihitung dari 0 ke nilai aslinya (tidak dipalsukan jadi positif).
// Pembaca layar membaca nilai akhir (aria-label), bukan angka berjalan.
export default function CountUp({ value, format = 'int', suffix = '' }) {
  const target = Number.isFinite(value) ? value : 0
  const [shown, setShown] = useState(0)
  const shownRef = useRef(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || shownRef.current === target) {
      shownRef.current = target
      setShown(target)
      return
    }
    const obj = { v: shownRef.current }
    const anim = animate(obj, {
      v: target,
      duration: 900,
      ease: 'outCubic',
      onUpdate: () => {
        shownRef.current = obj.v
        setShown(obj.v)
      },
      onComplete: () => {
        shownRef.current = target
        setShown(target)
      },
    })
    return () => anim.cancel()
  }, [target])

  const fmt = (n) => (format === 'rp' ? rp(n) : Math.round(n).toLocaleString('id-ID')) + suffix
  return (
    <span aria-label={fmt(target)}>
      <span aria-hidden="true">{fmt(shown)}</span>
    </span>
  )
}
