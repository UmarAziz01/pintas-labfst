# Business Requirement Document (BRD) — Pintas Lab FST UINSA

Dokumen ini menetapkan kebutuhan bisnis, ruang lingkup, aturan operasional, dan kebijakan tata kelola untuk pengembangan sistem **Pintas Lab FST** (*Portal Perizinan dan Administrasi — Layanan Laboratorium Fakultas Sains dan Teknologi UIN Sunan Ampel Surabaya*). Seluruh spesifikasi di dalam dokumen ini disusun dengan melanjutkan fondasi *codebase* yang sudah ada (arsitektur dasar One Gate) yang disesuaikan secara khusus untuk operasional satu fakultas, serta menjadi landasan resmi bagi penyusunan *Functional Specification Document* (FSD) dan *System Design Document* (SDD).

---

## 1\. Pendahuluan dan Konteks Strategis Bisnis

Operasional laboratorium di Fakultas Sains dan Teknologi (FST) UIN Sunan Ampel Surabaya mencakup skala layanan yang besar, meliputi tujuh program studi (Biologi, Matematika, Arsitektur, Ilmu Kelautan, Teknik Lingkungan, Sistem Informasi, dan Teknik Sipil) serta sekitar 60 ruang laboratorium yang berpusat di Gedung Terpadu Lantai 5, Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294\. Sebelumnya, pengajuan izin praktikum, penelitian, peminjaman alat, dan peminjaman ruang masih terfragmentasi melalui berbagai formulir terpisah dan pemrosesan dokumen manual, yang menyulitkan pelacakan status pengajuan, pengawasan stok alat, serta verifikasi keaslian surat.

Untuk menjawab kebutuhan tersebut tanpa membangun sistem dari nol, pengembangan Pintas Lab FST diputuskan untuk **melanjutkan** **codebase** **yang sudah ada** dengan strategi implementasi bertahap. Pendekatan ini mempertahankan struktur basis data *multi-tenant* (`tenant_id` beserta isolasi *Row-Level Security*) di lapisan internal, namun memfokuskan eksposur aplikasi untuk satu fakultas terlebih dahulu (*single-faculty exposure*) sehingga `tenant_id` tidak dimunculkan pada respons API. Selain itu, konfigurasi alur layanan dan persetujuan ditetapkan menggunakan pendekatan **hardcode terlebih dahulu** agar pengembangan dan pengujian berjalan cepat, lalu dimigrasikan secara bertahap menjadi konfigurasi dinamis.

### Tujuan Bisnis Proyek

Pengembangan sistem ini diarahkan untuk mencapai empat sasaran bisnis utama di lingkungan Laboratorium FST UINSA:

1. **Sentralisasi dan Digitalisasi Layanan:** Menyatukan 12 jenis layanan laboratorium internal dan eksternal ke dalam satu portal terpadu (*single portal*) yang mudah diakses oleh civitas akademika maupun mitra luar.
2. **Percepatan Siklus Persetujuan:** Memangkas waktu tunggu persetujuan (*approval lead time*) melalui mekanisme persetujuan berjenjang via email tanpa login menggunakan tautan token sekali pakai.
3. **Akurasi Inventaris dan Pencegahan Bentrok Jadwal:** Menjamin ketersediaan ruang serta pemisahan stok alat dan bahan antara kebutuhan penelitian, praktikum, dan pemakaian bersama, sekaligus melacak tanggungan barang hingga tingkat item tambahan.
4. **Keabsahan Dokumen Elektronik (TTE):** Menghilangkan tanda tangan manual maupun tanda tangan di layar, dan menggantinya secara menyeluruh dengan Tanda Tangan Elektronik (TTE) berbasis QR Code dan *hash* kriptografis `SHA-256` yang dapat diverifikasi publik secara permanen.

### Ruang Lingkup (*In-Scope* dan *Out-of-Scope*)

Batasan ruang lingkup proyek ditetapkan secara tegas agar pengembangan fase berjalan tetap terfokus pada kebutuhan inti fakultas.

