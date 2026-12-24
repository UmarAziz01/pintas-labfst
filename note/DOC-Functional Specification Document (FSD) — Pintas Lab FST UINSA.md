Functional Specification Document (FSD) — Pintas Lab FST UINSA

Dokumen ini menerjemahkan kebutuhan bisnis pada BRD menjadi spesifikasi fungsional yang siap diimplementasikan pada codebase Pintas Lab FST (Portal Perizinan dan Administrasi — Layanan Laboratorium Fakultas Sains dan Teknologi UIN Sunan Ampel Surabaya) serta siap diuji pada tahap User Acceptance Testing (UAT).

1. Pendahuluan dan Matriks Hak Akses (Role × Module)

FSD ini merinci perilaku sistem dari sisi pengguna, aturan layar, alur input-proses-output, serta batasan validasi untuk seluruh modul operasional yang melanjutkan fondasi codebase One Gate. Dalam model operasional saat ini, pemohon dan pejabat penyetuju berinteraksi melalui antarmuka publik dan tautan token email tanpa login, sementara akun login difokuskan bagi pengelola laboratorium internal.

Matriks di bawah ini memetakan hak akses fungsional setiap peran terhadap modul utama aplikasi.

Peran Pengguna	Status Login	Modul Pendaftaran & User	Modul Inventaris & Kerusakan	Modul Layanan & Tiket	Modul Approval & Persuratan	Modul Kalender & Jadwal
kalab	Wajib Login	Lihat direktori	Lihat laporan kerusakan & riwayat stok	Lihat seluruh tiket & detail	Persetujuan final (app/email), terbit/cabut surat TTE	Lihat & kelola seluruh jadwal ruang
staff_lab	Wajib Login	Setujui pendaftaran publik & input data user	Input/ubah stok 3 pool, serah terima, update perbaikan, override stok tambahan	Lihat, ubah jadwal, proses pickup/return & tanggungan	Bantu proses draf surat & kirim ulang verifikasi	Kelola jadwal ruangan & blokir ruang
plp	Wajib Login	—	Cek kelayakan alat lapangan & verifikasi tanggungan	Serah terima & pengembalian alat	Verifikasi bebas lab & TTE lampiran alat	Lihat jadwal peminjaman
aslab	Wajib Login	Daftar via form publik (menunggu persetujuan)	Input/ubah stok, lapor kerusakan (foto/video), update status perbaikan, override stok tambahan	Lihat detail tiket & surat di labnya	TTE lampiran alat & bahan	Kelola jadwal ruangan unit labnya
asprak	Wajib Login	Diinput admin atau daftar	—	Lihat jadwal praktikum terkait	Unggah modul praktikum	Lihat jadwal praktikum
Pemohon (Mahasiswa, Dosen, Eksternal)	Tanpa Login	Daftar akun via form publik (Mahasiswa)	—	Submit layanan, revisi tiket ditolak, tambah alat/bahan, konfirmasi selesai	Unduh surat & cek keaslian via /verify/{token_req}	Lihat kalender publik (2 view)
Approver Struktural (Dosen PJ, Wadek, Kabag TU)	Tanpa Login (Token Email)	—	—	Lihat ringkasan detail pengajuan pada halaman keputusan	Klik Setujui tanpa catatan atau Tolak/Setujui dengan catatan	—

Pemisahan peran tersebut menjadi acuan utama dalam membangun fitur manajemen pengguna dan pendaftaran akun publik.

2. Spesifikasi Modul Organisasi, Autentikasi, dan Pendaftaran Publik

Pengelolaan identitas pada fase awal menggunakan Local Auth untuk peran pengelola laboratorium (kalab, staff_lab, plp, aslab, asprak), dengan kesiapan integrasi menuju SSO Keycloak (OIDC Authorization Code + PKCE dan Back-Channel SLO) pada fase lanjutan.

Dua Formulir Pendaftaran Akun Publik dan Input Langsung Admin

Meskipun pengajuan layanan tidak mewajibkan login, sistem menyediakan dua formulir pendaftaran publik yang dapat diakses tanpa autentikasi untuk menjaga kelengkapan basis data civitas laboratorium:

1. Form Pendaftaran Publik Akun Aslab: Calon asisten lab mengisi identitas, NIM, program studi, kontak, dan unit laboratorium tujuan. Akun yang terbentuk berstatus non-aktif (pending_approval) dan baru dapat digunakan untuk login setelah disetujui oleh admin atau staff_lab.
2. Form Pendaftaran Publik Akun Mahasiswa: Mahasiswa mengisi nama lengkap, NIM, email, nomor telepon, dan program studi. Akun berstatus menunggu persetujuan admin/staff_lab. Data mahasiswa yang terdaftar menjadi sumber utama fitur autofill pada formulir layanan publik.
3. Input Langsung oleh Admin / staff_lab: Pada dashboard internal, admin dan staff_lab memiliki fitur untuk menginputkan dan mengaktifkan data asprak, aslab, dosen, dan mahasiswa secara langsung tanpa melalui antrean pendaftaran publik.

