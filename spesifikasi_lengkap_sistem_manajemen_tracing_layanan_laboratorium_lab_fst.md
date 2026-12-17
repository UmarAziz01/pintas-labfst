# Dokumentasi Spesifikasi Sistem Manajemen & Tracing Layanan Laboratorium (Lab-FST)

Dokumen ini berisi rincian lengkap (*end-to-end* dari A–Z) mengenai arsitektur operasional, aturan bisnis (*business rules*), format penomoran surat, manajemen inventaris, alur persetujuan (*approval*), serta pelacakan (*tracing*) layanan pada **Sistem Manajemen Laboratorium Fakultas Sains dan Teknologi (Lab-FST)**.

---

## A. Gambaran Umum & Tujuan Sistem
Sistem ini dirancang untuk mendigitalisasi seluruh proses pengajuan layanan laboratorium bagi civitas akademika (internal) maupun mitra luar (eksternal) dengan prinsip **kemudahan akses tanpa login bagi pemohon dan verifikator**, namun tetap memiliki **jejak audit (*tracing*) dan kontrol inventaris yang ketat** bagi pengelola laboratorium (Asisten Lab / Admin).

### Tujuan Utama:
1. Menghilangkan hambatan pembuatan akun bagi Mahasiswa, Dosen, dan Mitra Eksternal saat mengajukan layanan.
2. Mempercepat proses persetujuan (*approval*) dosen pembimbing/pengampu/Kepala Lab melalui tautan langsung di email (*one-click email verification*).
3. Memisahkan pengelolaan stok alat dan bahan antara kebutuhan **Praktikum** dan **Penelitian**.
4. Memastikan akuntabilitas peminjaman melalui pelacakan status pengambilan, pengembalian, kondisi fisik alat, serta status bebas tanggungan.

---

## B. Aktor & Hak Akses Sistem

| Aktor | Metode Akses | Peran & Wewenang Utama |
| :--- | :--- | :--- |
| **1. Pemohon** *(Mahasiswa, Dosen, Mitra Eksternal)* | **Publik (Tanpa Login / Tanpa Akun)** | Mengisi formulir pengajuan layanan, mengunduh/menyimpan bukti *submit* beserta nomor tiket & nomor surat, melacak status pengajuan secara publik menggunakan nomor tiket, mengajukan pembatalan (*cancel*) jika ganti jadwal/ruang, serta melakukan konfirmasi selesai (khusus praktikum tanpa alat). |
| **2. Dosen / Kepala Lab** *(Pengampu / Pembimbing)* | **Tautan Unik via Email (Tanpa Login)** | Menerima email notifikasi berisi rincian pengajuan dan menekan tombol **Setujui (*Approve*)** atau **Tolak (*Reject*)** langsung dari email (tercatat tanggal dan jam aksi). |
| **3. Asisten Lab (Aslab) / Admin** | **Dashboard Terproteksi (Wajib Login)** | Melakukan *tracing* seluruh pengajuan masuk, memantau jadwal penggunaan ruang lab, mengelola stok alat & bahan (tambah item, ubah stok, akomodir bahan susulan), memverifikasi serah terima & pengembalian alat, menentukan status tanggungan, serta mengelola data Asprak. |

---

## C. Klasifikasi Layanan & Format Penomoran Surat

Sistem mengelompokkan layanan ke dalam **2 Kategori Utama** (Internal & Eksternal) dengan total **10 Jenis Layanan**.

### 1. Format Baku Penomoran Surat Otomatis
Setiap pengajuan yang disubmit akan diterbitkan nomor surat otomatis dengan pola:
$$\text{No.\_Surat}/\text{Lab-FST}/\{\text{KODE\_LAYANAN}\}/\{\text{TAHUN}\}$$

**Contoh:** `042/Lab-FST/PM/2026`

### 2. Tabel Kode Layanan & Aturan Spesifik

