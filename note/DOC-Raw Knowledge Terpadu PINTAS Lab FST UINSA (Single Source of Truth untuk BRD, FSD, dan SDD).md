Raw Knowledge Terpadu PINTAS Lab FST UINSA (Single Source of Truth untuk BRD, FSD, dan SDD)

Dokumen ini merupakan konsolidasi menyeluruh dari seluruh sumber desain, contoh surat resmi, catatan operasional inventaris, dan keputusan arsitektur final untuk sistem Pintas Lab FST (Portal Perizinan dan Administrasi — Layanan Laboratorium Fakultas Sains dan Teknologi UIN Sunan Ampel Surabaya). Seluruh konflik spesifikasi antar-dokumen terdahulu telah diselesaikan dan diselaraskan sehingga dokumen ini berfungsi sebagai acuan tunggal (Single Source of Truth) dalam penyusunan Business Requirement Document (BRD), Functional Specification Document (FSD), dan System Design Document (SDD).

1. Orientasi Bisnis, Keputusan Arsitektur, dan Tumpukan Teknologi (Acuan BRD & SDD)

Pengembangan Pintas Lab FST berangkat dari kebutuhan untuk menyatukan seluruh layanan administrasi, peminjaman ruang, dan logistik laboratorium Fakultas Sains dan Teknologi (FST) yang sebelumnya tersebar di berbagai formulir terpisah dan proses manual. Pada level organisasi, sistem melayani delapan program studi di lingkungan FST UINSA (termasuk Biologi, Matematika, Arsitektur, Ilmu Kelautan, Teknik Lingkungan, Sistem Informasi, dan Teknik Sipil) serta mitra eksternal, dengan operasional berpusat di Gedung Terpadu Lantai 5, Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294.

Untuk menyeimbangkan kesiapan jangka panjang dengan kecepatan implementasi saat ini, arsitektur sistem ditetapkan menggunakan pendekatan Database Multi-Tenant SaaS dengan Eksposur Single-Faculty. Pada lapisan basis data PostgreSQL, kolom tenant_id beserta isolasi Row-Level Security (RLS) tetap dipertahankan mengikuti rancangan inti One Gate. Namun, karena fokus implementasi tahap awal ditujukan khusus untuk satu fakultas (FST UINSA), tenant_id tidak dimunculkan pada payload respons API publik maupun internal. Selain itu, konfigurasi alur layanan, aturan approval, dan parameter surat ditetapkan menggunakan pendekatan hardcode terlebih dahulu agar pengembangan dan pengujian berjalan cepat, lalu dibuka secara bertahap menjadi konfigurasi dinamis setelah seluruh alur utama berjalan stabil.

Komponen teknologi yang digunakan dalam implementasi Pintas Lab FST dirangkum pada tabel berikut sebagai acuan utama penyusunan bab arsitektur SDD.

Lapisan Sistem	Teknologi / Layanan Baku	Peran dan Keterangan Implementasi
Frontend	React	Antarmuka portal publik, formulir pengajuan, halaman pelacakan, kalender publik, serta dashboard internal admin dan staf lab.
Backend API	FastAPI (Python)	Layanan REST API, validasi bisnis, mesin penomoran surat, rendering PDF (Jinja2 + WeasyPrint/ReportLab), pembuatan QR Code (qrcode + Pillow), serta penghitungan hash SHA-256.
Basis Data	PostgreSQL	Penyimpanan relasional seluruh entitas, pencatatan approval logs, sequence penomoran atomik (SELECT ... FOR UPDATE), serta perlindungan jadwal anti-bentrok (GiST Exclusion Constraint tstzrange).
Penyimpanan Objek	SILO	Object storage privat untuk menyimpan arsip PDF surat terbit dan lampiran pengajuan (proposal, modul praktikum, KTM/KTP, surat izin Dekan III, rencana kegiatan) yang diakses melalui presigned URL.
Notifikasi Email	SMTP Google	Pengiriman email bukti pengajuan, tautan persetujuan tanpa login, hasil keputusan, dan perubahan status penambahan alat/bahan.
Notifikasi Real-Time	Web Push Notification & SSE	Server-Sent Events (SSE) dan Web Push browser untuk pembaruan status tiket, permohonan baru, dan peringatan stok secara langsung.
Sinkronisasi Jadwal	Google Calendar Lab	Kalender lokal server secara otomatis disimpan dan disinkronkan dengan Google Calendar resmi laboratorium.
Autentikasi	Local Auth (rencana SSO Keycloak)	Tahap awal menggunakan autentikasi lokal untuk staf internal, dengan rencana integrasi ke SSO Keycloak (OIDC Authorization Code + PKCE dan Back-Channel SLO).

