# Frontend GILIRAN

Frontend React, TypeScript, dan Tailwind untuk login, kalender shift mingguan, dan pengelolaan penugasan.

## Menjalankan secara lokal

Siapkan [backend Laravel](../backend/README.md) dengan Docker Compose dan akun demo. Jika API sudah berjalan dari konfigurasi lama, jalankan kembali `docker compose up -d` di folder backend agar konfigurasi Sanctum diterapkan.

Dengan Node.js 22.12+ dan npm, jalankan dari folder `frontend`.

```powershell
npm ci
npm run dev
```

Buka `http://localhost:5173`. Vite meneruskan `/api` dan `/sanctum` ke backend lokal di port 8000.

- Karyawan melihat shift miliknya.
- Supervisor melihat kalender tim dan bisa menambah, mengubah, atau membatalkan penugasan yang diizinkan API.
- Admin melihat kalender organisasi dan dapat menyaringnya berdasarkan departemen.
- Di halaman masuk, calon Owner dapat mendaftarkan usaha dan mengaktifkannya
  lewat Email. Di menu Kelola usaha, Owner dapat menambah cabang atau departemen
  serta mengundang Supervisor dan Karyawan. Gunakan Lupa kata sandi untuk
  meminta tautan reset melalui Email.
- Di menu Tukar shift, karyawan dapat mengajukan pertukaran dengan rekan satu
  departemen, menanggapi permintaan masuk, dan membatalkan pengajuan yang masih
  menunggu. Supervisor memutuskan permintaan yang sudah diterima rekan. Admin
  dapat membaca permintaan dan riwayatnya.
- Di menu Serah terima, karyawan pemilik shift keluar dapat membuat, mengubah,
  mengambil alih, dan mengirim draf. Pemilik terkini shift penerima dapat
  mengakui laporan setelah shiftnya dimulai. Owner dan Supervisor dapat
  membaca laporan dalam lingkup akses masing-masing.
- Pemilik draf dapat menambah, mengubah, atau menghapus tugas tindak lanjut.
  Setelah laporan dikirim, pemilik shift penerima atau Supervisor yang
  berwenang dapat mengubah status tugas. Mengakui laporan tidak mengubah status tugas.
- Di Riwayat audit, Owner dan Supervisor dapat melihat tindakan, hasil, pelaku,
  serta rincian perubahan dalam lingkup usaha atau departemennya.
- Menu Notifikasi menampilkan permintaan tukar shift, keputusan, serta
  pengiriman dan pengakuan serah terima untuk pengguna yang terkait. Dari
  menu ini, pengguna dapat membuka rincian dan menandai notifikasi sebagai dibaca.

Jalankan `npm run build` untuk memeriksa tipe TypeScript dan menghasilkan `dist/`. Di lingkungan produksi, sajikan `dist/`, API, dan rute CSRF dari origin HTTPS yang sama. Konfigurasikan domain stateful Sanctum dan kuki Secure pada backend.

## Pengujian Playwright

Dari folder `frontend`, pasang dependensi dan Chromium, lalu jalankan pengujian antarmuka.

```powershell
npm.cmd ci
npx.cmd playwright install chromium --only-shell
npm.cmd run test:e2e
```

Playwright menjalankan Vite pada `localhost:5174`. Pengujian antarmuka memakai respons API simulasi untuk menguji kondisi memuat, kosong, gagal, dan pemulihan, serta tampilan sempit dan fokus dialog.

### Alur lintas peran dengan Laravel

Dari root proyek, siapkan dependensi Laravel dan `backend/.env` sesuai [panduan setup](../SETUP.md). Jalankan API dan PostgreSQL dalam proyek Docker terpisah agar tes tidak memakai database pengembangan harian.

```powershell
docker compose -p giliran-e2e -f backend/compose.yaml up -d --wait db
$dbUji = 'giliran_test_browser_' + [guid]::NewGuid().ToString('N').Substring(0, 12)
docker compose -p giliran-e2e -f backend/compose.yaml exec -T db createdb -U giliran $dbUji
if ($LASTEXITCODE -ne 0) { throw 'Database uji gagal dibuat.' }
docker compose -p giliran-e2e -f backend/compose.yaml run --rm -d --name giliran-e2e-api -p 127.0.0.1:8002:8000 -e "DB_DATABASE=$dbUji" -e MAIL_MAILER=log -e SANCTUM_STATEFUL_DOMAINS=localhost:5174 -e FRONTEND_URL=http://localhost:5174 -e GILIRAN_E2E_FIXTURES=1 -e LOG_CHANNEL=single api
```

Setelah `curl.exe --fail http://127.0.0.1:8002/up` berhasil, jalankan migrasi dan tes dari root.

```powershell
docker exec -w /srv/giliran giliran-e2e-api php artisan migrate --force
npm.cmd --prefix frontend run test:e2e:local
```

Tes membuat usaha dan akun fiktif dari browser, mengambil tautan akun dari log, serta menguji penjadwalan WIB, keputusan pertukaran, pelaporan, tugas, dan audit. Fixture menyiapkan tipe shift dan dua penugasan lampau untuk memeriksa pengakuan penerimaan tanpa menunggu shift dimulai. Untuk menguji kedaluwarsa, fixture memundurkan waktu permintaan milik akun uji. Gunakan database khusus dengan awalan `giliran_test`. Jika pengulangan langsung terkena batas percobaan API, tunggu satu menit sebelum menjalankan ulang.

Jika Playwright tidak dapat mengelola proses Vite pada Windows, jalankan Vite uji dari folder `frontend` pada terminal terpisah.

```powershell
$env:GILIRAN_E2E_API_URL = 'http://127.0.0.1:8002'
npm.cmd run dev -- --port 5174 --strictPort
```

Dari terminal kedua di folder `frontend`, gunakan `$env:GILIRAN_E2E_REUSE_SERVER = '1'` sebelum menjalankan skrip Playwright. Hentikan Vite uji dengan `Ctrl+C` setelah selesai.

Untuk menghentikan layanan uji, jalankan dari root.

```powershell
docker stop giliran-e2e-api
docker compose -p giliran-e2e -f backend/compose.yaml down
```
