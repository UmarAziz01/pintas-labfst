# Normalisasi 10 Formulir Layanan Lab FST UINSA

Hasil "rapikan" dari transkripsi mentah 10 Google Form (`note/tugas.md`).
Tujuan: satu skema field yang seragam, siap dipetakan ke tabel `service_requests` di backend
dan dipakai sebagai sumber tunggal (single source of truth) untuk merender form publik.

---

## 1. Aturan normalisasi yang diterapkan

| # | Aturan | Contoh |
|---|--------|--------|
| N1 | Field identik yang muncul di banyak form diseragamkan nama & tipenya | "Nama Lengkap", "Email", "No. Telepon/HP", "NIP/NIM", "Program Studi" |
| N2 | Field turunan (redundan) dibuang, dihitung dari field induk | "Hari" (dihitung dari `tanggal`), "Tuliskan Laboratorium Yang Dituju" (dari `ruang_lab`) |
| N3 | Field teks bebas diparse ke tabel anak | "Speaker 1; Microphone 3" → `service_request_items` |
| N4 | Radio yang menentukan isi form dipakai sebagai **varian**, bukan kolom | "KEPERLUAN PENGGUNAAN" → varian `pribadi/kelas/organisasi` |
| N5 | Tanggal tunggal dipakai untuk 1 hari; rentang tanggal memakai `tanggal_mulai` + `tanggal_selesai` | Form 3/8/9 |
| N6 | Field upload file → `service_request_attachments` | Proposal, Modul, KTM/KTP, Surat Izin Dekan 3 |
| N7 | Field yang tidak punya kolom di DB disimpan di `form_data` (JSONB) | "Jumlah Sampel", "Metode Uji", "Angkatan-Kelas" |
| N8 | Label form memakai Bahasa Indonesia; nama key ASCII snake_case | `nama_lengkap`, `scheduled_date` |

---

## 2. Blok Identitas (dasar — ada di semua form)

Blok ini yang di-**autofill** ketika pengguna mengetik NIM/NIP yang sudah terdaftar.
Sumber data: `MemberProfile.nim` / `AsprakProfile.student_id` + `User.full_name` + `MemberEmail` + `MemberPhone`.

| Key | Label | Type | Wajib | Simpan ke | Autofill |
|-----|-------|------|-------|-----------|----------|
| `nama_lengkap` | Nama Lengkap | text | ya | `applicant_name` | ya |
| `email` | Email | email | ya | `applicant_email` | ya |
| `nim_nip` | NIP / NIM | text | ya | `applicant_id` | — (kunci lookup) |
| `nomor_telepon` | No. Telepon / HP | tel | ya | `applicant_phone` | ya |
| `program_studi` | Program Studi | select | ya | `form_data.program_studi` | ya |
| `asal_instansi` | Asal Instansi / Unit Kerja | text | ya | `applicant_org` | — |

> Autofill: user ketik NIM/NIP → lookup. Ketemu → isi blok di atas (dengan badge "terisi otomatis", masih bisa diedit).
> Tidak ketemu → blok kosong, diisi manual (dan user diberi tahu agar mohon verifikasi ke admin lab).

Perbedaan antar form:
- Form **internal** (1, 6, 7, 9, 10): pakai `program_studi` (dropdown prodi FST).
- Form **eksternal** (3, 4, 5-eksternal): pakai `asal_instansi` (teks bebas), `nim_nip` opsional tapi tetap ada di form aslinya.
- Form **PD** (8): `program_studi` digabung jadi "Program Studi / Unit Kerja" → `applicant_org`.

---

## 3. Petakan Penyimpanan (peta key → kolom DB)