Keputusan arsitektur ini secara langsung menentukan bagaimana katalog layanan, tata naskah surat, dan model hak akses pengguna dibangun pada bagian selanjutnya.

2. Katalog Layanan, Klasifikasi Dokumen, dan Tata Naskah Baku (Acuan BRD & FSD)

Pintas Lab FST mengelola 12 jenis layanan yang terbagi menjadi 8 layanan internal civitas akademika dan 4 layanan eksternal mitra luar, yang menghasilkan 14 jenis surat atau dokumen. Seluruh nama istilah pejabat pengelola lab dibakukan menggunakan Kepala Laboratorium yang selanjutnya disingkat Kalab.

Format nomor surat resmi dibakukan menggunakan struktur tahunan dengan bulan Romawi sebagai berikut:

No. {SEQUENCE}/Lab-FST/{KODE_LAYANAN}/{URUT_BULAN_ANGKA_ROMAWI}/{TAHUN}

Contoh penomoran hasil implementasi yang telah tervalidasi pada dokumen PDF adalah 016/Lab-FST/PM/XII/2026. Format instansi ditetapkan baku sebagai Lab-FST untuk menyeragamkan variasi penulisan lama (LABFST maupun Lab.FST). Nilai {SEQUENCE} di-reset setiap tahun (dimulai kembali dari angka 1 setiap 1 Januari), dan setiap jenis surat memiliki sequence masing-masing secara terpisah.

Daftar lengkap 12 layanan, kode layanan final yang telah ditetapkan, serta pemetaan dokumen dan status contoh suratnya disajikan pada tabel di bawah ini.

Kategori	Nama Layanan	Kode Layanan Baku	Dokumen / Surat yang Dihasilkan	Status Dokumen Contoh
Internal	Praktikum	P	Surat Izin Penggunaan Lab untuk Praktikum (F-01/LABFST)	Tersedia (025.LABFST.P.IX.2026, Izin Praktikum.docx)
Internal	Penelitian Mahasiswa (Individu)	PM	Surat Izin Penggunaan Lab untuk Penelitian Mahasiswa (F-02-2/LABFST)	Tersedia (011.LABFST.PM.XI.2026, Izin Penelitian Individu.docx)
Internal	Penelitian Mahasiswa (Kolektif)	PMK	Surat Izin Penggunaan Lab untuk Penelitian Kelompok Mahasiswa (F-02-2/LABFST) & Logbook Penelitian Mahasiswa	Tersedia (003.LABFST.PMK.X.2026, Izin Penelitian Kolektif.docx, Logbook Penelitian.docx)
Internal	Penelitian Dosen	PD	Surat Izin Penggunaan Lab untuk Penelitian Dosen	Tersedia (Penelitian Dosen.docx)
Internal	Peminjaman Alat ke Lapangan	PAL	Surat Peminjaman Alat Laboratorium ke Lapangan (F-05/LABFST)	Tersedia (Peminjaman Alat Lapangan.docx & PDF)
Internal	Peminjaman Ruang & Fasilitas Non Praktikum	K	Surat Izin Penggunaan Fasilitas Laboratorium	Tersedia (051.LABFST.K.IX.2026)
Internal	Izin Lembur Individu	L	Surat Izin Penggunaan Lab di Luar Jam Kerja (F-03/LABFST)	Tersedia (PDF A_isyah Wulandari)
Internal	Izin Lembur Kolektif	LK	Surat Izin Penggunaan Lab Secara Kolektif di Luar Jam Kerja (F-03/LABFST)	Tersedia (PDF Lembur Kolektif)
Internal	Surat Keterangan Bebas Tanggungan Lab	BL	Surat Keterangan Bebas Tanggungan Lab & Surat Pernyataan Pengembalian Alat (F-04/LABFST)	Tersedia (PDF ACHMAD DIAZ RAIHANSYAH)
Eksternal	Penelitian Eksternal	P-EKS	Surat Penelitian Eksternal	Belum ada dokumen contoh
Eksternal	Praktikum Eksternal	PM-EKS	Surat Praktikum Eksternal	Belum ada dokumen contoh
Eksternal	Pengujian	UJI	Surat Pengujian / Penerimaan Sampel (F-06/LABFST)	Belum ada dokumen contoh
Eksternal	Peminjaman Alat Eksternal	PAL-EKS	Surat Peminjaman Alat Eksternal	Belum ada dokumen contoh

