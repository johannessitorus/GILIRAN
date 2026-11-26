# Walkthrough sistem GILIRAN

GILIRAN membantu toko dan tim yang bekerja bergiliran mengelola penugasan, menyetujui pertukaran shift, dan meneruskan pekerjaan yang belum selesai. Kalender menjawab siapa yang bertugas dan kapan. Permintaan tukar menyimpan keputusan rekan dan Supervisor. Laporan serah terima mencatat apa yang perlu diketahui penerima serta tugas yang masih terbuka.

Panduan ini mengikuti implementasi di repository. Siapkan layanan lokal melalui [SETUP.md](SETUP.md). [demo.md](demo.md) dapat dipakai sebagai ringkasan klik untuk presentasi singkat.

## Gambaran umum sistem

Satu usaha memiliki departemen atau cabang, akun, dan jadwalnya sendiri. Owner menyiapkan anggota. Supervisor menyusun penugasan. Karyawan melihat jadwal, bertukar shift, dan menyerahkan laporan kepada pemilik shift berikutnya. Ketika tindakan menghasilkan perubahan, GILIRAN dapat menyimpan riwayat audit dan memberi notifikasi kepada orang yang terkait.

Browser menjalankan aplikasi React dengan rute berbasis hash. Laravel menerima permintaan REST, memeriksa sesi dan hak akses, serta menyimpan data di PostgreSQL. Waktu penugasan dikirim sebagai waktu absolut dan ditampilkan dalam zona organisasi. Instalasi baru mengikuti WIB, `Asia/Jakarta`. Antarmuka menampilkan jam 24 jam seperti `08.30`. [Rute browser](frontend/src/main.tsx) · [Rute API](backend/routes/api.php) · [Migrasi WIB](backend/database/migrations/2026_11_26_000006_use_wib_for_organization_timezone.php)

## Peran dan hak akses pengguna

| Peran di UI | Peran API | Yang terlihat dan dapat dilakukan |
|---|---|---|
| Owner | `ADMIN` | Melihat **Jadwal organisasi**, menyaring jadwal berdasarkan departemen, membaca pertukaran dan laporan serah terima, serta membuka **Riwayat audit** di usaha sendiri. Di **Kelola usaha**, Owner dapat membuat departemen dan mengundang Supervisor atau Karyawan. API juga memberi Owner hak membuat dan mengubah pengguna serta departemen. |
| Supervisor | `SUPERVISOR` | Melihat **Jadwal tim**, menambah, mengubah, atau membatalkan penugasan yang masih memenuhi syarat di departemennya, mengambil keputusan akhir atas pertukaran yang diterima rekan, membaca laporan departemen, mengubah status tugas pada laporan terkirim, dan melihat audit departemen. |
| Karyawan | `EMPLOYEE` | Melihat **Jadwal saya**, mengajukan atau menanggapi pertukaran yang melibatkannya, mengelola draf serah terima milik shift keluar, serta mengakui laporan dan memperbarui tugas saat berwenang sebagai pemilik shift penerima. Pilihan shift rekan menampilkan informasi terbatas dari tim sendiri. |

Semua peran memiliki menu **Notifikasi** untuk peristiwa yang dialamatkan ke akun masing-masing. Owner memantau alur kerja, tetapi API penugasan dan keputusan akhir pertukaran mensyaratkan peran Supervisor. Karyawan hanya dapat bertindak pada permintaan, laporan, atau tugas yang sesuai dengan kepemilikan dan statusnya. Server memeriksa lingkup usaha, departemen, dan penugasan pada tiap permintaan yang relevan. [Penjadwalan dan direktori](backend/app/Http/Controllers/FoundationController.php) · [Pertukaran](backend/app/Services/ShiftSwaps.php) · [Serah terima dan audit](backend/app/Http/Controllers/HandoverController.php)