#### I. Layanan Internal (6 Layanan)
| No | Jenis Layanan | Kode Surat | Sub-Tipe / Keterangan Khusus | Wajib Approval Dosen? | Alokasi Stok Alat/Bahan |
| :---: | :--- | :---: | :--- | :---: | :---: |
| 1 | **Praktikum** | `P` | Wajib mencantumkan daftar **Asprak** bertugas. Boleh diajukan **tanpa alat** (wajib konfirmasi selesai setelah acara). | **Ya** *(Dosen Pengampu)* | Stok **Praktikum** |
| 2 | **Penelitian Mahasiswa** | `PM` | Untuk Tugas Akhir / Skripsi / Tesis / PKM. | **Ya** *(Dosen Pembimbing)* | Stok **Penelitian** |
| 3 | **Penelitian Dosen** | `PD` | Untuk riset mandiri atau hibah dosen. | **Ya** *(Dosen Terkait / Kalab)* | Stok **Penelitian** |
| 4 | **Peminjaman Ruang & Fasilitas Non-Praktikum** | `K` | Untuk kegiatan kemahasiswaan, pelatihan, rapat, dll. | **Tidak** *(Langsung Approved / Verifikasi Aslab)* | Stok **Penelitian** *(jika ada)* |
| 5 | **Peminjaman Alat ke Lapangan** | `PAL` | Peminjaman alat lapangan dapat dipilih **lebih dari satu unit**. | **Ya** *(Dosen Pembimbing)* | Stok **Penelitian** |
| 6 | **Izin Lembur** | `L` | Terdiri dari 2 sub-tipe:<br>• **Lembur Individu** (1 pemohon)<br>• **Lembur Kolektif** (1 ketua + daftar anggota tim) | **Ya** *(Dosen Pembimbing)* | Tidak menggunakan stok alat |

#### II. Layanan Eksternal (4 Layanan)
| No | Jenis Layanan | Kode Surat | Keterangan Khusus | Wajib Approval? | Alokasi Stok Alat/Bahan |
| :---: | :--- | :---: | :--- | :---: | :---: |
| 7 | **Praktikum Eksternal** | `P-EKS` *(atau `P`)* | Kunjungan/praktikum dari sekolah atau instansi luar. | **Ya** *(Kepala Lab)* | Stok **Praktikum** |
| 8 | **Penelitian Eksternal** | `PM-EKS` *(atau `PM`)* | Peneliti tamu dari instansi/universitas luar. | **Ya** *(Kepala Lab)* | Stok **Penelitian** |
| 9 | **Pengujian** | `UJI` *(atau `PD`)* | Jasa pengujian sampel laboratorium oleh mitra industri/umum. | **Ya** *(Kepala Lab)* | Stok **Penelitian** |
| 10 | **Peminjaman Alat Eksternal** | `PAL-EKS` *(atau `PAL`)* | Peminjaman alat lab oleh mitra luar. | **Ya** *(Kepala Lab)* | Stok **Penelitian** |

*(Catatan: Kode surat untuk layanan eksternal dapat disamakan dengan kode dasar atau ditambahkan akhiran `-EKS` sesuai kebijakan administrasi persuratan Lab-FST).*

---

## D. Struktur Formulir Pengajuan Publik (Dinamis)

Saat pemohon membuka halaman pengajuan, formulir akan menyesuaikan kolom (*field*) secara dinamis berdasarkan jenis layanan yang dipilih:

1. **Data Identitas Pemohon:**
   * **Kategori & Jenis Layanan:** Internal / Eksternal $\rightarrow$ Pilih salah satu dari 10 layanan.
   * **Sub-Tipe Lembur** *(muncul jika memilih Izin Lembur `L`)*: Radio button **Individu** atau **Kolektif** (jika Kolektif, muncul tabel dinamis untuk mengisi Nama & NIM seluruh anggota yang ikut lembur).
   * **Nama Lengkap Pemohon** *(atau Ketua Tim jika lembur kolektif)*.
   * **NIM / NIP / Nomor Identitas Mitra**.
   * **Angkatan** *(untuk mahasiswa)* atau **Nama Instansi** *(untuk eksternal)*.
2. **Data Akademik & Kegiatan:**
   * **Mata Kuliah (MK) / Nama Acara / Judul Penelitian**.
   * **Nomor Surat Pengantar** *(opsional/wajib sesuai jenis layanan, melengkapi nomor surat otomatis sistem)*.
   * **Dosen Pengampu / Pembimbing** *(memilih dari daftar dosen beserta alamat email resmi untuk pengiriman tautan verifikasi)*.
   * **Daftar Asisten Praktikum (Asprak)** *(khusus layanan Praktikum)*: Multi-select dari database Asprak yang telah diajukan ke Kaprodi.