Selain aturan penomoran, terdapat beberapa ketetapan tata naskah dan validasi formulir yang mengikat FSD dan SDD:

* Standar Kop Surat dan Header 3 Kotak: Seluruh surat wajib menggunakan kop surat resmi Kampus II (Logo kiri UINSA, Logo kanan Lab FST / Inoverselab FST UINSA, diapit teks: KEMENTERIAN AGAMA / UNIVERSITAS ISLAM NEGERI SUNAN AMPEL SURABAYA / FAKULTAS SAINS DAN TEKNOLOGI / LABORATORIUM / Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294 Telp. 082140762545), watermark logo Lab FST pada latar halaman, serta header 3 kotak (Kotak 1: FORMULIR / LAMPIRAN & Judul Formulir; Kotak 2: No. Dok., Berlaku sejak, Revisi, Halaman; Kotak 3: kosong).
* Pemisahan Revisi Template vs Revisi Pengajuan: Blok Dokumen Kontrol (No. Dok., Berlaku sejak, Revisi) pada header hanya merepresentasikan versi template dokumen resmi (SOP/formulir mutu), bukan riwayat perbaikan pengajuan pemohon. Apabila pengajuan layanan mengalami revisi atau penambahan alat/bahan pasca-submit, penandaan status revisi ke berapa ditampilkan pada footer surat dan halaman web verifikasi QR, bukan mengubah angka revisi di header Dokumen Kontrol.
* Batasan Waktu Pengajuan dan Unggah Berkas: Berdasarkan normalisasi formulir layanan, pengajuan Praktikum (P), Penelitian Mahasiswa (PM/PMK), dan Ruang Non Praktikum (K) berlaku pada rentang H-7 hingga H-3 (durasi penelitian mahasiswa maksimal 1 bulan); Peminjaman Alat Lapangan (PAL) minimal H-3 pada jam kerja Senin–Jumat 09.00–15.00; serta Izin Lembur (L/LK) minimal H-24 jam untuk penggunaan di luar jam kerja normal (Senin–Jumat 08.00–16.00). Batas unggah lampiran adalah maksimal 10 MB untuk modul praktikum dan KTM/KTP, serta maksimal 100 MB untuk proposal penelitian dan rencana kegiatan harian (sehingga batas global STORAGE_MAX_FILE_BYTES sebesar 50 MB perlu dinaikkan atau diatur per kategori).
* Layanan Terintegrasi Alat Lapangan: Pada pengajuan Praktikum atau Penelitian, formulir menyediakan opsi apakah pemohon perlu membawa alat ke lapangan; apabila dipilih "Ya", sistem mengisi dan menerbitkan dua surat secara terintegrasi (surat kegiatan utama dan surat peminjaman alat lapangan).

Kejelasan tata naskah ini menjadi dasar dalam menentukan siapa saja aktor yang berinteraksi dengan sistem serta batasan hak aksesnya.

3. Aktor, Model Otorisasi, dan Pendaftaran Akun Publik (Acuan BRD, FSD, & SDD)

Model akses Pintas Lab FST membedakan secara tegas antara pengguna internal yang memiliki akun login dan pengguna yang berinteraksi tanpa login. Pemohon (Mahasiswa, Dosen, dan Pihak Eksternal) serta Approver (Dosen Pembimbing/PJ, Wakil Dekan/Wadek, Kepala Bagian Tata Usaha/Kabag TU, maupun Kalab saat menyetujui dari email) dapat mengakses proses pengajuan dan persetujuan tanpa harus login ke aplikasi.

Sementara itu, akun login difokuskan untuk pengelola operasional laboratorium dengan pembagian peran dan hak akses sebagai berikut:

