// Halaman Jejak Pergerakan Stok — bukti traceability: setiap perubahan stok tercatat.
// Daftarnya dipakai bersama dengan tab "Log Barang" di halaman Inventaris
// (lihat src/components/StockMovesList.jsx).
import { Icon } from '@/components/ui/icon.jsx'
import { ArrowLeftRight } from 'lucide-react'
import StockMovesList from '../components/StockMovesList.jsx'

export default function StockMoves() {
  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-6">
        <Icon as={ArrowLeftRight} size="lg" className="text-hero" />
        <div>
          <h1 className="font-disp text-lg md:text-xl font-semibold">Jejak Pergerakan Stok</h1>
          <p className="text-[12px] text-muted-foreground">Setiap stok masuk & keluar tercatat: barang, jumlah, stok lama → baru, dokumen, dan pelakunya.</p>
        </div>
      </div>
      <StockMovesList />
    </div>
  )
}
