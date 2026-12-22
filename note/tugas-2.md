RINGKASAN APLIKASI PINTAS LAB FST (v4)

Nama Aplikasi: Pintas Lab FST

Slogan: Portal Perizinan dan Administrasi

Judul: Layanan Laboratorium Fakultas Sains dan Teknologi

Deskripsi: Temukan layanan praktikum, penelitian, peminjaman ruang dan peralatan, pengujian sampel, serta jadwal laboratorium yang tersedia untuk civitas akademika dan mitra eksternal.

Istilah Standar: Kepala Laboratorium selanjutnya disingkat Kalab.

1. DAFTAR LAYANAN

Layanan Internal

Praktikum

Penelitian Mahasiswa (Individu & Kolektif)

Penelitian Dosen

Peminjaman Alat ke Lapangan

Peminjaman Ruang dan Fasilitas Non Praktikum

Izin Lembur Individu

Izin Lembur Kolektif

Surat Keterangan Bebas Tanggungan Lab

Layanan Eksternal

Praktikum Eksternal

Penelitian Eksternal

Pengujian

Peminjaman Alat Eksternal

2. DAFTAR SURAT ATAU DOKUMEN

Surat Praktikum

Surat Penelitian Mahasiswa (Individu)

Surat Penelitian Mahasiswa Kelompok (Kolektif)

Logbook Penelitian Mahasiswa

Surat Penelitian Dosen

Surat Peminjaman Alat ke Lapangan

Surat Peminjaman Ruang dan Fasilitas Non Praktikum

Surat Izin Lembur Individu

Surat Izin Lembur Kolektif

Surat Keterangan Bebas Tanggungan Lab (beserta Surat Pernyataan Pengembalian Alat)

Surat Praktikum Eksternal (belum ada dokumen contoh)

Surat Penelitian Eksternal (belum ada dokumen contoh)

Surat Pengujian (belum ada dokumen contoh)

Surat Peminjaman Alat Eksternal (belum ada dokumen contoh)

3. FORMAT NOMOR SURAT & ATURAN SEQUENCE

Format Standar: No. {SEQUENCE}/Lab-FST/{KODE_LAYANAN}/{URUT_BULAN_ANGKA_ROMAWI}/{TAHUN}

Format Instansi Baku: Lab-FST (menyeragamkan variasi LABFST / Lab.FST di dokumen lama).

Aturan Reset Sequence: {SEQUENCE} di-reset setiap tahun dan setiap jenis surat memiliki sequence masing-masing.

Daftar Kode Layanan

Praktikum: P

Penelitian Mahasiswa Individu: PM

Penelitian Mahasiswa Kolektif: PMK

Penelitian Dosen: PD

Peminjaman Alat ke Lapangan: PAL 

Peminjaman Ruang dan Fasilitas Non Praktikum: K

Izin Lembur Individu: L

Izin Lembur Kolektif: LK 

Surat Keterangan Bebas Tanggungan Lab: BL

Logbook Penelitian Mahasiswa: tanpa kode

Praktikum Eksternal: Z-P-EKS

Penelitian Eksternal: Z-L-EKS

Pengujian: Z-UJI

Peminjaman Alat Eksternal: Z-PAL-EKS

4. ALUR PENGAJUAN LAYANAN, APPROVAL, & NOTIFIKASI

A. Alur Pengajuan Umum (Berdasarkan Kesimpulan Dokumen)

Pengisian Form & Tanda Tangan Pemohon: Pemohon mengisi data identitas (nama, NIM/NIP, email, no. telp, program studi/instansi), detail kegiatan, jadwal/ruang laboratorium, serta daftar alat & bahan (jika ada), lalu membubuhkan tanda tangan di layar.

Generate Link Publik & Bukti Submit: Sistem menerbitkan link publik permanen pintas.sinflab.my.id/verify/{token_req} (tidak ada masa berlaku) dan mengirimkan email bukti submit ke pemohon.

Approval Berjenjang Tanpa Login:

Urutan approver berjalan berjenjang dari Dosen Pembimbing/PJ → Kalab → Wakil Dekan (Wadek) (tidak semua layanan menggunakan Wadek, disesuaikan dengan matriks dokumen masing-masing).

Setiap approver menerima email undangan approve berisi lampiran surat dan tautan /verify/{token_approve}/approve.

Approver tidak perlu login ke aplikasi; tautan menggunakan token autentikasi sekali pakai yang berlaku selama 3 hari.

Setiap kali approver menyetujui, isi dokumen pada link publik diperbarui otomatis dengan TTE QR Code dan timestamp cetak.

Penerbitan Dokumen Final: Saat approver tingkat terakhir menyetujui, sistem me-render PDF final beserta seluruh TTE QR Code, menghitung hash SHA-256, dan mengirim email hasil approve ke pemohon.

