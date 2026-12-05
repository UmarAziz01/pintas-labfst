# Layout Object Storage (MinIO / S3) — Pintas / One Gate

Dokumen ini menjelaskan pembagian bucket, policies, dan pohon folder yang dipakai platform **Pintas / One Gate** pada object storage MinIO (`https://api-minio.sinflab.my.id`).

---

## 1. Prinsip Dua Mode Akses

Tidak semua file diperlakukan sama. Ada dua bucket dengan kebijakan berbeda:

| Bucket |ENV `S3_*` | Kebijakan | Cara akses | Contoh file |
|---|---|---|---|---|
| `pintas-storage-labfst` | `S3_BUCKET_NAME` | **Private** — tanpa policy publik | **Presigned URL** (bertanda tangan, ada kedaluwarsa) | Surat terbit & lampiran, modul praktikum, luaran penelitian, F-06, avatar, berkas import/export |
| `pintas-media-public` | `S3_PUBLIC_BUCKET_NAME` | **Public read** — `s3:GetObject` untuk anonim | **Link permanen** (tidak pernah kedaluwarsa) | Foto blog, aset portofolio, aset web, dokumentasi (video/audio/dokumen) |

Aturan(main):

* **Bucket privat** tidak boleh dibaca tanpa signature. URL polosnya akan mendapat `403 AccessDenied`. Server telah diverifikasi: `403` tanpa signature, `200` dengan presigned URL.
* **Bucket publik** hanya mengizinkan `s3:GetObject` — **listing bucket tetap `403`**, sehingga direktori tidak bisa dienumerasi publik.
* Link permanen pada bucket publik tetap **dapat dicabut** dengan menghapus objeknya atau mencabut policy bucket. "Permanen" berarti *tanpa kedaluwarsa otomatis*, bukan *tanpa hak hapus*.

> Catatan: aset logo tenant disimpan di bucket privat pada `tenants/<slug>/branding/`. Bila logo perlu tampil di halaman publik (landing page) atau disematkan di PDF surat, publikasikan salinannya ke `pintas-media-public/web-assets/tenants/<slug>/` agar tidak memerlukan presigned URL yang cepat kedaluwarsa.

---

## 2. Pohon Folder

### 2.1 `pintas-storage-labfst` (Private — Presigned URL)

```
tenants/{tenant_slug}/
├── branding/             # Logo organisasi & sumber aset kop surat
├── letters/              # PDF surat terbit & token QR
│   └── attachments/      # Lampiran surat
├── letterheads/          # Template & aset kop surat
├── media/                # Foto & dokumen media umum
├── avatars/              # Foto profil pengguna
├── practicums/           # Modul PDF praktikum
│   └── items/            # Foto & daftar alat standar praktikum
├── research-outputs/     # Logbook, artikel & sertifikat luaran penelitian
├── samples/              # Penerimaan sampel Form F-06
├── imports/              # Berkas import massal (CSV / XLSX)
└── exports/              # Hasil export tabel & laporan
system/
├── platform/             # Branding & aset platform
├── templates/            # Template surat bawaan
└── seed/                 # Aset data awal sistem
```

### 2.2 `pintas-media-public` (Public — Link Permanen)

```
blog/                     # Foto & cover artikel
└── attachments/          # Lampiran artikel
portfolio/                # Aset portofolio
└── media/                # Media pendukung portofolio
web-assets/               # Logo, favicon, ilustrasi & aset situs
├── platform/             # Aset merek platform
└── tenants/              # Logo publik tiap tenant
docs/                     # Dokumentasi: PDF & Markdown
├── media/                # Video & audio dokumentasi
└── embed/                # Berkas untuk disematkan pada halaman
```

Folder di MinIO adalah *prefix* pada kunci objek. Agar folder terlihat di konsol MinIO, bootstrap menulis objek marker kosong bernama `.keep` di tiap prefix.

---

## 3. Konfigurasi

```bash
# backend/.env
S3_ENDPOINT_URL=https://api-minio.sinflab.my.id
S3_PUBLIC_ENDPOINT_URL=https://api-minio.sinflab.my.id
S3_ACCESS_KEY=admin_minio
S3_SECRET_KEY=password_minio
S3_BUCKET_NAME=pintas-storage-labfst
S3_PUBLIC_BUCKET_NAME=pintas-media-public
S3_REGION=us-east-1
S3_USE_SSL=true
PRESIGNED_URL_EXPIRE_SECONDS=3600
PUBLIC_ASSET_BASE_URL=https://api-minio.sinflab.my.id/pintas-media-public
STORAGE_PUBLIC_BUCKET_ENABLED=true      # false = bucket publik ikut memakai presigned URL
STORAGE_CREATE_FOLDER_MARKERS=true
```