3. **Waktu & Lokasi:**
   * **Hari & Tanggal Kegiatan**.
   * **Jam Mulai – Jam Selesai**.
   * **Ruang Laboratorium** *(atau pilihan "Lapangan / Outdoor" untuk kode `PAL`)*.
4. **Kebutuhan Alat & Bahan:**
   * Daftar item otomatis memfilter stok **Praktikum** (untuk layanan Praktikum) atau stok **Penelitian** (untuk layanan non-praktikum).
   * Pemohon dapat memilih **lebih dari satu jenis alat/bahan** beserta kuantitasnya.
   * Item dengan status **Rusak** tidak dapat dipilih (*disabled/locked*).
   * Khusus **Praktikum**, bagian ini boleh dikosongkan (**Praktikum Tanpa Alat**).

---

## E. Siklus Hidup Status & Alur Persetujuan (*Approval Workflow*)

Setiap pengajuan memiliki 3 lapisan pelacakan status yang saling terhubung: **Status Pengajuan**, **Status Alat & Pengembalian**, dan **Status Tanggungan**.

### 1. Status Pengajuan Layanan
1. **`Submitted` (Bukti Submit Diterbitkan):**
   * Terjadi sesaat setelah pemohon mengirim formulir.
   * Sistem menerbitkan **Nomor Tiket** (misal: `REQ-2026-081`) dan **Nomor Surat** (misal: `081/Lab-FST/P/2026`) sebagai bukti sah pengajuan.
2. **`Pending` (Menunggu Verifikasi Dosen):**
   * Sistem otomatis mengirimkan email berisi detail pengajuan ke Dosen Pengampu/Pembimbing/Kalab.
   * Selama dosen belum mengklik tautan di email, status tiket tertahan di `Pending`.
3. **`Approved` (Disetujui):**
   * Dosen mengklik tombol **Setujui** pada email.
   * Sistem mencatat **Tanggal & Jam Persetujuan** secara presisi (*timestamp*), mengunci jadwal ruang lab, dan membooking stok alat/bahan yang diminta.
4. **`Rejected` (Ditolak):**
   * Dosen mengklik tombol **Tolak** pada email (dapat disertai alasan penolakan).
   * Sistem mencatat **Tanggal & Jam Penolakan**, serta melepas reservasi jadwal dan stok.
5. **`Cancelled` (Dibatalkan):**
   * Terjadi apabila pemohon atau Aslab membatalkan tiket karena **perubahan jadwal atau perubahan ruang lab**.
   * Sistem melepas kunci jadwal ruang dan mengembalikan alokasi stok ke posisi tersedia.

---

## F. Manajemen Inventaris (Alat & Bahan)

1. **Pemisahan Alokasi Stok (*Stock Pool Separation*):**
   * **Stok Praktikum:** Hanya digunakan untuk kegiatan perkuliahan/praktikum terjadwal agar tidak terganggu oleh peminjaman riset jangka panjang.
   * **Stok Penelitian:** Digunakan untuk Penelitian Mahasiswa (`PM`), Penelitian Dosen (`PD`), Peminjaman Lapangan (`PAL`), dan layanan pengujian/eksternal.
2. **Operasional Stok oleh Aslab:**
   * **Tambah Item Baru:** Menambahkan master alat atau bahan habis pakai baru ke dalam alokasi Praktikum atau Penelitian.
   * **Ubah Jumlah Stok:** Penyesuaian stok masuk/keluar secara berkala.
   * **Penambahan Bahan Susulan:** Jika di tengah pelaksanaan praktikum atau penelitian pemohon membutuhkan tambahan bahan habis pakai, Aslab dapat mencatat penambahan tersebut langsung pada tiket yang sedang berjalan.
3. **Penguncian Otomatis Alat Rusak:**
   * Jika saat pengembalian atau pengecekan rutin ditemukan alat berstatus **Rusak**, sistem otomatis memindahkan unit tersebut dari *Stok Baik* ke *Stok Rusak (Terkunci)* sehingga tidak muncul sebagai stok tersedia pada formulir peminjaman berikutnya hingga diperbaiki oleh Aslab.