Mekanisme Autofill Biodata Berbasis NIM

Saat pemohon mengetikkan NIM pada formulir layanan publik (dengan debounce 600 ms), sistem memanggil layanan pencarian identitas secara berurutan dari tabel profil anggota (member_profiles), profil asprak (asprak_profiles), dan dekoder NIM UINSA 11 digit. Dekoder membaca kode fakultas (09 untuk FST), kode jalur masuk, kode program studi (01 Biologi, 02 Matematika, 03 Arsitektur, 04 Ilmu Kelautan, 05 Teknik Lingkungan, 06 Sistem Informasi, 07 Teknik Sipil), tahun angkatan, dan nomor urut. Jika ditemukan, kolom Nama Lengkap, Email, No. Telp, Angkatan, dan Program Studi terisi otomatis dengan penanda "Terisi otomatis" tanpa menimpa kolom yang sudah diisi manual oleh pemohon.

3. Spesifikasi Modul Aset, Inventaris, dan Pelaporan Kerusakan

Modul inventaris melanjutkan struktur katalog aset yang sudah ada dengan menambahkan aturan pool stock, siklus status ganda untuk barang awal vs tambahan, serta alur pelaporan kerusakan.

Tiga Mode Pelacakan dan Tiga Pool Stock

Sistem mendukung pelacakan aset dalam tiga mode: Individual (per unit bernomor seri/barcode seperti osiloskop atau PC), Quantity (berbasis jumlah per lokasi penyimpanan), dan Consumable (bahan habis pakai dengan batas peringatan stok minimum). Seluruh stok alat dan bahan wajib diklasifikasikan ke dalam salah satu dari 3 pool stock berikut:

1. penelitian: Stok yang dialokasikan khusus untuk layanan penelitian mahasiswa dan dosen.
2. praktikum: Stok yang dialokasikan khusus untuk kegiatan praktikum.
3. bersama: Integrated pool di mana stok alat dan bahan dapat digunakan secara bersama untuk kebutuhan praktikum maupun penelitian.

Hak akses untuk menginputkan dan memperbarui data stok pada ketiga pool tersebut diberikan kepada staff_lab dan aslab.

Siklus Status Pengambilan, Pengembalian, Kondisi, dan Tanggungan

Untuk setiap tiket yang meminjam barang, sistem mencatat status pada dua kelompok terpisah apabila pemohon melakukan penambahan barang pasca-submit, yaitu status alat dan bahan awal dan status alat dan bahan tambahan. Masing-masing kelompok memiliki atribut siklus sebagai berikut:

Atribut Siklus Barang	Nilai Status yang Tersedia	Aturan Bisnis Terkait
Status Pengambilan	belum diambil, sudah diambil	Diubah oleh staff_lab/plp/aslab saat serah terima fisik barang di laboratorium.
Status Pengembalian	belum diambil, belum dikembalikan, pengembalian lengkap, pengembalian belum lengkap	Mencerminkan progres pengembalian seluruh item yang diserahkan.
Kondisi Alat	baik, rusak, hilang	Alat dengan kondisi rusak atau hilang otomatis diblokir agar tidak dapat dipinjamkan pada pengajuan baru.
Status Tanggungan	none (tanpa alat), komplit, tidak komplit	komplit apabila seluruh barang awal dan tambahan kembali lengkap; tidak komplit apabila sudah mengembalikan tetapi belum lengkap.

Alur Pelaporan dan Tindak Lanjut Kerusakan

1. Pelaporan oleh Aslab: Saat melakukan pengecekan lapangan berkala atau saat serah terima pengembalian, aslab menginput laporan kerusakan yang memuat unggahan foto/video, deskripsi kerusakan, kemungkinan penyebab, dan tanggal pelaporan.
2. Visibilitas Rekaman: Rekaman laporan kerusakan tersebut dapat dilihat oleh aslab terkait, staff_lab, dan kalab.
3. Tindak Lanjut Perbaikan: Perbaikan fisik dilakukan oleh teknisi, sedangkan pembaruan informasi progres maupun penyelesaian status perbaikan di dalam sistem dilakukan oleh staff_lab atau aslab.

4. Spesifikasi Modul Layanan, Formulir Publik, dan Approval Berjenjang

