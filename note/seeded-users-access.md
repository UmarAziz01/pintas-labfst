# Daftar Akun Seeder, Tingkatan Akses, dan Batasan Hak Akses

Dokumen ini merangkum seluruh akun hasil seeder (`backend/app/seeds/initial_seed.py` & `backend/.env`), tingkatan hierarkinya pada arsitektur **One Gate / Pintas**, serta daftar aksi yang **diperbolehkan** dan **tidak diperbolehkan** berdasarkan template permission di `backend/app/seeds/tenant_defaults_seed.py` dan `note/matrix-oauth.md`.

---

## 1. Daftar Kredensial Akun Seeder

> **Catatan Login**: Pada halaman login (`POST /api/v1/auth/login`), pengguna dapat masuk menggunakan **Email** tanpa perlu memasukkan kode tenant di awal.

| No | Nama | Email | Username | Password | Tingkatan Hierarki | Tenant & Unit Terdaftar |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Platform Super Admin | `superadmin@onegate.id` | `superadmin` | `ChangeMe123!` | **Platform** (`platform_admins`) | Lintas semua tenant |
| 2 | Admin SINF Lab | `sinflab@gmail.com` | `sinflab` | `Sinflab123!` | **Org / Tenant Admin** | `sinflab` (`SINF`) — seluruh tenant |
| 3 | Admin Lab FST | `labsifst@gmail.com` | `labsifst` | `Sinflab123!` | **Org / Tenant Admin** | `labsifst` (`FST-SI`) — seluruh tenant |
| 4 | Kepala Lab Sistem Informasi | `kalab.si@gmail.com` | `kalab_si` | `Sinflab123!` | **Department (`KALAB`)** | `sinflab` (`LAB-SI`) & `labsifst` (`LAB-FST`) |
| 5 | Koordinator Asisten Lab | `aslab.si@gmail.com` | `aslab_si` | `Sinflab123!` | **Department (`ASLAB`)** | `sinflab` (`LAB-SI`) |
| 6 | Dosen Pengampu Lab | `dosen.si@gmail.com` | `dosen_si` | `Sinflab123!` | **Member (`DOSEN`)** | `sinflab` (`SI` — Prodi Sistem Informasi) |
| 7 | Mahasiswa Praktikan | `mahasiswa.si@gmail.com` | `mahasiswa_si` | `Sinflab123!` | **Member (`MAHASISWA`)** | `sinflab` (`SI` — Prodi Sistem Informasi) |
| 8 | Peserta Eksternal | `eksternal@gmail.com` | `eksternal_user` | `Sinflab123!` | **Guest Terdaftar (`EXTERNAL_GUEST`)** | `sinflab` (`member_type = external`) |

> **Tambahan — Guest Tanpa Tenant (Registrasi Mandiri Baru):**  
> User yang baru mendaftar lewat `/register` belum terhubung ke tenant manapun sampai memasukkan kode tenant (misal `SINF` / `sinflab` atau `FST-SI` / `labsifst`) melalui dropdown sidebar **Gabung Tenant dengan Kode**.

---

## 2. Rincian Hak Akses per Tingkatan (Boleh vs Tidak Boleh)

### A. Platform Super Admin (`superadmin@onegate.id`)
- **Scope**: Level Platform (`is_platform_admin = true`), mem-bypass RLS PostgreSQL untuk endpoint platform.
- **Yang Boleh Dilakukan**:
  - Melihat seluruh daftar **Tenant**, **OrgUnit / Lab / Departemen**, dan **Pengguna Global** lintas sistem (`GET /api/v1/platform/overview`).
  - Membuat tenant baru beserta role default-nya (`POST /api/v1/platform/tenants`).
  - Mengatur / memperbarui konfigurasi **SSO (OIDC / Keycloak)** untuk tenant manapun (`GET/PUT /api/v1/platform/tenants/{tenant_id}/sso`).
  - Melihat **Audit Logs** level platform (`audit:read`).
  - Mengelola paket/langganan & tenant (`platform:tenants_manage`, `tenant:manage`, `subscription:read`).
- **Yang Tidak Boleh Dilakukan (Sesuai Matrix OAuth)**:
  - Bukan pelaku operasional harian di dalam lab tenant (tidak mengelola `org_unit`, `approval_task`, `letter`, `booking`, `asset`, atau `practicum` secara langsung sebagai member lab).

---

