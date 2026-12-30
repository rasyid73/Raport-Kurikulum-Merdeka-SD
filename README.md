# Raport Merdeka

Aplikasi web manajemen penilaian, pengolahan rapor, kelulusan, dan administrasi akademik berbasis **Kurikulum Merdeka**. Mendukung arsitektur multi-sekolah (berbasis NPSN/Kode Sekolah), sinkronisasi *real-time* lintas perangkat dengan *auto-save cloud*, cetak rapor/dokumen kelulusan ke PDF, serta integrasi Web Service Dapodik dua arah dan asisten rekomendasi rapor berbasis AI.

---

## Fitur Utama

### 1. Multi-Sekolah & Kontrol Akses Berbasis Peran (RBAC)
- **Isolasi Data Multi-Tenant**: Setiap sekolah memiliki ruang kerja terpisah berdasarkan **NPSN / Kode Sekolah** (dapat mendaftarkan sekolah baru langsung dari halaman login atau menggunakan ruang utama `DEFAULT`).
- **Tiga Peran Pengguna**:
  - **Administrator Sekolah**: Akses penuh ke profil sekolah, manajemen data guru & murid, mata pelajaran & TP, bobot nilai, arsip tahun pelajaran, kenaikan kelas, sinkronisasi Dapodik, backup & restore, serta reset sandi akun guru/murid.
  - **Guru / Wali Kelas**: Login menggunakan **NIP / NUPTK / NIK** (atau akun Google terdaftar). Akses terkunci sesuai kelas/rombel atau mata pelajaran ampuan untuk input nilai, kokurikuler, absensi, ekskul, leger, dan cetak rapor.
  - **Murid / Alumni**: Login menggunakan **NISN** untuk melihat laporan nilai, leger pribadi, dokumen kelulusan/ijazah (Kelas VI), dan mengubah kata sandi pribadi.

### 2. Pengolahan Nilai & Kurikulum Merdeka
- **Data Master Sekolah**: Pengelolaan data guru (format nama **besar kecil** otomatis yang menjaga ejaan tanda petik & gelar akademik, misalnya `Nur Ayu Qona'ah, S.Pd.SD.`), data murid (termasuk impor/ekspor Excel), serta Mata Pelajaran & Tujuan Pembelajaran (TP).
- **Input Nilai Sumatif & SAS**: Penilaian berbasis Tujuan Pembelajaran (TP), Non-Tes, dan Sumatif Akhir Semester (SAS) dengan pembobotan fleksibel serta impor/ekspor template Excel.
- **Nilai Kokurikuler**: Pengelolaan dimensi Profil Lulusan dan Kebiasaan Anak Indonesia Hebat (KAIH) dengan penyusunan deskripsi otomatis.
- **Ekstrakurikuler & Absensi**: Pencatatan keikutsertaan ekskul, ketidakhadiran (Sakit, Izin, Alfa), dan catatan perkembangan wali kelas.
- **Leger Nilai & Ranking**: Rekapitulasi nilai seluruh mata pelajaran, rata-rata, peringkat kelas, dan ekspor leger ke Excel/PDF.
- **Kelulusan & Ijazah (Kelas Akhir)**: Pengolahan nilai rapor + ASAJ, status kelulusan, nomor SKL/Ijazah/Sertifikat Karakter, serta cetak SKL, Transkrip Nilai, dan Sertifikat Karakter.

### 3. Sinkronisasi Real-Time & Auto-Save Cloud
- **Auto-Save Otomatis**: Setiap perubahan nilai, absensi, profil sekolah, kokurikuler, maupun pengaturan otomatis tersimpan ke penyimpanan lokal dan langsung tersinkron ke server cloud tanpa perlu klik tombol simpan manual.
- **Sinkronisasi Lintas Perangkat (WebSocket)**: Perubahan oleh guru atau admin disiarkan secara *real-time* ke perangkat lain pada sekolah yang sama, dilengkapi deteksi revisi & pencegahan konflik data.
- **Dukungan Offline & Retry Otomatis**: Perubahan tetap tersimpan aman di perangkat saat koneksi terputus dan disinkronkan ulang otomatis ketika koneksi kembali pulih, termasuk *flush* latar belakang saat tab atau aplikasi ditutup.