Portal publik menampilkan 12 kartu layanan yang terhubung ke formulir terstandarisasi hasil normalisasi. Pada layanan Peminjaman Ruang & Fasilitas Non Praktikum (K), formulir menyediakan varian keperluan (pribadi, kelas, dan organisasi yang mewajibkan lampiran Surat Izin Dekan 3). Apabila pada layanan Praktikum atau Penelitian pemohon memilih opsi membawa alat ke lapangan, sistem secara otomatis memproses dua dokumen surat secara terintegrasi (surat izin kegiatan utama dan surat peminjaman alat lapangan). Khusus untuk empat layanan eksternal (P-EKS, PM-EKS, UJI, PAL-EKS), halaman formulir dan konfirmasi menyediakan tautan langsung ke WhatsApp Admin Lab untuk informasi tarif, skema tarif, dan pembayaran.

Mekanisme Approval Email Tanpa Login (2 Tombol Aksi)

Setiap pengajuan yang membutuhkan persetujuan berjalan berjenjang sesuai matriks layanan (Dosen Pembimbing/PJ → Kalab → Wadek/Kabag TU, dengan pengecualian Penelitian Dosen (PD) hanya disetujui oleh Kalab). Untuk Izin Lembur Kolektif (LK), sistem mendukung pengiriman undangan persetujuan ke dua alamat email penerima fakultas sekaligus, di mana persetujuan salah satu penerima sudah cukup untuk menyelesaikan tahap tersebut. Pada setiap giliran tahap:

1. Sistem mengirimkan email undangan approve kepada approver berisi ringkasan data, lampiran PDF draf surat, dan tautan token autentikasi sekali pakai yang berlaku selama 3 hari.
2. Badan email hanya menampilkan 2 tombol aksi:
  * Tombol 1 — Setujui tanpa catatan: Mengarahkan ke endpoint aksi langsung (action=approve) yang langsung mengeksekusi persetujuan tanpa memindahkan approver ke halaman form web.
  * Tombol 2 — Tolak / Setujui dengan catatan: Membuka halaman web keputusan yang menampilkan detail pengajuan secara lengkap di bagian atas dan formulir catatan di bawahnya agar approver dapat memilih menyetujui dengan catatan atau menolak dengan alasan.
3. Apabila ditolak, pemohon menerima email berisi catatan penolakan dan memperbaiki data pada tiket serta tautan yang sama (dihitung sebagai revisi pengajuan).

Alur Penambahan Alat/Bahan Pasca-Submit dan Override Staf

Setelah tiket disetujui (approved), ruang dan stok awal dikunci. Email persetujuan yang diterima pemohon memuat tautan unduh PDF, tautan /public/track, dan tautan formulir penambahan alat/bahan (additional) dengan nomor surat yang sama.

1. Pemohon mengisi daftar alat/bahan tambahan melalui tautan additional.
2. Jika stok pada pool terkait tersedia, sistem langsung menyetujui penambahan, memperbarui PDF surat beserta angka revisi pada footer surat dan /public/track, serta mengirim email notifikasi perubahan status.
3. Jika stok habis saat submit, sistem langsung menolak otomatis, namun tiket tidak tertutup permanen dan segera mengirim notifikasi ke staff_lab serta aslab. Apabila setelah pengecekan fisik stok masih ada, staff_lab atau aslab dapat mengonfirmasi ulang setelah penolakan sistem, sehingga item tambahan berubah menjadi disetujui dan dapat diambil oleh pemohon.

5. Spesifikasi Modul Jadwal, Kalender Publik, dan Praktikum

Sistem menyediakan halaman jadwal laboratorium publik yang dapat diakses tanpa login untuk menjamin transparansi pemakaian 60 ruang laboratorium.

* Keterbukaan Data dan Dua Mode Tampilan: Kalender publik menampilkan nama kegiatan, program studi, ruang lab, jam, NIM, email, dan nomor telepon pemohon. Antarmuka menyediakan 2 mode tampilan (toggle view): List View dan Calendar View (tampilan bulanan/mingguan/harian bergaya Google Calendar dengan kode warna per program studi).
* Sinkronisasi Otomatis Google Calendar Lab: Setiap jadwal pengajuan yang berstatus approved disimpan pada kalender lokal server dan disinkronkan secara otomatis ke Google Calendar resmi Laboratorium FST. Apabila terjadi perubahan jadwal atau status berubah menjadi cancel (akibat pergantian jadwal atau ruang), sistem memperbarui atau menghapus entri pada Google Calendar Lab.
* Fitur Khusus Layanan Praktikum (P) dan Visibilitas Aslab: Pengajuan praktikum diperbolehkan tanpa meminjam alat, dengan syarat pemohon wajib menekan tombol/konfirmasi bahwa praktikum telah selesai setelah kegiatan berakhir. Formulir praktikum juga mencatat daftar Asprak yang bertugas serta menyimpan data Asprak yang diminta/diajukan ke Kaprodi. Di sisi internal, aslab dapat melihat jadwal ruang sekaligus membuka detail tiket dan surat yang ada di laboratoriumnya.

