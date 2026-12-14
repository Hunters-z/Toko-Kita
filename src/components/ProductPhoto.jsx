import { useEffect, useState } from 'react'
import { productPhotoSrc } from '../lib/productPhoto.js'

// Foto produk dengan fallback yang bekerja: bila sumber foto kosong atau
// gagal dimuat (mis. file seed tidak ada), tampilkan emoji produk di atas
// latar netral — bukan teks alt patah di kotak kosong.
export default function ProductPhoto({ product, name, imgClassName = '', fallbackClassName = '', style, draggable }) {
  const src = productPhotoSrc(product)
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [src])
  const label = name || product?.name || 'Produk'
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={label}
        className={imgClassName}
        style={style}
        draggable={draggable}
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <span className={fallbackClassName} role="img" aria-label={label}>
      {product?.emoji || '📦'}
    </span>
  )
}
