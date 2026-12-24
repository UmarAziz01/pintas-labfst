# TODO Roadmap — Pintas Lab FST UINSA

Disusun dari 4 dokumen acuan:
- `note/DOC-Raw Knowledge Terpadu PINTAS Lab FST UINSA (Single Source of Truth untuk BRD, FSD, dan SDD).md`
- `note/DOC-Business Requirement Document (BRD) — Pintas Lab FST UINSA.md`
- `note/DOC-Functional Specification Document (FSD) — Pintas Lab FST UINSA.md`
- `note/DOC-System Design Document (SDD) — Pintas Lab FST UINSA.md`

Status terhadap kondisi repo saat dokumen ini dibuat:

- `[ ]` belum dikerjakan
- `[~]` sudah ada sebagian / perlu dilemmas atau dituntaskan
- `[x]` selesai (verified)

Acuan bagian dokumen ditulis sebagai `Raw §x`, `BRD §x`, `FSD §x`, `SDD §x`.

---

## P0 — Fungsi inti yang belum ada

### [ ] 1. Alur Penambahan Alat/Bahan pasca-submit
- Endpoint publik `POST /api/v1/public/service-requests/{ticket_code}/additional` (FSD §4).
- Penyisipan daftar item tambahan ke PDF surat + footer "Revisi ke-N", nomor surat tetap sama.
- Tautan form tambahan pada email approval dan pada `/public/track`.
- Formulir tambahan alat/bahan: nama barang, jumlah, alasan penambahan.
- Acuan: FSD §4–§5, SDD §5. Bukti: kata kunci `additional` belum ada di `backend/app/modules/service_requests`.

### [ ] 2. Override manual saat stok habis
- Penolakan otomatis saat pool stock kosong, tetapi tiket tidak ditutup permanen.
- Notifikasi ke `staff_lab` dan `aslab` untuk pengecekan fisik.
- Endpoint konfirmasi ulang oleh staf → status item tambahan berubah disetujui.
- Acuan: FSD §4, Raw §5.

### [ ] 3. Integrasi Google Calendar Lab
- Saat tiket `approved`, buat acara di Google Calendar resmi Lab FST (nama kegiatan, prodi, ruang, jam, NIM, email, no. telp).
- Simpan `google_calendar_event_id` pada `service_requests`.
- Perubahan jadwal / pembatalan → acara ikut diperbarui atau dihapus.
- Acuan: SDD §5, FSD §5. Bukti: tidak ada referensi `google_calendar` di backend.

### [ ] 4. Kalender Publik dengan 2 mode tampilan
- Toggle List View ↔ Calendar View (bulanan/mingguan/harian bergaya Google Calendar) dengan kode warna per prodi.
- Lokasi sekarang: `frontend/src/features/public-verify/pages/PublicCalendarPage.tsx` (hanya list harian).
- Acuan: FSD §5, SDD §5.

### [ ] 5. Modul pelaporan kerusakan alat
- Tabel `asset_damage_reports` dan `asset_maintenance_logs` (fase DB: SDD §2).
- Unggah foto/video, deskripsi, kemungkinan penyebab, tanggal pelaporan (FSD §3).
- Riwayat perbaikan: update status perbaikan oleh `staff_lab`/`aslab`, perbaikan fisik oleh teknisi.
- Visibilitas rekaman ke `aslab` terkait, `staff_lab`, `kalab`.
- Acuan: FSD §3, SDD §2. Bukti: baru ada konstanta `light_damage`/`heavy_damage` di `app/modules/assets/models.py`.

### [ ] 6. Registrasi akun publik (Aslab & Mahasiswa)
- Dua formulir pendaftaran publik: calon aslab (non-aktif/pending) dan mahasiswa (menunggu persetujuan).
- Endpoint `POST /api/v1/public/registrations/aslab` dan `/mahasiswa`.
- Persetujuan & pengaktivasi oleh `staff_lab`/admin + input langsung oleh admin.
- Halaman publik pendaftaran + UI approval di dashboard.
- Acuan: FSD §2, BRD §2. Bukti: tidak ada route `registrations` di backend.

