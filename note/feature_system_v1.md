# Daftar Fitur & Kapabilitas Sistem — One Gate (Multi-Tenant Lab Management SaaS)

Dokumen ini memetakan seluruh fitur fungsional, teknis, dan manajerial yang didukung langsung oleh arsitektur database **One Gate (`Skema_DB_v1`)**, dibagi berdasarkan **Fase 1 (Core Operations)** dan **Fase 2 (Advanced LIMS, PC Control & AI Guard)**.

---

## 1. Manajemen Multi-Tenant SaaS & Langganan (Monetisasi)
*Didukung oleh tabel: `tenants`, `tenant_subscriptions`, `platform_admins`*

* **Isolasi Data Antar-Institusi (*Strict Multi-Tenancy*)**: Satu instalasi aplikasi dapat melayani banyak kampus, sekolah, atau instansi dengan isolasi data ketat di level database (*Composite Foreign Keys* + *PostgreSQL Row-Level Security*).
* **Custom Branding & Domain per Kampus**: Setiap institusi dapat memiliki subdomain (`uinsa.onegate.id`), *custom domain* (`lab.uinsa.ac.id`), logo, zona waktu (*timezone*), serta konfigurasi kebijakan masing-masing.
* **Manajemen Paket & Kuota Langganan (`FREE`, `PRO`, `ENTERPRISE`)**: Pembatasan kuota jumlah ruang laboratorium, pengguna aktif, aset inventaris, serta *feature flags* (seperti mengaktifkan/mematikan fitur AI Guard dan Sertifikat) secara dinamis melalui JSON limit tanpa mengubah kode aplikasi.
* **Dashboard Super Admin Platform**: Panel khusus pengelola SaaS (`platform_admins`) untuk memantau status tenant (*trial, active, past_due, suspended*).

---

## 2. Autentikasi Hybrid & Manajemen Identitas Global
*Didukung oleh tabel: `users`, `tenant_members`, `tenant_identity_providers`, `user_identities`, `sessions`, `login_history`, `password_reset_tokens`, `mfa`, `preferences`*

* **Single Sign-On (SSO) Multi-IdP per Tenant**: Setiap kampus dapat menghubungkan server **Keycloak**, **Google Workspace**, atau **Custom OIDC** masing-masing, lengkap dengan fitur *Auto-Provisioning* akun saat pengguna pertama kali login.
* **Autentikasi Internal + MFA (TOTP)**: Mendukung login email & kata sandi lokal untuk peserta eksternal atau kampus yang belum memiliki server SSO, dilengkapi Multi-Factor Authentication (Authenticator App + *Backup Codes*) dan *Self-Service Password Reset*.
* **Identitas Global Lintas Tenant**: Satu akun pengguna (`users`) dapat terdaftar sebagai anggota di lebih dari satu institusi (`tenant_members`)—misalnya dosen tamu atau peserta pelatihan eksternal—dengan status keanggotaan terpisah per kampus.
* **Single Logout (Back-Channel SLO) & Manajemen Sesi**: Pelacakan sesi aktif lintas perangkat beserta IP dan *User-Agent*. Mendukung pemutusan sesi aplikasi secara otomatis ketika pengguna melakukan *logout* dari Keycloak (`idp_session_id`).
* **Audit Riwayat Login & Personalisasi UI**: Pencatatan setiap percobaan login (berhasil/gagal/diblokir) serta penyimpanan preferensi bahasa, tema (*light/dark*), dan zona waktu per pengguna.

---

## 3. Struktur Organisasi Kampus & Manajemen Profil Akademik
*Didukung oleh tabel: `org_units`, `academic_periods`, `student_profiles`, `lecturer_profiles`, `staff_profiles`, `alumni_profiles`, `external_participant_profiles`, `organizations`, `user_organizations`*