Peran Pengguna	Status Akun Login	Cakupan Akses & Tanggung Jawab Utama
Kalab (kalab)	Wajib Login (juga bisa approve via email)	Persetujuan akhir seluruh layanan lab, memantau seluruh jadwal, melihat seluruh laporan kerusakan alat, dan mengelola kebijakan unit lab.
Staff Lab (staff_lab)	Wajib Login	Mengelola data master pengguna/aslab/mahasiswa, menginput dan memperbarui stok bahan/alat, melakukan serah terima dan pengembalian alat, melihat serta memperbarui status tindak lanjut kerusakan, dan mengonfirmasi ulang pengajuan tambahan yang ditolak otomatis.
PLP Lab FST (plp)	Wajib Login	Verifikasi teknis ketersediaan dan kelayakan alat/bahan, serah terima alat di lapangan/lab, serta verifikasi bebas tanggungan laboratorium.
Asisten Lab (aslab)	Wajib Login	Melihat jadwal ruangan labnya serta melihat detail tiket dan surat yang ada di laboratoriumnya, menginput/memperbarui stok bahan dan alat, cek lapangan berkala, melaporkan kerusakan (disertai foto/video, deskripsi, kemungkinan penyebab, tanggal), memperbarui status perbaikan, dan mengonfirmasi ulang penambahan alat/bahan.
Asisten Praktikum (asprak)	Wajib Login	Membantu jalannya praktikum dari persiapan hingga pelaporan, serta menginput modul praktikum.
Pemohon (Mahasiswa, Dosen, Eksternal)	Tanpa Login saat mengajukan layanan	Mengisi form publik (tanpa tanda tangan di layar; seluruh pengesahan dan blok pemohon menggunakan TTE QR Code), melacak tiket, merevisi pengajuan ditolak, dan mengajukan penambahan alat/bahan.
Approver Struktural (Dosen PJ, Wadek, Kabag TU)	Tanpa Login (via Token Email)	Meninjau detail pengajuan dan menyetujui atau menolak permohonan menggunakan tautan token sekali pakai di email.

Meskipun mahasiswa tidak wajib login untuk mengajukan layanan, sistem tetap menyediakan 2 formulir pendaftaran akun publik guna menjaga akurasi basis data identitas dan mempercepat pengisian formulir:

1. Form Pendaftaran Publik Akun Aslab: Calon asisten lab mendaftar melalui halaman publik, namun akun berstatus non-aktif hingga disetujui oleh admin/staff_lab.
2. Form Pendaftaran Publik Akun Mahasiswa: Mahasiswa mendaftar melalui halaman publik (menunggu persetujuan admin/staff_lab). Pendaftaran ini diperlukan agar saat mahasiswa mengisi formulir pengajuan layanan publik, fitur autofill biodata berdasarkan NIM (11 digit kode NIM UINSA yang memetakan kode fakultas 09, jalur masuk, kode prodi 01–07, tahun masuk, dan nomor urut) dapat langsung mengisi Nama, Email, No. Telp, Angkatan, dan Program Studi secara otomatis.
3. Pendaftaran Langsung oleh Admin: Admin/staff_lab juga memiliki antarmuka untuk menginputkan dan mendaftarkan data asprak, aslab, dosen, dan mahasiswa secara langsung ke dalam sistem.

Setelah aktor dan hak akses terpetakan, alur persetujuan berjenjang per jenis layanan diatur melalui matriks approval yang baku.

4. Matriks Approval dan Mekanisme Persetujuan Email Tanpa Login (Acuan BRD & FSD)

Urutan persetujuan umum berjalan secara berjenjang mulai dari Dosen Pembimbing / Penanggung Jawab (PJ) → Kalab → Wakil Dekan (Wadek) / Kepala Bagian Tata Usaha (Kabag TU), dengan penyesuaian sesuai kebutuhan masing-masing dokumen surat. Khusus untuk Penelitian Dosen (PD), tidak memerlukan persetujuan dosen pembimbing maupun Wadek, melainkan cukup disetujui oleh Kalab saja.

Matriks approval lengkap untuk seluruh layanan yang berlaku pada sistem Pintas Lab FST dirangkum pada tabel berikut.