### B. Tenant / Org Admin (`sinflab@gmail.com` & `labsifst@gmail.com`)
- **Role**: `TENANT_ADMIN` (`org_unit_id = NULL`, `include_descendants = true`).
- **Scope**: Penuh di seluruh unit/departemen **dalam tenant miliknya sendiri** (`sinflab` saja atau `labsifst` saja).
- **Yang Boleh Dilakukan**:
  - Mengelola profil tenant & konfigurasi **SSO OIDC** untuk tenant-nya sendiri (`tenant:manage`, `GET/PUT /api/v1/tenant/sso`).
  - Membuat & mengelola struktur organisasi Fakultas/Prodi/Lab (`org_unit:manage`, `POST /api/v1/tenant/departments`) serta periode akademik (`academic_period:manage`).
  - Mengelola seluruh anggota (`member:read`, `member:manage`), matriks role & override (`role:read`, `role:manage`), serta menyetujui pengajuan role (`role_request:approve`).
  - Mengelola alur persetujuan & mengeksekusi tugas approval (`approval_flow:manage`, `approval_task:act`).
  - Mengelola penuh Persuratan (kop surat, format nomor, template, ajukan, baca, terbit, cabut, verifikasi penelitian).
  - Mengelola penuh Ruang, Jadwal Publik, Praktikum, Inventaris/Aset, Peminjaman (buat, serah terima, revisi, batalkan paksa), Audit Log tenant (`audit:read`), Portal Launcher (`portal:manage`), dan PC Control (`pc_control:manage`, `pc_session:use`).
- **Yang Tidak Boleh Dilakukan**:
  - Mengakses, melihat, atau mengubah data milik **tenant lain** (diblokir oleh isolasi tenant & PostgreSQL RLS).
  - Membuat tenant baru atau melihat overview global seluruh platform (`platform:tenants_manage` ditolak).

---

### C. Sub-Org / Pimpinan Unit (`DEKAN_KAPRODI`) *(Template tersedia di DB)*
- **Scope**: Terikat pada unit `faculty` atau `study_program` dengan `include_descendants = true` (mewarisi akses ke semua prodi/lab di bawahnya).
- **Yang Boleh Dilakukan**:
  - Mengelola unit turunan (`org_unit:manage`), anggota di unitnya (`member:read`, `member:manage`), menyetujui SK Aslab (`role_request:approve`).
  - Mengatur alur persetujuan unit, kop surat unit, template surat unit, dan menyetujui/menerbitkan/mencabut surat di unitnya.
  - Mengelola ruang, praktikum, aset, peminjaman (termasuk pembatalan jadwal bentrok), opname, dan kontrol PC pada unit serta unit turunannya.
- **Yang Tidak Boleh Dilakukan**:
  - Mengubah profil/SSO tenant (`tenant:manage`), melihat kuota langganan (`subscription:read`), mengelola periode akademik global (`academic_period:manage`), mengelola matriks role tenant (`role:read`, `role:manage`), format nomor surat global (`number_format:manage`), audit log tenant (`audit:read`), maupun portal launcher (`portal:manage`).
  - Mengakses unit/lab di luar cabang *materialized path* miliknya.

---

### D. Kepala Laboratorium (`kalab.si@gmail.com`)
- **Role**: `KALAB` di unit `LAB-SI` (`sinflab`) dan `LAB-FST` (`labsifst`).
- **Scope**: Terbatas pada unit laboratorium tempat ia ditugaskan (`UNIT`).
- **Yang Boleh Dilakukan**:
  - Melihat anggota di unit lab-nya (`member:read`) dan menyetujui pengajuan Aslab (`role_request:approve`).
  - Melakukan persetujuan tugas (`approval_task:act`), membuat/membaca/menerbitkan/mencabut surat (`letter:create`, `letter:read`, `letter:issue`, `letter:revoke`), dan verifikasi riset (`research_output:verify`).
  - Mengelola ruang lab (`room:manage`), praktikum (`practicum:manage`), aset & mutasi stok (`asset:manage`, `asset:stock_adjust`, `asset:opname_maintenance`).
  - Mengelola peminjaman: buat, baca, serah terima, revisi alat, serta **batalkan paksa jadwal bentrok** (`booking:cancel_any`).
  - Mengontrol PC lab (`pc_control:manage`, `pc_session:use`) dan berpindah antara tenant `sinflab` dan `labsifst` lewat dropdown sidebar.
- **Yang Tidak Boleh Dilakukan**:
  - Mengubah pengaturan tenant/SSO (`tenant:manage`), struktur pohon org global (`org_unit:manage`), mengundang/menghapus/suspend member (`member:manage`), mengelola role/permission (`role:manage`), mendesain alur approval (`approval_flow:manage`), mengatur kop/format nomor/template surat, maupun melihat audit log (`audit:read`).
  - Mengakses lab lain di luar `LAB-SI` (`sinflab`) dan `LAB-FST` (`labsifst`).

---

