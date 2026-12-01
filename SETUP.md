# Setup GILIRAN di Windows

Jalankan perintah dari root repository di Windows PowerShell, kecuali ketika panduan memindahkan terminal ke `frontend`. Gunakan Docker Desktop dengan mesin Linux untuk backend dan PostgreSQL. Setelah layanan hidup, ikuti [SYSTEM_WALKTHROUGH.md](SYSTEM_WALKTHROUGH.md) untuk mencoba alur tiap peran.

## Persyaratan sistem

| Komponen | Persyaratan |
|---|---|
| Sistem operasi | Panduan dan perintah disusun untuk Windows dengan PowerShell, Docker Desktop, dan browser. Repository tidak menyediakan matriks pengujian sistem operasi lain. |
| Git | Diperlukan untuk mengambil repository. |
| Docker | Docker Desktop dengan Docker Compose v2. Pilih mesin Linux, sesuai image PHP dan PostgreSQL yang digunakan. |
| Backend | Image proyek memakai PHP 8.4 CLI dan Composer 2. Manifest Composer mensyaratkan PHP `^8.3`; Dockerfile menyiapkan `pdo_pgsql` dan `mbstring`. Laravel dan Sanctum dikunci lewat `composer.lock`. |
| Frontend | Node.js 22.12 atau lebih baru sesuai panduan frontend, beserta npm. `npm ci` memakai `package-lock.json`. Aplikasi menggunakan React, TypeScript, Vite, Tailwind CSS, dan Luxon. |
| Database | PostgreSQL 17 melalui Compose. Migrasi domain memakai fitur PostgreSQL seperti `btree_gist`, tipe JSONB, exclusion constraint, dan trigger. |
| Layanan luar | Akses registry Docker, Composer, dan npm diperlukan saat mengunduh dependensi. SMTP opsional untuk pengiriman email nyata. Pengujian lokal dapat menggunakan log Laravel. |

PHP, Composer, dan PostgreSQL tidak perlu dipasang langsung di Windows untuk jalur Docker ini. [Dockerfile](backend/Dockerfile) · [Compose](backend/compose.yaml) · [Composer](backend/composer.json) · [Dependensi frontend](frontend/package.json)

## Struktur proyek

| Lokasi | Isi |
|---|---|
| [frontend/src/](frontend/src/) | Halaman UI, rute hash di `main.tsx`, klien API di `api.ts`, zona dan format waktu di `time.ts`, serta pemberitahuan di `feedback.tsx`. |
| [frontend/vite.config.ts](frontend/vite.config.ts) | Server lokal dan preview, port 5173, serta proxy ke Laravel. |
| [backend/app/](backend/app/) | Controller, middleware, model pengguna, dan layanan penjadwalan, pertukaran, serta notifikasi. |
| [backend/routes/](backend/routes/) | `api.php` untuk REST `/api/v1`, `web.php` untuk halaman bawaan Laravel, serta `console.php` untuk demo dan scheduler. |
| [backend/bootstrap/app.php](backend/bootstrap/app.php) | Registrasi routing, middleware sesi Sanctum, dan respons kesalahan API. |
| [backend/config/](backend/config/) | Pengaturan aplikasi, database, sesi, dan email Laravel. |
| [backend/database/](backend/database/) | Migrasi skema, factory pengujian, dan seeder. |
| [backend/tests/](backend/tests/) | PHPUnit untuk unit dan fitur, serta worker uji konkurensi. |
| [docs/](docs/) | Kebutuhan, desain sistem, dan kontrak API. Cocokkan dokumen desain dengan kode ketika keduanya berbeda. |

`backend/resources/` dan `backend/package.json` berasal dari scaffold Laravel. Aplikasi React dijalankan dari `frontend/` dan tidak membutuhkan instalasi npm di folder backend. Aturan PostgreSQL dan konfigurasi Compose membuat jalur bootstrap Docker di bawah sesuai dengan skema proyek.

### Peta skema