6. Spesifikasi Modul Persuratan, Tata Naskah, dan TTE

Seluruh surat dan halaman lampiran di Pintas Lab FST wajib diterbitkan dalam format PDF ber-TTE tanpa tanda tangan basah maupun tanda tangan di layar.

1. Generator Nomor Surat: Format baku adalah No. {SEQUENCE}/Lab-FST/{KODE_LAYANAN}/{URUT_BULAN_ANGKA_ROMAWI}/{TAHUN}. Nilai {SEQUENCE} di-reset setiap tahun dan terpisah untuk setiap jenis surat.
2. Kop Surat Kampus II dan Pemisahan Revisi: Seluruh template HTML/Jinja2 memakai kop Kampus II (Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294), watermark logo Lab FST, dan header 3 kotak. Nilai Revisi di header Dokumen Kontrol merepresentasikan versi template SOP, sedangkan revisi akibat perbaikan pengajuan ditolak atau penambahan alat/bahan ditampilkan pada footer surat dan halaman /public/track.
3. Verifikasi QR Code TTE dan Pelacakan Publik: Setiap blok penandatangan pada surat dan lampiran memuat QR Code (minimal 2,5 cm × 2,5 cm) berisi tautan permanen pintas.sinflab.my.id/verify/{token_req} (dengan anchor berbeda per penandatangan) disertai teks disclaimer resmi di bawahnya:

"Dokumen ini telah ditandatangani secara elektronik melalui Sistem Persuratan Lab FST UINSA - PINTAS. Keaslian dokumen dapat diverifikasi dengan memindai QR Code di samping atau melalui tautan pintas.sinflab.my.id/verify/{token_req}."

1. Pelacakan Publik (/public/track): Halaman /public/track?kode={ticket_code} menampilkan progres status, status barang awal vs tambahan, revisi ke berapa, serta tautan unduh PDF terbaru yang otomatis diperbarui setiap ada persetujuan atau penambahan alat.

7. Spesifikasi Modul Notifikasi Multi-Channel dan Layanan Eksternal

Untuk menjaga ketepatan waktu respons seluruh aktor, setiap perubahan status memicu pengiriman notifikasi melalui dua kanal secara bersamaan: Email (SMTP Google) dan Web Push Notification + SSE (Server-Sent Events).

Pemicu Peristiwa	Penerima	Kanal Pengiriman	Konten Wajib Notifikasi
Pengajuan layanan disubmit	Pemohon	Email + Web Push/SSE	Bukti submit, nomor surat, dan tautan /public/track.
Giliran tahap persetujuan tiba	Approver terkait	Email	Ringkasan pengajuan, lampiran PDF draf, dan 2 tombol aksi (Setujui tanpa catatan / Tolak atau Setujui dengan catatan).
Approver menyetujui / menolak	Pemohon	Email + Web Push/SSE	Keputusan beserta catatan; jika ditolak sertakan tautan revisi tiket yang sama; jika disetujui final sertakan tautan unduh PDF + tautan form additional.
Penambahan alat/bahan diproses	Pemohon, staff_lab, aslab	Email + Web Push/SSE	Status item tambahan; apabila ditolak karena stok habis, kirim peringatan ke staff_lab & aslab untuk opsi konfirmasi ulang manual.
Pengajuan layanan eksternal	Pemohon Eksternal	Halaman Konfirmasi & Email	Tautan langsung ke WhatsApp Admin Lab untuk skema tarif dan konfirmasi pembayaran.

8. Validasi Formulir, Manajemen Error, dan Skenario Tepi

Sistem menerapkan validasi ketat di sisi frontend maupun backend untuk mencegah data tidak konsisten masuk ke basis data:

* Validasi Waktu Pengajuan: Menolak pengajuan dengan pesan informatif apabila melewati jendela waktu (H-7 s.d. H-3 untuk P/PM/PMK/K, minimal H-3 untuk PAL, minimal H-24 jam untuk lembur L/LK, serta maksimal durasi 1 bulan untuk penelitian mahasiswa).
* Validasi Berkas Unggahan: Memastikan ukuran file tidak melebihi 10 MB untuk modul praktikum dan KTM/KTP, serta maksimal 100 MB untuk proposal penelitian dan rencana kegiatan harian.
* Validasi Kondisi Aset dan Anti-Bentrok: Menolak pemilihan alat apabila status kondisinya rusak atau hilang, serta menolak peminjaman ruang/unit apabila slot waktu bertabrakan dengan jadwal approved lain atau jadwal room_blocks.
* Penanganan Token Kedaluwarsa: Apabila tautan approval email dibuka setelah melewati masa berlaku 3 hari atau setelah token dipakai, sistem menampilkan halaman informasi kedaluwarsa dan menyarankan untuk menghubungi staff_lab atau pemohon agar mengirim ulang tautan verifikasi.