* **Hierarki Organisasi Fleksibel (*Materialized Path Tree*)**: Pemodelan struktur kampus bertingkat (*Fakultas $\rightarrow$ Program Studi $\rightarrow$ Laboratorium / Departemen*) dalam satu pohon `org_units` yang mendukung struktur organisasi kecil maupun kompleks.
* **Manajemen Periode Akademik**: Pengaturan tahun ajaran/semester aktif (`2025/2026 Ganjil`) sebagai acuan kepengurusan laboratorium dan laporan berkala.
* **Profil Multi-Peran Akademik**: Data spesifik sesuai status pengguna:
  * **Mahasiswa**: NIM, prodi, kelas, semester, angkatan, status akademik (*aktif, cuti, lulus, DO*).
  * **Dosen**: NIDN, NIP, jabatan fungsional, gelar, bidang keahlian, *homebase*.
  * **Tendik / Laboran**: Nomor pegawai, jabatan, unit kerja.
  * **Alumni**: Tahun lulus, perusahaan, jabatan (untuk validasi riwayat bebas tanggungan lab).
  * **Peserta Eksternal**: NIK/Paspor, instansi asal (untuk peserta ujian sertifikasi atau pelatihan umum).
* **Direktori Organisasi Mahasiswa (UKM / Himpunan)**: Pencatatan kepengurusan organisasi mahasiswa agar pengajuan surat dan peminjaman ruang dapat dilakukan atas nama organisasi.

---

## 4. Sistem Otorisasi Granular (Scoped RBAC + ABAC Override)
*Didukung oleh tabel: `permissions`, `roles`, `role_permissions`, `user_roles`, `user_permission_overrides`, `role_assignment_rules`, `role_requests`*

* **Pewarisan Hak Akses Berbasis Wilayah (*Scoped RBAC*)**: Penugasan peran dapat dibatasi pada unit tertentu (`org_unit_id`) dengan opsi pewarisan otomatis ke unit di bawahnya (`include_descendants`). Contoh: Kepala Lab Prodi otomatis memiliki wewenang atas seluruh ruang lab di bawah prodi tersebut.
* **Matriks Peran & Izin yang Dapat Dikustomisasi Admin Kampus**: Setiap tenant mendapatkan salinan peran standar (`TENANT_ADMIN`, `KALAB`, `ASLAB`, `DOSEN`, `MAHASISWA`) dan bebas membuat peran kustom baru melalui UI matriks *Role $\times$ Permission*.
* **Penugasan Peran Berbatas Waktu (*Time-Bound Roles*)**: Mendukung tanggal mulai dan berakhir (`valid_from` – `valid_until`) sehingga hak akses Asisten Lab otomatis dicabut saat masa kepengurusan habis.
* **Aturan Atribut Tambahan (ABAC) & *Explicit Deny***: Pembatasan kondisi granular seperti `"own_only": true` atau `"max_duration_hours": 4`, di mana aturan `deny` selalu mengalahkan `allow`.
* **Pengecualian Izin Individual (*User Permission Override*)**: Memberikan atau mencabut izin spesifik kepada satu orang pengguna tanpa perlu membuat peran baru.
* **Auto-Assignment & Self-Service Role Request**: Pemberian peran otomatis berdasarkan aturan profil (misal: semua mahasiswa baru otomatis mendapat peran `MAHASISWA`) serta fitur pengajuan kenaikan peran mandiri (misal: pendaftaran Aslab dengan lampiran SK).

---

## 5. Generic Approval Engine (Persetujuan Berjenjang Dinamis)
*Didukung oleh tabel: `approval_flows`, `approval_flow_steps`, `approval_requests`, `approval_tasks`*

