# Modul Pengajuan Layanan Lab (Service Requests) — Rancangan Endpoint & Skema Tabel

> Sumber kebutuhan: prototype `ref.html` ("SINF Lab Portal").
> Modul ini mengisi celah domain yang belum ada di backend One Gate/Pintas:
> **tiket pengajuan layanan + tracing status**. Yang sudah ada
> (`assets`, `rooms`, `org_units`, `users`, `iam`, `storage`) dipakai ulang,
> bukan diduplikasi.

---

## 1. Peta Kesamaan dengan Proyek yang Ada

| Fitur `ref.html` | Dipakai dari modulexisting | Status |
|---|---|---|
| Inventaris alat & bahan (stok / dipinjam / rusak) | `app.modules.assets` (`AssetItem`, `AssetUnit`, `AssetStock`, `AssetStockLog`) | dipakai ulang |
| Jadwal & ruang lab | `app.modules.rooms` | dipakai ulang |
| Unit/lab, Trustee Kaprodi | `app.modules.org_units`, `app.modules.users` | dipakai ulang |
| Verifikasi dosen via email | `public_router` one-click approval (endpoint masih stub) | dihubungkan |
| Surat bernomor `081/Lab-FST/P/2026` | modul `letters` belum ada | urutan dibuat lokal di `letter_sequences` |
| **Tiket pengajuan + timeline status** | — | **baru (modul ini)** |
| **Form pengajuan publik + cek status tiket** | — | **baru (modul ini, endpoint publik)** |

---

## 2. Peta Jalan (Rancangan)

```
frontend/src/features/landing/pages/HomePage.tsx      → CTA "Ajukan Layanan" & "Lacak Tiket"
frontend/src/features/public-requests/pages/          → /pengajuan, /lacak-tiket (PUBLIK, tanpa login)
frontend/src/features/service-requests/pages/         → /services, /services/:id (ADMIN, protected)
backend/app/modules/service_requests/
    models.py  schemas.py  repository.py  service.py  router.py  public_router.py
backend/app/api/v1/router.py                          → include service_requests_router
backend/app/api/v1/public_router.py                  → include service_requests_public_router
backend/app/seeds/permissions_seed.py                 → permission codes baru
backend/app/seeds/tenant_defaults_seed.py             → + tenants/service.py DEFAULT_ROLE_TEMPLATES (harus sinkron)
backend/alembic/versions/<rev>_add_service_requests_module.py
```

---

## 3. Skema Tabel

Semua tabel tenant-scoped (`tenant_id` + RLS), memakai mixin yang sudah ada:
`UUIDMixin`, `TenantMixin`, `TimestampMixin`, `SoftDeleteMixin`.

### 3.1 `service_types` — katalog jenis layanan

Dipakai form publik & admin untuk mengisi dropdown + menentukan format surat & apakah perlu approval.

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | FK tenant, RLS |
| `category` | str(20) | `internal` \| `external` |
| `code` | str(10) | kode surat, mis. `P`, `PM`, `PD`, `K`, `PAL`, `L`, `PE`, `PNE`, `PG`, `PAE` |
| `sub_type` | str(20) null | `Individu` \| `Kolektif` \| null |
| `label` | str(120) | mis. "Praktikum", "Izin Lembur - Kolektif" |
| `pool` | str(20) null | `praktikum` \| `penelitian` \| null — alokasi stok |
| `needs_approval` | bool | perlu verifikasi dosen? |
| `requires_tools` | bool | boleh atau tidak wajib membawa alat/bahan |
| `requires_room` | bool | perlu booking ruang |
| `requires_members` | bool | butuh daftar anggota (lembur kolektif) |
| `is_active` | bool | |
| `created_at/updated_at/deleted_at` | | |

Constraint: unique `(tenant_id, category, code, sub_type)` partial `deleted_at IS NULL`.

Seed awal = `SERVICE_DEFINITIONS` di `ref.html` (7 internal + 4 external).