| Variabel | Fungsi |
|---|---|
| `PRESIGNED_URL_EXPIRE_SECONDS` | Masa berlaku tautan unduhan privat (default 3600 detik / 1 jam) |
| `PUBLIC_ASSET_BASE_URL` | Basis URL link permanen. Kosong = diturunkan dari `S3_PUBLIC_ENDPOINT_URL` + `S3_PUBLIC_BUCKET_NAME` |
| `STORAGE_PUBLIC_BUCKET_ENABLED` | `false` akan membuat bucket publik tanpa policy anon-read sehingga **seluruh** aset publik ikut memakai presigned URL |
| `STORAGE_CREATE_FOLDER_MARKERS` | `false` mematikan penulisan `.keep` |

`S3_ENDPOINT_URL` boleh ditulis tanpa skema; `app/core/storage.py` akan menormalkannya ke `https://` bila `S3_USE_SSL=true` (boto3 menolak URL tanpa skema).

---

## 4. Pembuatan / Pemeliharaan

```bash
cd backend
python scripts/bootstrap_minio.py --dry-run                 # lihat rencana
python scripts/bootstrap_minio.py                           # bucket + folder statis
python scripts/bootstrap_minio.py --tenant uinsa             # + folder untuk satu tenant
python scripts/bootstrap_minio.py --tenant uinsa --tenant fst-uinsa
```

Script bersifat **idempoten**: dijalankan ulang hanya mengisi yang kurang. Di container, jalankan dengan `BOOTSTRAP_MINIO=true` pada `docker-entrypoint.sh`.

Folder per-tenant juga dapat dibuat on-demand saat tenant baru dibuat:

```python
from app.core.storage import storage_client

storage_client.ensure_tenant_folders("uinsa")
```

---

## 5. Penggunaan dari Kode

```python
from app.core.storage import storage_client

# --- Berkas privat: simpan lalu bagikan lewat presigned URL ---
result = storage_client.upload_bytes(
    storage_client.tenant_prefix("uinsa", "letters", "2026-001.pdf"),
    pdf_bytes,
    content_type="application/pdf",
)
result["presigned_url"]  # https://...?X-Amz-Signature=...  (berkedaluwarsa)

# --- Berkas publik: simpan lalu bagikan lewat link permanen ---
result = storage_client.upload_bytes(
    "blog/cover-2026.jpg",
    image_bytes,
    content_type="image/jpeg",
    bucket=storage_client.public_bucket_name,
)
result["public_url"]  # https://api-minio.sinflab.my.id/pintas-media-public/blog/cover-2026.jpg
```

Method yang tersedia di `StorageClient`:

| Method | Kegunaan |
|---|---|
| `upload_bytes(key, data, *, bucket=None, content_type=..., metadata=...)` | Unggah; otomatis menyertakan `presigned_url` (bucket privat) atau `public_url` (bucket publik) |
| `generate_presigned_download_url(key, *, bucket=None, expires_in=None, filename=None)` | Tautan unduhan sementara |
| `generate_presigned_upload_url(key, *, bucket=None, content_type=...)` | Unggah langsung dari browser |
| `public_url(key)` | Link permanen bucket publik |
| `private_url(key)` | URL polos bucket privat (tetap butuh signature) |
| `ensure_bucket_exists(bucket, *, is_public=False)` | Buat bucket + policy bila perlu |
| `set_public_read_policy(bucket)` / `remove_public_read_policy(bucket)` | Kelola policy bucket publik |
| `ensure_folder(prefix, *, bucket=None)` | Tulis marker `.keep` agar folder terlihat |
| `ensure_tenant_folders(tenant_slug)` | Provision seluruh folder tenant |
| `tenant_prefix(slug, *parts)` | Bentuk prefix `tenants/<slug>/<parts>` |
| `list_objects(prefix, *, bucket=None)` | Daftar objek (pakai kredensial service, bukan publik) |

---

## 6. Status Verifikasi (2026-12-05)

| Uji | Hasil |
|---|---|
| `GET` link permanen bucket publik tanpa autentikasi | `200 OK` ✅ |
| `GET` URL polos bucket privat tanpa autentikasi | `403 AccessDenied` ✅ |
| `GET` bucket privat dengan presigned URL | `200 OK` ✅ |
| `GET` listing bucket publik tanpa autentikasi | `403` ✅ (tidak bisa dienumerasi) |
| Bucket `pintas-storage-labfst` & `pintas-media-public` | Sudah dibuat ✅ |
| Folder statis + 4 tenant (`sinflab`, `labsifst`, `uinsa`, `fst-uinsa`) | Sudah dibuat ✅ |

---

## 7. Modul Object Storage (`app/modules/storage`)

Modul `storage` (prefix HTTP `/storage`) mengimplementasikan seluruh kebutuhan di atas
di atas dua bucket tersebut. Data meta disimpan di PostgreSQL, byte-nya tetap di MinIO.

### 7.1 Tabel

| Tabel | Isi |
|---|---|
| `storage_folders` | Pohon folder tenant (root + sub-folder). `prefix` = prefix MinIO. `is_web_asset` menandai folder aset web. |
| `storage_objects` | Metadata berkas: `object_key` (master privat), `public_object_key` (salinan publik), `visibility`, `is_web_asset`, `asset_category`, `sha256`, `size_bytes`. |
| `storage_shares` | ACL per objek: `share_type` (`user`/`role`/`link`), `user_id`/`role_id`/`token`, `can_download`, `expires_at`, `max_downloads`, `download_count`, `revoked_at`. |
| `storage_tenant_usage` | Akumulator byte & jumlah objek per tenant (dipakai untuk kuota). |