### E. Koordinator Asisten Lab (`aslab.si@gmail.com`)
- **Role**: `ASLAB` di unit `LAB-SI` (`sinflab`, `include_descendants = false`).
- **Scope**: Operasional harian pada unit `LAB-SI` saja.
- **Yang Boleh Dilakukan**:
  - Melihat & membantu manajemen anggota/praktikan di unitnya (`member:read`, `member:manage`).
  - Memproses tugas approval operasional (`approval_task:act`), membuat & membaca surat (`letter:create`, `letter:read`), verifikasi riset (`research_output:verify`).
  - Mengelola ruang, praktikum, aset, mutasi stok, serah terima/pengembalian alat, revisi alat, opname, dan kontrol PC lab (`pc_control:manage`, `pc_session:use`).
- **Yang Tidak Boleh Dilakukan**:
  - Menyetujui pengajuan role SK Aslab (`role_request:approve`).
  - Menerbitkan atau mencabut surat resmi (`letter:issue`, `letter:revoke`).
  - Membatalkan paksa booking milik pihak lain (`booking:cancel_any`).
  - Mengubah pengaturan tenant, SSO, struktur org, role, template/kop surat, maupun audit log.

---

### F. Dosen (`dosen.si@gmail.com`)
- **Role**: `DOSEN` di unit `SI` (`sinflab`).
- **Scope**: `OWN` (ABAC `{"own_only": true}`).
- **Yang Boleh Dilakukan**:
  - Melihat data profil/anggota miliknya sendiri (`member:read` dengan `own_only: true`).
  - Menyetujui/menolak tugas persetujuan yang ditujukan kepadanya sebagai Dosen PJ (`approval_task:act` dengan `own_only: true`).
  - Mengajukan & melihat surat miliknya sendiri (`letter:create`, `letter:read` dengan `own_only: true`).
  - Melihat kalender ruang publik (`room:read_public`).
  - Mengajukan & melihat peminjaman ruang/alat miliknya sendiri (`booking:create`, `booking:read` dengan `own_only: true`) dan login sesi PC lab sesuai jadwal (`pc_session:use`).
- **Yang Tidak Boleh Dilakukan**:
  - Melihat/mengedit pengajuan surat atau peminjaman milik pengguna lain.
  - Mengelola ruang, inventaris/stok aset, serah terima barang, menerbitkan surat, menyetujui SK Aslab, atau mengakses pengaturan admin/tenant/SSO.

---

### G. Mahasiswa (`mahasiswa.si@gmail.com`)
- **Role**: `MAHASISWA` di unit `SI` (`sinflab`).
- **Scope**: `OWN` (ABAC `{"own_only": true}`).
- **Yang Boleh Dilakukan**:
  - Melihat profilnya sendiri (`member:read` dengan `own_only: true`).
  - Mengajukan pendaftaran Aslab secara mandiri (`role_request:create` dengan `own_only: true`).
  - Mengajukan & membaca surat miliknya sendiri (`letter:create`, `letter:read` dengan `own_only: true`).
  - Melihat kalender jadwal lab publik (`room:read_public`).
  - Mengajukan & melihat peminjaman ruang/alat miliknya sendiri (`booking:create`, `booking:read` dengan `own_only: true`) serta memakai PC lab sesuai jadwal (`pc_session:use`).
- **Yang Tidak Boleh Dilakukan**:
  - Menyetujui atau menolak tugas approval apapun (`approval_task:act` tidak dimiliki).
  - Melihat data surat/peminjaman milik mahasiswa atau dosen lain.
  - Mengelola aset, ruang, praktikum, serah terima alat, member, role, maupun pengaturan tenant/SSO.

---

### H. Peserta Eksternal / Guest Terdaftar (`eksternal@gmail.com`)
- **Role**: `EXTERNAL_GUEST` di `sinflab` (`member_type = external`).
- **Scope**: `COND` & `OWN` (`external_allowed: true`, `own_only: true`, `scheduled_only: true`).
- **Yang Boleh Dilakukan**:
  - Melihat kalender ruang publik (`room:read_public`).
  - Mengajukan surat tertentu yang dibuka untuk eksternal (misal sampel F-06 / pelatihan) dan membaca surat miliknya (`letter:create` dengan `external_allowed: true`, `letter:read` dengan `own_only: true`).
  - Mengajukan peminjaman ruang/alat yang mengizinkan `external` dan membaca tiket miliknya (`booking:create` dengan `external_allowed: true`, `booking:read` dengan `own_only: true`).
  - Menggunakan sesi PC lab sesuai jadwal yang diizinkan (`pc_session:use` dengan `scheduled_only: true`).
- **Yang Tidak Boleh Dilakukan**:
  - Mengakses direktori anggota internal (`member:read` tidak dimiliki), mendaftar sebagai Aslab (`role_request:create`), atau melakukan approval (`approval_task:act` di dashboard).
  - Meminjam ruang/alat yang khusus diperuntukkan bagi `internal` saja.
  - Mengelola aset, ruang, surat, maupun pengaturan tenant.