Layanan / Dokumen	Kode	Pemohon	Approver Tahap 1	Approver Tahap 2	Approver Tahap 3	Keterangan Khusus
Praktikum	P	Mahasiswa	Dosen Pembimbing / PJ	Kalab	—	Mencatat daftar Asprak dan data pengajuan Asprak ke Kaprodi; boleh tanpa alat; lampiran TTE PLP/Aslab & Peminjam.
Penelitian Mahasiswa Individu	PM	Mahasiswa	Dosen Pembimbing / PJ	Kalab	—	Wajib izin lembur terpisah jika di luar jam kerja (Senin–Jumat 08.00–16.00).
Penelitian Mahasiswa Kolektif	PMK	Ketua / PJ Kelompok	Dosen Pembimbing / PJ	Kalab	—	Halaman 2 berisi daftar anggota kelompok; Halaman 3 berisi alat & bahan.
Logbook Penelitian Mahasiswa	—	Mahasiswa Peneliti	Dosen Pembimbing I	Kalab / Laboran	—	Verifikasi kronologis catatan penelitian tanpa menghapus riwayat lama.
Penelitian Dosen	PD	Dosen Peneliti	Kalab	—	—	Hanya memerlukan persetujuan Kalab.
Peminjaman Alat ke Lapangan	PAL	Pemohon (Internal/Eksternal)	Dosen Pembimbing (Internal)	PLP / Laboran	Kalab	Dapat meminjam lebih dari 1 item alat; alat rusak tidak dapat dipinjamkan.
Peminjaman Ruang & Fasilitas Non Praktikum	K	Mahasiswa / Pengaju	Dosen Pembimbing / PJ (jika ada)	Kalab	Wadek III (khusus varian Organisasi)	Varian: Pribadi, Kelas, Organisasi (wajib lampiran/izin Dekan III).
Izin Lembur Individu	L	Mahasiswa	Dosen Pembimbing	Kalab (Mengetahui)	Kabag TU / Wadek (Menyetujui)	Di luar jam operasional normal; pengajuan minimal H-24 jam.
Izin Lembur Kolektif	LK	Dosen Penanggung Jawab	Kalab (Mengetahui)	Kabag TU / Wadek (Menyetujui)	—	Halaman 2 berisi tabel Nama & NIM mahasiswa lembur; mendukung 2 email penerima fakultas (jika 1 sudah approve, selesai).
Surat Keterangan Bebas Tanggungan Lab	BL	Mahasiswa	Aslab (Surat Pernyataan Alat)	PLP / Laboran (Tabel Verifikasi)	Kalab (Pengesahan)	Memeriksa seluruh riwayat peminjaman sebelumnya harus berstatus tanggungan komplit sebelum surat terbit.
4 Layanan Eksternal	P-EKS, PM-EKS, UJI, PAL-EKS	Pihak Eksternal	Kalab	Wadek (bila diperlukan)	—	Informasi tarif, skema tarif, dan pembayaran diarahkan ke WhatsApp Admin Lab.

Mekanisme Email Persetujuan dan Alur Revisi pada Tiket yang Sama

1. Token Autentikasi Sekali Pakai (3 Hari): Setiap approver pada gilirannya menerima email undangan persetujuan yang memuat lampiran PDF draf surat serta tautan token autentikasi sekali pakai yang berlaku selama 3 hari.
2. Hanya Dua Tombol Aksi di Email: Di dalam badan email approver hanya ditampilkan 2 tombol aksi agar proses persetujuan cepat dan jelas:
  * Tombol 1 — Setujui tanpa catatan: Mengarahkan ke endpoint aksi langsung yang mengeksekusi persetujuan tanpa perlu memindahkan approver ke halaman form web.
  * Tombol 2 — Tolak / Setujui dengan catatan: Membuka halaman web keputusan yang menampilkan detail pengajuan secara lengkap di bagian atas dan formulir isian catatan di bawahnya agar approver dapat menyetujui dengan catatan atau menolak disertai alasan penolakan.