Menu utama memakai `#jadwal`, `#tukar-shift`, `#serah-terima`, dan `#notifikasi`. Owner serta Supervisor memiliki `#audit`, dan hanya Owner memiliki `#usaha`. Halaman akun memakai `#masuk`, `#daftar`, dan `#lupa-sandi`. Tautan aksi dari email membuka halaman terpisah dengan token. [Rute frontend](frontend/src/main.tsx) · [Halaman akun](frontend/src/accounts.tsx)

## Demonstrasi dari pendaftaran sampai audit

Skenario contoh memakai satu toko, satu Owner, satu Supervisor, serta dua akun Karyawan yang disebut A dan B. Siapkan empat alamat email berbeda yang belum terdaftar apabila ingin mendemokan seluruh proses pendaftaran. Gunakan sesi browser terpisah atau keluar saat berpindah akun. Tab biasa pada profil browser yang sama berbagi sesi.

### Owner mendaftarkan usaha dan mengundang tim

Mulai dari halaman **Masuk**. Pilih **Daftarkan usaha**, isi **Nama**, **Nama usaha**, dan **Email**, lalu klik **Kirim tautan**. GILIRAN menampilkan pemberitahuan bersyarat. Pengguna menyelesaikan pendaftaran melalui email **Aktifkan akun Owner GILIRAN**. Dalam mode `MAIL_MAILER=log`, ambil tautan di log Laravel sesuai panduan setup.

Buka tautan, isi **Kata sandi baru** dan konfirmasinya, lalu klik **Aktifkan akun Owner**. Saat berhasil, server membuat akun Owner, departemen **Utama**, dan tipe shift **Pagi** di departemen tersebut. Setelah masuk dengan akun baru, Owner melihat **Jadwal organisasi**. Akun ini hanya memiliki akses ke usaha yang baru dibuat.

Buka **Kelola usaha**. **Tambahkan cabang atau departemen** menyimpan nama departemen dan memuat ulang daftar. Untuk demonstrasi penjadwalan, undang semua anggota ke **Utama** karena katalog **Pagi** sudah tersedia di sana. Di bagian **Undang anggota**, isi email, pilih peran dan departemen, lalu klik **Kirim undangan**. Untuk email baru, penerima membuka pesan **Terima undangan bergabung di GILIRAN**, mengisi nama dan kata sandi, lalu menerima undangan. Akun tersebut bergabung ke departemen dan peran yang dipilih Owner.

Tautan aktivasi berlaku 24 jam, undangan 72 jam, dan reset sandi 1 jam. Tautan yang berhasil digunakan tidak dapat dipakai kembali. Kata sandi baru melalui tautan memerlukan minimal 8 karakter, konfirmasi yang sama, dan batas 72 byte. Satu email dapat terdaftar pada satu akun usaha. Untuk undangan ke akun yang sudah ada dengan usaha, departemen, dan peran yang sama, penerima harus masuk dengan akun tersebut. [Form akun dan usaha](frontend/src/accounts.tsx) · [Penerbitan dan penggunaan tautan](backend/app/Http/Controllers/AccountController.php)

### Supervisor membuat jadwal dalam WIB

Masuk sebagai Supervisor. **Jadwal tim** menampilkan kalender per minggu, zona waktu, filter **Karyawan** dan **Status**, serta tombol **Muat ulang**. Gunakan **Minggu ini** atau panah minggu untuk melihat rentang yang diperlukan. Pilih **Tambah penugasan**, lalu isi karyawan, tipe shift, tanggal dan jam mulai, serta tanggal dan jam selesai.

Sebagai contoh, pilih satu hari paling tidak tiga hari ke depan. Buat shift A pukul **08.00 sampai 12.00** dan shift B pukul **12.00 sampai 16.00**, keduanya bertipe **Pagi**. Setelah **Simpan**, aplikasi menampilkan konfirmasi dan memuat ulang kalender minggu yang sedang dibuka. Pindah minggu jika tanggal contoh berada di luar tampilan. Owner bisa menemukan dua penugasan itu dari **Jadwal organisasi**, sedangkan tiap karyawan melihat penugasan sendiri di **Jadwal saya**.