| Kategori Ruang Lingkup                             | Cakupan Sistem                                                                                                                                                                                                                                                                                                                                                                                                                                     | Keterangan Operasional                                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dalam Ruang Lingkup (** **In-Scope** **)**       | Portal publik pengajuan 12 layanan laboratorium, pelacakan tiket publik, persetujuan berjenjang via email tanpa login, penerbitan PDF surat resmi ber-TTE QR Code, manajemen stok 3 *pool* (`penelitian`, `praktikum`, `bersama`), pelaporan kerusakan alat, kalender jadwal publik 2 *view* tersinkronisasi Google Calendar Lab, 2 form pendaftaran akun publik (`aslab` dan `mahasiswa`), serta notifikasi Email (SMTP Google) dan Web Push/SSE. | Seluruh modul melanjutkan tabel dan layanan inti yang sudah ada pada *codebase* serta menambahkan modul pengajuan layanan dan persuratan TTE. |
| **Di Luar Ruang Lingkup (** **Out-of-Scope** **)** | Integrasi sistem pembayaran bank atau *payment gateway* otomatis untuk layanan eksternal, manajemen paket berlangganan SaaS lintas kampus pada antarmuka publik, serta kontrol perangkat keras PC dan AI Guard Agent pada fase awal.                                                                                                                                                                                                               | Informasi tarif, skema tarif, dan pembayaran layanan eksternal diarahkan langsung ke **WhatsApp Admin Lab**.                                  |

Kejelasan ruang lingkup ini selanjutnya menuntut pemetaan yang tepat terhadap seluruh pemangku kepentingan yang berinteraksi di dalam ekosistem laboratorium.

---

## 2\. Pemangku Kepentingan dan Model Aktor Operasional

Pintas Lab FST membedakan aktor sistem menjadi dua kelompok besar: pengelola operasional yang memiliki akun login aktif, serta pemohon dan pejabat penyetuju (*approver*) yang dapat menyelesaikan proses bisnis tanpa harus masuk ke aplikasi. Kebijakan tanpa login bagi pemohon dan *approver* dipilih untuk menghilangkan hambatan adopsi di tingkat mahasiswa, dosen, dan pimpinan fakultas.

| Kelompok Aktor             | Peran Spesifik                                                                | Status Akses Login                           | Kepentingan dan Tanggung Jawab Bisnis                                                                                                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Pengelola Laboratorium** | Kepala Laboratorium (`kalab`)                                                 | Wajib Login (juga dapat *approve* via email) | Pemegang otoritas persetujuan akhir layanan laboratorium, pemantau seluruh jadwal ruang, penerima laporan kerusakan alat, dan pengambil keputusan kebijakan unit lab.                                                                                                                |
| **Pengelola Laboratorium** | Staff Lab (`staff_lab`)                                                       | Wajib Login                                  | Administrator operasional harian yang menyetujui pendaftaran akun publik, menginput dan memperbarui stok alat/bahan, melakukan serah terima dan pengembalian alat, memperbarui status perbaikan kerusakan, serta melakukan konfirmasi manual apabila penambahan alat ditolak sistem. |
| **Pengelola Laboratorium** | PLP Lab FST (`plp`)                                                           | Wajib Login                                  | Verifikator teknis kelayakan dan ketersediaan peralatan lapangan/lab, pelaksana serah terima alat, serta verifikator tabel bebas tanggungan laboratorium.                                                                                                                            |
| **Pelaksana Lapangan**     | Asisten Lab (`aslab`)                                                         | Wajib Login                                  | Mengelola jadwal ruangan unit labnya, melihat detail tiket dan surat yang ada di laboratoriumnya, memperbarui stok bahan/alat, melakukan pengecekan fisik berkala, melaporkan kerusakan (foto/video, deskripsi, penyebab, tanggal), serta memperbarui status perbaikan.              |
| **Pelaksana Lapangan**     | Asisten Praktikum (`asprak`)                                                  | Wajib Login                                  | Mendampingi jalannya praktikum dari tahap persiapan hingga pelaporan serta mengunggah modul praktikum.                                                                                                                                                                               |
| **Pemohon Layanan**        | Mahasiswa, Dosen, Pihak Eksternal                                             | Tanpa Login saat mengajukan                  | Mengisi formulir layanan publik (memanfaatkan fitur *autofill* NIM bagi mahasiswa), melacak progres tiket, merevisi pengajuan yang ditolak pada tiket yang sama, mengajukan penambahan alat/bahan, serta mengonfirmasi selesainya praktikum tanpa alat.                              |
| **Pejabat Penyetuju**      | Dosen Pembimbing/PJ, Wakil Dekan (Wadek), Kepala Bagian Tata Usaha (Kabag TU) | Tanpa Login (via Token Email)                | Meninjau draf surat dan detail pengajuan dari email undangan persetujuan serta memberikan keputusan setuju atau tolak melalui tautan token sekali pakai yang berlaku selama 3 hari.                                                                                                  |