3. Alur Penolakan dan Revisi: Apabila pengajuan ditolak atau diminta revisi, pemohon menerima notifikasi email berisi alasan penolakan. Pemohon kemudian melakukan perbaikan dengan memperbarui isian form pada tiket dan link yang sama (tidak membuat tiket baru), lalu mengirim ulang untuk proses persetujuan ulang. Sistem menghitung proses ini sebagai revisi pengajuan dan menampilkannya pada footer surat serta halaman web verifikasi QR.

Mekanisme persetujuan ini terhubung langsung dengan siklus hidup tiket, penguncian stok, dan pengelolaan inventaris di laboratorium.

5. Siklus Hidup Tiket, Penambahan Alat/Bahan, dan Manajemen Inventaris (Acuan FSD & SDD)

Pengelolaan ruang dan barang di Pintas Lab FST dirancang untuk mencegah bentrok jadwal sekaligus melacak pertanggungjawaban aset hingga tingkat item awal dan item tambahan.

Penguncian Ruang, Pool Stock, dan Siklus Status Barang

* Penguncian Ruang dan Stok: Jadwal ruangan serta alokasi stok alat dan bahan dikunci secara resmi setelah tiket atau surat berstatus approved. Sebelum disetujui, tiket berada pada status pending (menunggu verifikasi). Apabila terjadi pergantian jadwal atau ruang sebelum atau sesudah berjalan, status dapat berubah menjadi cancel.
* Tiga Pilihan Pool Stock: Seluruh stok alat dan bahan wajib diklasifikasikan ke dalam salah satu dari 3 pilihan pool stock berikut:
  1. penelitian — dialokasikan khusus untuk layanan penelitian.
  2. praktikum — dialokasikan khusus untuk kegiatan praktikum.
  3. bersama — integrated pool di mana stok alat/bahan dapat dipakai bersama untuk kebutuhan praktikum maupun penelitian.
* Pemisahan Status Alat/Bahan Awal vs Tambahan: Apabila pemohon mengajukan penambahan alat atau bahan setelah tiket disetujui, sistem melacak dua status secara terpisah dalam satu tiket yang sama: (1) status alat dan bahan awal, dan (2) status alat dan bahan tambahan.
* Siklus Pengambilan, Pengembalian, Kondisi, dan Tanggungan:
  * Status pengambilan: belum diambil atau sudah diambil.
  * Status pengembalian: belum diambil, belum dikembalikan, pengembalian lengkap, atau pengembalian belum lengkap.
  * Kondisi fisik alat saat serah terima/kembali: baik, rusak, atau hilang (aturan mutlak: alat dengan kondisi rusak tidak dapat dipinjamkan).
  * Status tanggungan: none (layanan tanpa alat/praktikum tanpa alat), komplit (seluruh alat/bahan telah dikembalikan lengkap), atau tidak komplit (sudah mengembalikan tetapi belum lengkap). Khusus layanan praktikum tanpa alat, pemohon wajib menekan/menyampaikan konfirmasi bahwa praktikum telah selesai.

Alur Penambahan Alat/Bahan Pasca-Submit dan Penanganan Stok Habis

Setelah pengajuan utama disetujui, email persetujuan layanan yang diterima pemohon memuat tautan unduh surat, lampiran PDF, tautan pelacakan /public/track, serta tautan formulir penambahan alat/bahan (additional). Penambahan ini tetap menggunakan nomor surat yang sama dengan pengajuan awal.

1. Pemohon mengisi formulir penambahan alat/bahan melalui tautan additional.
2. Jika stok pada pool terkait mencukupi, sistem menyetujui penambahan secara otomatis, memperbarui isi surat (menambahkan daftar item tambahan serta menaikkan keterangan revisi ke berapa pada footer surat dan /public/track), dan mengirim email notifikasi perubahan status.
3. Jika stok habis saat submit: Sistem langsung menolak otomatis, namun tiket tidak tertutup permanen. Sistem segera mengirimkan notifikasi kepada staff_lab dan aslab. Apabila setelah dicek secara fisik ternyata stok masih tersedia, staff_lab atau aslab dapat mengonfirmasi ulang setelah penolakan sistem, sehingga status penambahan berubah menjadi disetujui dan alat/bahan tersebut tetap dapat diambil oleh pemohon.

Pelaporan Kerusakan dan Data Asprak ke Kaprodi