### 4. Cetak Raport, Notifikasi & Saran AI
- **Cetak Raport PDF & ZIP**: Cetak halaman Sampul, Identitas Sekolah/Siswa, dan Raport Kurikulum Merdeka dalam format PDF satuan maupun paket arsip `.zip` (`NAMA_NISN.pdf`) untuk satu kelas penuh.
- **Saran Deskriptif Berbasis AI**: Pembuatan draf saran wali kelas, rekomendasi orang tua, analisis kekuatan, dan tantangan belajar siswa melalui endpoint server `/api/gemini-saran`.
- **Integrasi WhatsApp Orang Tua**: Pembuatan pesan rekap perkembangan & nilai siswa yang siap dikirim ke nomor orang tua/wali.

### 5. Integrasi Dapodik, Auto-Harvesting, Arsip & Backup
- **Konektor Dapodik Dua Arah Tanpa Tunnel (`--serve`)**: Menjalankan `raport-sync-agent.mjs --serve` secara lokal (`http://127.0.0.1:5775`) dengan Kode Pairing 6 karakter untuk alur **1. Tes Koneksi → 2. Kirim Matev (`postMatevRapor`) → 3. Kirim Nilai Rapor (`postNilai` / `postNilaiRapor`)**. Tetap mendukung mode URL HTTPS *tunnel* dan mode antrean offline (`--file`).
- **Validasi Kirim Nilai & Fallback CSV**:
  - Memastikan kecocokan `pembelajaran_id`, `anggota_rombel_id`, `induk_pembelajaran_id`, dan kode `mata_pelajaran_id` 9 digit dalam `rombongan_belajar_id` yang sama.
  - Filter kecocokan agama siswa untuk mapel agama agar tidak mengirim nilai ke mapel agama yang tidak diambil siswa.
  - Pemetaan kode resmi Dapodik 2027.b SD (`Guru Kelas`, `IPAS`, `Seni Budaya`, `Bahasa Inggris`, `Mulok Bahasa Daerah`, `Mulok Potensi Daerah`) dan kode mapel linier (`IPA`, `IPS`, `Informatika`, `TIK`, `Prakarya`, dll.), serta penanganan otomatis `Koding & KA`.
  - Tombol **Reset Kirim Matev** untuk mereset status kirim Matev dan membersihkan antrean terkait, serta tombol **Ekspor CSV** cadangan pada Pratinjau Nilai Rapor Siap Kirim (NA SMT) jika endpoint `POST` Dapodik diblokir/*read-only*.
- **Auto-Harvesting `master_mapel`**: Saat `getRombonganBelajar` ditarik atau diimpor, pasangan unik `mata_pelajaran_id`, nama resmi, kurikulum, dan jenjang dari `pembelajaran[]` otomatis di-**UPSERT** ke tabel PostgreSQL `master_mapel` (lengkap dengan `kelompok_mapel`, `urutan_rapor`, `is_p5`, `is_mulok`) dan dapat dibaca lewat `GET /api/dapodik/master-mapel`.
- **Pratinjau Matev & Nilai Akurat**: Menampilkan nilai **KKM/KKTP** yang sama dengan Matriks Mata Pelajaran, kolom **Kelas** dan **Predikat** yang jelas pada mode terang maupun gelap.
- **Arsip Semester & Kenaikan Kelas**: Pengarsipan riwayat semester/tahun pelajaran sebelumnya (Mode Baca) dan promosi/kelulusan murid otomatis dengan opsi *rollback*.
- **Backup & Restore**: Pembuatan *checkpoint snapshot* di server serta ekspor/impor file cadangan terstruktur.

### 6. Halaman Login Merah Putih, Tema Tampilan & Responsif Mobile
- **Halaman Login Nuansa Merah Putih**: Tampilan masuk dan pendaftaran sekolah dengan palet merah-putih tegas, kontras tinggi, serta branding **Raport Merdeka**.
- **6 Tema Gradien Modern**: *Ultraviolet*, *Reef*, *Sunset*, *Lagoon*, *Absinthe*, dan *Citrus*, lengkap dengan mode Terang (*Light*) dan Gelap (*Dark*) serta warna branding kustom sekolah.
- **Responsif di HP, Tablet & Desktop**: Drawer navigasi otomatis pada layar mobile dan tata letak adaptif untuk input nilai maupun administrasi dari perangkat seluler.

---

## Teknologi yang Digunakan

| Lapisan | Teknologi |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, Motion, Recharts |
| **Dokumen & Data** | jsPDF, JSZip, SheetJS (`xlsx`) |
| **Backend** | Node.js, Express, WebSocket (`ws`), `tsx` / `esbuild` |
| **Database & Storage** | PostgreSQL (`pg`) terpusat dengan fallback file JSON terkompresi lokal |
| **Integrasi & Auth** | Scrypt + HMAC Bearer Session, Firebase Auth (opsional Login Google), `@google/genai` |

---

## Persyaratan & Instalasi Lokal

### Prasyarat
- **Node.js** versi 20 atau lebih baru
- **npm**
- *(Opsional)* Database **PostgreSQL** (misalnya Neon / Cloud SQL / Postgres lokal) untuk penyimpanan lintas restart yang persisten

### Langkah Menjalankan

1. **Clone repositori & masuk ke direktori proyek**
   ```bash
   git clone <url-repositori-anda>
   cd <nama-folder-proyek>
   ```

2. **Pasang dependensi**
   ```bash
   npm install
   ```

3. **Salin dan sesuaikan file environment**
   ```bash
   cp .env.example .env
   ```
   Sesuaikan variabel di dalam `.env` (lihat bagian [Konfigurasi Environment](#konfigurasi-environment)).

4. **Jalankan mode pengembangan (development)**
   ```bash
   npm run dev
   ```
   Aplikasi dan server API berjalan pada `http://localhost:3000`.

5. **Build & jalankan mode produksi**
   ```bash
   npm run build
   npm start
   ```

### Skrip NPM Tersedia

| Perintah | Deskripsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server Express + middleware Vite pada port `3000` |
| `npm run build` | Mem-build frontend ke `dist/` dan mem-bundle `server.ts` ke `dist/server.cjs` |
| `npm start` | Menjalankan hasil build produksi (`node dist/server.cjs`) |
| `npm run lint` | Memeriksa tipe TypeScript (`tsc --noEmit`) |
| `npm run clean` | Menghapus direktori `dist` dan artefak build lama |

---

## Konfigurasi Environment

Konfigurasikan variabel berikut pada `.env` (atau menu *Secrets / Environment Variables* di platform deployment Anda):

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `PORT` | Tidak | Port server HTTP/WebSocket (default: `3000`). |
| `DATABASE_URL` | Disarankan | Connection string PostgreSQL untuk penyimpanan multi-sekolah terpusat. Jika kosong, server memakai penyimpanan lokal. |
| `ADMIN_PASSWORD` | Disarankan | Kata sandi Administrator untuk ruang utama `DEFAULT`. Jika kosong saat awal, admin dapat diatur via form bootstrap pertama kali. |
| `GURU_DEFAULT_PASSWORD` | Tidak | Override kata sandi bawaan akun Guru (jika tidak diisi, menggunakan sandi bawaan aplikasi dan disarankan segera diganti saat login). |
| `MURID_DEFAULT_PASSWORD` | Tidak | Override kata sandi bawaan akun Murid (jika tidak diisi, menggunakan sandi bawaan aplikasi dan disarankan segera diganti saat login). |
| `ADMIN_EMAILS` | Tidak | Daftar email Google yang diizinkan masuk sebagai Admin ruang utama `DEFAULT` (dipisahkan koma). |
| `GEMINI_API_KEY` | Tidak | API Key Google Gemini untuk fitur generator saran wali kelas & rekomendasi orang tua (`/api/gemini-saran`). |
| `APP_URL` | Tidak | URL publik aplikasi saat dideploy. |

---

## Struktur Proyek

```text
├── server.ts                  # Server Express, API Auth, Sync Delta/Full, Dapodik & Gemini proxy, WebSocket
├── server/
│   └── tenantStore.ts         # Penyimpanan multi-tenant (PostgreSQL & fallback lokal), arsip, backup
├── src/
│   ├── App.tsx                # Shell aplikasi, manajemen sesi, auto-save & sinkronisasi cloud
│   ├── types.ts               # Definisi tipe TypeScript & helper Kurikulum Merdeka
│   ├── googleAuth.ts          # Integrasi Firebase Google Sign-In sisi klien
│   ├── index.css              # Konfigurasi global Tailwind CSS & gaya cetak
│   ├── utils/
│   │   ├── nameFormatter.ts   # Format nama guru/kepsek besar kecil & gelar akademik
│   │   └── themes.ts          # Definisi 6 tema gradien & generator CSS variables
│   └── components/
│       ├── LoginPage.tsx      # Halaman login multi-sekolah & pendaftaran NPSN baru
│       ├── Dashboard.tsx      # Ringkasan statistik, profil sekolah & grafik capaian
│       ├── DataGuru.tsx       # Manajemen data PTK/Guru & reset sandi guru
│       ├── DataSiswa.tsx      # Manajemen data murid, impor/ekspor Excel
│       ├── MapelDanTP.tsx     # Pengaturan mata pelajaran, KKTP & Tujuan Pembelajaran
│       ├── InputNilai.tsx     # Input nilai sumatif TP, Non-Tes & SAS
│       ├── Kokurikuler.tsx    # Pengolahan nilai kokurikuler & KAIH
│       ├── EkstraAbsen.tsx    # Input ekstrakurikuler, absensi & catatan wali kelas
│       ├── LegerNilai.tsx     # Leger nilai, rata-rata, peringkat & ekspor
│       ├── CetakRaport.tsx    # Cetak PDF sampul, biodata & rapor + paket ZIP
│       ├── KelulusanIjazah.tsx# Pengolahan kelulusan Kelas VI, SKL, Transkrip & Sertifikat
│       ├── DapodikServices.tsx# Konektor sinkronisasi Web Service Dapodik & Sandbox
│       ├── BackupRestore.tsx  # Checkpoint snapshot cloud & ekspor/impor backup
│       ├── Pengaturan.tsx     # Tema tampilan, mode gelap, manajemen sandi & logout aman
│       ├── WhatsAppModal.tsx  # Generator & pengiriman pesan WhatsApp ke orang tua
│       └── GlobalFeedbackLayer.tsx # Notifikasi & dialog konfirmasi terpusat
├── .env.example               # Contoh konfigurasi variabel environment
├── package.json
└── vite.config.ts
```

---

## Riwayat Pembaruan

- **30 Des 2026**
  - Mengubah nama aplikasi dari **RaportMerdeka SD** menjadi **Raport Merdeka**.
  - Memperbarui tampilan halaman login (`LoginPage`) dan spinner muat awal ke nuansa **Merah Putih**.
  - Menambahkan format nama guru, wali kelas, dan kepala sekolah **besar kecil** otomatis (`formatNamaGuru`), termasuk pelestarian tanda petik (`Nur Ayu Qona'ah`) dan gelar akademik (`S.Pd.SD.`, `M.Pd.I`).
- **28 Des 2026**
  - Menambahkan **auto-harvesting `master_mapel`** ke PostgreSQL (UPSERT dari `getRombonganBelajar`) beserta endpoint `GET /api/dapodik/master-mapel`.
  - Memperketat validasi kirim nilai Dapodik: pencocokan `anggota_rombel_id` + `pembelajaran_id` satu rombel, filter kecocokan agama siswa, serta tombol **Ekspor CSV** cadangan pada Pratinjau Nilai Rapor Siap Kirim.
  - Melengkapi pemetaan kode `mata_pelajaran_id` resmi Dapodik 2027.b SD (`IPAS`, `Seni Budaya`, `Bahasa Inggris`, `Mulok Bahasa Daerah`, `Mulok Potensi Daerah`, `Guru Kelas`) dan daftar kode mapel linier (`IPA`, `IPS`, `Informatika`, `TIK`, `Prakarya`, dll.).
  - Menambahkan mode **Sync Agent Lokal dua arah tanpa tunnel (`--serve`)**, fitur **Reset Kirim Matev**, serta penyelarasan kolom **KKM/KKTP**, **Kelas**, dan **Predikat** pada pratinjau Matev/Nilai.

---

## Lisensi

Proyek ini menggunakan lisensi **Apache-2.0** (lihat header lisensi pada berkas kode sumber).