Meskipun pemohon mahasiswa dan calon asisten lab tidak diwajibkan login saat mengajukan layanan, sistem tetap menyediakan dua formulir pendaftaran akun publik (untuk **Aslab** dan **Mahasiswa**) yang berstatus menunggu persetujuan admin atau `staff_lab`. Pendaftaran mahasiswa ini penting agar basis data identitas mahasiswa selalu mutakhir untuk mendukung fitur *autofill* biodata otomatis hanya dengan mengetikkan NIM pada formulir layanan publik. Selain melalui form publik, admin juga dapat menginputkan data `asprak`, `aslab`, `dosen`, dan `mahasiswa` secara langsung ke sistem.

---

## 3\. Transformasi Alur Bisnis (*As-Is* vs *To-Be*) dan Katalog 12 Layanan

Digitalisasi melalui Pintas Lab FST mengubah secara fundamental cara kerja administrasi laboratorium dari pola manual yang terpisah-pisah menjadi alur terintegrasi yang dapat diaudit.

| Dimensi Proses                       | Alur Lama (*As-Is*)                                                                                                                 | Alur Baru (*To-Be* di Pintas Lab FST)                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pengajuan Layanan**                | Pemohon mengisi berbagai Google Form terpisah dan menyalin ulang dokumen Word secara manual.                                        | Pemohon mengisi satu portal terpadu dengan *autofill* NIM dan validasi jadwal otomatis tanpa login.                                                             |
| **Penomoran Surat**                  | Pencatatan nomor surat dilakukan manual sehingga berisiko ganda dan format instansi tidak seragam (`LABFST`, `Lab.FST`, `Lab-FST`). | Penomoran atomik otomatis per jenis surat dengan format baku `Lab-FST` dan *reset* setiap awal tahun.                                                           |
| **Persetujuan (** **Approval** **)** | Pemohon mencetak draf atau mengirim file berulang kali untuk meminta tanda tangan basah atau tanda tangan gambar.                   | Sistem mengirim email berjenjang berisi draf PDF dan 2 tombol aksi (*Setujui tanpa catatan* / *Tolak atau Setujui dengan catatan*) via token 3 hari.            |
| **Pengesahan Dokumen**               | Menggunakan tanda tangan manual atau tempelan gambar tanpa verifikasi keaslian kriptografis.                                        | Seluruh surat dan lampiran wajib memakai TTE QR Code permanen dengan *hash* `SHA-256` yang dapat diverifikasi di `/verify/{token_req}`.                         |
| **Revisi &amp; Tambah Alat**             | Jika ditolak atau ada alat tambahan, pemohon harus membuat surat baru atau mencoret kertas lampiran secara manual.                  | Revisi dilakukan pada tiket dan tautan yang sama; penambahan alat pasca-submit menggunakan nomor surat yang sama dan tercatat sebagai revisi pada footer surat. |
| **Pelacakan Stok &amp; Kerusakan**       | Pengecekan ketersediaan alat dan laporan kerusakan dicatat terpisah tanpa keterkaitan ke tanggungan peminjam.                       | Stok dipisah menjadi 3 *pool*, terkunci otomatis saat tiket `approved`, melacak barang awal vs tambahan, dan mencatat kondisi `baik`/`rusak`/`hilang`.          |