Untuk shift malam, isikan tanggal selesai berikutnya jika jam selesai melewati tengah malam. Jam selesai `24.00` berarti pukul `00.00` pada hari berikutnya. Server mensyaratkan waktu mulai di masa depan, waktu selesai sesudah mulai, durasi maksimal 12 jam dan jeda antarsift minimal 11 jam per karyawan dengan nilai bawaan. Shift yang bertumpang tindih, karyawan atau tipe yang tidak sesuai, dan kualifikasi yang kurang akan ditolak. **Ubah** dan **Batalkan** hanya tersedia untuk penugasan terjadwal yang belum dimulai. Laporan serah terima yang sudah dikirim dapat menghalangi penjadwalan ulang atau pembatalan. [Kalender](frontend/src/schedule.tsx) · [Validasi penugasan](backend/app/Http/Controllers/FoundationController.php) · [Aturan benturan dan kualifikasi](backend/app/Services/ScheduleRules.php)

### Dua karyawan mengajukan dan menyelesaikan pertukaran

Masuk sebagai A. Buka **Tukar shift**, pilih **Ajukan pertukaran**, lalu pindah minggu bila penugasan contoh belum terlihat. Pilih shift A pada **Shift saya**, shift B pada **Shift rekan**, isi **Alasan pertukaran**, lalu kirim. Permintaan masuk dengan status **Menunggu rekan** (`PENDING_PEER`). Sistem mereservasi kedua penugasan agar permintaan lain tidak bisa memakai salah satunya selama pertukaran masih menunggu.

B masuk, membuka permintaan melalui **Tukar shift** atau tautan dari **Notifikasi**, lalu menekan **Terima**. Status menjadi **Menunggu Supervisor** (`PENDING_APPROVAL`), dan Supervisor aktif di departemen terkait memperoleh notifikasi. Kalender masih menunjukkan kepemilikan lama.

Supervisor membuka permintaan dan meninjau jadwal serta riwayat status. Saat ia menekan **Setujui**, backend memeriksa ulang kepemilikan, versi, kelayakan, benturan, dan waktu. Jika semua lolos, satu transaksi menukar kedua pemilik, menaikkan versi penugasan, dan mencatat status **Disetujui** (`APPROVED`). Setelah memuat kalender, B memiliki shift pagi pertama dan A shift berikutnya.

Rekan atau Supervisor dapat memilih **Tolak** pada tahap masing-masing. Pemohon dapat memilih **Batalkan permintaan** ketika status masih menunggu. Permintaan juga dapat menjadi **Kedaluwarsa**. Bawaan pengajuan adalah minimal 24 jam sebelum shift yang mulai paling awal. Tenggat permintaan adalah yang lebih awal antara 48 jam setelah pengajuan dan waktu mulai shift paling awal. Pertukaran yang ditolak, dibatalkan, atau kedaluwarsa melepas reservasi. [Halaman tukar shift](frontend/src/swaps.tsx) · [Transaksi pertukaran](backend/app/Services/ShiftSwaps.php)

### Pemilik shift keluar mengirim laporan dan tugas

Setelah pertukaran, masuk sebagai B, pemilik shift keluar **08.00 sampai 12.00**. Buka **Serah terima**, pilih **Buat draf**, lalu pilih **Shift keluar**. Sistem mencari penugasan penerima yang tidak dibatalkan dan dipegang Karyawan aktif di departemen yang sama. Kandidat harus mulai pada atau setelah waktu selesai shift keluar. Sistem memakai waktu mulai yang paling awal. Pada contoh ini, shift A pukul 12.00 menjadi penerima. Jika beberapa kandidat mulai bersamaan, pilih salah satunya secara eksplisit.

Isi **Ringkasan** dan **Kendala** bila ada, lalu klik **Simpan draf**. Di rincian draf, buka **Tambah tugas**, isi judul seperti *Periksa stok rak depan* serta detail bila diperlukan, kemudian klik **Simpan tugas**. Saat laporan masih draf, pemilik draf bisa mengubah atau menghapus tugas. Setelah memastikan ringkasan yang akan dikirim sudah tersimpan, klik **Kirim laporan**. Laporan berubah dari **Draf** (`DRAFT`) menjadi **Terkirim** (`SUBMITTED`). Ringkasan dan kendala terkunci untuk perubahan setelah pengiriman.

