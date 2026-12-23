# Audit Kesesuaian Aplikasi vs `note/tugas-2.md`

Tanggal audit: 2026-12-22
Ruang lingkup: seluruh aplikasi Pintas Lab FST (backend FastAPI `backend/`, frontend React+TS `frontend/`) dibandingkan spesifikasi `note/tugas-2.md`.

---

## A. YANG SUDAH SESUAI

| Spec | Status | Bukti |
|---|---|---|
| §1 Daftar Layanan | 13 kode layanan lengkap (9 internal + 4 eksternal), aktif, tiap tenant punya alur persetujuan | `service_requests/service.py:81` `DEFAULT_SERVICE_TYPES` |
| §2 Daftar Surat | Semua dokumen internal ada; 4 dokumen eksternal bahkan sudah punya template utuh (lebih dari spec §9) | `letters/service_templates.py` `SERVICE_LETTER_SPECS` |
| §3 Format nomor | `No. {SEQ}/Lab-FST/{KODE}/{ROMAWI}/{TAHUN}` di jalur tiket **dan** surat manual; counter per (tenant, kode, tahun) + `SELECT … FOR UPDATE` | `lettering/service.py:182` `allocate_next_number` |
| §3 Reset per tahun | kunci `letter_sequences(tenant_id, segment, year)` | `lettering/models.py` |
| §5 Matriks Approval | 11 baris cocok persis dengan `DEFAULT_APPROVAL_FLOW_SPECS`; jenjang berurutan jalan (`_replan` hanya mengaktifkan tahap berikut setelah tahap sebelumnya diputus) | `service_requests/approval_flows.py:142`, `approvals/service.py:677` |
| §4A Approval tanpa login | Token approve sekali pakai, TTL **72 jam** | `approvals/models.py:163` `ACTION_TOKEN_TTL_HOURS` |
| §4B Link publik | `qr_token` & `tracking_token` **tanpa masa berlaku**; jadwal ruangan publik tanpa login (`GET /public/calendar`); timeline publik tersedia | `api/v1/public_router.py:251` |
| §6 Peran | 8 role × 4 tenant: KALAB, STAFF_LAB, ASLAB, DOSEN, MAHASISWA, DEKAN_KAPRODI, TENANT_ADMIN, EXTERNAL_GUEST | `iam/role_templates.py:13` |
| §6 Modul operasional | Stok aset, jadwal ruang, modul praktikum, `asprak_profiles` sudah ada di backend | `assets/`, `rooms/`, `practicums/`, `people/` |
| §7 Hash & log | SHA-256 di `storage_objects.sha256`; `letters.issued_at` tercatat; `approval_tasks` menyimpan approver/role/decision/note/decided_at/signature_hash | `core/storage.py:327` |
| §7 Tanda tangan per slot | Slot TTD tiap approver terisi (dosen/kalab/dekan/laboran/aslab) + token watermark per profil | `letters/service.py:2068-2261` |
| §8 Kop surat | Teks kop **persis** spec, kiri UINSA / kanan Lab FST, watermark logo lab, header 3 kotak lengkap di template HTML | `letters/letterhead_kop.py:21-30`, `letters/service_templates.py:144-169` |
| §7/§9 | Tidak ada lagi `000/Lab-FST/...`; pratinjau memakai nomor berikutnya sebenarnya | `letters/service.py:1183` |

---

## B. YANG BELUM SESUAI