| Key | Target | Keterangan |
|-----|--------|------------|
| `nama_lengkap` | `service_requests.applicant_name` | |
| `email` | `applicant_email` | |
| `nim_nip` | `applicant_id` | |
| `nomor_telepon` | `applicant_phone` | |
| `asal_instansi` / `program_studi` (internal) | `applicant_org` | |
| `program_studi` (dropdown internal) | `form_data.program_studi` | + `program_studi_id` |
| `judul` | `title` | Judul kegiatan / penelitian / praktikum |
| `laboratorium` | `org_unit_id` | Unit lab / kelompok lab |
| `ruang_lab` | `room_id` | Ruangan; teks "nama lab yang dituju" = display dari `room_id` |
| `tanggal` | `scheduled_date` | 1 hari |
| `tanggal_mulai` / `tanggal_selesai` | `scheduled_date` / `scheduled_end_date` (BARU) | rentang |
| `jam_mulai` / `jam_selesai` | `scheduled_start` / `scheduled_end` | HH:MM |
| `durasi_pemakaian` | `form_data.durasi_pemakaian` | "1 minggu" |
| `penanggung_jawab` | `verifier_name` | Diisi server dari pilihan pemohon |
| `nip_penanggung_jawab` | `service_requests.verifier_nip` | Disalin server dari `member_profiles` saat tiket dibuat |
| `email_penanggung_jawab` | `verifier_email` | Diisi server dari pilihan pemohon |
| `alat` | `service_request_items` (`item_type="Alat"`) | di-parse dari teks `;` |
| `bahan` | `service_request_items` (`item_type="Bahan"`) | di-parse dari teks `;` |
| `asisten_praktikum` | `service_request_assignees` | "Nama (NIM)" |
| `mahasiswa_lembur` | `service_request_members` | nama + NIM berurutan |
| file | `service_request_attachments` (BARU) | |
| sisa | `service_requests.form_data` JSONB | ✅ sudah ada (migrasi `e6c0de000014`) |

### Kebutuhan storage baru (hasil normalisasi)

1. ✅ `service_requests.form_data` JSONB — semua jawaban enum/teks khusus per form.
2. `service_requests.scheduled_end_date` DATE — form 3, 5, 8, 9 (pemakaian multi-hari).
3. Tabel `service_request_attachments` — `id, tenant_id, request_id, kind, filename, content_type, size_bytes, storage_object_id, visibility, created_by`.
   `kind`: `proposal`, `modul_praktikum`, `ktm_ktp`, `surat_izin_dekan3`, `rencana_kegiatan`, `lainnya`.
4. Endpoint publik: `GET /public/labs` (org unit tipe laboratory/lab group) dan `GET /public/study-programs?scope=student`.
5. Endpoint publik upload (multipart) → objek storage, token sementara, diikat saat create request.

### Catatan: dosen pembimbing dari database aplikasi

Field "penanggung jawab / dosen pembimbing / penanggung jawab" **tidak boleh diketik bebas**.
Pemohon memilih dari daftar yang sudah ada di database user:

- `GET /public/verifiers` → daftar verifikator (dosen/kalab/dekan-kaprodi) + NIP + email.
- Server menyalin nama, NIP (`member_profiles.nip`), dan email ke tiket saat dibuat
  (`verifier_name`, `verifier_nip`, `verifier_email`), jadi nilainya tidak bisa dipalsukan pemohon.

---

## 4. Daftar Varian

| Form | Varian | Pemicu |
|------|--------|--------|
| 1 | `pribadi` / `kelas` / `organisasi` | radio "KEPERLUAN PENGGUNAAN" |
| 5 | `internal` / `eksternal` | radio "Tipe Kegiatan" |
| 9 | `kampus1` / `kampus2` | dua seksi lab (bisa dua-duanya) |

---

## 5. Form 1 — Penggunaan Ruang Lab Non Praktikum

**Service:** `K` · slug `peminjaman-ruang` · **Landing:** "Peminjaman Ruang & Fasilitas Non Praktikum"

Blok Identitas + field berikut:

