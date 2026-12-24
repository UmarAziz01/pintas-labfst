import {
  Building2,
  Cpu,
  FileCheck2,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  MonitorCheck,
  PackageCheck,
  ShieldAlert,
} from "lucide-react"

export const LAB_FACILITIES = [
  { code: "LAB-FST", name: "Laboratorium Fakultas", desc: "Fasilitas riset dan praktikum terpadu lintas program studi FST." },
  { code: "LAB-BIO", name: "Laboratorium Biologi", desc: "Mikrobiologi, genetika, kultur jaringan, dan ekologi." },
  { code: "LAB-IKL", name: "Laboratorium Ilmu Kelautan", desc: "Oseanografi, kualitas air, dan instrumentasi kelautan." },
  { code: "LAB-MAT", name: "Laboratorium Matematika", desc: "Komputasi numerik, pemodelan statistik, dan riset data." },
  { code: "LAB-ARS", name: "Laboratorium Arsitektur", desc: "Studio perancangan, maket, dan simulasi lingkungan binaan." },
  { code: "LAB-SI", name: "Laboratorium Sistem Informasi", desc: "Rekayasa perangkat lunak, jaringan komputer, dan AI." },
  { code: "LAB-TL", name: "Laboratorium Teknik Lingkungan", desc: "Analisis limbah, uji kualitas udara, dan sanitasi." },
  { code: "LAB-TS", name: "Laboratorium Teknik Sipil", desc: "Uji material konstruksi, mekanika tanah, dan struktur." },
] as const

export const INTERNAL_SERVICES = [
  {
    slug: "praktikum",
    title: "Praktikum",
    desc: "Penjadwalan ruang, modul praktikum, dan presensi sesi laboratorium mahasiswa.",
    sop: "Pengajuan jadwal minimal H-7 semester berjalan melalui Koordinator Aslab & Kalab.",
  },
  {
    slug: "penelitian-mahasiswa",
    title: "Penelitian Mahasiswa",
    desc: "Akses fasilitas lab dan pendampingan riset tugas akhir/skripsi mahasiswa.",
    sop: "Wajib melampirkan persetujuan Dosen Pembimbing dan verifikasi bebas tanggungan.",
  },
  {
    slug: "penelitian-dosen",
    title: "Penelitian Dosen",
    desc: "Dukungan ruang, alat riset, serta izin penggunaan fasilitas untuk hibah/penelitian dosen.",
    sop: "Pengajuan melalui surat tugas penelitian dan penjadwalan slot anti-bentrok.",
  },
  {
    slug: "peminjaman-alat-lapangan",
    title: "Peminjaman Alat ke Lapangan",
    desc: "Peminjaman instrumen ukur atau perangkat portabel untuk survei/praktik lapangan.",
    sop: "Serah terima QR check-out dan inspeksi kondisi fisik saat pengembalian.",
  },
  {
    slug: "peminjaman-ruang",
    title: "Peminjaman Ruang & Fasilitas Non Praktikum",
    desc: "Penggunaan ruang lab untuk seminar, workshop, rapat himpunan, atau sertifikasi.",
    sop: "Disetujui berjenjang oleh pengelola unit tanpa mengganggu jadwal kuliah.",
  },
  {
    slug: "izin-lembur-individu",
    title: "Izin Lembur Individu",
    desc: "Permohonan akses laboratorium di luar jam operasional reguler oleh satu pemohon.",
    sop: "Wajib mendapatkan persetujuan Dosen PJ & Kepala Lab sebelum jam kerja berakhir.",
  },
  {
    slug: "izin-lembur-kolektif",
    title: "Izin Lembur Kolektif",
    desc: "Permohonan akses laboratorium di luar jam operasional reguler untuk sebuah tim.",
    sop: "Pemohon sebagai ketua tim, wajib menyertakan persetujuan Dosen PJ & Kepala Lab.",
  },
  {
    slug: "surat-bebas-tanggungan",
    title: "Surat Keterangan Bebas Tanggungan Lab",
    desc: "Pengajuan surat keterangan bebas tanggungan laboratorium untuk pengajuan wisuda atau proposal penelitian.",
    sop: "Seluruh pengajuan sebelumnya wajib bebas tanggungan, lalu surat diterbitkan petugas.",
  },
] as const