* **Desainer Alur Persetujuan Multi-Tahap**: Admin dapat menyusun alur persetujuan berjenjang (misal: *Tahap 1: Koordinator Aslab $\rightarrow$ Tahap 2: Kepala Lab*) yang dapat dipakai ulang oleh berbagai jenis surat, peminjaman ruang, maupun peminjaman alat.
* **Penentuan Approver Dinamis Berdasarkan Konteks**: Target penyetuju dapat diarahkan ke pemegang peran pada unit tempat objek berada (`subject_unit`), unit asal pemohon (`requester_unit`), unit tetap (`fixed_unit`), atau individu tertentu.
* **Persetujuan Bersyarat (*Conditional Steps*) & Kuorum**: Langkah persetujuan dapat aktif hanya jika kondisi tertentu terpenuhi (misal: peminjaman di atas 4 jam wajib disetujui Kalab) serta mendukung minimal jumlah persetujuan (`min_approvals`).
* **Immutability Snapshot & SLA Monitoring**: Menyimpan salinan alur (`flow_snapshot`) saat pengajuan dibuat agar perubahan aturan di tengah jalan tidak merusak transaksi berjalan, dilengkapi tenggat waktu (`sla_hours`) dan fitur pengembalian revisi (`returned`).
* **Inbox Persetujuan Terpadu & Jejak Tanda Tangan**: Satu kotak masuk bagi pejabat/aslab untuk menyetujui surat maupun peminjaman ruangan, lengkap dengan catatan keputusan dan `signature_hash`.

---

## 6. Sistem Persuratan Dinamis & Tata Naskah Institusi
*Didukung oleh tabel: `tenant_letterheads`, `document_number_formats`, `document_sequences`, `letter_types`, `letter_type_versions`, `letters`, `letter_attachments`, `media`*

* **Kop Surat Multi-Level**: Konfigurasi kop surat resmi tingkat institusi maupun khusus fakultas/laboratorium lengkap dengan logo kiri/kanan dan format HTML.
* **Generator Nomor Surat Dinamis per Institusi**: Setiap kampus bebas menyusun pola penomoran surat sendiri menggunakan variabel dinamis (contoh: `{{SEQ}}/{{DOC_CODE}}/{{UNIT_CODE}}/{{TENANT_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}`), dengan *reset policy* (tahunan, bulanan, periode akademik) dan *atomic counter* anti-duplikat.
* **Form Builder & Template Surat Berversi**: Pembuatan berbagai jenis surat (*Surat Izin Penelitian, Surat Bebas Lab, Surat Pengantar Praktikum*) menggunakan JSON Schema untuk form input dinamis, HTML placeholder untuk isi dokumen, serta riwayat versi template (`letter_type_versions`).
* **Penerbitan PDF Otomatis & Verifikasi Keaslian QR Code**: Pembuatan dokumen PDF final ke penyimpanan objek (MinIO/S3) dengan kode QR unik (`qr_token`) untuk validasi keaslian surat secara publik, serta fitur pencabutan surat (`revoked`) jika ditemukan pelanggaran.

---

## 7. Manajemen Ruang, Inventaris & Peminjaman Terpadu
*Didukung oleh tabel: `rooms`, `room_blocks`, `asset_categories`, `storage_locations`, `asset_items`, `asset_units`, `asset_stocks`, `asset_stock_logs`, `bookings`, `booking_resources`*

* **Katalog Inventaris 3 Mode Pelacakan**:
  1. *Individual*: Pelacakan per unit fisik bernomor seri/barcode (PC, proyektor, osiloskop) beserta status siklus hidup (*available, reserved, borrowed, in_repair, disposed*) dan kondisi fisik (*good, light_damage, heavy_damage*).
  2. *Quantity*: Pelacakan berbasis jumlah stok per lokasi penyimpanan (kabel HDMI, kursi, toolkit).
  3. *Consumable*: Barang habis pakai (kertas, tinta, komponen elektronik) dengan batas peringatan stok menipis (`min_stock_threshold`).