### P1 — TTE (§7 "Kebijakan Mutlak", prioritas tertinggi)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | **Tanda tangan bukan QR, tapi gambar statis.** `"mode": "image"` di-hardcode, sehingga jalur `mode="qr"` di `signatures/service.py:582` **tidak pernah terpakai**. Spec: tiap entitas tanda tangan punya QR + anchor berbeda | `service_requests/service.py:2020` (`_signature_actors`) → ubah `"image"` → `"qr"`; audit fallback `letters/service.py:2098` & `:2243` |
| 2 | **Ukuran QR hanya 46 pt = 1,62 cm**, min. spec 2,5 cm (≈71 pt) | `letters/pdf_renderer.py:51` `FOOTER_QR_SIZE` |
| 3 | **Disclaimer wajib tidak ada sama sekali** — string "ditandatangani secara elektronik"/"Keaslikan dokumen" nol di seluruh repo. Footer hanya "Verifikasi: {url}" | `letters/pdf_renderer.py:353-361` (footer PDF) + `letters/letterhead_kop.py` (footer HTML) |
| 4 | **Hanya 1 QR per dokumen** (footer), bukan per penandatangan | `letters/service.py:1667`, `:1958` + `signatures/service.py:582-583` |
| 5 | **Lampiran tanpa TTE** — `letter_attachments` 0 baris; Hal.2 daftar anggota, Hal.3 alat, Tabel Verifikasi, Surat Pernyataan tidak dirender sebagai dokumen terpisah | perlu modul lampiran baru (belum ada) |
| 6 | `file_hash` tidak jadi kolom di tabel `letters` (hanya di `storage_objects`) | `letters/models.py` + migrasi baru |

### P2 — Penomoran & daftar surat (§2, §3)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | **4 template DOCX tanpa placeholder "Nomor Surat"** → nomor teralokasi tapi **tidak tercetak di PDF** (Izin Praktikum, Peminjaman Alat Lapangan, Penelitian Dosen, Logbook — Logbook 0 placeholder) | `backend/app/seeds/templates/{Izin Praktikum, Peminjaman Alat Lapangan, Penelitian Dosen, Logbook Penelitian}.docx` + `letters/docx_tools.py:400` `apply_values` |
| 2 | Logbook dipetakan ke `PM`, spec: **"tanpa kode"** | `letters/docx_templates.py:87` |
| 3 | Surat Izin Penelitian Kolektif dipetakan `PM`, seharusnya `PMK` | `letters/docx_templates.py:55` |
| 4 | **Jalur penomoran lama masih hidup**: kode layanan kosong → jatuh ke `document_number_formats` → hasil `001/Lab-FST/SURAT_PRAKTIKUM_FST/XII/2026` (melanggar format baku). Default pattern di UI masih `{{DOC_CODE}}` | `letters/service.py:1806-1860` `_allocate_letter_no`; `frontend/src/features/letters/pages/LetterPages.tsx:2419` |
| 5 | Sequence **per kode layanan**, bukan per jenis surat (spec: "setiap jenis surat memiliki sequence masing-masing") — 4 jenis surat berbagi counter PM, 3 berbagi P | `letters/service.py:1829` `allocate_next_number(..., service_code, ...)` |
| 6 | **23 jenis surat aktif untuk 13 dokumen** (Praktikum 3, Penelitian Mhs 5, Dosen 2, Peminjaman Alat 2, BL 2, Pengujian 2 + F-06) → admin bisa pilih dokumen ambigu | konsolidasi di `letters/service_templates.py` + `docx_templates.py` |
| 7 | "Surat Pernyataan Pengembalian Alat" (§2) tidak ada jenis surat tersendiri | perlu menambah ke `SERVICE_LETTER_SPECS` |
| 8 | Sisa data sistem lama: 4 baris `letter_counters` + 4 `document_number_formats` | migrasi cleanup |
| 9 | "No. Dok." masih `F-01/LABFST`, `F-05/LAB/FST` (spec: seragamkan `Lab-FST`) | `letters/service_templates.py:223` + footer 4 DOCX di `app/seeds/templates/` |
| 10 | `letter_sequences` terisi hanya **1 dari 4 tenant** (P, PM, K, L, REQ) → tenant lain mulai `001` | seed/UI Penomoran |
| 11 | 4 layanan eksternal **tanpa info tarif/pembayaran WhatsApp** (§4A, §5 no.11) | `service_types` schema + `frontend/src/features/service-requests/api/serviceCatalog.ts` |
| 12 | Tautan approve tidak berbentuk `/verify/{token_approve}/approve` (fungsi setara, URL beda) | `approvals/service.py:1225`, `service_requests/service.py:1121` |