export const EXTERNAL_SERVICES = [
  {
    slug: "praktikum-eksternal",
    title: "Praktikum Eksternal",
    desc: "Layanan pelaksanaan praktikum bagi sekolah mitra atau institusi pendidikan luar.",
    sop: "Pendaftaran akun eksternal, konfirmasi jadwal publik, dan surat pengantar instansi.",
  },
  {
    slug: "penelitian-eksternal",
    title: "Penelitian Eksternal",
    desc: "Pemanfaatan fasilitas riset laboratorium oleh peneliti luar atau alumni.",
    sop: "Verifikasi identitas eksternal, persetujuan Kalab, dan kepatuhan K3 lab.",
  },
  {
    slug: "pengujian",
    title: "Pengujian",
    desc: "Layanan uji sampel (F-06), kalibrasi, atau analisis teknis sesuai standar lab.",
    sop: "Input form sampel dinamis, pelacakan status pengujian, dan terbit hasil ber-QR.",
  },
  {
    slug: "peminjaman-alat-eksternal",
    title: "Peminjaman Alat Eksternal",
    desc: "Peminjaman perangkat khusus yang dibuka untuk pihak eksternal sesuai aturan booking.",
    sop: "Hanya tersedia pada aset dengan izin `external` dan jaminan serah terima.",
  },
] as const

export const INFO_ITEMS = [
  {
    category: "Berita",
    date: "Terbaru",
    title: "Transformasi Pintas Menuju One Gate Multi-Tenant SaaS",
    summary: "Integrasi persuratan QR, peminjaman anti-bentrok, dan SSO kampus dalam satu gerbang.",
  },
  {
    category: "Pengumuman",
    date: "Semester Aktif",
    title: "Pembukaan Pendaftaran Asisten Laboratorium & Bebas Lab",
    summary: "Mahasiswa dapat mengajukan role Aslab dan surat bebas lab langsung dari dashboard.",
  },
  {
    category: "Agenda Kegiatan",
    date: "Terjadwal",
    title: "Kalender Okupansi Ruang & Jadwal Praktikum Terbuka",
    summary: "Pantau ketersediaan 8 laboratorium FST secara real-time melalui kalender publik.",
  },
] as const

export const PLATFORM_CAPABILITIES = [
  {
    icon: Layers,
    phase: "Fase 1",
    title: "Multi-Tenant SaaS & Isolasi RLS",
    desc: "Satu platform melayani banyak kampus/unit dengan isolasi PostgreSQL Row-Level Security serta paket kuota dinamis.",
  },
  {
    icon: KeyRound,
    phase: "Fase 1",
    title: "Autentikasi Hybrid & SSO Multi-IdP",
    desc: "Mendukung OIDC/PKCE (Keycloak, Google Workspace) dengan auto-provisioning maupun login lokal lintas tenant.",
  },
  {
    icon: Building2,
    phase: "Fase 1",
    title: "Hierarki Organisasi & Multi-Profil",
    desc: "Struktur Fakultas → Prodi → Lab berbasis materialized path dengan profil Mahasiswa, Dosen, Tendik, Alumni, & Eksternal.",
  },
  {
    icon: Lock,
    phase: "Fase 1",
    title: "Scoped RBAC + ABAC Override",
    desc: "Pewarisan hak akses per unit, peran berbatas waktu (Aslab), explicit deny, dan kondisi ABAC granular.",
  },
  {
    icon: GitBranch,
    phase: "Fase 1",
    title: "Generic Approval Engine",
    desc: "Alur persetujuan berjenjang dinamis, SLA monitoring, flow snapshot, dan persetujuan satu klik dari email.",
  },
  {
    icon: FileCheck2,
    phase: "Fase 1",
    title: "Persuratan Dinamis & Verifikasi QR",
    desc: "Kop surat multi-level, generator nomor surat atomik, form builder JSON, PDF otomatis, dan verifikasi QR publik.",
  },
  {
    icon: PackageCheck,
    phase: "Fase 1",
    title: "Inventaris 3 Mode & Booking Anti-Bentrok",
    desc: "Pelacakan Individual/Quantity/Consumable, peminjaman cart-style, GiST exclusion constraint, dan QR check-in.",
  },
  {
    icon: ShieldAlert,
    phase: "Fase 1",
    title: "Notifikasi Multi-Channel & Audit Trail",
    desc: "Outbox idempoten (Email, WA, Telegram) dan audit log immutable before/after JSONB.",
  },
  {
    icon: MonitorCheck,
    phase: "Fase 2",
    title: "LIMS Lanjutan, PC Control & AI Guard",
    desc: "Stock opname, maintenance, kendali workstation lab real-time, deteksi anomali AI Guard, dan Portal Launcher.",
  },
] as const

export const ARCHITECTURE_BADGES = [
  { icon: Cpu, label: "FastAPI Async + PostgreSQL RLS" },
  { icon: KeyRound, label: "OIDC / PKCE + Scoped RBAC" },
  { icon: FileCheck2, label: "QR Verifiable PDF & GiST Booking" },
] as const

/**
 * Tiap layanan memakai slug katalog pengajuan, sehingga tombol "Ajukan Layanan"
 * langsung menuju halaman layanan yang sesuai.
 */
export const getApplyLink = (slug: string) => (slug ? `/forms/${slug}` : "/forms")