- `businesses`, `departments`, dan `users` menyimpan usaha, lingkup departemen, dan akun. Email unik secara global dan relasi pengguna ke departemen harus berada dalam usaha yang sama.
- `shift_types`, `employee_qualifications`, `shift_assignments`, dan `system_settings` menyimpan katalog, kelayakan, jadwal berversi, dan kebijakan. Jadwal memakai `timestamptz` dan PostgreSQL menolak penugasan yang bertumpang tindih untuk karyawan yang sama.
- `shift_swap_requests`, `shift_swap_reservations`, dan `shift_swap_events` menyimpan permintaan, mengunci penggunaan penugasan selama menunggu, serta merekam perubahan status.
- `handover_reports` dan `handover_tasks` menyimpan satu laporan per shift keluar, referensi shift penerima, dan tugas. `audit_logs` serta `shift_swap_events` memiliki trigger yang menolak perubahan atau penghapusan riwayat.
- `account_links` menyimpan hash token serta tanggal kedaluwarsa. `work_notifications` menyimpan penerima, peristiwa, referensi, dan waktu baca. Tabel Laravel menangani sesi, cache, dan antrean sesuai driver.

Sumber skema adalah [migrasi](backend/database/migrations/), termasuk migrasi yang mengubah zona waktu bawaan dari `Asia/Bangkok` ke `Asia/Jakarta`.

## Instalasi

Buka Docker Desktop dan tunggu mesin Linux siap. Dari direktori induk tempat proyek akan disimpan, jalankan:

```powershell
git clone https://github.com/johannessitorus/GILIRAN.git
Set-Location GILIRAN
docker version
docker compose version
node --version
npm.cmd --version
```

Buat file environment lokal dan siapkan backend. Blok ini untuk instalasi pertama. Jalankan `key:generate` ketika `APP_KEY` masih kosong. Pertahankan kunci yang sudah dipakai agar sesi dan data terenkripsi lama tetap dapat dibaca.

```powershell
if (-not (Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
docker compose -f backend/compose.yaml config --quiet
docker compose -f backend/compose.yaml build api
docker compose -f backend/compose.yaml run --rm api composer install
docker compose -f backend/compose.yaml run --rm api php artisan key:generate
```

Siapkan frontend dari root repository:

```powershell
Push-Location frontend
npm.cmd ci
Pop-Location
```