### Katalog 12 Layanan dan 14 Dokumen Surat

Seluruh layanan laboratorium FST dikelompokkan menjadi delapan layanan internal dan empat layanan eksternal yang menghasilkan empat belas jenis dokumen/surat resmi. Penetapan kode layanan final di bawah ini menjadi standar baku untuk penomoran surat di seluruh sistem.

| Kategori  | Nama Layanan                               | Kode Layanan Baku | Dokumen / Surat yang Dihasilkan                                                                                                       |
| --------- | ------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Internal  | Praktikum                                  | `P`               | Surat Izin Penggunaan Laboratorium untuk Praktikum (`F-01/LABFST`)                                                                    |
| Internal  | Penelitian Mahasiswa (Individu)            | `PM`              | Surat Izin Penggunaan Laboratorium untuk Penelitian Mahasiswa (`F-02-2/LABFST`)                                                       |
| Internal  | Penelitian Mahasiswa (Kolektif)            | `PMK`             | Surat Izin Penggunaan Lab untuk Penelitian Kelompok Mahasiswa (`F-02-2/LABFST`) dan Logbook Penelitian Mahasiswa *(tanpa kode surat)* |
| Internal  | Penelitian Dosen                           | `PD`              | Surat Izin Penggunaan Laboratorium untuk Penelitian Dosen                                                                             |
| Internal  | Peminjaman Alat ke Lapangan                | `PAL`             | Surat Peminjaman Alat Laboratorium ke Lapangan (`F-05/LABFST`)                                                                        |
| Internal  | Peminjaman Ruang &amp; Fasilitas Non Praktikum | `K`               | Surat Izin Penggunaan Fasilitas Laboratorium                                                                                          |
| Internal  | Izin Lembur Individu                       | `L`               | Surat Izin Penggunaan Laboratorium di Luar Jam Kerja (`F-03/LABFST`)                                                                  |
| Internal  | Izin Lembur Kolektif                       | `LK`              | Surat Izin Penggunaan Lab Secara Kolektif di Luar Jam Kerja (`F-03/LABFST`)                                                           |
| Internal  | Surat Keterangan Bebas Tanggungan Lab      | `BL`              | Surat Keterangan Bebas Tanggungan Lab dan Surat Pernyataan Pengembalian Alat (`F-04/LABFST`)                                          |
| Eksternal | Penelitian Eksternal                       | `P-EKS`           | Surat Penelitian Eksternal                                                                                                            |
| Eksternal | Praktikum Eksternal                        | `PM-EKS`          | Surat Praktikum Eksternal                                                                                                             |
| Eksternal | Pengujian                                  | `UJI`             | Surat Pengujian / Penerimaan Sampel (`F-06/LABFST`)                                                                                   |
| Eksternal | Peminjaman Alat Eksternal                  | `PAL-EKS`         | Surat Peminjaman Alat Eksternal                                                                                                       |

---

## 4\. Kebutuhan Bisnis Tata Naskah, TTE, dan Komunikasi

Sistem harus menjamin bahwa setiap dokumen yang diterbitkan memenuhi standar tata naskah resmi Fakultas Sains dan Teknologi UINSA sekaligus memiliki keabsahan hukum dan integritas digital.