| Key | Label | Type | Wajib | Simpan ke | Varian |
|-----|-------|------|-------|-----------|--------|
| `keperluan_penggunaan` | Keperluan Penggunaan | radio | ya | `form_data.keperluan_penggunaan` | pemicu |
| `laboratorium` | Kelompok Lab | select (org unit) | ya | `org_unit_id` | semua |
| `ruang_lab` | Ruang Lab | select (room) | ya | `room_id` | semua |
| `tema_kegiatan` | Tema Kegiatan | text | ya | `title` | semua |
| `alat` | Alat yang Dipinjam | item-list | ya | items | semua |
| `tanggal` | Tanggal | date | ya | `scheduled_date` | semua |
| `jam_mulai` | Jam Mulai | time | ya | `scheduled_start` | semua |
| `jam_selesai` | Jam Selesai | time | ya | `scheduled_end` | semua |
| `penanggung_jawab` | Nama Penanggung Jawab | text | ya | `verifier_name` | semua |
| `nip_penanggung_jawab` | NIP Penanggung Jawab | text | ya | `service_requests.verifier_nip` | semua |
| `email_penanggung_jawab` | Email Penanggung Jawab | email | ya | `verifier_email` | semua |
| `surat_izin_dekan3` | Lampiran Surat Izin Dekan 3 | file | ya | attachment | **organisasi saja** |

Dihapus (N2): "Hari", "Tuliskan Laboratorium Yang Dituju" (tampil read-only dari `room_id`).
Validasi: 1 ruang, 1 hari; pengajuan H-7 s.d. H-3.

---

## 6. Form 2 — Surat Keterangan Bebas Tanggungan

**Service:** `BEBAS` · slug `surat-bebas-tanggungan` · **Landing:** "Surat Keterangan Bebas Tanggungan Lab"
✅ Service type baru sudah dibuat (kategori `internal`, `requires_schedule=false`, tanpa ruang/alat/anggota).

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `keperluan` | Keperluan | select | ya | `form_data.keperluan` |
| `judul` | Judul Kegiatan | text | ya | `title` |

Opsi `keperluan`: `praktikum` | `penelitian` | `pengujian`. Tidak ada jadwal/ruang/ruang lab
(`service_requests.scheduled_date` boleh NULL untuk layanan tanpa jadwal).
Output: surat keterangan (alur `letters` yang sudah ada). Tiket pengajuan surat ini **tidak** dihitung
sebagai tanggungan pada pemeriksaan kelayakan, dan surat yang terbit ditautkan ke tiketnya
(`letters.source_service_request_id`).

---

## 7. Form 3 — Peminjaman Ruang untuk Penelitian Eksternal

**Service:** `PM-EKS` · slug `penelitian-eksternal` · **Landing:** "Penelitian Eksternal"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `asal_instansi` | Asal Instansi | text | ya | `applicant_org` |
| `judul` | Judul Penelitian | text | ya | `title` |
| `jenis_penelitian` | Jenis Penelitian | select | ya | `form_data.jenis_penelitian` |
| `laboratorium` | LABORATORIUM | select | ya | `org_unit_id` |
| `ruang_lab` | Laboratorium Yang Dipilih | select | ya | `room_id` |
| `durasi_pemakaian` | Durasi Pemakaian | text | ya | `form_data.durasi_pemakaian` |
| `tanggal_mulai` | Tanggal Mulai | date | ya | `scheduled_date` |
| `tanggal_selesai` | Tanggal Selesai | date | ya | `scheduled_end_date` (BARU) |
| `proposal` | Proposal Penelitian | file | ya | attachment `proposal` (≤100 MB) |
| `alat` | Alat yang Diperlukan | item-list | ya | items |
| `bahan` | Bahan yang Diperlukan | item-list | ya | items |

Opsi `jenis_penelitian`: `tugas akhir` | `hibah penelitian` | `abdi masyarakat` | `lain lain`.

---

## 8. Form 4 — Permohonan Pengujian INOVERSELAB