---

## G. Pelacakan Pengambilan, Pengembalian & Tanggungan

Untuk menjamin tertib administrasi dan keamanan aset lab, sistem menerapkan aturan pelacakan berikut:

### 1. Status Pengambilan Alat
* **`Belum Diambil`:** Tiket sudah `Approved`, alat sudah disiapkan Aslab, namun pemohon belum mengambilnya di lab.
* **`Sudah Diambil`:** Pemohon telah menerima fisik alat/bahan dari Aslab di lab.
* **`Tanpa Alat`:** Khusus pengajuan ruang/lembur atau praktikum yang tidak meminjam alat.

### 2. Status Pengembalian Alat
* **`Belum Diambil`:** Alat belum keluar dari lab.
* **`Belum Dikembalikan`:** Alat berstatus `Sudah Diambil` dan kegiatan sedang berlangsung.
* **`Dikembalikan Lengkap`:** Seluruh jumlah dan jenis alat yang dipinjam telah dikembalikan ke Aslab.
* **`Dikembalikan Belum Lengkap`:** Baru sebagian alat yang dikembalikan oleh pemohon.

### 3. Pengecekan Kondisi Fisik (Saat Kembali)
Aslab memeriksa setiap unit yang dikembalikan dan menetapkan kondisinya:
* **`Baik`:** Alat berfungsi normal, stok kembali ke *Stok Baik*.
* **`Rusak`:** Alat mengalami kerusakan, otomatis dikunci pada inventaris.
* **`Hilang`:** Alat tidak kembali/hilang saat pemakaian.

### 4. Penentuan Status Tanggungan (*Liability*)
Status tanggungan menjadi syarat utama bagi mahasiswa untuk mengurus **Surat Bebas Tanggungan Lab** (syarat yudisium/wisuda):
* **`Komplit` (Bebas Tanggungan):**
  * Seluruh alat berstatus `Dikembalikan Lengkap` **DAN** seluruh kondisi fisik alat adalah `Baik`; **ATAU**
  * Untuk **Praktikum Tanpa Alat**, pemohon telah menekan tombol **Konfirmasi Praktikum Selesai** setelah kegiatan berakhir.
* **`Tidak Komplit` (Memiliki Tanggungan):**
  * Status pengembalian masih `Belum Dikembalikan` atau `Dikembalikan Belum Lengkap`; **ATAU**
  * Terdapat alat yang dikembalikan dalam kondisi `Rusak` atau `Hilang` (status tetap `Tidak Komplit` hingga pemohon menyelesaikan proses perbaikan/penggantian dan diverifikasi oleh Aslab).

---

## H. Fitur Operasional Tambahan untuk Aslab

1. **Dashboard Tracing Terpusat (Menu Internal & Eksternal):**
   * Menggunakan pengelompokan **2 Menu Utama** (*Layanan Internal* dan *Layanan Eksternal*, ditambah tampilan *Semua Pengajuan*).
   * Dilengkapi **Quick Tabs Fase Kerja** (*Pending Approval*, *Approved/Siap*, *Sedang Berjalan*, *Bermasalah/Tanggungan*, *Selesai/Ditolak/Batal*) serta **Multi-Filter** berdasarkan Kode/Jenis Layanan (`P`, `PM`, `PD`, `K`, `PAL`, `L`), Status Alat, dan Tanggal Kegiatan.
2. **Jadwal Penggunaan Ruang Lab:**
   * Tampilan jadwal ruang laboratorium terpadu yang otomatis terisi dari seluruh tiket berstatus `Approved` untuk mencegah bentrok ruangan dan memudahkan penjadwalan piket Aslab.
3. **Database Asprak (Terintegrasi Pengajuan Kaprodi):**
   * Menyimpan daftar nama, NIM, angkatan, dan mata kuliah yang diampu oleh Asprak yang telah diajukan ke Kaprodi, sehingga data Asprak pada setiap sesi praktikum valid dan terdokumentasi untuk kebutuhan pelaporan honorarium/sertifikat.