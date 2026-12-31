/**
 * @features/service-requests/data/serviceCatalog
 *
 * Katalog jenis layanan untuk form pengajuan publik. Setiap jenis layanan
 * punya satu slug sehingga tiap layanan punya halaman & tautan sendiri
 * (`/forms/<slug>`).
 *
 * `code` + `sub_type` dipakai mencocokkan entri katalog ini dengan data
 * `/public/service-types` (yang diambil dari database tenant), sehingga label
 * tetap mengikuti konfigurasi admin.
 */

export type ServiceCategory = "internal" | "external"

export interface ServiceCatalogEntry {
  /** Segmen URL, mis. `peminjaman-alat-lapangan`. */
  slug: string
  /** Kode jenis layanan (segmen nomor surat). */
  code: string
  /** Sub-type jenis layanan, mis. `Individu` / `Kolektif`. */
  subType: string | null
  category: ServiceCategory
  /** Judul halaman, tampil sebagai heading. */
  title: string
  /** Penjelasan singkat di bawah judul. */
  description: string
}

export const SERVICE_CATALOG: ServiceCatalogEntry[] = [
  {
    slug: "praktikum",
    code: "P",
    subType: null,
    category: "internal",
    title: "Pengajuan Praktikum",
    description:
      "Praktikum mahasiswa terhadap mata kuliah yang sedang berjalan. Pengajuan mencakup penggunaan ruang laboratorium dan peminjaman alat/bahan praktikum.",
  },
  {
    slug: "penelitian-mahasiswa",
    code: "PM",
    subType: null,
    category: "internal",
    title: "Penelitian Mahasiswa (Individu)",
    description:
      "Penggunaan laboratorium untuk penelitian mahasiswa secara individual, termasuk peminjaman alat/bahan dari alokasi stok penelitian.",
  },
  {
    slug: "penelitian-mahasiswa-kolektif",
    code: "PMK",
    subType: null,
    category: "internal",
    title: "Penelitian Mahasiswa Kolektif",
    description:
      "Penggunaan laboratorium untuk penelitian yang dilakukan sekelompok mahasiswa. Pemohon diisi sebagai ketua kelompok, kemudian tambahkan anggota kelompok lainnya.",
  },
  {
    slug: "penelitian-dosen",
    code: "PD",
    subType: null,
    category: "internal",
    title: "Penelitian Dosen",
    description:
      "Penggunaan laboratorium untuk penelitian dosen, termasuk peminjaman alat/bahan dari alokasi stok penelitian.",
  },
  {
    slug: "peminjaman-ruang",
    code: "K",
    subType: null,
    category: "internal",
    title: "Peminjaman Ruang & Fasilitas",
    description:
      "Peminjaman ruang laboratorium atau fasilitas non-praktikum tanpa peminjaman alat, misalnya rapat atau seminar.",
  },
  {
    slug: "peminjaman-alat-lapangan",
    code: "PAL",
    subType: null,
    category: "internal",
    title: "Peminjaman Alat ke Lapangan",
    description:
      "Peminjaman alat/bahan untuk kegiatan lapangan. Pilih lokasi Lapangan atau Outdoor bila kegiatan tidak berada di dalam laboratorium.",
  },
  {
    slug: "izin-lembur-individu",
    code: "L",
    subType: "Individu",
    category: "internal",
    title: "Izin Lembur Individu",
    description:
      "Pengajuan lembur untuk satu orang. Pemohon menjadi satu-satunya peserta tim yang tercatat.",
  },
  {
    slug: "izin-lembur-kolektif",
    code: "LK",
    subType: "Kolektif",
    category: "internal",
    title: "Izin Lembur Kolektif",
    description:
      "Pengajuan lembur untuk tim. Pemohon diisi sebagai ketua tim, kemudian tambahkan anggota tim lainnya.",
  },
  {
    slug: "surat-bebas-tanggungan",
    code: "BL",
    subType: null,
    category: "internal",
    title: "Surat Keterangan Bebas Tanggungan Lab",
    description:
      "Pengajuan surat keterangan bebas tanggungan laboratorium. Pengajuan diverifikasi petugas lab, lalu surat diterbitkan.",
  },
  {
    slug: "praktikum-eksternal",
    code: "Z-P-EKS",
    subType: null,
    category: "external",
    title: "Praktikum Eksternal",
    description:
      "Praktikum oleh mitra atau instansi luar, mencakup agenda praktikum eksternal serta peminjaman alat/bahan praktikum.",
  },
  {
    slug: "penelitian-eksternal",
    code: "Z-L-EKS",
    subType: null,
    category: "external",
    title: "Penelitian Eksternal",
    description:
      "Penelitian yang dilakukan mitra atau instansi luar, termasuk peminjaman alat/bahan untuk keperluan penelitian.",
  },
  {
    slug: "pengujian",
    code: "Z-UJI",
    subType: null,
    category: "external",
    title: "Pengujian",
    description:
      "Layanan pengujian untuk mitra atau instansi luar, menggunakan ruang dan alat/bahan yang tersedia di laboratorium.",
  },
  {
    slug: "peminjaman-alat-eksternal",
    code: "Z-PAL-EKS",
    subType: null,
    category: "external",
    title: "Peminjaman Alat Eksternal",
    description:
      "Peminjaman alat/bahan untuk mitra atau instansi luar, termasuk penggunaan di luar laboratorium.",
  },
]

/** Cari entri katalog berdasarkan slug. */
export function findServiceBySlug(slug: string | null | undefined) {
  if (!slug) return null
  return SERVICE_CATALOG.find((entry) => entry.slug === slug) ?? null
}

/**
 * Cocokkan entri katalog dengan jenis layanan dari server (id, label, pool).
 * Kunci pencocokan: `code` dan `sub_type`.
 */
export function matchServiceType(
  entry: ServiceCatalogEntry,
  types: { id: string; code: string; sub_type: string | null }[],
) {
  return (
    types.find(
      (t) => t.code === entry.code && (t.sub_type ?? null) === (entry.subType ?? null),
    ) ?? null
  )
}