**Service:** `UJI` · slug `pengujian` · **Landing:** "Pengujian"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `asal_instansi` | Asal Instansi | text | ya | `applicant_org` |
| `kategori_riset` | Kategori Riset | radio | ya | `form_data.kategori_riset` |
| `judul` | Judul Penelitian | text | ya | `title` |
| `tanggal_terima_sampel` | Tanggal Terima Sampel | date | ya | `scheduled_date` |
| `jenis_sampel` | Jenis Sampel | radio | ya | `form_data.jenis_sampel` |
| `jumlah_sampel` | Jumlah Sampel | text | ya | `form_data.jumlah_sampel` |
| `metode_uji` | Metode Uji / Perlakuan | textarea | ya | `form_data.metode_uji` |
| `tempat_penyimpanan` | Tempat Penyimpanan Sampel | text | ya | `form_data.tempat_penyimpanan` |
| `keterangan` | Keterangan | textarea | ya | `form_data.keterangan` |

Opsi `kategori_riset`: `Penelitian Pribadi (Non Tugas Akhir)` | `Tugas Akhir`.
Opsi `jenis_sampel`: `Padatan/Serbuk` | `Cair` | `Gel/Pasta`.

---

## 9. Form 5 — Peminjaman Alat Laboratorium ke Lapangan

**Service:** `PAL` (internal) / `PAL-EKS` (eksternal) · slug `peminjaman-alat-lapangan` / `peminjaman-alat-eksternal`
**Landing:** "Peminjaman Alat ke Lapangan" + "Peminjaman Alat Eksternal"

| Key | Label | Type | Wajib | Simpan ke | Varian |
|-----|-------|------|-------|-----------|--------|
| `judul` | Judul Kegiatan | text | ya | `title` | keduanya |
| `email` | Email | email | ya | `applicant_email` | keduanya |
| `jenis_kegiatan` | Jenis Kegiatan | radio | ya | `form_data.jenis_kegiatan` | keduanya |
| `tipe_kegiatan` | Tipe Kegiatan | radio | ya | penentu service type | pemicu |
| `nama_mahasiswa` | Nama Mahasiswa (Kelompok) | text | ya | `applicant_name` | internal |
| `nomor_telepon` | Nomor Telfon Mahasiswa | tel | ya | `applicant_phone` | internal |
| `dosen_pembimbing` | Dosen Pembimbing / Pembina | text | ya | `verifier_name` | internal |
| `instansi_asal` | Instansi Asal | text | tidak | `applicant_org` | eksternal |
| `tempat_kegiatan` | Tempat Kegiatan | text | ya | `form_data.tempat_kegiatan` | keduanya |
| `alat` | Alat yang Dipinjam | item-list | ya | items | keduanya |
| `ktm_ktp` | Upload KTM / KTP | file | ya | attachment `ktm_ktp` (≤10 MB) | keduanya |
| `tanggal_pengambilan` | Tanggal Pengambilan | date | ya | `scheduled_date` | keduanya |
| `tanggal_pengembalian` | Rencana Pengembalian | date | ya | `scheduled_end_date` (BARU) | keduanya |

Opsi `jenis_kegiatan`: `praktikum` | `tugas akhir` | `hibah penelitian atau lainnya` | `pengabdian kepada masyarakat` | `kegiatan mahasiswa`.
Constraint: minimal 3 hari sebelum dipakai, jam kerja Sen–Jum 09.00–15.00.

---

## 10. Form 6 — Pengajuan Lembur Kolektif

**Service:** `L` / sub_type `Kolektif` · slug `izin-lembur-kolektif` · **Landing:** "Izin Lembur"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `email` | Email | email | ya | `applicant_email` |
| `dosen_penanggung_jawab` | Dosen Penanggung Jawab | text | ya | `verifier_name` |
| `nip` | NIP | text | ya | `service_requests.verifier_nip` |
| `program_studi` | Program Studi | select | ya | `form_data.program_studi` |
| `keperluan` | Keperluan | text | ya | `title` |
| `nomor_telepon` | No. Telepon / HP | tel | ya | `applicant_phone` |
| `ruang_lab` | Nama Ruang Laboratorium | select | ya | `room_id` |
| `tanggal` | Tanggal | date | ya | `scheduled_date` |
| `jam_mulai` | Jam Mulai | time | ya | `scheduled_start` |
| `jam_selesai` | Jam Selesai | time | ya | `scheduled_end` |
| `mahasiswa_lembur` | Nama Mahasiswa Lembur | member-list | ya | `service_request_members` |
| `rencana_kegiatan` | Rencana Kegiatan Harian | file | tidak | attachment `rencana_kegiatan` (≤100 MB) |