### P3 — Alur pemohon (§4A)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | **Penambahan Alat & Bahan via `/verify/{token_req}/additional` tidak ada sama sekali** (nol di backend & frontend) | modul baru: endpoint public + model + email status |
| 2 | Sub-halaman `/verify/{token_req}/status` tidak ada | `frontend/src/app/router.tsx:148-155` |
| 3 | Link publik per request bukan `/verify/{token_req}`, tapi `/public/track?kode=REQ-…` | `service_requests/service.py:902`, `:1152` |
| 4 | **Tanda tangan pemohon di layar tidak ada** (form publik) | `frontend/src/features/service-requests/components/PublicServiceRequestForm.tsx` + `service_requests/schemas.py` |
| 5 | Pengajuan ulang **tiket baru**, bukan link yang sama | `service_requests/service.py:1441` (rejected+closed), `:1869` `prefill_public` |
| 6 | Email hasil approve mengarah ke `/approvals` — halaman **butuh login**, padahal pemohon tidak login | `approvals/service.py:982` |
| 7 | Dokumen publik tidak di-update tiap approval (PDF hanya dirender saat issue) | `letters/service.py:1667`, `:1958` |

### P4 — Notifikasi email (§4C)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | `send_email` **tidak punya parameter lampiran** → email undangan approve tak bisa menyertakan surat | `notifications/mailer.py:86` `build_message`, `:128` `send_email`; `notifications/channels.py:105` |
| 2 | Tidak ada email **penolakan** khusus (cuma `request_status_email` generik) | `notifications/` |
| 3 | Tidak ada email **perubahan status penambahan alat** (tergantung fitur P3-1) | `notifications/` |
| 4 | Email approve tidak menyebut masa berlaku **3 hari** (cuma "berlaku sekali") | template email di `notifications/` |

### P5 — Data publik & verifikasi (§4B)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | Kalender publik **tidak menampilkan** nama/NIM/email/no telp pemohon padahal spec menyatakan itu data publik | `backend/app/api/v1/public_router.py:135-156`; `frontend/src/features/public-verify/pages/PublicCalendarPage.tsx:120-157` |
| 2 | `track_public` justru membuang email & no telp (`data.pop`) | `service_requests/service.py:1852-1853` |
| 3 | Halaman verifikasi tidak menampilkan **riwayat TTE** maupun hash SHA-256 | `letters/service.py:2449-2471`; `frontend/src/features/public-verify/pages/VerifyDocumentPage.tsx:55-64` |

### P6 — Operasional & template (§6, §8, §9)

| # | Temuan | File / fungsi yang harus diubah |
|---|---|---|
| 1 | **Pelaporan Kerusakan belum ada** (foto/video, deskripsi, penyebab, tanggal, tindak lanjut teknisi) — aset cuma punya `condition_status` | modul baru; `assets/models.py:73-94` |
| 2 | **Role ASPRAK & TEKNIISI tidak ada** | `iam/role_templates.py:13-397` + seed role |
| 3 | **Role Kabag TU / Bag. Akademik FST tidak ada** — alur L & LK memakai `DEKAN_KAPRODI` | `iam/role_templates.py`; `service_requests/approval_flows.py:179-190` |
| 4 | **Asprak: backend ada, halaman UI tidak ada** | backend `app/modules/people/` (router `/people/asprak`); frontend: buat page + route di `frontend/src/app/router.tsx:143-214` |
| 5 | Watermark hilang di 2 DOCX | `app/seeds/templates/Logbook Penelitian.docx`, `Penelitian Dosen.docx` |
| 6 | Alamat kop DOCX belum seragam: "Jl. Ir. Soekarno No. 682" (hilang "Kampus II UIN Sunan Ampel" & "Dr. Ir. H."); `Izin Penelitian Kolektif.docx` masih alamat lama "Jl. A. Yani 117" | 6 file di `app/seeds/templates/` |
| 7 | Header 3 kotak hilang di 3–4 jenis surat per tenant; 4 template tenant `fst-uinsa` masih placeholder | `letters/service_templates.py` + 6 DOCX |
| 8 | `{{ revision }}` / `{{ page_label }}` **tidak pernah diisi** → Kotak 2 selalu "1" / "1 dari 1" | `letters/service_templates.py:160-161` → isi di `_render_letter` |
| 9 | 3 dari 4 tenant tanpa logo/watermark (`tenant_letterheads` NULL) | seed `tenant_letterheads` |
| 10 | Metadata revisi/halaman di DOCX hardcode per berkas | 6 file `app/seeds/templates/` |