### 7.2 Visibilitas

| `visibility` | Letak byte | Cara akses | Siapa boleh |
|---|---|---|---|
| `private` | Bucket privat | Presigned URL setelah pemeriksaan hak akses | Pengunggah, pemegang `storage:manage`, penerima share |
| `restricted` | Bucket privat (lokasi sama) | Presigned URL setelah pemeriksaan hak akses | Hanya penerima share yang masih hidup |
| `public` | **Salinan** di bucket publik | Link permanen (`public_url`) | Siapa saja, tanpa login |

**Publish = copy.** Master privat selalu ada di bucket privat. `publish` menyalin byte
ke bucket publik (`web-assets/tenants/<slug>/<kategori>/…` untuk aset web,
`docs/tenants/<slug>/<kategori>/…` untuk berkas biasa) lalu mencatat
`public_bucket`/`public_object_key`. `unpublish` menghapus salinan publik dan
mengembalikan visibilitas ke `restricted`/`private` — master privat tidak pernah hilang.

### 7.3 Endpoint

Semua endpoint `/storage/*` memerlukan login + tenant context + permission.

| Method | Path | Permission |
|---|---|---|
| GET | `/storage/folders` | `storage:browse` |
| POST | `/storage/folders` | `storage:manage` |
| PATCH | `/storage/folders/{id}` | `storage:manage` |
| GET | `/storage/objects` | `storage:browse` |
| GET | `/storage/objects/{id}` | `storage:browse` |
| POST | `/storage/objects` | `storage:upload` (multipart) |
| PATCH | `/storage/objects/{id}` | `storage:manage` |
| DELETE | `/storage/objects/{id}` | `storage:delete` |
| POST | `/storage/objects/{id}/download-url` | `storage:download` |
| POST | `/storage/objects/{id}/publish` | `storage:publish` |
| POST | `/storage/objects/{id}/unpublish` | `storage:publish` |
| GET | `/storage/objects/{id}/shares` | `storage:share` |
| POST | `/storage/objects/{id}/shares` | `storage:share` |
| DELETE | `/storage/shares/{id}` | `storage:share` |
| GET | `/storage/assets` | `storage:browse` (aset web) |
| GET | `/storage/share-targets` | `storage:share` (direktori user & role tenant) |
| GET | `/storage/usage` | `storage:browse` (kuota) |

Endpoint publik (tanpa login):

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/v1/public/storage/shares/{token}` | Validasi share bertipe `link` → `302` ke presigned GET berumur pendek (`STORAGE_SHARE_LINK_EXPIRE_SECONDS`, default 300 detik). Token tak dikenal → `404`. |

Tautan berbagi yang dibuat backend berbentuk `{FRONTEND_BASE_URL}/s/{token}` dan
dilayani route frontend `/s/:token` yang meneruskan ke endpoint publik di atas.

### 7.4 Permission

Katalog: `storage:browse`, `storage:upload`, `storage:download`, `storage:manage`,
`storage:share`, `storage:publish`, `storage:delete`.

> ⚠️ Kode permission storage **sengaja tidak** berakhiran `:read`/`:create`.
> `TenantService.seed_default_roles` menyuntikkan `conditions={"own_only": True}`
> pada kode berakhiran `:read`/`:create` untuk role MAHASISWA/DOSEN, dan
> `require_permission` tidak pernah mengisi `resource_attributes` — grant seperti itu
> jadi mati. `storage:browse`/`storage:download`/dst. aman dipakai.

### 7.5 Menu frontend

Grup sidebar **"Penyimpanan & Aset"** (`frontend/src/core/auth/navigation.ts`):

| Menu | Rute | Permission |
|---|---|---|
| Object Storage | `/storage` | `storage:browse` |
| Aset Web | `/storage/assets` | `storage:browse` |

Backend: `backend/app/modules/storage/` (models, schemas, repository, policy, service,
router, seed). Frontend: `frontend/src/features/storage/` (api hooks, components,
pages).

Integrasi:

* `UploadProvider` (drag-drop global) kini mengunggah ke `POST /storage/objects`.
* `TenantProfilePage` punya field **Logo Tenant** dengan pemilih dari Aset Web
  (`StorageAssetPicker`); `logo_url` tenant kini ikut dikembalikan oleh
  `GET /auth/workspaces` dan `GET /auth/login` sehingga Sidebar bisa merender logo.
* `frontend/src/core/api/uploadClient.ts` — instance axios khusus multipart.
  Jangan pakai `apiClient` untuk upload: `apiClient` memaksa
  `Content-Type: application/json`, dan axios 1.x akan mengubah `FormData` menjadi
  JSON sehingga file tidak pernah terkirim.