Saat shift penerima mulai pukul 12.00, A membuka laporan dan menekan **Akui penerimaan**. Status laporan menjadi **Diterima** (`ACKNOWLEDGED`) dan sistem mencatat waktu pengakuan. Tugas tetap **Terbuka**. A dapat memilih **Sedang dikerjakan** atau **Selesai** lalu menekan **Simpan status**. Supervisor di departemen yang sama dapat memperbarui status tugas setelah laporan dikirim. Tugas yang sudah **Selesai** dapat dibuka kembali ke **Terbuka**.

Jika draf sudah dibuat dan kepemilikan shift keluar berubah, pemilik baru menekan **Ambil alih draf** sebelum mengubah atau mengirimnya. Jika pemilik shift penerima berubah, server memeriksa pemilik terkini saat pengakuan. Untuk demo dalam satu sesi tanpa menunggu tanggal contoh, gunakan pasangan shift yang sudah disiapkan sebelumnya dengan shift penerima yang sudah mulai. Pembuatan penugasan baru lewat UI tetap mensyaratkan waktu mulai di masa depan. [Halaman serah terima](frontend/src/handovers.tsx) · [Aturan laporan, tugas, dan akses](backend/app/Http/Controllers/HandoverController.php)

### Tim memeriksa notifikasi, audit, dan keluar

Di **Notifikasi**, pihak terkait melihat aktivitas seperti pengajuan pertukaran, perubahan status permintaan, pengiriman laporan, atau pengakuan penerimaan. Buka tautan pada daftar untuk menuju permintaan atau laporan. Tekan **Tandai dibaca** untuk mengubah status baca, atau **Muat ulang** untuk mengambil daftar terbaru. Pemberitahuan singkat setelah menyimpan atau mengirim tindakan tampil di layar dan dapat ditutup. Daftar notifikasi menyimpan peristiwa untuk akun sendiri, sedangkan pemberitahuan singkat memberi respons langsung atas tindakan di layar.

Owner membuka **Riwayat audit** dan mencari penugasan yang dibuat, pertukaran yang disetujui, pengakuan serah terima, serta perubahan tugas. Buka **Rincian perubahan** untuk memeriksa nilai sebelum dan sesudah bila tersedia. Catatan memuat waktu, pelaku berupa ID pengguna atau **Sistem**, objek, tindakan, dan hasil. Supervisor memeriksa halaman yang sama dalam lingkup departemennya. Karyawan tidak memiliki menu audit. Isi bebas seperti ringkasan laporan dan alasan pertukaran tidak dijadikan metadata audit.

Klik **Keluar** untuk mengakhiri sesi. Logo **GILIRAN** membawa pengguna yang masih masuk kembali ke jadwal sesuai peran. Sebelum masuk, logo mengarah ke halaman **Masuk**. [Notifikasi](frontend/src/notifications.tsx) · [Audit](frontend/src/audit.tsx) · [Sesi](backend/app/Http/Controllers/FoundationController.php)

## Skenario alternatif dan pemulihan