Dihapus: "Hari" (dari `tanggal`). Jam dari teks "16.00 - 18.00 WIB" dipecah jadi mulai/selesai.
Constraint: H-24, di luar jam operasional (Sen–Jum 08.00–16.00).

---

## 11. Form 7 — Pengajuan Lembur (Individu)

**Service:** `L` / sub_type `Individu` · slug `izin-lembur-individu` · **Landing:** "Izin Lembur"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `email` | Email | email | ya | `applicant_email` |
| `nama_lengkap` | Nama Lengkap | text | ya | `applicant_name` |
| `program_studi` | Program Studi | select | ya | `form_data.program_studi` |
| `nim_nip` | NIM | text | ya | `applicant_id` |
| `nomor_telepon` | No. Telepon / HP | tel | ya | `applicant_phone` |
| `keperluan` | Keperluan | radio | ya | `form_data.keperluan` |
| `judul` | Judul Kegiatan | text | ya | `title` |
| `dosen_pembimbing` | Dosen Pembimbing | text | ya | `verifier_name` |
| `ruang_lab` | Nama Ruang Laboratorium | select | ya | `room_id` |
| `tanggal` | Tanggal | date | ya | `scheduled_date` |
| `jam_mulai` | Jam Mulai | time | ya | `scheduled_start` |
| `jam_selesai` | Jam Selesai | time | ya | `scheduled_end` |

Opsi `keperluan`: `Praktikum` | `Penelitian` | `Other` (isi manual). Constraint: H-24.

---

## 12. Form 8 — Peminjaman Ruang untuk Penelitian Dosen Internal

**Service:** `PD` · slug `penelitian-dosen` · **Landing:** "Penelitian Dosen"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `asal_instansi` | Program Studi / Unit Kerja | text | ya | `applicant_org` |
| `judul` | Judul Penelitian | text | ya | `title` |
| `jenis_penelitian` | Jenis Penelitian | select | ya | `form_data.jenis_penelitian` |
| `laboratorium` | LABORATORIUM | select | ya | `org_unit_id` |
| `ruang_lab` | Ruang Lab | select | ya | `room_id` |
| `rincian_acara` | Rincian Acara | textarea | tidak | `form_data.rincian_acara` |
| `durasi_pemakaian` | Durasi Pemakaian | text | ya | `form_data.durasi_pemakaian` |
| `tanggal_mulai` | Tanggal Mulai | date | ya | `scheduled_date` |
| `tanggal_selesai` | Tanggal Selesai | date | ya | `scheduled_end_date` (BARU) |
| `proposal` | Proposal Penelitian | file | ya | attachment `proposal` (≤100 MB) |
| `alat` | Alat yang Diperlukan | item-list | ya | items |
| `bahan` | Bahan yang Diperlukan | item-list | ya | items |

---

## 13. Form 9 — Peminjaman Ruang untuk Penelitian Mahasiswa