1. **Penomoran Surat Otomatis:** Setiap pengajuan yang diterbitkan memperoleh nomor surat dengan format `No. {SEQUENCE}/Lab-FST/{KODE_LAYANAN}/{URUT_BULAN_ANGKA_ROMAWI}/{TAHUN}`. Kode instansi dibakukan menjadi `Lab-FST`, urutan `{SEQUENCE}` di-*reset* setiap tahun, dan masing-masing jenis surat memiliki *sequence* tersendiri.
2. **Standar Kop Surat Kampus II dan Dokumen Kontrol:** Seluruh dokumen wajib memakai kop surat Kampus II (*Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294 Telp. 082140762545*) dengan logo UINSA di kiri, logo Lab FST di kanan, watermark logo Lab FST, serta header 3 kotak. Nilai `Revisi` pada kotak Dokumen Kontrol di header hanya merujuk pada versi *template* SOP, sedangkan riwayat revisi pengajuan pemohon atau penambahan alat ditampilkan pada **footer surat** dan halaman web verifikasi.
3. **Kebijakan Mutlak Tanda Tangan Elektronik (TTE):** Tidak ada tanda tangan basah maupun tanda tangan di layar pada sistem. Setiap entitas penandatangan pada surat dan lampiran menggunakan QR Code TTE yang mengarah ke tautan verifikasi permanen (tanpa masa berlaku) dengan *disclaimer* resmi serta sidik jari PDF `SHA-256`.
4. **Kebijakan Notifikasi dan Kalender Publik:** Sistem wajib mengirimkan notifikasi melalui **Email (SMTP Google)** dan **Web Push Notification + SSE** untuk empat peristiwa utama (bukti submit, undangan *approve*, hasil *approve*/tolak, dan perubahan status penambahan alat). Jadwal penggunaan ruangan bersifat publik dan ditampilkan dalam dua tampilan (*List View* dan *Calendar View*) yang tersinkronisasi otomatis ke **Google Calendar Lab**. Untuk layanan eksternal, sistem mengarahkan informasi tarif dan pembayaran ke **WhatsApp Admin Lab**.

---

## 5\. Aturan Bisnis, Kebijakan Inventaris, dan Batasan Operasional

Untuk menjaga ketertiban operasional di 60 ruang laboratorium, Pintas Lab FST menerapkan aturan bisnis mengikat pada alur persetujuan, penjadwalan, dan pengelolaan stok:

* **Matriks Persetujuan Berjenjang:** Urutan umum persetujuan berjalan dari Dosen Pembimbing/PJ menuju Kepala Laboratorium (`kalab`) dan apabila dipersyaratkan dilanjutkan ke Wadek atau Kabag TU. Khusus layanan **Penelitian Dosen (** **PD** **)**, persetujuan hanya memerlukan otorisasi **Kalab**. Untuk layanan **Izin Lembur Kolektif (** **LK** **)**, persetujuan fakultas mendukung pengiriman ke dua alamat email penerima sekaligus (cukup satu yang menyetujui untuk menyelesaikan tahap). Untuk **Bebas Tanggungan Lab (** **BL** **)**, penerbitan mensyaratkan seluruh riwayat peminjaman sebelumnya berstatus tanggungan `komplit`.
* **Mekanisme Penolakan, Revisi, dan Pembatalan:** Apabila pengajuan ditolak, pemohon memperbaiki isian formulir pada **tiket dan tautan yang sama** (bukan membuat tiket baru). Setiap pengajuan ulang dihitung sebagai revisi pengajuan yang terekam pada footer surat dan halaman pelacakan. Selain itu, sistem menyediakan status `cancel` apabila terjadi pergantian jadwal atau ruangan.
* **Aturan Batas Waktu dan Unggah Berkas:** Pengajuan Praktikum (`P`), Penelitian Mahasiswa (`PM`/`PMK`), dan Peminjaman Ruang (`K`) dilakukan pada rentang **H-7 hingga H-3** (dengan durasi penelitian mahasiswa maksimal 1 bulan). Peminjaman Alat Lapangan (`PAL`) minimal **H-3** pada jam kerja Senin–Jumat pukul 09.00–15.00, sedangkan Izin Lembur (`L`/`LK`) minimal **H-24 jam** di luar jam operasional normal (Senin–Jumat 08.00–16.00). Batas ukuran unggah lampiran adalah maksimal 10 MB untuk modul praktikum dan KTM/KTP, serta maksimal 100 MB untuk proposal penelitian dan rencana kegiatan harian.
* **Aturan Khusus Praktikum:** Pengajuan praktikum (`P`) diperbolehkan tanpa meminjam alat, namun pemohon wajib menyampaikan konfirmasi saat praktikum selesai. Formulir praktikum juga wajib mencatat daftar Asprak yang bertugas sekaligus data pengajuan Asprak yang diminta ke Kaprodi.
* **Kebijakan 3** **Pool Stock** **dan Penguncian:** Stok alat dan bahan dibagi menjadi tiga *pool*: `penelitian`, `praktikum`, dan `bersama` (terintegrasi). Ruang dan stok dikunci secara resmi saat tiket berstatus `approved`. Alat dengan kondisi `rusak` dilarang keras untuk dipinjamkan, sedangkan peminjaman alat ke lapangan diperbolehkan lebih dari satu item.
* **Penambahan Barang Pasca-Submit dan Status Ganda:** Pemohon dapat menambah alat/bahan setelah tiket disetujui menggunakan nomor surat yang sama. Sistem memisahkan pencatatan status **alat/bahan awal** dan **alat/bahan tambahan**. Jika stok tambahan habis saat diajukan, sistem menolak secara otomatis tetapi tiket tetap terbuka dan mengirim notifikasi ke `staff_lab` serta `aslab`, sehingga staf dapat melakukan konfirmasi ulang apabila stok fisik ternyata masih tersedia.
* **Keterbukaan Data Publik:** Sesuai kebijakan operasional FST, nama kegiatan, program studi, ruang lab, jam, NIM, email, dan nomor telepon pemohon ditetapkan sebagai data publik yang ditampilkan pada kalender jadwal laboratorium.