* Pelaporan Kerusakan: aslab melakukan pengecekan lapangan berkala dan menginput laporan kerusakan (foto/video, deskripsi kerusakan, kemungkinan penyebab, dan tanggal pelaporan). Rekaman laporan kerusakan dapat dilihat oleh aslab terkait, staff_lab, dan kalab. Tindak lanjut perbaikan fisik dilakukan oleh teknisi, sedangkan pembaruan informasi serta status perbaikannya di sistem dilakukan oleh staff_lab atau aslab.
* Data Asprak dan Kaprodi: Pada layanan praktikum (P), formulir dan sistem mencatat daftar nama/NIM Asprak yang bertugas sekaligus menyimpan rekap data Asprak yang diminta/diajukan ke Kaprodi.

Seluruh transaksi operasional tersebut selanjutnya diamankan dengan TTE kriptografis dan diekspos melalui kontrak URL publik yang terstandarisasi.

6. Tanda Tangan Elektronik (TTE), Kontrak URL Publik, Kalender, dan Notifikasi (Acuan SDD)

Kebijakan Mutlak dan Mekanisme Teknis TTE

Seluruh surat dan halaman lampiran di Pintas Lab FST wajib menggunakan TTE tanpa tanda tangan basah/manual maupun tanda tangan di layar sama sekali. Model yang digunakan adalah Self-Hosted Verifiable QR Code + Cryptographic Hash (SHA-256):