### P7 — Minor

- `UJI_BROWSER` (soft-deleted) masih ada di `letter_types` — junk data.
- Logbook: approver spec "Kalab / Laboran", kode hanya Kalab. Eksternal: spec "Wadek *bila diperlukan*", kode selalu Kalab+Dekan (`service_requests/approval_flows.py`).
- 4 dokumen eksternal isinya generik, belum dokumen contoh asli (§9 memang menyatakan belum ada).

---

## Status P1 (TTE) — selesai diimplementasikan

| # | Temuan | Status | Penerapan |
|---|---|---|---|
| 1 | Tanda tangan statis, bukan QR | ✅ | `service_requests/service.py::_approval_actors` memakai `mode: "qr"`; `letters/service.py::_apply_html_signatures` mengganti `{{ttd_<slot>}}` dengan QR per penandatangan |
| 2 | Ukuran QR 1,62 cm | ✅ | `letters/pdf_renderer.py`: `FOOTER_QR_SIZE` 46 → 72 pt, QR tanda tangan 96 px |
| 3 | Disclaimer wajib tidak ada | ✅ | `letters/tte.py::TTE_DISCLAIMER` dipakai di footer HTML, footer PDF, dan tiap QR tanda tangan |
| 4 | Hanya 1 QR per dokumen | ✅ | QR per penandatangan (anchor `ttd-<slot>`) + QR footer dokumen |
| 5 | Lampiran tanpa TTE | ✅ | `letters/attachments.py` merender lampiran wajib (daftar alat, daftar anggota, tabel verifikasi, surat pernyataan) sebagai PDF terpisah: QR ber-anchor `ttd-<lampiran>-<slot>`, disclaimer, dan `file_hash` |
| 6 | `file_hash` tidak jadi kolom | ✅ | Kolom `letters.file_hash` + `letter_attachments.file_hash`, diisi SHA-256 saat penerbitan |

### Tambahan (§7 "Tabel approval_logs")

- Tabel baru `letter_approval_logs` (surat_id, approver_id, role_level, action, catatan, approved_at, signature_hash) — migrasi `d1e2f3a4b102`.
- `issue_letter` menyalin keputusan `approval_tasks` pengajuan asal ke tabel tersebut, lalu halaman verifikasi publik menampilkannya sebagai "Riwayat Persetujuan".

---

## Urutan kerja yang disarankan

1. **P1** — TTE (menyentuh hampir semua output surat).
2. **P2-1, P2-2, P2-3** — nomor tak tercetak di DOCX & pemetaan kode layanan.
3. **P3-1 + P4** — fitur penambahan alat & bahan beserta emailnya.
4. **P5** — data publik di kalender & riwayat TTE di halaman verifikasi.
5. **P6** — modul operasional & pembersihan template.

---

## Catatan migrasi yang sudah berjalan

- `b4e1d7c2a906` — kolom `letter_types.service_code` + `letter_types.approval_flow_id`, backfill dari pemetaan bawaan & `service_types`.
- `b4e1d7c2a907` — menautkan ulang alur persetujuan jenis layanan yang tertinggal ke alur bawaan milik kode layanan lain (mis. `LK` yang sebelumnya memakai alur `L`).