---

## 6\. Indikator Keberhasilan (KPI), Risiko, dan Kesenjangan Dokumen

Keberhasilan implementasi Pintas Lab FST diukur melalui efisiensi proses perizinan dan keandalan pencatatan aset dibandingkan proses manual sebelumnya.

| Aspek Pengukuran            | Indikator Keberhasilan (KPI)                                                                 | Target Operasional                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Efisiensi Persetujuan**   | Waktu tunggu persetujuan (*approval lead time*) dari submit hingga diterbitkan PDF final.    | Penurunan signifikan dibanding proses tanda tangan manual berkat akses *one-click* email tanpa login. |
| **Validitas Tata Naskah**   | Persentase surat terbit yang memiliki nomor unik tahunan, QR Code TTE, dan *hash* `SHA-256`. | 100% surat dan lampiran terverifikasi digital tanpa tanda tangan manual.                              |
| **Akurasi Jadwal &amp; Stok**   | Kejadian bentrok penggunaan ruang lab atau peminjaman alat berstatus `rusak`.                | 0% bentrok jadwal ruang berkat penguncian saat `approved` dan pembatasan kondisi alat.                |
| **Keterlacakan Tanggungan** | Kelengkapan pencatatan status pengembalian barang awal maupun barang tambahan.               | 100% status tanggungan (`komplit` / `tidak komplit`) tercatat sebelum surat bebas lab diterbitkan.    |

Sebagai tindak lanjut langsung sebelum pengembangan seluruh layanan dinyatakan tuntas, terdapat dua kesenjangan dokumen yang perlu diselesaikan bersama tim laboratorium:

1. **Penyusunan 4 Contoh Format Surat Eksternal:** Surat Penelitian Eksternal (`P-EKS`), Surat Praktikum Eksternal (`PM-EKS`), Surat Pengujian (`UJI`), dan Surat Peminjaman Alat Eksternal (`PAL-EKS`) belum memiliki dokumen contoh resmi di repositori sumber sehingga perlu disusun tata letaknya mengikuti standar kop Kampus II dan TTE.
2. **Penyeragaman Template Internal Lama:** Seluruh *template* DOCX/PDF lama yang masih memuat alamat Kampus I (*Jl. A. Yani 117*), metadata Dokumen Kontrol yang tidak sinkron antar halaman, tag *placeholder* yang belum terisi, serta kolom tanda tangan manual harus dikonversi penuh ke *template* digital ber-TTE.