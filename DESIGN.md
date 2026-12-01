# Arah visual GILIRAN

GILIRAN adalah ruang kerja untuk Owner, Supervisor, dan Karyawan. Dalam sekali pandang, pengguna perlu tahu shift mana yang terkait, siapa yang perlu bertindak, dan keputusan apa yang sudah tercatat.

**Arah desain** · Layar operasional yang tenang, dengan hierarki berdasarkan waktu, status, dan tindakan. **ENERGY 1 / RHYTHM 2 / MOTION 1.**

- **ENERGY 1.** Gunakan permukaan terang, teks gelap, dan satu aksen biru supaya informasi shift tetap dominan.
- **RHYTHM 2.** Pertahankan kerangka navigasi dan judul yang konsisten. Susun isi sesuai tugas, seperti kalender per hari, antrean dan rincian, atau catatan kronologis.
- **MOTION 1.** Gunakan perubahan warna dan garis fokus sebagai umpan balik langsung. Muat data dengan teks status dan tampilkan perubahan tanpa animasi dekoratif.

## Warna, tipografi, dan hierarki

| Elemen | Arah dan alasan |
| --- | --- |
| **Palet** | Gunakan latar kerja `#f3f6fb`, panel putih, dan teks utama `#182943`. Aksen biru menandai tindakan utama, navigasi aktif, dan fokus. Hijau, merah, dan netral dipakai untuk makna status. Sertakan label teks agar status tetap terbaca tanpa warna. |
| **Tipografi** | Gunakan sans serif agar jadwal, formulir, dan label status mudah dipindai. CSS saat ini menyebut Inter, lalu `system-ui` dan `sans-serif`. Repository belum memuat berkas font Inter, sehingga font sistem dapat dipakai. Gunakan judul untuk orientasi dan huruf tebal untuk label yang memang penting. |
| **Jarak dan bentuk** | Gunakan batas yang konsisten untuk membedakan panel, jarak antarbagian untuk memisahkan pekerjaan, dan jarak lebih rapat di dalam satu shift atau laporan. Sudut panel lebih lebar daripada sudut kontrol. Bentuk kapsul dipakai pada label status. |
| **Elevasi** | Jadikan dialog sebagai lapisan yang paling terlihat. Layar masuk saat ini memakai gradien radial, dan sejumlah panel memakai bayangan ringan. Keduanya masih perlu dievaluasi dalam temuan audit 10. |
| **Elemen berulang** | Pertahankan urutan identitas shift, waktu, status, dan tindakan pada bagian yang relevan. Monogram G dan biru membantu orientasi antarhalaman. |

## Susunan menurut halaman

| Halaman | Fokus utama |
| --- | --- |
| **Masuk dan akun** | Formulir menjadi pusat perhatian. Judul menamai tindakan yang sedang dilakukan, seperti aktivasi Owner atau penerimaan undangan. |
| **Jadwal** | Minggu aktif dan hari kerja menjadi acuan. Tampilkan waktu dalam format 24 jam dan cantumkan zona waktu di kalender. Jadwal lokal memakai WIB. Pertahankan status dan aksi edit atau batal dekat penugasan yang bersangkutan. |
| **Tukar shift** | Daftar membantu pengguna menemukan permintaan. Rincian menampilkan pasangan shift, status keputusan, dan tindakan yang tersedia bagi perannya. |
| **Serah terima** | Rincian mengutamakan shift keluar, shift penerima, isi laporan, dan tugas lanjutan. Beri teks khusus ketika suatu bagian belum diisi. |
| **Notifikasi dan riwayat audit** | Susun aktivitas secara kronologis. Cantumkan tindakan, waktu, dan tautan atau rincian yang membantu pengguna menindaklanjuti entri. |
| **Kelola usaha** | Pisahkan pengelolaan cabang atau departemen dari formulir undangan. Jelaskan syarat yang belum terpenuhi jika undangan belum bisa dikirim. |

## Layar kecil dan aksesibilitas

- Tumpuk daftar dan rincian ketika lebar layar terbatas. Nama departemen, usaha, dan pengguna yang panjang harus bisa membungkus.
- Beri kontrol yang sering dipakai area sentuh minimal 44 × 44 px, label yang jelas, dan fokus keyboard yang terlihat. Setelah dialog ditutup, arahkan fokus ke pemicu atau ke judul jika baris asal berubah.
- Letakkan pemberitahuan tindakan di dalam alur halaman agar tombol tetap bisa ditekan. Pertahankan pengumuman status untuk pembaca layar.
- Tunjukkan kondisi memuat, kosong, dan gagal dengan teks. Sertakan langkah pemulihan jika pengguna bisa melakukannya.
- Periksa perubahan di Chromium pada lebar yang relevan. Gunakan 320 px dan nama panjang untuk mendeteksi overflow, lalu uji keyboard pada dialog atau aksi yang berubah.

Rujukan implementasi [CSS](frontend/src/style.css), [navigasi](frontend/src/main.tsx), [kalender](frontend/src/schedule.tsx), dan [pengujian frontend](frontend/tests/frontend.spec.mjs).
