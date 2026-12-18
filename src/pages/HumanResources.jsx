import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { loadDB } from '../lib/store';

// Halaman RINGKASAN (baca-saja): semua data dari karyawan nyata di DB utama
// (db.employees). Bukan dari seed terpisah, bukan angka hardcode.
// Fitur HR lanjutan (tambah/edit pegawai, kontrak, rekrutmen) milik halaman Karyawan.
//
// Data karyawan TIDAK punya kolom departemen & gaji pokok sendiri:
// - Departemen diturunkan dari jabatan (peta di bawah) — jabatan yang tidak
//   dikenal memakai nama jabatannya sendiri sebagai departemen.
// - Gaji pokok tidak ada di data karyawan (tarif gaji dihitung dari absensi di
//   menu Slip Gaji) — kolomnya menampilkan "—", bukan angka karangan.
const DEPARTEMEN_PER_JABATAN = {
  kasir: 'Operasional',
  gudang: 'Logistik & Gudang',
  manager: 'Manajemen',
};

function departemenOf(role) {
  const key = (role || '').toLowerCase().trim();
  return DEPARTEMEN_PER_JABATAN[key] || (role || 'Umum');
}

export default function HumanResources() {
  const db = loadDB();
  const employees = db.employees || [];
  const departemen = new Set(employees.map(e => departemenOf(e.role)));
  const jabatan = new Set(employees.map(e => e.role || 'Staff'));

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Human Resources (SDM)</h1>
        <p className="text-sm text-muted-foreground">Kelola data karyawan, departemen, dan struktur gaji.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="card"><CardHeader className="pb-2"><CardTitle>Total Karyawan</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{employees.length}</CardContent></Card>
        <Card className="card"><CardHeader className="pb-2"><CardTitle>Departemen</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{departemen.size}</CardContent></Card>
        <Card className="card"><CardHeader className="pb-2"><CardTitle>Karyawan Aktif</CardTitle></CardHeader><CardContent className="text-2xl font-semibold text-emerald-600">{employees.length}</CardContent></Card>
      </div>
      <p className="text-xs text-muted-foreground -mt-2">
        {jabatan.size} jabatan berbeda · Status "Aktif" berarti karyawan masih terdaftar di database. Karyawan yang dihapus admin tidak tampil di sini.
      </p>

      <Card className="card">
        <CardHeader><CardTitle className="text-base">Struktur &amp; Data SDM</CardTitle></CardHeader>
        <CardContent>
          {employees.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada data karyawan. Tambah karyawan di menu Karyawan.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>NIK</TableHead>
                  <TableHead>Nama</TableHead>
                  <TableHead>Job Title</TableHead>
                  <TableHead>Departemen</TableHead>
                  <TableHead className="text-right">Gaji Pokok</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map(e => (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-xs">{e.id}</TableCell>
                    <TableCell className="font-medium">{e.name}</TableCell>
                    <TableCell>{e.role || 'Staff'}</TableCell>
                    <TableCell className="text-muted-foreground">{departemenOf(e.role)}</TableCell>
                    <TableCell className="text-right font-semibold text-muted-foreground" title="Tarif gaji diatur di menu Slip Gaji (berbasis absensi), bukan di data karyawan">—</TableCell>
                    <TableCell><Badge variant="outline">Aktif</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