### [ ] 7. Validasi jendela waktu pengajuan
- Praktikum (P), Penelitian Mahasiswa (PM/PMK), Ruang Non Praktikum (K): H-7 s.d. H-3.
- Peminjaman Alat Lapangan (PAL): minimal H-3, jam kerja Senin–Jumat 09.00–15.00.
- Izin Lembur (L/LK): minimal H-24 jam; jam normal Senin–Jumat 08.00–16.00.
- Durasi penelitian mahasiswa maksimal 1 bulan.
- Pesan error informatif di frontend + backend.
- Acuan: FSD §8, BRD §5.

### [ ] 8. Batas ukuran unggah per kategori
- Maksimal 10 MB: modul praktikum, KTM/KTP.
- Maksimal 100 MB: proposal penelitian, rencana kegiatan harian.
- Pecah `STORAGE_MAX_FILE_BYTES` (sekarang global 50 MB di `backend/app/core/config.py`) menjadi batas per kategori.
- Acuan: FSD §8, Raw §2.

---

## P1 — Kepatuhan & konsistensi

### [ ] 9. Rekonsiliasi kode layanan eksternal
- Dokumen menetapkan `P-EKS` = Penelitian Eksternal, `PM-EKS` = Praktikum Eksternal.
- Implementasi memakai `Z-P-EKS` (praktikum), `Z-L-EKS` (penelitian), `Z-UJI`, `Z-PAL-EKS` di `app/modules/letters/service_templates.py` dan `app/modules/service_requests/approval_flows.py`.
- Sepakati satu kode baku lalu propagasikan ke template, penomoran, seed, dan UI.
- Acuan: Raw §2 vs implementasi.

### [ ] 10. Anti-bentrok jadwal di level database
- GiST Exclusion Constraint `tstzrange` pada tabel jadwal pemakaian ruang + `room_blocks`.
- Penguncian resmi ruang dan stok saat tiket `approved`.
- Acuan: SDD §2, FSD §5, BRD §5.

### [ ] 11. Audit 13 template surat
- Kop Kampus II: logo UINSA di kiri, logo Lab FST di kanan, teks instansi, alamat `Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294`, Telp. 082140762545.
- Watermark logo Lab FST pada latar halaman.
- Header 3 kotak: Kotak 1 (FORMULIR/LAMPIRAN & judul), Kotak 2 (No. Dok., Berlaku sejak, Revisi, Halaman), Kotak 3 kosong.
- Pastikan seluruh placeholder terisi (mis. durasi pemakaian, nama ketua).
- File: `backend/app/modules/letters/service_templates.py`, `letterhead_kop.py`, `template_parts.py`.
- Acuan: BRD §4, FSD §6, Raw §7.

### [ ] 12. Nomor revisi di footer surat dan `/public/track`
- Pisahkan revisi template (header Dokumen Kontrol) dari revisi pengajuan (footer surat + halaman pelacakan).
- Tampilkan "Revisi ke-N" pada PDF dan status pelacakan publik.
- Acuan: Raw §2, FSD §6.

### [ ] 13. Matriks approval per jenis layanan
- Penelitian Dosen (PD): hanya Kalab (tanpa Dosen Pembimbing/Wadek).
- Izin Lembur Kolektif (LK): 2 alamat email penerima fakultas, cukup 1 menyetujui.
- Peminjaman Alat Lapangan (PAL): Dosen Pembimbing → PLP/Laboran → Kalab.
- Ruang (K): varian Pribadi/Kelas/Organisasi; varian Organisasi wajib lampiran Izin Dekan III dan approval Wadek III.
- Bebas Tanggungan (BL): seluruh riwayat peminjaman sebelumnya `komplit` sebelum surat terbit.
- Praktikum (P): catat daftar Asprak + rekap pengajuan Asprak ke Kaprodi.
- Acuan: BRD §5, Raw §4, FSD §4.

### [ ] 14. Halaman verifikasi `/verify/{token_req}`
- Tampilkan nomor surat, tanggal terbit, perihal, status revisi, dan sidik jari SHA-256.
- Timeline persetujuan berjenjang.
- Halaman permanen tanpa masa berlaku dan tanpa login.
- Lokasi: `backend/app/modules/letters/verify_page.py`, `frontend/src/features/public-verify/pages/VerifyDocumentPage.tsx`.
- Acuan: FSD §6, SDD §4.