| Keadaan | Respons dan tindakan |
|---|---|
| Email, kata sandi, atau data formulir tidak valid | Form menampilkan validasi. Server mengembalikan HTTP 422 dan pesan bidang bila permintaan sampai ke API. Permintaan aktivasi dan reset memberikan konfirmasi bersyarat, sehingga tampilan itu tidak membuktikan sebuah email terkirim atau akun terdaftar. |
| Akun belum aktif, kata sandi salah, atau sesi berakhir | Login menolak akun yang tidak aktif atau kredensial keliru. Sesi yang berakhir mengarahkan pengguna kembali ke **Masuk**. Jika lupa sandi, gunakan **Lupa kata sandi?**, buka email **Atur ulang kata sandi GILIRAN**, dan buat kata sandi baru. Reset berhasil mencabut sesi database yang lama. |
| Tautan hilang, tidak lengkap, sudah dipakai, atau kedaluwarsa | Periksa email terbaru dan gunakan URL lengkap dari pengirim. Minta tautan baru melalui alur pendaftaran atau reset, atau minta Owner mengirim ulang undangan. Jangan membagikan token. |
| Akses di luar peran atau departemen | Server dapat mengembalikan HTTP 403 untuk tindakan yang dilarang atau HTTP 404 bila objek tidak terlihat dari lingkup akun. Masuk dengan akun yang memiliki tugas dan lingkup yang benar. |
| Kalender atau daftar kosong | Kalender menampilkan hari tanpa shift. Tukar shift, Serah terima, Notifikasi, dan Riwayat audit memiliki pesan daftar kosong. Periksa minggu, filter, peran, dan departemen sebelum menganggap data hilang. Undangan anggota memerlukan departemen aktif. |
| Jadwal sudah diubah pengguna lain | Operasi yang membawa versi usang dapat menghasilkan HTTP 409. Muat ulang rincian sebelum mencoba lagi. Jika penugasan berubah setelah permintaan tukar diajukan, keputusan Supervisor dapat menutup permintaan sebagai ditolak dengan alasan, tanpa menukar pemilik shift. |
| Tidak ada shift penerima, ada beberapa kandidat, atau penerima belum mulai | Siapkan penugasan berikutnya bila kandidat tidak ada. Pilih satu dari kandidat paling awal bila waktunya sama. Jika tombol pengakuan belum aktif, buka kembali setelah shift penerima dimulai. |
| Backend atau pengiriman email gagal | Periksa pesan kesalahan dan gunakan **Coba lagi** atau **Muat ulang** jika tersedia. Jangan mengulang tindakan tulis sebelum mengecek status terakhir. Periksa layanan dan mailer dengan langkah di [SETUP.md](SETUP.md#troubleshooting). |

## Status implementasi

| Status | Cakupan yang terlihat di repository |
|---|---|
| Tersedia | Pendaftaran usaha dan aktivasi Owner, undangan, login, reset sandi, kalender dan penugasan, pertukaran dua pihak, serah terima, tugas, audit, notifikasi dalam aplikasi, dan pemberitahuan singkat setelah tindakan. |
| Tersedia sebagian | **Kelola usaha** mendukung tambah departemen dan undang anggota di UI. API pengguna dan departemen juga mendukung perubahan, termasuk penonaktifan dengan syarat. UI belum menyediakan semua operasi tersebut. API tipe shift menyediakan katalog baca. Kualifikasi dan kebijakan dipakai dalam validasi, tetapi tidak memiliki halaman pengelolaan atau rute CRUD pada API saat ini. |
| Belum tersedia | Keanggotaan satu akun pada beberapa usaha, revisi laporan setelah pengiriman, WhatsApp, notifikasi push atau email operasional untuk tukar shift dan serah terima, optimasi jadwal otomatis, absensi/GPS, penggajian, dan cuti. Email saat ini dipakai untuk alur akun. |

Dokumen perencanaan menyebut FullCalendar, Pest, dan Playwright. Kalender aktual dibuat dengan React dan Luxon. Suite backend memakai PHPUnit, dan repository belum menyediakan suite Playwright yang bisa dijalankan sebagai perintah proyek. Rencana awal juga menunda notifikasi, sedangkan kode sekarang memiliki notifikasi dalam aplikasi yang dibaca saat halaman dibuka atau dimuat ulang. Bagian yang tersedia sebagian menunjukkan batas implementasi saat ini. Repository tidak menetapkan tanggal rilis untuk pekerjaan tersebut. [Kebutuhan](docs/01_requirements.txt) · [Desain awal](docs/02_system_design.txt) · [Kontrak API](docs/03_api_and_acceptance.md) · [Dependensi frontend](frontend/package.json) · [Dependensi backend](backend/composer.json)