### 3.2 `service_requests` — tiket utama

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `ticket_code` | str(30) | `REQ-2026-081`; unique `(tenant_id, ticket_code)` |
| `letter_no` | str(60) | `081/Lab-FST/P/2026`; unique `(tenant_id, letter_no)` |
| `letter_year` | int | |
| `service_type_id` | UUID FK → `service_types.id` | |
| `category` | str(20) | snapshot `internal`/`external` |
| `service_code` | str(10) | snapshot kode surat |
| `service_label` | str(120) | snapshot label (aman kalau katalog berubah) |
| `title` | str(250) | judul pengajuan/proposal |
| `applicant_name` | str(150) | |
| `applicant_id` | str(50) | NIM / NIP / ID mitra |
| `applicant_batch` | str(20) null | angkatan |
| `applicant_email` | str(200) null | kontak notifikasi |
| `applicant_phone` | str(30) null | |
| `applicant_org` | str(150) null | instansi (kategori eksternal) |
| `requester_user_id` | UUID FK → `users.id` null | null bila pengajuan tanpa login |
| `org_unit_id` | UUID FK → `org_units.id` null | unit/lab tujuan |
| `room_id` | UUID FK → `rooms.id` null | |
| `scheduled_date` | date | |
| `scheduled_start` | time null | |
| `scheduled_end` | time null | |
| `verifier_user_id` | UUID FK → `users.id` null | dosen pembimbing/verifikator |
| `verifier_name` | str(150) null | snapshot nama (dosen bisa non-user) |
| `approval_status` | str(20) | `pending` \| `approved` \| `rejected` \| `expired` |
| `approved_at` | timestamptz null | |
| `rejection_reason` | text null | |
| `pickup_status` | str(20) | `not_taken` \| `taken` |
| `picked_up_at` | timestamptz null | |
| `pickup_note` | text null | |
| `return_status` | str(20) | `not_returned` \| `returned_complete` \| `returned_incomplete` |
| `returned_at` | timestamptz null | |
| `return_note` | text null | |
| `liability_status` | str(20) | `none` (tanpa alat) \| `pending` (belum komplit) \| `complete` |
| `is_practicum` | bool | |
| `practicum_completed` | bool | konfirmasi praktikum selesai |
| `status` | str(20) | status overall (lihat §4) |
| `tracking_token` | str(64) | token rahasia untuk lacak tanpa login |
| `approval_request_id` | UUID null | hook ke `approval_requests` saat modul approvals jadi ada |
| `submitted_at` | timestamptz | |
| `closed_at` | timestamptz null | |
| `created_by` | UUID FK → `users.id` null | |
| `created_at/updated_at/deleted_at` | | |

Index: `(tenant_id, status)`, `(tenant_id, category, submitted_at desc)`,
`(tenant_id, applicant_id)`, unique `(tenant_id, ticket_code)`, unique `(tenant_id, letter_no)`,
unique `tracking_token`.

### 3.3 `service_request_items` — alat/bahan yang dipinjam

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `request_id` | UUID FK → `service_requests.id` ON DELETE CASCADE | |
| `asset_item_id` | UUID FK → `assets.items.id` null | null bila item adhoc |
| `item_code` | str(60) | snapshot `ALT-MIC-001` |
| `item_name` | str(200) | snapshot |
| `item_type` | str(20) | `Alat` \| `Bahan` |
| `pool` | str(20) null | `praktikum`/`penelitian` |
| `quantity` | numeric(12,2) | |
| `unit` | str(20) | `unit`/`set`/`pcs`/`botol`/`pack` |
| `released_qty` | numeric(12,2) | qty yang benar-benar diserahkan |
| `returned_qty` | numeric(12,2) | qty yang kembali |
| `condition_required` | str(20) | `Baik` → `good` \| `Rusak` → `heavy_damage` |
| `unit_condition` | str(20) null | kondisi fisik saat serah terima/pengembalian |
| `status` | str(20) | `requested` \| `released` \| `returned` |
| `created_at/updated_at` | | |

Tie-in ke `assets`: saat `pickup`, `AssetService` melakukan pengurangan `AssetStock`
(`loan_out`) dan `AssetUnit.lifecycle → borrowed`; saat `return`, `loan_return`/`adjustment`
dan `AssetUnit.lifecycle → available` atau `in_repair` bila `heavy_damage`.