Penolakan & Pengajuan Ulang (Revisi): Jika approver menolak (disertai catatan), pemohon menerima email hasil penolakan. Pemohon dapat memperbaiki data dan mengajukan kembali menggunakan link yang sama untuk meminta persetujuan ulang.

Penambahan Alat & Bahan: Selama layanan berjalan, pemohon dapat mengajukan penambahan melalui /verify/{token_req}/additional dan memantau statusnya di /verify/{token_req}/additional?status=.... Sistem menyetujui otomatis jika stok tersedia dan mengirim email perubahan status penambahan alat.

Layanan Eksternal (Tarif & Pembayaran): Untuk layanan eksternal, informasi tarif, skema tarif, dan pembayaran diarahkan ke WhatsApp Admin Lab.

B. Halaman Verifikasi Publik & Privasi Data

Masa Berlaku Link Publik: Tidak ada masa berlaku (aktif permanen).

Sub-halaman Verifikasi:

/verify/{token_req} : halaman verifikasi keaslian dokumen & riwayat TTE

/verify/{token_req}/status : melihat status dan timeline pengajuan

/verify/{token_req}/additional : mengajukan penambahan alat dan bahan

/verify/{token_req}/additional?status=... : melihat status penambahan

Data Publik & Kalender Publik: Data email, nama, NIM, no. telp, dan program studi termasuk data publik sehingga ditampilkan di kalender publik dan jadwal laboratorium.

Jadwal Ruangan: Jadwal ruangan laboratorium bersifat publik dan dapat dilihat oleh siapa saja.

C. Daftar Notifikasi Email

Bukti Submit (dikirim ke pemohon setelah pengajuan dikirim).

Undangan Approve (dikirim ke approver sesuai giliran jenjang, berisi lampiran surat & link token 3 hari).

Hasil Approve / Tolak (dikirim ke pemohon saat disetujui atau ditolak beserta catatan).

Perubahan Status Penambahan Alat (dikirim ke pemohon saat pengajuan alat/bahan tambahan diproses).

5. MATRIKS APPROVAL (BERDASARKAN DOKUMEN YANG ADA)

Urutan umum: Dosen Pembimbing/PJ → Kalab → Wadek / Pejabat Struktural Fakultas (disesuaikan per jenis surat).

No.

Layanan / Dokumen

Kode

Pemohon / Pengaju

Approver 1

Approver 2

Approver 3

Keterangan Lampiran / Verifikasi

1

Praktikum

P

Mahasiswa

Dosen Pembimbing / PJ

Kalab

-

Lampiran alat & bahan: TTE PLP/Laboran/Aslab & Peminjam

2

Penelitian Mahasiswa Individu

PM

Mahasiswa

Dosen Pembimbing / PJ

Kalab

-

Lampiran alat & bahan: TTE PLP/Laboran/Aslab & Peminjam

3

Penelitian Mahasiswa Kolektif

PMK

Ketua / PJ Kelompok

Dosen Pembimbing / PJ

Kalab

-

Hal. 2 daftar anggota; Hal. 3 alat & bahan: TTE PLP/Laboran/Aslab & Ketua

4

Logbook Penelitian Mahasiswa

tanpa kode

Mahasiswa Peneliti

Dosen Pembimbing I

Kalab / Laboran

-

Verifikasi & pengesahan kronologis penelitian

5

Penelitian Dosen

PD

Dosen Peneliti

Kalab

-

-

Lampiran alat & bahan: koordinasi PLP/Laboran & Peminjam

6

Peminjaman Alat ke Lapangan

PAL

Pemohon (Internal/Eksternal)

Dosen Pembimbing (Internal)

PLP / Laboran

Kalab

Mencatat tgl ambil, rencana & realisasi kembali

7

Peminjaman Ruang & Fasilitas Non Praktikum

K

Mahasiswa / Pengaju

Dosen Pembimbing / PJ (jika ada)

Kalab

-

Sudah menggunakan TTE QR Code & timestamp otomatis

8

Izin Lembur Individu

L

Mahasiswa

Dosen Pembimbing (tercantum)

Kalab (Mengetahui)

Kabag TU / Wadek (Menyetujui)

Di luar jam kerja (Senin–Jumat 08.00–16.00)

9

Izin Lembur Kolektif

LK

Dosen Penanggung Jawab

Kalab (Mengetahui)

Kabag TU / Wadek (Menyetujui)

-

Hal. 2 berisi daftar Nama & NIM mahasiswa lembur

10

Surat Keterangan Bebas Tanggungan Lab

BL

Mahasiswa

Aslab (Surat Pernyataan Alat)