**Service:** `PM` · slug `penelitian-mahasiswa` · **Landing:** "Penelitian Mahasiswa"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `keperluan_penelitian` | Keperluan Penelitian | radio | ya | `form_data.keperluan_penelitian` |
| `nim_nip` | NIM | text | ya | `applicant_id` |
| `program_studi` | Program Studi Peneliti | select | ya | `form_data.program_studi` |
| `judul` | Judul Penelitian Individu | text | ya | `title` |
| `proposal` | Proposal Penelitian Individu | file | ya | attachment `proposal` (≤100 MB) |
| `dosen_pembimbing` | Dosen Pembimbing Penelitian | text | ya | `verifier_name` |
| `nip_penanggung_jawab` | NIP Dosen Pembimbing | text | ya | `service_requests.verifier_nip` |
| `email_penanggung_jawab` | Email Dosen Pembimbing | email | ya | `verifier_email` |
| `ruang_lab` | Nama Laboratorium | select | ya | `room_id` |
| `durasi_pemakaian` | Durasi Pemakaian | text | ya | `form_data.durasi_pemakaian` |
| `tanggal_mulai` | Tanggal Mulai | date | ya | `scheduled_date` |
| `tanggal_selesai` | Tanggal Selesai | date | ya | `scheduled_end_date` (BARU) |
| `alat` | Alat yang Diperlukan | item-list | ya | items |
| `bahan` | Bahan yang Diperlukan | item-list | ya | items |

Varian `kampus1` (Laboratorium Kampus 1 Ahmad Yani) / `kampus2` (Lab FST Kampus 2): field lab diulang per
seksi. Normalisasi: **satu request dapat memuat satu atau dua seksi lab** → `service_request_rooms`
(ruang lab banyak per request), bukan `room_id` tunggal.
Opsi `keperluan_penelitian`: `Tugas akhir (Skripsi, Tesis, Disertasi)` | `Hibah Penelitian` | `Lomba/Kompetisi/PKM` | `Other`.
Constraint: durasi maks 1 bulan; pengajuan H-7 s.d. H-3.

---

## 14. Form 10 — Peminjaman Ruang untuk Praktikum

**Service:** `P` · slug `praktikum` · **Landing:** "Praktikum"

| Key | Label | Type | Wajib | Simpan ke |
|-----|-------|------|-------|-----------|
| `nim_nip` | NIM | text | ya | `applicant_id` |
| `program_studi` | Program Studi | select | ya | `form_data.program_studi` |
| `mata_kuliah` | Mata Kuliah Praktikum | text | ya | `form_data.mata_kuliah` |
| `laboratorium` | LABORATORIUM | select | ya | `org_unit_id` |
| `rincian_acara` | Rincian Acara | textarea | tidak | `form_data.rincian_acara` |
| `ruang_lab` | Nama Ruangan Laboratorium | select | ya | `room_id` |
| `tanggal` | Tanggal | date | ya | `scheduled_date` |
| `jam_mulai` | Jam Mulai | time | ya | `scheduled_start` |
| `jam_selesai` | Jam Selesai | time | ya | `scheduled_end` |
| `judul` | Judul Praktikum | text | ya | `title` |
| `modul` | Modul Praktikum | file | ya | attachment `modul_praktikum` (≤10 MB) |
| `angkatan_kelas` | Angkatan-Kelas | text | ya | `applicant_batch` |
| `jumlah_kelompok` | Jumlah Kelompok Praktikan | number | ya | `form_data.jumlah_kelompok_praktikan` |
| `asisten_praktikum` | Nama Asisten Praktikum dan NIM | assignee-list | ya | `service_request_assignees` |
| `alat` | Alat yang Diperlukan | item-list | ya | items |
| `bahan` | Bahan yang Diperlukan | item-list | ya | items |
| `penanggung_jawab` | Penanggung Jawab | text | ya | `verifier_name` |
| `nip_penanggung_jawab` | NIP Penanggung Jawab | text | ya | `service_requests.verifier_nip` |
| `email_penanggung_jawab` | Email Dosen Penanggung Jawab | email | ya | `verifier_email` |

Dihapus: "Hari" (dari `tanggal`). Constraint: 1 ruang, 1 hari; H-7 s.d. H-3.

---

## 15. Ringkasan endpoint yang perlu dibuat

| Endpoint | Method | Fungsi |
|----------|--------|--------|
| `/public/identity/lookup?nim_or_nip=` | GET | Autofill blok identitas (NIM/NIP → nama, email, tel, prodi) |
| `/public/labs` | GET | Daftar unit/kelompok lab (org unit) |
| `/public/study-programs` | GET | Program studi (scope student) untuk dropdown |
| `/public/uploads` | POST | Upload lampiran (multipart) → token objek storage |
| `/public/service-requests` | POST | Create dengan `form_data`, `attachments`, `rooms[]` |

