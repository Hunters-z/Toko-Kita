// Lampiran klaim pengeluaran — foto kwitansi / dokumen PDF.
// Foto dikecilkan di browser (maks 1200px, target < 300 KB data URL);
// PDF diteruskan apa adanya maks 700 KB. Lampiran tersimpan di rekaman
// klaim dalam DB utama, jadi ikut sinkron cloud Supabase (JSON) dan
// backup. Batas ukuran menjaga localStorage/JSON cloud tetap aman.
export const ATTACH_MAX_FILES = 3
export const ATTACH_IMAGE_MAX_FILE = 5 * 1024 * 1024
export const ATTACH_PDF_MAX_FILE = 700 * 1024
export const ATTACH_IMAGE_MAX_BYTES = 300 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export function validateAttachmentFile(file) {
  if (!file) throw new Error('Tidak ada file yang dipilih.')
  if (IMAGE_TYPES.includes(file.type)) {
    if (file.size > ATTACH_IMAGE_MAX_FILE) throw new Error(`Foto ${file.name} terlalu besar (maks 5 MB).`)
    return 'foto'
  }
  if (file.type === 'application/pdf') {
    if (file.size > ATTACH_PDF_MAX_FILE) throw new Error(`PDF ${file.name} terlalu besar (maks 700 KB).`)
    return 'pdf'
  }
  throw new Error(`File ${file.name} harus foto PNG/JPG/WebP atau dokumen PDF.`)
}

const readAsDataURL = file => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = () => reject(new Error('File tidak bisa dibaca.'))
  r.readAsDataURL(file)
})

export async function processAttachmentFile(file) {
  const kind = validateAttachmentFile(file)
  if (kind === 'pdf') {
    return { name: file.name, type: file.type, kind, size: file.size, dataUrl: await readAsDataURL(file) }
  }
  const src = await readAsDataURL(file)
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'))
    i.src = src
  })
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  let out = canvas.toDataURL('image/webp', 0.82)
  if (out.length > ATTACH_IMAGE_MAX_BYTES) out = canvas.toDataURL('image/webp', 0.6)
  if (out.length > ATTACH_IMAGE_MAX_BYTES) out = canvas.toDataURL('image/jpeg', 0.72)
  if (out.length > ATTACH_IMAGE_MAX_BYTES) throw new Error(`Foto ${file.name} masih terlalu besar setelah dikecilkan.`)
  return { name: file.name, type: 'image/webp', kind, size: Math.round(out.length * 0.75), dataUrl: out }
}