1. QR Code per Entitas Penandatangan: Setiap blok tanda tangan (Pemohon/Ketua, Dosen Pembimbing, PLP/Aslab, Kalab, Kabag TU, Wadek) memiliki gambar QR Code (qrcode + Pillow, ukuran cetak minimal 2,5 cm x 2,5 cm) yang mengarah ke tautan verifikasi publik pintas.sinflab.my.id/verify/{token_req} dengan anchor berbeda (misal #sig-dosen, #sig-kalab).
2. Disclaimer Wajib di Bawah QR Code:

"Dokumen ini telah ditandatangani secara elektronik melalui Sistem Persuratan Lab FST UINSA - PINTAS. Keaslian dokumen dapat diverifikasi dengan memindai QR Code di samping atau melalui tautan pintas.sinflab.my.id/verify/{token_req}."

1. Hashing SHA-256 & Penyimpanan SILO: Saat approver tingkat terakhir menyetujui, backend FastAPI me-render template HTML/CSS (Jinja2) menjadi PDF via WeasyPrint/ReportLab, menghitung sidik jari hashlib.sha256(pdf_bytes).hexdigest() (64 karakter), menyimpan file PDF ke SILO, serta mencatat file_hash, issued_at, dan approval_logs ke PostgreSQL.
2. Halaman Verifikasi Publik (/verify/{token_req}): Bersifat permanen (tanpa masa berlaku) dan tanpa login, menampilkan status keaslian (VALID / DITERBITKAN RESMI), nomor surat, tanggal terbit, perihal, status revisi pengajuan, serta timeline persetujuan berjenjang.

Kontrak URL Publik Baku

Berdasarkan kesepakatan desain akhir dan contoh implementasi sistem, daftar URL publik yang harus disediakan oleh frontend dan backend dirangkum pada tabel berikut.

Fungsi	Pola URL Publik Baku	Keterangan Perilaku
Lacak Status Tiket & Revisi	pintas.sinflab.my.id/public/track?kode={ticket_code}	Menampilkan status tiket, timeline publik, status item awal vs tambahan, revisi ke berapa, serta link unduh PDF.
Unduh PDF Surat Publik	pintas.sinflab.my.id/api/v1/public/service-requests/{ticket_code}/letter.pdf (dengan query token)	Mengalirkan file PDF terbaru dari SILO; isi dokumen dan footer revisi otomatis diperbarui setiap ada approval atau penambahan alat.
Aksi Approval Email	pintas.sinflab.my.id/public/approvals/decision (dengan query token dan action approve/reject)	Tautan satu kali pakai (masa berlaku 3 hari); aksi approve langsung mengeksekusi tanpa form, sedangkan halaman keputusan menampilkan detail pengajuan + form catatan.
Verifikasi QR Keaslian Surat	pintas.sinflab.my.id/verify/{token_req}	Tautan yang tertanam pada QR Code PDF surat; aktif permanen tanpa kedaluwarsa.
Penambahan Alat/Bahan	Tautan form additional dari email persetujuan & /public/track	Mengajukan tambahan alat/bahan dengan nomor surat yang sama.

Kalender Publik, Privasi Data, dan Integrasi Google Calendar

* Keterbukaan Data Publik: Sesuai kebijakan operasional FST, nama kegiatan, program studi, ruang lab, jam, NIM, email, dan no. telp ditetapkan sebagai data publik sehingga ditampilkan secara terbuka di kalender publik dan jadwal laboratorium.
* Dua Tampilan Kalender Publik: Antarmuka kalender publik wajib menyediakan 2 mode tampilan (view) yang dapat dipilih pengguna, yaitu List View dan Calendar View (tampilan kalender bulanan/mingguan/harian bergaya Google Calendar).
* Sinkronisasi Otomatis Google Calendar Lab: Setiap jadwal penggunaan ruangan yang disetujui di kalender lokal server disimpan dan disinkronkan secara otomatis ke Google Calendar resmi Laboratorium FST, dengan menyimpan google_calendar_event_id di database untuk keperluan pembaruan atau pembatalan jadwal.

Matriks Pemicu Notifikasi Multi-Channel

Setiap perubahan status pada siklus pengajuan memicu pengiriman notifikasi melalui Email (SMTP Google) serta Web Push Notification + SSE secara bersamaan.

Peristiwa (Trigger)	Penerima	Kanal Notifikasi	Isi Utama Pesan
Pengajuan baru disubmit	Pemohon	Email + Web Push/SSE	Bukti submit, nomor surat, link /public/track.
Giliran approval tiba	Approver terkait	Email	Detail ringkas, lampiran draf PDF, dan 2 tombol aksi (Setujui tanpa catatan / Tolak atau Setujui dengan catatan).
Approver menyetujui / menolak	Pemohon	Email + Web Push/SSE	Hasil keputusan, catatan penolakan (jika ditolak) beserta link revisi, atau link unduh PDF + link additional (jika disetujui final).
Penambahan alat/bahan diproses / ditolak stok	Pemohon, staff_lab, aslab	Email + Web Push/SSE	Status item tambahan; jika stok habis, kirim peringatan ke staff_lab & aslab untuk opsi konfirmasi manual.
Layanan eksternal (tarif & bayar)	Pemohon Eksternal	Halaman Info / Link WA	Diarahkan langsung ke WhatsApp Admin Lab untuk informasi skema tarif dan konfirmasi pembayaran.

7. Kesenjangan yang Tersisa untuk Dilengkapi (Acuan BRD, FSD, SDD, & UAT)

Meskipun seluruh keputusan arsitektur, alur bisnis, kode layanan, dan mekanisme teknis utama telah terkonsolidasi, masih terdapat beberapa artefak pendukung yang belum tersedia di sumber dan perlu disiapkan pada fase penyusunan dokumen lanjutan maupun pengembangan:

1. Empat Dokumen Contoh Surat Eksternal: Format isi detail dan tata letak final untuk Surat Penelitian Eksternal (P-EKS), Surat Praktikum Eksternal (PM-EKS), Surat Pengujian (UJI), dan Surat Peminjaman Alat Eksternal (PAL-EKS) belum memiliki dokumen contoh PDF/DOCX di repositori sumber, sehingga perlu dibuatkan template HTML/Jinja2 mengacu pada standar kop Kampus II dan ketentuan TTE.
2. Pembersihan dan Penyeragaman Template Internal Lama: Seluruh template DOCX/PDF internal yang masih memuat alamat lama (Jl. A. Yani 117), metadata Dokumen Kontrol yang tidak sinkron antar halaman, tag placeholder yang belum terisi (seperti tag durasi pemakaian dan nama ketua), serta kolom tanda tangan manual harus dikonversi penuh ke template HTML/Jinja2 ber-TTE.
3. Peta Jalan Konfigurasi Dinamis: Karena seluruh aturan persetujuan, daftar kode layanan, dan parameter validasi di-hardcode pada fase awal, SDD perlu menyertakan catatan migrasi bertahap menuju tabel dinamis (service_types, approval_flows, letter_type_versions, dan integrasi SSO Keycloak) pada fase pengembangan berikutnya.