### [ ] 15. WhatsApp untuk layanan eksternal
- Halaman form & email konfirmasi 4 layanan eksternal (P-EKS, PM-EKS, UJI, PAL-EKS) memuat tautan langsung ke WhatsApp Admin Lab untuk tarif, skema tarif, dan pembayaran.
- Acuan: BRD §1, FSD §7, Raw §6.

### [ ] 16. Keterbukaan data di kalender publik
- Tampilkan terbuka: nama kegiatan, program studi, ruang lab, jam, NIM, email, no. telp pemohon.
- Acuan: FSD §5, BRD §5.

### [ ] 17. Autofill biodata berbasis NIM
- Debounce 600 ms, urutan lookup: `member_profiles` → `asprak_profiles` → decoder NIM 11 digit.
- Isi Nama Lengkap, Email, No. Telp, Angkatan, Program Studi; beri penanda "Terisi otomatis".
- Jangan menimpa isian manual pemohon.
- Acuan: FSD §2. Bukti: decoder sudah ada di `backend/app/modules/users/nim.py` — periksa sisi frontend.

---

## P2 — Pengerasan & pelengkap

### [ ] 18. Konfigurasi dinamis (migrasi dari hardcode-first)
- Tabel `service_types`, `approval_flows` + `approval_flow_steps`, `letter_type_versions`.
- Acuan: BRD §1, SDD §1 & §6.

### [ ] 19. SSO Keycloak
- OIDC Authorization Code + PKCE, Back-Channel SLO, auto-provisioning.
- Acuan: SDD §1, §6.

### [ ] 20. Web Push Notification lengkap
- VAPID keys, Service Worker melalui HTTPS, permission prompt browser.
- Pastikan 4 pemicu: submit, giliran approval, keputusan approve/tolak, penambahan alat/bahan.
- Acuan: FSD §7, SDD §5.

### [ ] 21. UI admin/internal yang belum ada
- Form tambah alat/bahan oleh pemohon (tautan additional).
- Tombol override stok habis untuk `staff_lab`/`aslab`.
- Modul laporan & perbaikan kerusakan.
- Approval pendaftaran akun publik.
- Acuan: SDD §6 (langkah 5).

### [ ] 22. Data master laboratorium
- Seed 8 unit lab, 60 ruang, sub-lab, kaprodi/PLP/aslab dari data acuan ke `org_units`, `rooms`, `study_programs` (termasuk `study_program_org_units`).
- Sinkronkan dengan data landing `frontend/src/features/landing/data/pintas_lab_fst_data.json`.
- Acuan: BRD §1, Raw §1.

### [ ] 23. Hardening, rate limit, dan observability
- Rate limit: submit pengajuan 5 req/10 menit, identity lookup 20 req/menit/IP (honeypot sudah ada).
- Validasi unggah: ekstensi, ukuran, tipe MIME.
- Acuan: SDD §3, FSD §8.

### [ ] 24. UAT dan pengujian otomatis
- Skenario inti: submit → approval berjenjang → terbit PDF → verifikasi QR → revisi tiket ditolak → tambahan alat/bahan.
- Uji batas waktu, bentrok ruang, stok habis, token kedaluwarsa.
- Acuan: FSD (Pendahuluan), BRD §6.

### [ ] 25. Dokumentasi operasional
- Kontrak OpenAPI endpoint publik.
- Runbook deploy: reverse proxy HTTPS, VAPID/SSE, migrasi, backup, retensi SILO.
- Acuan: SDD §1, §6.

---

## Ringkasan yang sudah selesai (tidak perlu diulang)

- Modul `service_requests` + `approvals` (2 tombol aksi email, token sekali pakai 3 hari).
- Penerbitan surat: 13 template (P, PM, PMK, PD, K, PAL, L, LK, BL + 4 eksternal), penomoran atomik per tahun, TTE QR Code, halaman verifikasi, kop surat.
- Notifikasi: outbox idempoten + Email SMTP + Web Push + SSE.
- Inventaris: 3 mode aset (individual/quantity/consumable) + 3 pool stock + status/kondisi/tanggungan.
- Decoder NIM 11 digit (`backend/app/modules/users/nim.py`).
- Permission codes `request:list|submit|review|handover|revise|admin` (`app/seeds/permissions_seed.py`).
- Migrasi Alembic tersedia (`backend/alembic/versions`).
- Honeypot pada form pengajuan dan rate limit pada endpoint publik identitas/surat.
