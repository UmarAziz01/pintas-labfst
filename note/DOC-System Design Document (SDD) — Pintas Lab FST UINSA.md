System Design Document (SDD) — Pintas Lab FST UINSA

Dokumen ini merupakan rancangan teknis terperinci (blueprint implementasi) bagi tim pengembang untuk membangun sistem Pintas Lab FST dengan melanjutkan codebase One Gate yang sudah ada (app.modules.assets, rooms, org_units, users, iam, storage, dan autofill NIM). Seluruh rancangan teknis di bawah ini telah diselaraskan dengan BRD dan FSD final.

1. Arsitektur Sistem, Strategi Codebase Existing, dan Deployment

Sistem Pintas Lab FST mengadopsi arsitektur modular monolith berbasis React (frontend) dan FastAPI Python (backend), didukung oleh PostgreSQL, SILO (object storage), SMTP Google, Web Push + SSE, serta sinkronisasi Google Calendar Lab. Strategi pengembangan bertumpu pada tiga keputusan arsitektur inti:

1. Basis Data Multi-Tenant dengan Eksposur Single-Faculty: Pada lapisan PostgreSQL, seluruh tabel tetap mempertahankan kolom tenant_id dan kebijakan Row-Level Security (RLS) agar kompatibel dengan codebase One Gate yang sudah ada. Namun, karena fokus implementasi saat ini ditujukan untuk satu fakultas (FST UINSA), middleware dan skema serialisasi API menyembunyikan tenant_id dari payload respons API publik maupun internal.
2. Pemanfaatan Ulang Modul Existing: Modul app.modules.assets, app.modules.rooms, app.modules.org_units, app.modules.users, app.modules.iam, dan app.modules.storage (beserta bucket privat pintas-storage-labfst dan autofill backend/app/modules/users/nim.py) langsung dipakai ulang tanpa duplikasi. Pengembangan difokuskan pada penambahan modul backend/app/modules/service_requests/ dan modul penerbitan surat/TTE.
3. Konfigurasi Hardcode-First dan Kesiapan Deployment: Pemetaan 12 jenis layanan, kode surat, urutan approver, dan parameter batas waktu pengajuan di-hardcode terlebih dahulu pada fase awal untuk mempercepat pengembangan, lalu dimigrasikan bertahap ke tabel dinamis. Pada sisi infrastruktur, reverse proxy wajib melayani HTTPS agar Service Worker untuk Web Push Notification dan koneksi SSE berjalan di peramban pengguna.

2. Desain Basis Data (PostgreSQL + RLS + GiST)

Seluruh tabel baru pada modul pengajuan layanan dan persuratan mewarisi mixin standar codebase (UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin) dengan kebijakan isolasi RLS (SET LOCAL app.tenant_id).

Peta Tabel Existing dan Penambahan Tabel Modul Baru

Tabel di bawah ini merangkum integrasi tabel existing yang dipakai ulang dengan tabel baru yang ditambahkan untuk memenuhi spesifikasi FSD.

Kelompok Tabel	Nama Tabel	Peran & Penyesuaian Teknis Utama
Existing (Dipakai Ulang)	org_units, rooms, room_blocks, users, member_profiles, asprak_profiles, study_programs	Menyimpan hierarki Fakultas/Prodi/Lab (materialized path), 60 ruang lab dengan proteksi GiST Exclusion Constraint (tstzrange), serta profil pengguna untuk autofill NIM (nim_code).
Existing (Dipakai Ulang + Penyesuaian)	asset_items, asset_units, asset_stocks, asset_stock_logs	Pelacakan 3 mode aset (individual, quantity, consumable), kondisi (good, light_damage/rusak, heavy_damage, hilang), serta penambahan kolom/kategori pool (penelitian, praktikum, bersama). Terintegrasi dengan AssetService (loan_out saat pickup dan loan_return saat pengembalian).
Baru (Modul Layanan)	service_types, service_requests, service_request_rooms	Katalog 12 layanan (P, PM, PMK, PD, PAL, K, L, LK, BL, P-EKS, PM-EKS, UJI, PAL-EKS), tiket utama (ticket_code, letter_no, form_data JSONB, scheduled_end_date, revision_count, google_calendar_event_id, practicum_completed, liability_status), serta dukungan banyak ruang per tiket.
Baru (Sub-Entitas Tiket)	service_request_items, service_request_assignees, service_request_members, service_request_timeline, service_request_attachments	service_request_items memisahkan item awal vs tambahan (is_additional boolean, pickup_status, return_status, unit_condition). assignees menyimpan daftar Asprak & pengajuan ke Kaprodi. attachments menyimpan kunci objek SILO (STORAGE_MAX_FILE_BYTES dinaikkan ke 100 MB untuk proposal/rencana kegiatan).
Baru (Penomoran & TTE)	letter_sequences, letters, approval_logs, approval_action_tokens	letter_sequences memakai SELECT ... FOR UPDATE untuk nomor atomik per kode surat dan reset per tahun ({SEQUENCE}/Lab-FST/{KODE}/{ROMAWI}/{TAHUN}). letters menyimpan token_req (UUID), file_path SILO, file_hash (CHAR 64 / SHA-256), dan issued_at. approval_action_tokens menyimpan hash token 32-byte sekali pakai dengan expires_at 3 hari.
Baru (Kerusakan & Notifikasi)	asset_damage_reports, asset_maintenance_logs, push_subscriptions, notification_outbox	Mencatat laporan kerusakan aslab (foto/video, deskripsi, penyebab, status perbaikan), langganan Web Push browser, dan outbox pengiriman Email SMTP Google yang idempoten.