### 3.4 `service_request_assignees` — asprak yang ditugaskan

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `request_id` | UUID FK CASCADE | |
| `user_id` | UUID FK → `users.id` null | |
| `name` | str(150) | snapshot |
| `student_id` | str(50) null | NIM |
| `subject` | str(150) null | mata kuliah diampu |
| `status` | str(20) | `pending` \| `approved` \| `rejected` |

### 3.5 `service_request_members` — anggota lembur kolektif

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `request_id` | UUID FK CASCADE | |
| `name` | str(150) | |
| `member_id` | str(50) null | NIM |
| `is_leader` | bool | ketua tim |

### 3.6 `service_request_timeline` — riwayat status (tracing)

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `request_id` | UUID FK CASCADE | |
| `event_code` | str(40) | `submitted`, `approval_sent`, `approved`, `rejected`, `picked_up`, `returned`, `returned_incomplete`, `liability_settled`, `practicum_completed`, `note`, `resubmitted` |
| `title` | str(150) | judul event (dipakai display) |
| `description` | text null | |
| `from_status` | str(20) null | |
| `to_status` | str(20) null | |
| `actor_user_id` | UUID null | |
| `actor_name` | str(150) null | "Sistem", nama staff |
| `visibility` | str(20) | `public` (tampil di lacak publik) \| `internal` |
| `metadata` | JSONB null | mis. `{qty, kode_alat}` |
| `created_at` | timestamptz | |

Index `(tenant_id, request_id, created_at)`.

### 3.7 `service_request_attachments` — bukti pengajuan / lampiran

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `request_id` | UUID FK CASCADE | |
| `storage_key` | str(300) | key object di bucket privat `pintas-storage-labfst` |
| `file_name` | str(255) | |
| `mime_type` | str(120) | |
| `size_bytes` | bigint | |
| `uploaded_by` | UUID null | |
| `created_at` | | |

Diakses lewat `app.modules.storage` (presigned URL), bukan path langsung.

### 3.8 `letter_sequences` — penghitung nomor surat & nomor tiket

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID | |
| `segment` | str(20) | kode surat (`P`, `PM`, `L`, `REQ`, ...) |
| `year` | int | |
| `last_number` | int | default 0 |
| `prefix` | str(40) | `Lab-FST` |
| `format` | str(120) | `{seq}/{prefix}/{segment}/{year}` |
| `created_at/updated_at` | | |

Constraint: unique `(tenant_id, segment, year)`.
Alokasi nomor: `SELECT ... FOR UPDATE` pada baris sequence lalu `last_number += 1`
(transaksi Postgres berbasis baris, aman untuk request paralel).

---

## 4. Status & State Machine

### 4.1 Status overall (`service_requests.status`)

```
submitted ──► pending_approval ──► approved ──► picked_up ──► returned ──► closed
     │               │                                        │
     │               └──► rejected ──► (submit ulang = row baru)
     └──► cancelled
```

| Status | Arti |
|---|---|
| `submitted` | tiket masuk, belum dikirim ke verifikator |
| `pending_approval` | menunggu verifikasi dosen/Kaprodi |
| `approved` | disetujui; jadwal & stok terkunci |
| `rejected` | ditolak, `rejection_reason` terisi |
| `picked_up` | alat sudah diserahkan pemohon |
| `returned` | alat/bahan sudah dikembalikan |
| `closed` | tiket selesai (praktikum selesai & tanggungggaan komplit) |
| `cancelled` | dibatalkan staff/pemohon |

### 4.2 Sub-status

- `pickup_status`: `not_taken` → `taken`
- `return_status`: `not_returned` → `returned_complete` | `returned_incomplete`
- `liability_status`: `none` (tanpa alat) → `pending` → `complete`

Transisi yang mengubah status **wajib** menulis baris `service_request_timeline`
(di dalam transaksi yang sama) — timeline adalah sumber tracing tunggal.

---

## 5. Rancangan Endpoint

### 5.1 Publik — tanpa login (landing page)