Catatan: `GET /public/practicums/programs` saat ini hanya mengembalikan program `scope="practicum"`,
sedangkan form butuh prodi mahasiswa (`scope="student"`) — perlu endpoint terpisah atau parameter scope.

### 15.1 Status implementasi autofill NIM

Sudah selesai (migrasi `e7c0de000015`):

- `GET /public/identity/lookup?nim_or_nip=` — rate limit 20 permintaan/menit per tenant+IP.
  Sumber data berurutan: `member_profiles` (nim/nip) → `asprak_profiles` (student_id) → decode NIM.
- `GET /public/study-programs?scope=student` — prodi asal mahasiswa untuk dropdown.
- `backend/app/modules/users/nim.py` — decoder NIM UINSA (11 digit):

  | Posisi | Arti | Contoh |
  |--------|------|--------|
  | `01-02` | kode fakultas | `09` = Fakultas Sains dan Teknologi |
  | `03-04` | kode jalur masuk | `01` … `05` |
  | `05-06` | kode prodi | `01` Biologi, `02` Matematika, `03` Arsitektur, `04` Ilmu Kelautan, `05` Teknik Lingkungan, `06` Sistem Informasi, `07` Teknik Sipil |
  | `07-08` | tahun masuk | `23` → 2023 |
  | `09-11` | nomor urut absensi di prodi | `014` |

- `study_programs.nim_code` — kolom yang memetakan kode prodi pada NIM ke program studi
  (indeks unik parsial per tenant). Seed 7 prodi FST S1 untuk tiap tenant.
- Form publik: NIM diketik → lookup ter-debounce 600 ms → blok identitas terisi otomatis
  (nama, email, telepon, angkatan, program studi) dengan badge "Terisi otomatis".
  Isian manual pemohon tidak pernah ditimpa hasil lookup.

Batas ukuran file: `STORAGE_MAX_FILE_BYTES` sekarang 50 MB, sedangkan spec form meminta 100 MB
(Proposal Penelitian, Rencana Kegiatan Harian) → perlu dinaikkan atau dibuat per-kategori.

---

## 16. Pemetaan Landing Page ↔ Katalog Pengajuan

Tiap kartu layanan di landing memakai `slug` eksplisit yang sama dengan katalog pengajuan
(`frontend/src/features/service-requests/data/serviceCatalog.ts`), sehingga tombol "Ajukan Layanan"
selalu menuju formulir yang tepat — tidak ada lagi pencocokan judul yang bisa gagal.

| Kartu Landing | Slug | Service type |
|---------------|------|--------------|
| Praktikum | `praktikum` | `P` |
| Penelitian Mahasiswa | `penelitian-mahasiswa` | `PM` |
| Penelitian Dosen | `penelitian-dosen` | `PD` |
| Peminjaman Alat ke Lapangan | `peminjaman-alat-lapangan` | `PAL` |
| Peminjaman Ruang & Fasilitas Non Praktikum | `peminjaman-ruang` | `K` |
| Izin Lembur Individu | `izin-lembur-individu` | `L` / `Individu` |
| Izin Lembur Kolektif | `izin-lembur-kolektif` | `L` / `Kolektif` |
| Surat Keterangan Bebas Tanggungan Lab | `surat-bebas-tanggungan` | `BEBAS` |
| Praktikum Eksternal | `praktikum-eksternal` | `P-EKS` |
| Penelitian Eksternal | `penelitian-eksternal` | `PM-EKS` |
| Pengujian | `pengujian` | `UJI` |
| Peminjaman Alat Eksternal | `peminjaman-alat-eksternal` | `PAL-EKS` |

12 kartu = 12 entri katalog. Form 5 (Peminjaman Alat) punya dua kartu karena internal dan eksternal
memakai alokasi stok serta persetujuan yang berbeda.