3. Desain REST API, Kontrak URL Publik, dan Proteksi Endpoint

Seluruh endpoint publik dipasang pada app/api/v1/public_router.py menggunakan resolve_optional_tenant agar konteks fakultas tetap terisolasi tanpa memerlukan sesi login, sedangkan endpoint internal dipasang pada app/api/v1/router.py di bawah penjagaan autentikasi dan PolicyEngine.

Kontrak URL Publik (Tanpa Login)

Method & URL / Pola Route	Fungsi Teknis	Keamanan & Perilaku Khusus
GET /api/v1/public/identity/lookup?nim_or_nip=	Autofill blok identitas dari member_profiles, asprak_profiles, dan dekoder NIM 11 digit.	Rate limit Redis: 20 req/menit per IP.
GET /api/v1/public/labs & GET /api/v1/public/study-programs?scope=student	Mengambil daftar unit laboratorium dan dropdown program studi FST.	Hanya mengembalikan data non-sensitif aktif.
POST /api/v1/public/uploads	Unggah lampiran (multipart) ke SILO dan mengembalikan token objek sementara.	Validasi ekstensi dan ukuran (10 MB / 100 MB).
POST /api/v1/public/service-requests	Submit pengajuan publik, alokasi nomor surat atomik, buat tiket, dan kirim email bukti submit + undangan approve.	Rate limit 5 req/10 menit + honeypot website.
GET /public/track?kode={ticket_code}	Halaman & API pelacakan tiket, status item awal vs tambahan, revisi ke berapa, serta revisi form saat ditolak pada tiket yang sama.	Cache Redis 15 detik; respons API tidak mengekspos tenant_id.
GET /api/v1/public/service-requests/{ticket_code}/letter.pdf?token=	Mengalirkan file PDF surat terbaru dari SILO via presigned URL atau stream.	Isi PDF & footer revisi diperbarui tiap ada approval atau penambahan item.
GET/POST /public/approvals/decision?token=&action=	Menangani 2 tombol aksi email (Setujui tanpa catatan langsung eksekusi; Tolak/Setujui dengan catatan menampilkan detail pengajuan + form catatan).	Token hash sekali pakai, kedaluwarsa 3 hari.
GET /verify/{token_req}	Halaman verifikasi keaslian QR Code TTE (status VALID / DITERBITKAN RESMI, timeline approval, dan cek hash SHA-256).	Aktif permanen tanpa masa berlaku.
POST /api/v1/public/registrations/aslab & /mahasiswa	Dua formulir pendaftaran akun publik yang masuk antrean persetujuan staff_lab/admin.	Akun dibuat dengan status pending_approval.

Endpoint Internal (Protected) dan Penambahan Barang

Pada sisi admin/staf (/api/v1/service-requests), sistem menyediakan endpoint daftar dan detail tiket (yang juga dapat diakses aslab untuk unit laboratoriumnya), endpoint serah terima (/pickup yang memicu AssetService.loan_out), pengembalian (/return yang memicu AssetService.loan_return serta pembaruan AssetUnit.lifecycle dan condition), konfirmasi selesai praktikum tanpa alat (/practicum-complete), pembatalan jadwal (/cancel), endpoint penambahan barang pasca-submit (/additional) beserta endpoint konfirmasi ulang oleh staff_lab/aslab saat sistem sebelumnya menolak otomatis karena stok habis, serta endpoint pelaporan dan pembaruan status kerusakan alat.

4. Desain Mekanisme TTE, Rendering PDF, dan Penyimpanan SILO

Untuk memenuhi kebijakan mutlak tanpa tanda tangan basah dan tanpa tanda tangan di layar, proses penerbitan dokumen PDF dijalankan secara otomatis di backend FastAPI:

1. Pembuatan QR Code (qrcode + Pillow): Setiap blok penandatangan pada surat dan halaman lampiran (Pemohon/Ketua, Dosen Pembimbing, PLP/Aslab, Kalab, Kabag TU, Wadek) menghasilkan gambar QR Code PNG/Base64 berukuran cetak minimal 2,5 cm × 2,5 cm yang mengarah ke pintas.sinflab.my.id/verify/{token_req} dengan anchor unik per entitas (misalnya #sig-dosen, #sig-kalab), dilengkapi teks disclaimer resmi di bawahnya.
2. Rendering Template Jinja2 ke PDF: Saat pengajuan dibuat dan setiap kali terjadi persetujuan berjenjang maupun penambahan alat/bahan yang disetujui, backend me-render template HTML/CSS (Jinja2) ber-kop Kampus II menggunakan WeasyPrint (atau ReportLab + pypdf). Nilai Revisi pada Dokumen Kontrol diambil dari versi template, sedangkan nomor revisi pengajuan/penambahan alat dirender pada footer surat.
3. Hashing SHA-256 dan Penyimpanan SILO: Pada tahap persetujuan akhir, sistem menghitung sidik jari kriptografis melalui hashlib.sha256(pdf_bytes).hexdigest() (64 karakter), mengunggah PDF ke object storage privat SILO (pintas-storage-labfst), lalu menyimpan file_path, file_hash, dan issued_at ke PostgreSQL.

5. Desain Integrasi Eksternal, Notifikasi Real-Time, dan Google Calendar

* Notifikasi Email (SMTP Google) & Web Push/SSE: Setiap transisi status (submit, giliran approve, hasil approve/tolak, dan penambahan alat/bahan) menulis pesan ke notification_outbox untuk dikirim asinkron via SMTP Google dengan idempotency key, sekaligus mendorong pembaruan instan ke peramban staf dan pengguna yang berlangganan melalui SSE dan Web Push Notification (menggunakan VAPID keys di atas HTTPS).
* Sinkronisasi Google Calendar Lab: Saat tiket berstatus approved, service layer memanggil Google Calendar API (menggunakan akun layanan resmi Lab FST) untuk membuat acara pada kalender laboratorium yang memuat nama kegiatan, prodi, ruang lab, jam, NIM, email, dan nomor telepon, lalu menyimpan google_calendar_event_id di tabel service_requests. Jika jadwal diubah atau dibatalkan (cancel), acara pada Google Calendar ikut diperbarui atau dihapus secara otomatis.
* Kalender Publik Frontend: Antarmuka React (/public/calendar) menyajikan data jadwal publik dalam dua mode tampilan (List View dan Calendar View bergaya Google Calendar) tanpa memerlukan login.

6. Keamanan, Mesin Otorisasi (PolicyEngine), Urutan Implementasi, dan Peta Jalan Dinamis

Otorisasi pada endpoint internal ditegakkan melalui PolicyEngine berlapis: resolusi unit organisasi berbasis materialized path (org_units.path), pengecekan explicit deny, serta kondisi ABAC. Untuk menghindari injeksi own_only otomatis pada sufiks :read/:create, modul service_requests menggunakan kode permission berbasis aksi bisnis (request:list, request:submit, request:review, request:handover, request:revise, request:admin) yang disinkronkan pada berkas permissions_seed.py dan tenants/service.py.

Urutan Implementasi pada Codebase Existing

1. Migrasi Database & Model: Menambahkan tabel modul service_requests, kolom pool pada stok, tabel letter_sequences, letters, approval_logs, approval_action_tokens, asset_damage_reports, dan push_subscriptions beserta kebijakan RLS.
2. Seed Katalog & Permission: Mengisi 12 jenis layanan (service_types) serta menyinkronkan kode permission baru pada berkas seed peran.
3. Service Layer: Mengimplementasikan logika penomoran atomik, penguncian jadwal/stok saat approved, siklus status awal vs tambahan, integrasi AssetService, serta rendering PDF TTE ke SILO.
4. Router Admin & Publik: Memasang endpoint protected (/service-requests) dan endpoint publik (/public/service-requests, /public/track, /public/approvals/decision, /verify/{token_req}, pendaftaran akun publik) lengkap dengan rate limit Redis.
5. Frontend Publik & Admin: Membangun halaman formulir publik (autofill NIM), /public/track, /public/calendar (2 view), serta dashboard /services dan /services/:id (termasuk akses aslab untuk unit labnya).
6. Integrasi Eksternal: Menghubungkan SMTP Google (2 tombol aksi email), Web Push/SSE, dan sinkronisasi Google Calendar Lab.

Setelah fase hardcode-first berjalan stabil di produksi, sistem siap dimigrasikan secara bertahap menuju konfigurasi dinamis (approval_flows, approval_flow_steps, letter_type_versions) dan integrasi SSO Keycloak (OIDC Authorization Code + PKCE dan Back-Channel SLO).