Semua di-mount di `app/api/v1/public_router.py` dengan prefix `/public/service-requests`
(URL penuh: `/api/v1/public/service-requests/...`), memakai `resolve_optional_tenant`
sehingga tenant tetap terisolasi (RLS) dan form publik tetap per-lab.

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/public/service-types?category=internal\|external` | katalog jenis layanan untuk form landing (id, label, code, sub_type, pool, needs_approval) |
| `POST` | `/public/service-requests` | submit pengajuan publik → buat tiket + nomor surat + timeline `submitted` |
| `GET` | `/public/service-requests/track` | lacak status: query `ticket_code` **dan** (`letter_no` \| `applicant_id`) |
| `GET` | `/public/service-requests/{ticket_code}/prefill` | data siap salin untuk "Ajukan Ulang" (butuh `applicant_id` cocok) |

**Bentuk respons submit (201)**

```json
{
  "success": true,
  "message": "Pengajuan diterima.",
  "data": {
    "ticket_code": "REQ-2026-081",
    "letter_no": "081/Lab-FST/P/2026",
    "status": "submitted",
    "tracking_token": "9f2c…",
    "tracking_url": "/lacak-tiket?kode=REQ-2026-081&token=9f2c…"
  }
}
```

**Bentuk respons lacak (200)**

```json
{
  "success": true,
  "data": {
    "ticket_code": "REQ-2026-081",
    "letter_no": "081/Lab-FST/P/2026",
    "service_label": "Praktikum",
    "category": "internal",
    "status": "approved",
    "status_label": "Disetujui",
    "pickup_status": "not_taken",
    "return_status": "not_returned",
    "timeline": [
      { "event_code": "submitted", "title": "Pengajuan diterima",
        "description": "Nomor surat 081/Lab-FST/P/2026 diterbitkan.",
        "created_at": "2026-12-08T08:15:00Z" }
    ]
  }
}
```

Timeline publik hanya berisi event `visibility = 'public'`.

**Aturan keamanan endpoint publik**

1. **Rate limit Redis** via `app.core.redis.check_rate_limit`
   (helper-nya sudah ada, tinggal dipakai):
   - submit: 5 request / 10 menit / IP+tenant
   - track: 30 request / menit / IP+tenant
   - prefill: 10 request / 10 menit / IP+tenant
2. **Anti-enumerasi**: `track` wajib kombinasi `ticket_code` + (`letter_no` | `applicant_id`);
   bila tidak cocok → `404` dengan pesan generik ("Tiket tidak ditemukan"), tidak
   membocorkan apakah kode itu ada.
3. Honeypot field `website` pada payload submit + cek `Origin`/`Referer` mengindeks situs.
4. Data pribadiApplicant (email, telepon) tidak pernah dikembalikan ke endpoint publik.
5. Response lacak di-cache di Redis 15 detik per kombinasi kunci agar tidak membebani DB.

### 5.2 Admin / staff — protected

Mount di `app/api/v1/router.py` dengan prefix `/service-requests`.

| Method | Path | Permission | Fungsi |
|---|---|---|---|
| `GET` | `/service-requests` | `request:list` | daftar tiket + filter (kategori, status, service code, rentang tanggal, `q`, paging) |
| `GET` | `/service-requests/{id}` | `request:list` | detail tiket + timeline + item |
| `POST` | `/service-requests` | `request:submit` | pengajuan oleh user login (tenant) |
| `PATCH` | `/service-requests/{id}` | `request:revise` | ubah jadwal/ruang/keterangan |
| `POST` | `/service-requests/{id}/items` | `request:revise` | tambah alat/bahan (termasuk bahan susulan) |
| `DELETE` | `/service-requests/{id}/items/{item_id}` | `request:revise` | hapus item (sebelum pickup) |
| `POST` | `/service-requests/{id}/verify` | `request:review` | verifikasi dosen (manual / deliverablesone-click) |
| `POST` | `/service-requests/{id}/reject` | `request:review` | tolak + alasan |
| `POST` | `/service-requests/{id}/resend-verification` | `request:review` | kirim ulang email verifikasi |
| `POST` | `/service-requests/{id}/pickup` | `request:handover` | serah terima ambil (body: item + qty + kondisi) |
| `POST` | `/service-requests/{id}/return` | `request:handover` | pengembalian (lengkap/belum lengkap + kondisi fisik) |
| `POST` | `/service-requests/{id}/practicum-complete` | `request:handover` | konfirmasi praktikum selesai (tanpa alat) |
| `POST` | `/service-requests/{id}/timeline` | `request:list` | catatan manual pada timeline |
| `POST` | `/service-requests/{id}/assign` | `request:revise` | assign asprak / ganti jadwal |
| `GET` | `/service-requests/inventory/borrowers` | `asset:read` | daftar peminjam aktif per barang (modal ref.html) |
| `GET` | `/service-types` | `request:list` | katalog jenis layanan (tenant) |
| `POST`/`PATCH`/`DELETE` | `/service-types[...]` | `request:admin` |elola katalog jenis layanan |
| `GET` | `/service-requests/stats/summary` | `request:list` | KPI ringkas (badge sidebar ref.html) |

### 5.3 Permission codes baru

Mengikuti pola storage (`storage:browse`, `storage:upload`, …) — **menghindari sufiks
`:read` / `:create`** karena sudah terbukti mati untuk role MAHASISWA/DOSEN
(grant `own_only` tidak dievaluasi resolver).

| Code | Makna |
|---|---|
| `request:list` | lihat daftar & detail tiket |
| `request:submit` | membuat pengajuan (internal) |
| `request:review` | verifikasi/approve/reject |
| `request:handover` | serah terima & pengembalian |
| `request:revise` | ubah jadwal/ruang, tambah bahan susulan |
| `request:admin` | kelola katalog jenis layanan & format surat |

Penempatan peran (di `ROLE_TEMPLATES` **dan** `tenants/service.py::DEFAULT_ROLE_TEMPLATES`
— keduanya wajib sinkron):

| Peran | Permission baru |
|---|---|
| `TENANT_ADMIN` | semua |
| `DEKAN_KAPRODI` | `request:list`, `request:review` |
| `KALAB` | `request:list`, `request:review`, `request:handover`, `request:revise` |
| `ASLAB` | `request:list`, `request:submit`, `request:handover`, `request:revise` |
| `STAFF_LAB` | `request:list`, `request:handover` |
| `DOSEN` | `request:list`, `request:submit`, `request:review` |
| `MAHASISWA` | `request:submit` (milik sendiri), `request:list` (tanpa `own_only`) |
| `EXTERNAL_GUEST` | `request:submit` |

> Catatan: `request:list` untuk MAHASISWA **tidak boleh** diberi `own_only`
> (kode tidak berakhiran `:read`/`:create` → tidak kena injeksi otomatis
> `own_only`, jadi grant berlaku normal).

---

## 6. Integrasi dengan Modul Existing

| Kebutuhan | Dipakai |
|---|---|
| Stok alat/bahan | `app.modules.assets.service.AssetService` — `loan_out` saat pickup, `loan_return`/adjustment saat return; `AssetUnit.lifecycle` & `condition` ikut diperbarui |
| Ruang & jadwal | `app.modules.rooms` (`rooms.id`, `room_id`) |
| Unit/lab | `app.modules.org_units` (`org_unit_id`) |
| Dosen & asprak | `app.modules.users` (`verifier_user_id`, `assignees.user_id`) |
| Verifikasi email | endpoint one-click yang sudah ada di `public_router` (`POST /public/approvals/one-click`) — token issuance di modul ini, processing di sana |
| Lampiran | `app.modules.storage` — bucket privat `pintas-storage-labfst`, unduh via presigned URL |
| Nomor surat | `letter_sequences` (lokal). Bila modul `letters` + `number_formats` dibangun, pindahkan ke `number_formats` dan sisakan `letter_sequences` sebagai fallback |
| Notifikasi | `app.core.config.settings.SMTP_*` untuk email pemohon/verifikator |

### Alur approve via email (mengikuti `ref.html`)

1. Tiket dibuat → `approval_status = pending`, `status = pending_approval`.
2. Backend buat token one-click (32 byte random, hash disimpan) + kirim email ke verifikator.
3. Dosen klik link → `POST /public/approvals/one-click` → backend ubah
   `approval_status = approved`, `status = approved`, tulis timeline, **kunci stok & jadwal**
   (validasi stok saat itu juga; jika habis → `rejected` dengan alasan "Alat/Bahan tidak tersedia").
4. Approval otomatis Kedaluwarsa bila lewat `approval_expires_at` (tambah kolom ini
   bila diperlukan) → `approval_status = expired`.

---

## 7. Frontend

### 7.1 Publik (tanpa login) — di landing page

| Route | Halaman | Komponen |
|---|---|---|
| `/` | Landing (existing `HomePage.tsx`) | tambah 2 CTA di hero: **"Ajukan Layanan"** → `/pengajuan`, **"Lacak Tiket"** → `/lacak-tiket`; tambah section "Portal Pemohon" |
| `/pengajuan` | Form pengajuan publik |Langkah: kategori → jenis layanan → data pemohon → jadwal/ruang → alat/bahan → konfirmasi; preview nomor surat real-time |
| `/lacak-tiket` | Cek status tiket | input nomor tiket/surat + NIM/ID → timeline status + tombol "Ajukan Ulang" |

Keduanya memakai **layout publik** (header/footer landing), **bukan** `MainLayout`/sidebar admin.
Router: taruh di grup "Public routes (tanpa login)" di `frontend/src/app/router.tsx`,
berdampingan dengan `/public/calendar` dan `/public/verify/:qrToken` yang sudah ada.

> Konvensi URL yang dipakai landing sekarang: `/public/calendar`, `/public/verify/:qrToken`.
> Agar konsisten, opsi lain adalah `/public/requests` & `/public/track`.
> Rekomendasi: **gunakan `/public/requests` & `/public/track`** agar seluruh halaman
> publik berada di satu prefiks, dan hero landing menautkan ke sana.

### 7.2 Admin (protected)

| Route | Halaman |
|---|---|
| `/services` | tabel tracing pengajuan (filter kategori/status/jenis/rentang tanggal), KPI cards, badge sidebar |
| `/services/:id` | detail tiket: timeline, item alat, panel tindakan (verifikasi, tolak, serah terima, pengembalian) |
| `/services/inventory` | inventaris alat & bahan + status barang + modal tambah barang & peminjam aktif |

> Hindari nama route `/pengajuan` di area admin agar tidak bentrok dengan form publik.

---

## 8. Urutan Implementasi

1. **Migrasi + model** `service_types`, `service_requests`, `service_request_items`,
   `service_request_assignees`, `service_request_members`, `service_request_timeline`,
   `service_request_attachments`, `letter_sequences` (+ RLS policy seperti modul lain).
2. **Seed** `service_types` dari `SERVICE_DEFINITIONS` + permission codes baru di kedua
   berkas seed role.
3. **Service layer** `service.py`: create request (+alokasi nomor), transisi status,
  tulis timeline, sinkron stok, generate email verifikasi.
4. **Router admin** `router.py` (protected) — endpoint tabel §5.2.
5. **Router publik** `public_router.py` — endpoint tabel §5.1 + rate limit + anti-enumerasi.
6. **Frontend publik** `/public/requests`, `/public/track` + CTA di landing.
7. **Frontend admin** `/services`, `/services/:id` (tabel tracing, drawer detail, panel tindakan).
8. **Integrasi** one-click approval email & `AssetService` untuk stok.

---

## 9. Keputusan yang Masih Perlu Dikonfirmasi

1. **URL publik**: `/pengajuan` & `/lacak-tiket` (bahasa Indonesia, ramah) atau
   `/public/requests` & `/public/track` (konsisten dengan prefiks `/public/*` yang ada).
2. **Anti-enumerasi**: apakah `track` wajib `applicant_id` sebagai syarat kedua, atau cukup
   `ticket_code` + `letter_no`?
3. **Nomor surat**: nomor urut global per kode surat (menjadi `081`, `082`, …) seperti
   `ref.html`, atau per tahun berjalan? (disarankan per tahun agar `letter_year` konsisten).
4. **Stok**: saat tiket `approved`, apakah stok langsung dikunci (`reserved`) atau baru
   saat `pickup`?
5. **Bridging approvals**: apakah modul `service_requests` berdiri sendiri dengan
   `approval_status` sendiri dulu, atau langsung menunggu modul `approval_requests`?