* **Peminjaman Multi-Sumber Daya dalam Satu Tiket (*Cart-Style Booking*)**: Pengguna dapat meminjam satu ruang laboratorium sekaligus beberapa unit alat spesifik dan barang berjumlah dalam satu permohonan (`bookings` + `booking_resources`), terhubung dengan surat pengantar jika diwajibkan.
* **Proteksi Anti-Bentrok Jadwal di Level Database**: Menggunakan *PostgreSQL GiST Exclusion Constraint* (`tstzrange`) yang menjamin secara matematis bahwa satu ruangan atau unit alat tidak pernah ter-booking pada jam yang tumpang tindih, termasuk sinkronisasi dengan jadwal penutupan ruang (`room_blocks`).
* **Check-In / Check-Out QR & Serah Terima Alat**: Validasi kehadiran peminjam di lokasi menggunakan QR tiket peminjaman, pencatatan waktu serah terima (`handed_over_at`), dan inspeksi kondisi alat saat dikembalikan (`condition_on_return`).

---

## 8. Notifikasi Multi-Channel & Audit Trail Keamanan
*Didukung oleh tabel: `notifications`, `notification_outbox`, `audit_logs`*

* **Notifikasi In-App Real-Time**: Pemberitahuan langsung di dalam aplikasi untuk setiap pembaruan status surat, jadwal peminjaman, dan tugas persetujuan baru.
* **Transactional Outbox (Email, WhatsApp, Telegram)**: Pengiriman pesan asinkron yang andal dengan *idempotency key* (mencegah pesan ganda) dan mekanisme *auto-retry* jika gateway eksternal mengalami gangguan.
* **Immutable Audit Trail**: Pencatatan perubahan data sensitif (`before_data` dan `after_data` dalam format JSONB) beserta aktor, alamat IP, dan `request_id` pada tabel *append-only* yang tidak dapat diubah maupun dihapus.

---

## 9. Fitur Fase 2: LIMS Lanjutan, Kendali PC & AI Guard Agent
*Didukung oleh tabel: `lab_assignments`, `asset_transfers`, `stock_opnames`, `stock_opname_lines`, `asset_damage_reports`, `asset_maintenance_logs`, `pc_assets`, `api_keys`, `pc_sessions`, `pc_connection_logs`, `security_alerts`, `ai_telemetry_logs`, `external_applications`, `application_roles`*

* **Manajemen Kepengurusan Aslab & Sertifikat**: Pencatatan struktur koordinator, asisten lab, dan teknisi per periode akademik beserta dokumen SK sebagai dasar penerbitan sertifikat digital otomatis.
* **Mutasi Aset, Stock Opname & Maintenance**:
  * Perpindahan aset antar ruang/gudang dengan alur persetujuan (`asset_transfers`).
  * Sesi audit fisik stok barang (`stock_opnames`) yang membandingkan stok sistem vs hitungan fisik.
  * Pelaporan insiden kerusakan barang (termasuk kerusakan yang ditemukan saat pengembalian peminjaman) lengkap dengan riwayat perbaikan dan rekap biaya maintenance.
* **Kendali Akses Workstation PC Real-Time**:
  * Pemetaan 1:1 antara inventaris aset dengan perangkat PC (`pc_assets`), monitoring status *online/offline/locked/in_use*, spesifikasi perangkat keras, serta *telemetry snapshot* (CPU/RAM/Disk).
  * Autentikasi daemon PC menggunakan *scoped API Keys* dan pembatasan satu sesi aktif per PC fisik yang terikat dengan jadwal peminjaman (`pc_sessions`).
* **AI Guard Agent & Deteksi Pelanggaran Keamanan**:
  * Analisis telemetri proses dan judul jendela aktif pada PC menggunakan model LLM (`ai_telemetry_logs`) dengan skor risiko (`0–100`) dan tindakan otomatis (*Warn User, Kill Process, Lock Workstation*).
  * Sistem alarm keamanan (`security_alerts`) jika terjadi upaya mematikan mode kiosk atau manipulasi layanan *watchdog* oleh pengguna.
* **Portal Launcher Aplikasi Eksternal**: Halaman gerbang (*One Gate Portal*) yang menampilkan daftar tautan aplikasi kampus lainnya (LMS, SIAKAD, Repository) yang difilter secara otomatis berdasarkan peran pengguna.
```