PLP / Laboran (Tabel Verifikasi)

Kalab (Pengesahan)

Terdiri dari SK Bebas Tanggungan & Surat Pernyataan

11

Layanan Eksternal (4 Jenis)

(TBD)

Pihak Eksternal

Kalab

Wadek (bila diperlukan)

-

Tarif & pembayaran diarahkan ke WhatsApp Admin Lab

6. PERAN PENGGUNA & PENGELOLAAN OPERASIONAL

User (memiliki akun): Kalab, Staff Lab (staff_lab)

Pemohon: Mahasiswa, Dosen, Pihak Eksternal

Approver: Dosen (Pembimbing/PJ), Kalab, Staff Lab, Wadek / Dekan III FST / Kabag TU / Bag. Akademik FST

Actor: Asprak, Aslab (aslab)

Tugas & Hak Akses Operasional

Asprak: Membantu jalannya praktikum dari sebelum praktikum sampai pelaporan; memasukkan modul praktikum.

Stok Bahan & Alat: Data stok bahan dan alat dimasukkan dan diperbarui oleh staff_lab dan aslab.

Jadwal Ruangan: Dimasukkan oleh aslab / staff_lab dan dapat dilihat secara publik oleh siapa saja.

Pelaporan Kerusakan:

aslab melakukan cek lapangan berkala dan melaporkan kerusakan (foto/video, deskripsi kerusakan, kemungkinan penyebab, tanggal pelaporan).

Record laporan kerusakan dapat dilihat oleh aslab terkait, staff_lab, dan kalab.

Tindak lanjut perbaikan dilakukan oleh teknisi, sedangkan pembaruan informasi/status perbaikan dilakukan oleh staff_lab atau aslab.

7. KETENTUAN TTE (TANDA TANGAN ELEKTRONIK)

Kebijakan Mutlak: Semua surat dan lampiran wajib menggunakan TTE (tidak ada tanda tangan basah/biasa).

Model: Self-Hosted Verifiable QR Code + Cryptographic Hash (SHA-256)

Disclaimer di bawah QR Code tanda tangan:

"Dokumen ini telah ditandatangani secara elektronik melalui Sistem Persuratan Lab FST UINSA - PINTAS. Keaslian dokumen dapat diverifikasi dengan memindai QR Code di samping atau melalui tautan pintas.sinflab.my.id/verify/{token_req}."

Mekanisme & Langkah Development TTE

Database (PostgreSQL):

Tabel pengajuan/surat: token_req (UUID), nomor_surat, status, file_path, file_hash (CHAR 64 / SHA-256), issued_at.

Tabel approval_logs: surat_id, approver_id, role_level, action (APPROVED/REJECTED), catatan, approved_at.

Token approval email: token_approve (sekali pakai, masa berlaku 3 hari).

Generate QR Code: Setiap entitas tanda tangan pada surat (termasuk lampiran) memiliki QR Code (qrcode + Pillow) yang mengarah ke pintas.sinflab.my.id/verify/{token_req} dengan anchor berbeda, ukuran minimal 2.5 cm x 2.5 cm.

Generate PDF & Hash (FastAPI): Render HTML/CSS (Jinja2) menjadi PDF via WeasyPrint (atau ReportLab + pypdf), hitung hashlib.sha256(pdf_bytes).hexdigest(), lalu simpan ke storage dan database.

8. STANDAR KOP SURAT & HEADER DOKUMEN

Kop Surat Resmi (Kampus 2): Logo kiri UINSA, logo kanan Lab FST (Inoverselab FST UINSA), diapit teks: KEMENTERIAN AGAMA UNIVERSITAS ISLAM NEGERI SUNAN AMPEL SURABAYA FAKULTAS SAINS DAN TEKNOLOGI LABORATORIUM Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294 Telp. 082140762545

Header 3 Kotak:

Kotak 1 (2 baris): FORMULIR / LAMPIRAN & Judul Formulir

Kotak 2 (key-value): No. Dok., Berlaku sejak, Revisi, Halaman

Kotak 3: Kosong

Background Halaman: Watermark logo Lab FST.

9. SISA PEKERJAAN (BELUM TERSEDIA DI SUMBER)

4 Dokumen Contoh Layanan Eksternal belum tersedia: Surat Praktikum Eksternal, Surat Penelitian Eksternal, Surat Pengujian, dan Surat Peminjaman Alat Eksternal.

Pembersihan Template: Penyeragaman alamat kop Kampus 2 di seluruh halaman lampiran, sinkronisasi metadata revisi/halaman, pengisian tag placeholder yang masih bocor (<<Durasi Pemakaian, <<Nama Ketua>>), serta pemasangan QR Code TTE + teks disclaimer di seluruh template.