`npm.cmd` menjalankan npm di Windows, termasuk saat kebijakan PowerShell memblokir shim `npm.ps1`. Hentikan urutan jika build image, Composer, atau npm gagal, lalu lihat bagian [Troubleshooting](#troubleshooting).

## Konfigurasi environment

Edit `backend/.env` yang disalin dari [contoh environment](backend/.env.example). Git mengabaikan file lokal tersebut. Gunakan contoh tanpa rahasia ini sebagai acuan nilai untuk lingkungan lokal:

```dotenv
APP_ENV=local
APP_DEBUG=true
APP_KEY=
APP_URL=http://localhost:8000
FRONTEND_URL=http://localhost:5173
SESSION_DRIVER=database
SESSION_DOMAIN=null
SESSION_SECURE_COOKIE=false
MAIL_MAILER=log
MAIL_FROM_ADDRESS=hello@example.com
MAIL_FROM_NAME=GILIRAN
```

`APP_KEY=` di atas adalah nilai awal sebelum `key:generate`. Pertahankan hasil yang sudah dibuat oleh Artisan. Compose menetapkan driver `pgsql`, host `db`, database `giliran`, dan pasangan kredensial lokal pada kedua layanan. Compose juga menetapkan `SESSION_DRIVER`, `SESSION_SECURE_COOKIE`, `SANCTUM_STATEFUL_DOMAINS`, `APP_URL`, dan `FRONTEND_URL`. Nilai dari Compose tersebut dipakai container walaupun file `.env` memuat nilai berbeda. Contoh Laravel memuat SQLite, tetapi migrasi GILIRAN membutuhkan PostgreSQL. [Konfigurasi Compose](backend/compose.yaml)

| Variabel | Kegunaan dalam setup ini |
|---|---|
| `APP_NAME`, `APP_ENV`, `APP_KEY`, `APP_DEBUG` | Nama internal Laravel, lingkungan, kunci untuk enkripsi, dan detail kesalahan. `giliran:demo` memerlukan `local`. Matikan debug pada lingkungan yang dapat diakses publik. |
| `APP_URL`, `FRONTEND_URL` | Alamat backend dan alamat dasar tautan akun. Tautan menggunakan hash `#verify-owner`, `#accept-invite`, atau `#reset-password` pada frontend. |
| `APP_LOCALE`, `APP_FALLBACK_LOCALE`, `APP_FAKER_LOCALE` | Bahasa Laravel, bahasa cadangan, dan lokal data pengujian. Zona kalender ditentukan oleh `system_settings.organization_timezone`, bukan nilai locale. |
| `APP_MAINTENANCE_DRIVER`, `APP_MAINTENANCE_STORE`, `PHP_CLI_SERVER_WORKERS` | Penyimpanan status maintenance dan pengaturan opsional worker server PHP lokal. Pakai nilai template untuk setup standar. |
| `BCRYPT_ROUNDS` | Biaya hashing kata sandi. |
| `LOG_CHANNEL`, `LOG_STACK`, `LOG_DEPRECATIONS_CHANNEL`, `LOG_LEVEL` | Kanal log aktif, anggota kanal stack, kanal deprecation, dan ambang level log. Kombinasi bawaan `stack` dan `single` menulis ke `storage/logs/laravel.log`. |
| `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Driver, host, port, nama database, dan akses PostgreSQL. Port internal bawaan adalah 5432. Bila mengubah kredensial lokal atau target database, cocokkan pengaturan API dengan server PostgreSQL. Jangan menetapkan `DB_URL` yang menunjuk ke database lain saat memakai profil ini. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Variabel layanan `db` di Compose. Image memakainya saat menginisialisasi volume kosong. Mengubahnya kemudian tidak mengubah akun atau database pada volume yang sudah ada. |
| `SESSION_DRIVER`, `SESSION_LIFETIME`, `SESSION_ENCRYPT`, `SESSION_PATH`, `SESSION_DOMAIN`, `SESSION_SECURE_COOKIE` | Menentukan penyimpanan sesi, masa sesi dalam menit, enkripsi payload, path dan domain kuki, serta kebutuhan HTTPS. Profil lokal memakai sesi database dan kuki HTTP pada loopback. |
| `SANCTUM_STATEFUL_DOMAINS` | Host dan port frontend yang boleh memakai autentikasi berbasis sesi. Cantumkan alamat frontend yang benar jika menyiapkan profil Compose lain. |
| `CACHE_STORE`, `CACHE_PREFIX`, `QUEUE_CONNECTION`, `FILESYSTEM_DISK`, `BROADCAST_CONNECTION` | Driver cache, awalan cache, driver antrean, disk, dan broadcast Laravel. Cache dan antrean bawaan menggunakan database. Email akun dikirim saat permintaan diproses dan notifikasi kerja dibaca dari database. Tidak ada worker antrean atau server WebSocket yang diperlukan untuk alur standar ini. |
| `MAIL_MAILER`, `MAIL_SCHEME`, `MAIL_HOST`, `MAIL_PORT` | Transport email dan parameter koneksi. Gunakan `log` untuk pengujian lokal. Untuk SMTP isi skema, host, dan port berdasarkan layanan pengirim. |
| `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | Kredensial SMTP, alamat pengirim, dan nama tampilan. Atur rahasia hanya pada file lokal atau penyimpanan rahasia deployment. Nama bawaan pengirim adalah **GILIRAN**. |
| `MEMCACHED_HOST`, `REDIS_CLIENT`, `REDIS_HOST`, `REDIS_PASSWORD`, `REDIS_PORT` | Opsi Laravel jika driver terkait dipilih. Layanan tersebut tidak diperlukan untuk Compose bawaan. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, `AWS_USE_PATH_STYLE_ENDPOINT` | Opsi scaffold AWS. Biarkan kosong atau pada nilai bawaan jika tidak mengaktifkan layanan tersebut. |
| `VITE_APP_NAME` | Variabel scaffold di template backend. Antarmuka React GILIRAN tidak membacanya. Tidak ada variabel URL API yang wajib diisi di frontend untuk profil standar. |

### Email lokal dan SMTP

Dengan `MAIL_MAILER=log`, tautan akun ditemukan di log container sesudah permintaan dikirim. Jalankan sesudah API siap:

```powershell
docker compose -f backend/compose.yaml exec -T api tail -n 100 /srv/giliran/storage/logs/laravel.log
```

Log dapat memuat tautan aktivasi atau reset yang masih berlaku. Jangan bagikan keluaran mentah. Setelah restart atau recreate, pesan lama pada direktori `tmpfs` hilang. Minta tautan baru jika perlu.

Untuk SMTP sungguhan, ubah `MAIL_MAILER=smtp`, isi parameter penyedia, lalu restart API. Dengan profil Compose ini, tautan tetap menuju `localhost:5173`, sehingga browser penerima harus bisa mengakses frontend tersebut. Untuk deployment, sajikan hasil build frontend dan rute `/api` serta `/sanctum` dari origin HTTPS yang sama. Gunakan konfigurasi deployment yang menetapkan `FRONTEND_URL` publik, domain stateful yang benar, sesi database, dan kuki Secure. Repository tidak menyertakan konfigurasi deployment publik siap pakai. [Konfigurasi mailer](backend/config/mail.php) · [Pembentukan URL akun](backend/app/Http/Controllers/AccountController.php)

## Setup database

Compose menginisialisasi database `giliran` ketika volume `postgres_data` masih kosong. Pastikan layanan sehat, lalu jalankan migrasi. Perintah `db:seed` tersedia, tetapi `DatabaseSeeder` saat ini tidak membuat data. Gunakan perintah demo pada bagian [Akun demo](#akun-demo) untuk membuat akun uji.

```powershell
docker compose -f backend/compose.yaml up -d --wait db
docker compose -f backend/compose.yaml exec -T db pg_isready -U giliran -d giliran
docker compose -f backend/compose.yaml run --rm api php artisan migrate
docker compose -f backend/compose.yaml run --rm api php artisan migrate:status
```

`pg_isready` memeriksa kesiapan PostgreSQL. `migrate:status` memeriksa bahwa Laravel dapat membuka database yang benar dan membaca status migrasinya. Saat menarik perubahan proyek, jalankan `migrate` lagi. Jangan menggunakan reset untuk pembaruan rutin.

**Reset bersifat destruktif.** Hanya untuk database lokal yang boleh dikosongkan, buat cadangan jika dibutuhkan lalu jalankan perintah berikut. `migrate:fresh` menghapus tabel dan seluruh isinya, termasuk akun, jadwal, sesi, notifikasi, dan audit.

```powershell
docker compose -f backend/compose.yaml stop api
docker compose -f backend/compose.yaml run --rm api php artisan migrate:fresh
docker compose -f backend/compose.yaml run --rm api php artisan giliran:demo
docker compose -f backend/compose.yaml up -d api
```

## Menjalankan aplikasi

Setelah dependensi dan migrasi siap, jalankan backend. Compose menunggu healthcheck database sebelum memulai API. API menyalin source dan `vendor` dari `/app` ke `/srv/giliran`, baru kemudian menjalankan server PHP. Status container **Up** dapat muncul selama penyalinan.

```powershell
docker compose -f backend/compose.yaml up -d
docker compose -f backend/compose.yaml ps
docker compose -f backend/compose.yaml logs --tail 30 api
curl.exe -sS --max-time 5 -o NUL -w '%{http_code}' http://localhost:8000/up
```

Cari pesan `Server running` di log atau ulangi pemeriksaan `/up` sampai memperoleh HTTP 200. Backend memakai `http://localhost:8000` di komputer lokal. Rute `/` pada port backend menampilkan halaman Laravel. Port PostgreSQL 5432 hanya tersedia di jaringan kontainer pada Compose bawaan.

Pada terminal kedua dari root repository:

```powershell
Set-Location frontend
npm.cmd run dev
```

Buka [http://localhost:5173/](http://localhost:5173/). Frontend memakai origin itu untuk cookie sesi dan meneruskan `/api` serta `/sanctum` ke `127.0.0.1:8000`. Gunakan ejaan host `localhost` secara konsisten ketika bekerja di browser.

### Scheduler

Compose tidak memulai scheduler sebagai layanan terpisah. Jika ingin menyelesaikan penugasan yang sudah berakhir dan menutup pertukaran yang kedaluwarsa otomatis setiap menit, jalankan pada terminal ketiga dari root:

```powershell
docker compose -f backend/compose.yaml exec -T -w /srv/giliran api php artisan schedule:list
docker compose -f backend/compose.yaml exec -w /srv/giliran api php artisan schedule:work
```

Berhentikan scheduler dengan `Ctrl+C`. API tetap memeriksa tenggat pertukaran saat tindakan yang relevan masuk. [Perintah terjadwal](backend/routes/console.php)

Hentikan Vite dengan `Ctrl+C` di terminal frontend. Dari root, jalankan `docker compose -f backend/compose.yaml stop` untuk menghentikan layanan Docker. `down` juga menghapus kontainer dan jaringan Compose. Gunakan tanpa `-v` jika ingin mempertahankan volume data.

## Akun demo

Dari root setelah migrasi, buat akun uji pada database lokal:

```powershell
docker compose -f backend/compose.yaml run --rm api php artisan giliran:demo
```

| Alamat demo | Peran |
|---|---|
| `admin@giliran.test` | Owner (`ADMIN`) |
| `supervisor@giliran.test` | Supervisor |
| `employee@giliran.test` | Karyawan |

Perintah hanya berjalan pada `APP_ENV=local`. Perintah membuat departemen **Operasional Demo** dan tipe **Pagi**, serta menampilkan kata sandi acak bagi akun yang baru dibuat. Pemanggilan ulang tidak mereset kata sandi akun yang sudah ada. Satu akun Karyawan cukup untuk melihat kalender. Untuk mendemokan tukar shift, undang akun Karyawan kedua ke departemen yang sama. Jika ingin mendemokan pendaftaran usaha dari awal, ikuti skenario terpisah di [SYSTEM_WALKTHROUGH.md](SYSTEM_WALKTHROUGH.md). [Implementasi perintah demo](backend/routes/console.php) · [Seeder bawaan](backend/database/seeders/DatabaseSeeder.php)

## Pengujian dan validasi

### Pemeriksaan Laravel dan HTTP

Jalankan setelah API siap melalui origin yang sama dengan Vite. Gunakan perintah di bawah dari root proyek:

```powershell
curl.exe -sS --max-time 5 -o NUL -w '%{http_code}' http://localhost:5173/
curl.exe -sS --max-time 5 -o NUL -w '%{http_code}' -H 'Accept: application/json' http://localhost:5173/api/v1/auth/me
curl.exe -sS --max-time 5 -o NUL -w '%{http_code}' -H 'Referer: http://localhost:5173/' http://localhost:5173/sanctum/csrf-cookie
docker compose -f backend/compose.yaml exec -T -w /srv/giliran api php artisan route:list --path=api/v1
```

Hasil yang diharapkan berturut-turut adalah HTTP 200, 401, dan 204. Respons 401 pada `auth/me` normal tanpa sesi. Browser mengambil kuki CSRF sebelum permintaan tulis lalu mengirim `X-XSRF-TOKEN` bersama kuki sesi. Login memakai sesi Sanctum. Untuk klien HTTP lain, gunakan penyimpanan kuki dan `Origin` atau `Referer` yang sesuai dengan frontend. Permintaan JSON tulis dengan badan harus berupa objek JSON.

| Kelompok | Rute API yang tersedia, relatif terhadap `/api/v1` |
|---|---|
| Akun | `POST /auth/register`, `/auth/forgot-password`, `/auth/invitations`, `/auth/links/{purpose}`, `/auth/login`, `/auth/logout`. `GET /auth/me`. |
| Direktori dan penugasan | `GET` daftar dan detail untuk `/departments`, `/users`, serta `/assignments`. `POST` koleksi untuk membuat dan `PATCH` detail untuk memperbarui. `POST /assignments/{id}/cancel`, `GET /shift-types`. |
| Tukar shift | `GET /swaps`, `GET /swaps/{id}`, `POST /swaps`, `POST /swaps/{id}/{action}` dengan `accept`, `peer-reject`, `approve`, `reject`, atau `cancel`. |
| Serah terima | `GET /handovers`, `GET /handovers/{id}`, `POST /handovers`, `PATCH /handovers/{id}`, dan `POST /handovers/{id}/{action}` dengan `adopt`, `submit`, atau `acknowledge`. Tugas memakai `POST /handovers/{id}/tasks` serta `PATCH` atau `DELETE /handovers/{id}/tasks/{taskId}`. |
| Audit dan notifikasi | `GET /audit-logs`, `GET /notifications`, `POST /notifications/{id}/read`. |

[Definisi rute](backend/routes/api.php) · [Kontrak dan skenario penerimaan](docs/03_api_and_acceptance.md)

### Unit test dan integration test

Unit test dapat dijalankan langsung. Tes fitur memakai migrasi PostgreSQL dan membangun ulang skema. Buat database khusus dengan awalan `giliran_test`. Jangan arahkan suite ke database `giliran` yang berisi data kerja.

```powershell
docker compose -f backend/compose.yaml exec -T -w /srv/giliran api php artisan test --testsuite=Unit

$testDb = 'giliran_test_' + [guid]::NewGuid().ToString('N').Substring(0, 12)
docker compose -f backend/compose.yaml exec -T db createdb -U giliran $testDb
if ($LASTEXITCODE -ne 0) { throw 'Gagal membuat database tes.' }

try {
    docker compose -f backend/compose.yaml exec -T -w /srv/giliran -e "DB_DATABASE=$testDb" -e SESSION_DRIVER=array api php artisan test
    if ($LASTEXITCODE -ne 0) { throw 'Suite PHPUnit gagal.' }
} finally {
    docker compose -f backend/compose.yaml exec -T db dropdb -U giliran $testDb
}
```

Jika belum menjalankan API, alternatif setelah Docker dan `vendor` siap adalah `docker compose -f backend/compose.yaml run --rm -e "DB_DATABASE=$testDb" -e SESSION_DRIVER=array api php artisan test`, dengan database tes yang sudah dibuat. Unit test, fitur, dan pengujian konkurensi terdaftar di [phpunit.xml](backend/phpunit.xml) serta [tests/](backend/tests/).

### Pemeriksaan gaya, build, dan smoke test browser

```powershell
docker compose -f backend/compose.yaml exec -T -w /srv/giliran api php vendor/bin/pint --test

Push-Location frontend
npm.cmd run build
Pop-Location
```

Pint dengan `--test` melaporkan gaya kode PHP dan tidak memformat file. Frontend tidak menyediakan skrip lint tersendiri. `npm.cmd run build` menjalankan pemeriksaan TypeScript dan membuat `frontend/dist` melalui Vite.

Frontend menyediakan `npm.cmd run test:e2e` untuk pengujian antarmuka dengan respons API simulasi dan `npm.cmd run test:e2e:local` untuk pengujian lintas peran dengan Laravel dan PostgreSQL terisolasi. Ikuti [panduan Playwright](frontend/README.md#pengujian-playwright) untuk memasang browser dan menyiapkan layanan uji. Gunakan [walkthrough](SYSTEM_WALKTHROUGH.md#demonstrasi-dari-pendaftaran-sampai-audit) saat pemeriksaan manual.

## Troubleshooting

| Gejala | Pemeriksaan atau pemulihan |
|---|---|
| `no configuration file provided` atau path `backend/backend/compose.yaml` | Seluruh contoh memakai `-f backend/compose.yaml` dari root. Jika sudah di folder `backend`, gunakan `docker compose` tanpa awalan path tersebut. |
| Docker daemon tidak dapat dihubungi | Buka Docker Desktop, aktifkan mesin Linux, dan periksa `docker version`. Bila instalasi image gagal mengunduh layer, periksa jaringan dan koneksi registry sebelum mengulang `build api`. |
| Composer atau npm gagal | Untuk Composer, gunakan image API agar versi PHP dan ekstensi sesuai. Untuk npm, cek `node --version`, jalankan di `frontend`, dan gunakan `npm.cmd ci` jika PowerShell memblokir `npm.ps1`. |
| Laravel melaporkan kunci aplikasi kosong | Pastikan `backend/.env` ada. Jika `APP_KEY` kosong, buat dengan `docker compose -f backend/compose.yaml run --rm api php artisan key:generate` lalu restart API. |
| PostgreSQL menolak koneksi | Periksa `docker compose -f backend/compose.yaml ps` dan `pg_isready`. Gunakan host `db` dari dalam kontainer. Pastikan Compose menunjuk ke volume dan database yang benar, terutama jika kredensial volume pernah diubah. |
| Migrasi gagal dengan galat dialek atau ekstensi | Pastikan Laravel memakai `pgsql` dan PostgreSQL 17 dalam Compose. Jalankan `migrate:status`, periksa error migrasi, dan pastikan target mengizinkan ekstensi `btree_gist`. Jangan mereset database kerja untuk mengatasi galat ini. |
| Port 8000 atau 5173 sudah dipakai | Jalankan `Get-NetTCPConnection -LocalPort 8000,5173 -State Listen` untuk menemukan proses pemilik port. Hentikan layanan yang memang boleh dihentikan, atau sesuaikan port dan semua alamat terkait dalam konfigurasi pengembangan. Vite memakai `strictPort`, sehingga tidak pindah port otomatis. |
| Vite melaporkan `socket hang up`, HTTP 500, atau proxy error | Periksa `http://localhost:8000/up`. Tunggu penyalinan berkas selesai sampai log menampilkan `Server running`. Jika gagal, cek `docker compose -f backend/compose.yaml logs --tail 50 api` dan keberadaan `backend/vendor/autoload.php`. |
| Source atau `.env` backend diubah tetapi tidak terlihat | Jalankan `docker compose -f backend/compose.yaml restart api` agar salinan `/srv/giliran` dibuat ulang. Jika cache konfigurasi pernah dibuat di salinan sumber, jalankan `docker compose -f backend/compose.yaml run --rm api php artisan config:clear` sebelum restart. |
| HTTP 401 saat masuk atau HTTP 419 saat menyimpan | HTTP 401 tanpa sesi normal. Jika terjadi saat login, cek email, kata sandi, status aktif, dan aktivasi akun. Untuk 419, pakai URL frontend yang sama, muat ulang halaman, dan cek domain stateful serta pengaturan kuki. Jika ada 429, tunggu sebelum mencoba lagi. |
| Email aktivasi tidak muncul atau tautan menunjuk ke host yang keliru | Periksa `MAIL_MAILER`, cari tautan di log bila memakai `log`, atau periksa konfigurasi dan autentikasi penyedia SMTP. Sesuaikan `FRONTEND_URL` pada lingkungan container. Tautan yang sudah digunakan atau kedaluwarsa memerlukan permintaan baru. |
| Kalender tetap terjadwal setelah shift berakhir | Jalankan scheduler yang ditunjukkan di atas. Di Compose, pekerjaan penutupan dan kedaluwarsa tidak dijalankan oleh proses API sendiri. |

## Mulai cepat

Untuk checkout yang sudah memiliki kunci aplikasi, `vendor`, dan `node_modules`, jalankan dari root:

```powershell
docker compose -f backend/compose.yaml up -d --wait db
docker compose -f backend/compose.yaml run --rm api php artisan migrate
docker compose -f backend/compose.yaml up -d api
docker compose -f backend/compose.yaml logs --tail 30 api
```

Tunggu API siap. Jika belum punya akun, buat akun demo atau lakukan aktivasi Owner. Pada terminal lain dari root, jalankan:

```powershell
Set-Location frontend
npm.cmd run dev
```

Buka [http://localhost:5173/](http://localhost:5173/).

## Cakupan verifikasi panduan

Pemeriksaan dilakukan pada checkout Windows yang sudah memiliki dependensi. Perintah Compose untuk validasi konfigurasi, status, kesiapan database, daftar rute dan scheduler, status migrasi, unit test, serta Pint dijalankan. Migrasi pada database kosong dan pembuatan ketiga akun demo berhasil. Suite PHPUnit lulus dengan 19 tes dan 276 assertion pada PostgreSQL sementara. Vite dev server, proxy, serta langkah TypeScript dan Vite build diuji melalui binary proyek dan Node lokal. Pint menemukan satu file yang belum memenuhi standar format, `backend/tests/Feature/BusinessAccountsTest.php`.

Clone bersih, build ulang image dari registry, pengunduhan ulang seluruh dependensi, pemanggilan skrip melalui `npm.cmd`, pembuatan ulang kunci lokal, reset database, eksekusi scheduler terus-menerus, dan deployment HTTPS diperiksa melalui repository atau konfigurasi tanpa dijalankan ulang. Uji HTTP ini memakai sesi anonim. Walkthrough adalah prosedur demo dan tidak mencatat hasil E2E browser pada putaran dokumentasi ini. Pengiriman SMTP ke penerima sungguhan juga tidak diuji pada putaran ini.
