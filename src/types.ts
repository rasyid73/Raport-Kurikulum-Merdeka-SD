/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type JenjangSekolah = "PAUD" | "SD" | "SMP" | "SMA" | "SMK" | "PKBM" | "SLB";

export interface Sekolah {
  jenjang?: JenjangSekolah; // Default "SD" untuk kompatibilitas data lama
  namaSekolah: string;
  npsn: string;
  nss: string;
  alamatSekolah: string;
  kodePos: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
  website: string;
  email: string;
  namaKepalaSekolah: string;
  nipKepalaSekolah: string;
  tahunPelajaran: string; // e.g. "2025/2026"
  semester: string; // e.g. "1 (Ganjil)" or "2 (Genap)"
  selectedSeniBudaya: string; // e.g. "Seni Rupa", "Seni Musik", "Seni Tari", "Seni Teater"
  primaryColor?: string; // Hex color for school branding
  pemerintahDaerah?: string; // Opsional, misal "PEMERINTAH KOTA SURAKARTA" / "YAYASAN ..."
  namaDinas?: string; // Opsional, misal "DINAS PENDIDIKAN DAN KEBUDAYAAN"
  jenisSekolah?: "Negeri" | "Swasta";
  sekolahId?: string; // UUID asli sekolah_id dari Dapodik
  bentukPendidikanId?: string; // Kode bentuk_pendidikan_id dari Dapodik
  bentukPendidikanStr?: string; // Label bentuk_pendidikan_id_str dari Dapodik
}

export interface GradSettings {
  bobotRapor: number;
  bobotAsaj: number;
  tglSertifikatKarakter: string;
  tglKelulusan: string;
  tglIjazah: string;
}

export interface GradDocMetadataEntry {
  seriIjazah?: string;
  nomorSkl?: string;
  nomorSertifikat?: string;
  skPenetapan?: string;
  tglIjazah?: string;
  tglKelulusan?: string;
  tglSertifikat?: string;
}

export interface RaporMarginSettings {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RaporSettings {
  tanggalCetak?: string;
  tempatCetak?: string;
  customLogoUrl?: string;
  paperSize?: "a4" | "f4";
  marginMm?: RaporMarginSettings;
  showQrVerification?: boolean;
  ttdKepsekUrl?: string;
  ttdWaliByKelas?: Record<string, string>;
  keputusanBySiswa?: Record<string, string>;
  catatanOverrides?: Record<string, string>;
  kokurikulerOverrides?: Record<string, string>;
  deskripsiOverrides?: Record<string, string>;
}

export interface ClassLockRecord {
  locked: boolean;
  kelas: string;
  paralel: string;
  lockedAt: number;
  lockedBy: string;
  lockedByRole?: string;
  note?: string;
  unlockedAt?: number;
  unlockedBy?: string;
}

export interface NilaiAuditEntry {
  id: string;
  timestamp: number;
  actorName: string;
  actorRole: string;
  actorUsername: string;
  siswaId: string;
  siswaNama: string;
  kelas: string;
  paralel: string;
  mapelId: string;
  mapelKode: string;
  mapelNama: string;
  tpId: string;
  tpKode: string;
  oldValue: number | null;
  newValue: number | null;
  source?: string;
}

export interface KatrolBackupRecord {
  savedAt: number;
  studentCount: number;
  entries: Record<string, number>;
}

export interface BobotNilaiRapor {
  bobotSumatif: number; // Persentase bobot NA SUMATIF (A), default 50
  bobotSas: number;     // Persentase bobot NA SAS (B), default 50
}

export type AuthRole = "admin" | "guru" | "murid";

export interface AuthUser {
  schoolId?: string;
  schoolNama?: string;
  role: AuthRole;
  username: string;
  nama: string;
  nip?: string;
  nuptk?: string;
  nik?: string;
  nisn?: string;
  siswaId?: string;
  guruId?: string;
  email?: string;
  kelas?: string;
  paralel?: string;
  jabatan?: string;
  assignedKelasList?: string[];
  assignedMapelIds?: string[];
  provider: "credentials" | "google";
  requiresPasswordChange?: boolean;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface Guru {
  id: string;
  ptkId?: string;
  nama: string;
  nip: string;
  nuptk?: string;
  nik?: string;
  email?: string;
  jabatan: string;
  kelas: string;
  paralel: string; // e.g. "A", "B", "C", "D" atau "Semua" / "-"
  assignedKelasList?: string[]; // Untuk Guru Mapel lintas beberapa kelas (e.g. ["I","II","III"])
  assignedMapelIds?: string[];  // ID mapel ampuan khusus (kosong = semua mapel kelas)
  isActive?: boolean;           // Soft-deactivate flag (false = tidak dihapus agar riwayat tetap aman)
}

export interface Siswa {
  id: string;
  nama: string; // Nama Lengkap
  nis: string;
  nisn: string;
  jenisKelamin: string; // "Laki-laki" | "Perempuan"
  tempatLahir: string;
  tanggalLahir: string;
  agama: string;
  statusKeluarga?: string;
  anakKe?: string;
  alamatRumah: string;
  namaAyah: string;
  pekerjaanAyah: string;
  namaIbu: string;
  pekerjaanIbu: string;
  noHp: string; // No.HP/WhatsApp
  namaWali: string;
  pekerjaanWali: string;
  sekolahAsal: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
  kelas: string; // "I", "II", "III", "IV", "V", "VI" atau "1", "2", "3", "4", "5", "6"
  paralel: string; // "A", "B", "C", "D"
  pesertaDidikId?: string;
  rombonganBelajarId?: string;
  statusSiswa?: string; // Optional field, e.g. "Aktif", "Lulus", "Mutasi"
  tahunLulus?: string;  // Tahun pelajaran kelulusan untuk alumni Kelas VI
  catatanWali?: string; // Optional field, Catatan Wali Kelas
}

export interface Mapel {
  id: string;
  kode: string;
  nama: string;
  tipe: "Umum" | "Agama" | "Muatan Lokal";
  kktp?: number;
  excludedKelas?: string[];
}

export interface TP {
  id: string;
  kelas: string; // kelas 1 s.d 6
  mapelId: string;
  kode: string; // e.g. "TP1", "TP2"
  deskripsi: string; // e.g. "Memahami makna Pancasila..."
  semester?: string; // "1" | "2" (default "1" untuk data lama)
}

export interface AbsenSiswa {
  sakit: number;
  izin: number;
  alfa: number;
  catatan: string; // Catatan wali kelas
}

export interface Ekstra {
  id: string;
  nama: string;
}

export type KokurikulerCaraPelaksanaan =
  | "Pembelajaran Kolaboratif Lintas Disiplin Ilmu"
  | "Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH)"
  | "Cara Lainnya";

export interface KokurikulerTemaItem {
  id: string;
  tema: string;
  penjabaran: string;
  contohKegiatan: string;
  dimensiLabel: string;
  isCustom?: boolean;
}

export interface KokurikulerConfig {
  dimsByKelas?: Record<string, string[]>;
  kaihByKelas?: Record<string, string[]>;
  caraByKelas?: Record<string, KokurikulerCaraPelaksanaan>;
  selectedTemaIdsByKelas?: Record<string, string[]>;
  selectedTemaG7ByKelas?: Record<string, string[]>;
  customTemasByKelas?: Record<string, KokurikulerTemaItem[]>;
  caraLainnyaTemasByKelas?: Record<string, KokurikulerTemaItem[]>;
  temaDimensiByKelas?: Record<string, Record<string, string[]>>;
}

// Maps studentId + "_" + ekstraId to string description/nilai (e.g. "Sangat Baik (Aktif)")
export interface SiswaEkstraMap {
  [key: string]: string;
}

// Maps studentId + "_" + mapelId + "_" + tpId to numeric score (0-100)
export interface NilaiMap {
  [key: string]: number;
}

// Maps studentId to AbsenSiswa
export interface AbsenMap {
  [key: string]: AbsenSiswa;
}

export interface DapodikMatevRecord {
  key: string; // `${semesterId}_${kelas}_${paralel}_${mapelId}`
  semesterId: string;
  kelas: string;
  paralel: string;
  mapelId: string;
  kodeMapel: string;
  namaMapel: string;
  kktp: number;
  rombonganBelajarId?: string;
  waliKelas?: string;
  sentAt: number;
  endpoint?: string;
  status: "sent" | "verified";
  sentTargets?: string[];
}

export interface DapodikSentNilaiRecord {
  key: string; // `${semesterId}_${siswaId}_${mapelId}`
  semesterId: string;
  siswaId: string;
  siswaNama: string;
  nisn: string;
  kelas: string;
  paralel: string;
  mapelId: string;
  kodeMapel: string;
  namaMapel: string;
  nilaiRapor: number;
  predikat: string;
  deskripsi?: string;
  sentAt: number;
  endpoint?: string;
}

export interface DapodikSyncState {
  matevSent: Record<string, DapodikMatevRecord>;
  nilaiSent: Record<string, DapodikSentNilaiRecord>;
  lastPushAt?: number;
  lastPushSummary?: string;
  lastPullAt?: number;
  lastPullSource?: "tunnel" | "upload_json" | "sync_agent";
  lastPullSummary?: string;
}

export interface BackupSnapshotMeta {
  id: string;
  label: string;
  createdAt: number;
  createdBy: string;
  type: "manual" | "auto";
  sizeBytes: number;
  summary: {
    namaSekolah: string;
    tahunPelajaran: string;
    semester: string;
    guruCount: number;
    siswaCount: number;
    mapelCount: number;
    tpCount: number;
    nilaiCount: number;
  };
}

export interface AcademicTermArchive {
  termKey: string;
  tahunPelajaran: string;
  semester: string;
  archivedAt: number;
  guru: Guru[];
  siswa: Siswa[];
  mapel: Mapel[];
  tp: TP[];
  nilai: NilaiMap;
  absen: AbsenMap;
  ekstra: Ekstra[];
  siswaEkstra: SiswaEkstraMap;
  kokurikuler?: KokurikulerConfig;
  bobotRapor?: BobotNilaiRapor;
  raporSettings?: RaporSettings;
  katrolBackups?: Record<string, KatrolBackupRecord>;
  classLocks?: Record<string, ClassLockRecord>;
  dapodikSyncState?: DapodikSyncState;
}

export interface LastAcademicPromotionRecord {
  siswaId: string;
  nama: string;
  nis?: string;
  nisn?: string;
  paralel?: string;
  prevKelas: string;
  nextKelas: string;
  prevStatusSiswa?: string;
  nextStatusSiswa?: string;
  prevTahunLulus?: string;
  type: "graduated" | "promoted";
  reverted?: boolean;
  revertedAt?: number;
}

export interface LastAcademicPromotionState {
  sourceTermKey: string;
  sourceTapel: string;
  targetTermKey: string;
  targetTapel: string;
  promotedAt: number;
  promotedBy?: string;
  records: Record<string, LastAcademicPromotionRecord>;
}

export interface DatabaseState {
  sekolah: Sekolah;
  guru: Guru[];
  siswa: Siswa[];
  mapel: Mapel[];
  tp: TP[];
  nilai: NilaiMap;
  absen: AbsenMap;
  ekstra: Ekstra[];
  siswaEkstra: SiswaEkstraMap;
  kokurikuler?: KokurikulerConfig;
  bobotRapor?: BobotNilaiRapor;
  gradSettings?: GradSettings;
  gradMetadata?: Record<string, GradDocMetadataEntry>;
  raporSettings?: RaporSettings;
  katrolBackups?: Record<string, KatrolBackupRecord>;
  classLocks?: Record<string, ClassLockRecord>;
  dapodikSyncState?: DapodikSyncState;
  academicArchives?: Record<string, AcademicTermArchive>;
  lastAcademicPromotion?: LastAcademicPromotionState;
  revision?: number;
  updatedAt: number;
}

export interface JenjangMeta {
  id: JenjangSekolah;
  label: string;
  shortLabel: string;
  kelasList: string[];
  kelasRangeLabel: string;
  faseLabel: string;
  graduationKelas: string;
  graduationKelasList?: string[];
  displayPrefix: string;
  lockedKodes: string[];
  defaultMapel: Mapel[];
}

export const JENJANG_OPTIONS: JenjangMeta[] = [
  {
    id: "PAUD",
    label: "PAUD / TK / RA",
    shortLabel: "PAUD/TK",
    kelasList: ["KB", "A", "B"],
    kelasRangeLabel: "KB, TK A–B",
    faseLabel: "Fase Fondasi",
    graduationKelas: "B",
    displayPrefix: "Kelompok",
    lockedKodes: ["NAB", "JD", "LITSTEAM"],
    defaultMapel: [
      { id: "m_paud_nab", kode: "NAB", nama: "Nilai Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_paud_jd", kode: "JD", nama: "Jati Diri", tipe: "Umum", kktp: 75 },
      { id: "m_paud_lit", kode: "LITSTEAM", nama: "Dasar-Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni", tipe: "Umum", kktp: 75 },
      { id: "m_paud_mlk", kode: "MULOK", nama: "Muatan Lokal / Kearifan Lokal", tipe: "Muatan Lokal", kktp: 75 }
    ]
  },
  {
    id: "SD",
    label: "SD / MI",
    shortLabel: "SD/MI",
    kelasList: ["I", "II", "III", "IV", "V", "VI"],
    kelasRangeLabel: "I–VI",
    faseLabel: "Fase A–C",
    graduationKelas: "VI",
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "IPAS", "PJOK", "SBD", "BING"],
    defaultMapel: [
      { id: "m_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 75 },
      { id: "m_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 75 },
      { id: "m_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 70 },
      { id: "m_ipas", kode: "IPAS", nama: "Ilmu Pengetahuan Alam dan Sosial (IPAS)", tipe: "Umum", kktp: 75 },
      { id: "m_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 75 },
      { id: "m_sbd", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum", kktp: 75 },
      { id: "m_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 70 },
      { id: "m_koding", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Umum", kktp: 75 },
      { id: "m_jawa", kode: "JAWA", nama: "Bahasa Jawa (Mulok Provinsi)", tipe: "Muatan Lokal", kktp: 70 }
    ]
  },
  {
    id: "SMP",
    label: "SMP / MTs",
    shortLabel: "SMP/MTs",
    kelasList: ["VII", "VIII", "IX"],
    kelasRangeLabel: "VII–IX",
    faseLabel: "Fase D",
    graduationKelas: "IX",
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "IPA", "IPS", "BING", "PJOK", "INF", "SBD"],
    defaultMapel: [
      { id: "m_smp_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_smp_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 75 },
      { id: "m_smp_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 75 },
      { id: "m_smp_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 72 },
      { id: "m_smp_ipa", kode: "IPA", nama: "Ilmu Pengetahuan Alam (IPA)", tipe: "Umum", kktp: 75 },
      { id: "m_smp_ips", kode: "IPS", nama: "Ilmu Pengetahuan Sosial (IPS)", tipe: "Umum", kktp: 75 },
      { id: "m_smp_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 72 },
      { id: "m_smp_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 75 },
      { id: "m_smp_inf", kode: "INF", nama: "Informatika", tipe: "Umum", kktp: 75 },
      { id: "m_smp_sbd", kode: "SBD", nama: "Seni, Budaya, dan Prakarya", tipe: "Umum", kktp: 75 },
      { id: "m_smp_koding", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Umum", kktp: 75 },
      { id: "m_smp_jawa", kode: "JAWA", nama: "Bahasa Daerah (Muatan Lokal)", tipe: "Muatan Lokal", kktp: 70 }
    ]
  },
  {
    id: "SMA",
    label: "SMA / MA",
    shortLabel: "SMA/MA",
    kelasList: ["X", "XI", "XII"],
    kelasRangeLabel: "X–XII",
    faseLabel: "Fase E–F",
    graduationKelas: "XII",
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "BING", "SEJ", "PJOK", "SBD"],
    defaultMapel: [
      { id: "m_sma_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_sma_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 75 },
      { id: "m_sma_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 75 },
      { id: "m_sma_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 75 },
      { id: "m_sma_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 75 },
      { id: "m_sma_sej", kode: "SEJ", nama: "Sejarah", tipe: "Umum", kktp: 75 },
      { id: "m_sma_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 75 },
      { id: "m_sma_sbd", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum", kktp: 75 },
      { id: "m_sma_inf", kode: "INF", nama: "Informatika", tipe: "Umum", kktp: 75 },
      { id: "m_sma_ipa", kode: "IPA", nama: "Ilmu Pengetahuan Alam (Fisika/Kimia/Biologi)", tipe: "Umum", kktp: 75 },
      { id: "m_sma_ips", kode: "IPS", nama: "Ilmu Pengetahuan Sosial (Ekonomi/Sosiologi/Geografi)", tipe: "Umum", kktp: 75 },
      { id: "m_sma_koding", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Umum", kktp: 75 },
      { id: "m_sma_mulok", kode: "MULOK", nama: "Muatan Lokal / Bahasa Daerah", tipe: "Muatan Lokal", kktp: 75 }
    ]
  },
  {
    id: "SMK",
    label: "SMK / MAK",
    shortLabel: "SMK/MAK",
    kelasList: ["X", "XI", "XII"],
    kelasRangeLabel: "X–XII",
    faseLabel: "Fase E–F",
    graduationKelas: "XII",
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "BING", "SEJ", "PJOK"],
    defaultMapel: [
      { id: "m_smk_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_smk_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 75 },
      { id: "m_smk_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 75 },
      { id: "m_smk_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 75 },
      { id: "m_smk_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 75 },
      { id: "m_smk_sej", kode: "SEJ", nama: "Sejarah", tipe: "Umum", kktp: 75 },
      { id: "m_smk_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 75 },
      { id: "m_smk_sbd", kode: "SBD", nama: "Seni Budaya", tipe: "Umum", kktp: 75 },
      { id: "m_smk_inf", kode: "INF", nama: "Informatika", tipe: "Umum", kktp: 75 },
      { id: "m_smk_ipas", kode: "IPAS_SMK", nama: "Projek IPAS", tipe: "Umum", kktp: 75 },
      { id: "m_smk_dpk", kode: "DPK", nama: "Dasar-Dasar Program Keahlian", tipe: "Umum", kktp: 75 },
      { id: "m_smk_kk", kode: "KK", nama: "Konsentrasi Keahlian", tipe: "Umum", kktp: 75 },
      { id: "m_smk_pkk", kode: "PKK", nama: "Kreativitas, Inovasi, dan Kewirausahaan", tipe: "Umum", kktp: 75 },
      { id: "m_smk_pkl", kode: "PKL", nama: "Praktik Kerja Lapangan (PKL)", tipe: "Umum", kktp: 75 },
      { id: "m_smk_koding", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Umum", kktp: 75 },
      { id: "m_smk_mulok", kode: "MULOK", nama: "Muatan Lokal / Bahasa Daerah", tipe: "Muatan Lokal", kktp: 75 }
    ]
  },
  {
    id: "PKBM",
    label: "PKBM (Paket A / B / C)",
    shortLabel: "PKBM",
    kelasList: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"],
    kelasRangeLabel: "Paket A (I–VI), B (VII–IX), C (X–XII)",
    faseLabel: "Fase A–F",
    graduationKelas: "XII",
    graduationKelasList: ["VI", "IX", "XII"],
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "BING", "PEMB", "KTR"],
    defaultMapel: [
      { id: "m_pkbm_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 75 },
      { id: "m_pkbm_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_ipas", kode: "IPAS", nama: "Ilmu Pengetahuan Alam dan Sosial (IPAS)", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_ipa", kode: "IPA", nama: "Ilmu Pengetahuan Alam (IPA)", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_ips", kode: "IPS", nama: "Ilmu Pengetahuan Sosial (IPS)", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_sej", kode: "SEJ", nama: "Sejarah", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_sbd", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_inf", kode: "INF", nama: "Informatika", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_pemb", kode: "PEMB", nama: "Pemberdayaan", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_ktr", kode: "KTR", nama: "Keterampilan Wajib / Pilihan", tipe: "Umum", kktp: 75 },
      { id: "m_pkbm_mulok", kode: "MULOK", nama: "Muatan Lokal / Kecakapan Hidup", tipe: "Muatan Lokal", kktp: 75 }
    ]
  },
  {
    id: "SLB",
    label: "SLB (SDLB / SMPLB / SMALB)",
    shortLabel: "SLB",
    kelasList: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"],
    kelasRangeLabel: "SDLB (I–VI), SMPLB (VII–IX), SMALB (X–XII)",
    faseLabel: "Fase A–F (Adaptif)",
    graduationKelas: "XII",
    graduationKelasList: ["VI", "IX", "XII"],
    displayPrefix: "Kelas",
    lockedKodes: ["PAIBP", "PP", "BINDO", "MTK", "PROGSUS"],
    defaultMapel: [
      { id: "m_slb_paibp", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama", kktp: 70 },
      { id: "m_slb_pp", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum", kktp: 70 },
      { id: "m_slb_bindo", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum", kktp: 70 },
      { id: "m_slb_mtk", kode: "MTK", nama: "Matematika", tipe: "Umum", kktp: 70 },
      { id: "m_slb_ipas", kode: "IPAS", nama: "Ilmu Pengetahuan Alam dan Sosial (IPAS)", tipe: "Umum", kktp: 70 },
      { id: "m_slb_ipa", kode: "IPA", nama: "Ilmu Pengetahuan Alam (IPA)", tipe: "Umum", kktp: 70 },
      { id: "m_slb_ips", kode: "IPS", nama: "Ilmu Pengetahuan Sosial (IPS)", tipe: "Umum", kktp: 70 },
      { id: "m_slb_bing", kode: "BING", nama: "Bahasa Inggris", tipe: "Umum", kktp: 70 },
      { id: "m_slb_pjok", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum", kktp: 70 },
      { id: "m_slb_sbd", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum", kktp: 70 },
      { id: "m_slb_progsus", kode: "PROGSUS", nama: "Program Kebutuhan Khusus", tipe: "Umum", kktp: 70 },
      { id: "m_slb_ktr", kode: "KTR_SLB", nama: "Kelompok Keterampilan / Vokasi", tipe: "Umum", kktp: 70 },
      { id: "m_slb_mulok", kode: "MULOK", nama: "Muatan Lokal / Bahasa Daerah", tipe: "Muatan Lokal", kktp: 70 }
    ]
  }
];

export const JENJANG_META: Record<JenjangSekolah, JenjangMeta> = JENJANG_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<JenjangSekolah, JenjangMeta>
);

export function normalizeJenjang(jenjang?: string): JenjangSekolah {
  const upper = String(jenjang || "").trim().toUpperCase();
  if (upper === "PAUD" || upper === "TK" || upper === "RA" || upper === "KB") return "PAUD";
  if (upper === "SMP" || upper === "MTS") return "SMP";
  if (upper === "SMA" || upper === "MA") return "SMA";
  if (upper === "SMK" || upper === "MAK") return "SMK";
  if (
    upper === "SLB" ||
    upper === "SDLB" ||
    upper === "SMPLB" ||
    upper === "SMALB" ||
    upper === "TKLB" ||
    upper === "SMKLB" ||
    upper.includes("LUAR BIASA")
  ) return "SLB";
  if (
    upper === "PKBM" ||
    upper === "SKB" ||
    upper === "KESETARAAN" ||
    upper.startsWith("PAKET")
  ) return "PKBM";
  return "SD";
}

export function getKelasListForJenjang(jenjang?: string): string[] {
  return JENJANG_META[normalizeJenjang(jenjang)].kelasList;
}

export function getGraduationKelas(jenjang?: string): string {
  return JENJANG_META[normalizeJenjang(jenjang)].graduationKelas;
}

export function getGraduationKelasList(jenjang?: string): string[] {
  const meta = JENJANG_META[normalizeJenjang(jenjang)];
  return meta.graduationKelasList && meta.graduationKelasList.length > 0
    ? meta.graduationKelasList
    : [meta.graduationKelas];
}

export function isGraduationKelas(kelas: string, jenjang?: string): boolean {
  const norm = normalizeKelasCode(kelas);
  return getGraduationKelasList(jenjang).includes(norm);
}

export function getKelasDisplayPrefix(jenjang?: string): string {
  return JENJANG_META[normalizeJenjang(jenjang)].displayPrefix;
}

export function formatKelasLabel(kelas: string, jenjang?: string): string {
  const resolved = normalizeJenjang(jenjang);
  const prefix = getKelasDisplayPrefix(resolved);
  const norm = normalizeKelasCode(kelas);
  if (resolved === "PKBM") {
    if (["I", "II", "III", "IV", "V", "VI"].includes(norm)) return `${prefix} ${norm} (Paket A)`;
    if (["VII", "VIII", "IX"].includes(norm)) return `${prefix} ${norm} (Paket B)`;
    if (["X", "XI", "XII"].includes(norm)) return `${prefix} ${norm} (Paket C)`;
  }
  if (resolved === "SLB") {
    if (["I", "II", "III", "IV", "V", "VI"].includes(norm)) return `${prefix} ${norm} (SDLB)`;
    if (["VII", "VIII", "IX"].includes(norm)) return `${prefix} ${norm} (SMPLB)`;
    if (["X", "XI", "XII"].includes(norm)) return `${prefix} ${norm} (SMALB)`;
  }
  return `${prefix} ${norm}`;
}

export function getNextKelasInJenjang(kelas: string, jenjang?: string): string {
  const resolved = normalizeJenjang(jenjang);
  const list = getKelasListForJenjang(resolved);
  const norm = normalizeKelasCode(kelas);
  if (isGraduationKelas(norm, resolved)) return "LULUS";
  const idx = list.indexOf(norm);
  if (idx === -1) return norm;
  if (idx >= list.length - 1) return "LULUS";
  return list[idx + 1];
}

export function getDefaultMapelForJenjang(jenjang?: string): Mapel[] {
  return JENJANG_META[normalizeJenjang(jenjang)].defaultMapel.map(m => ({ ...m }));
}

export function normalizeKelasCode(kelas: string): string {
  const raw = String(kelas || "")
    .trim()
    .toUpperCase()
    .replace(/^(KELAS|KELOMPOK|KLP)\s+/i, "")
    .replace(/\s*\(PAKET\s+[ABC]\)\s*$/i, "")
    .replace(/\s+/g, " ");
  const aliasMap: Record<string, string> = {
    "1": "I",
    "2": "II",
    "3": "III",
    "4": "IV",
    "5": "V",
    "6": "VI",
    "7": "VII",
    "8": "VIII",
    "9": "IX",
    "10": "X",
    "11": "XI",
    "12": "XII",
    "13": "XIII",
    "TK A": "A",
    "TKA": "A",
    "TK-A": "A",
    "TK B": "B",
    "TKB": "B",
    "TK-B": "B",
    "PAUD": "KB",
    "PLAYGROUP": "KB",
    "PG": "KB"
  };
  return aliasMap[raw] || raw;
}

export function getMapelForKelas(mapelList: Mapel[], kelas: string, jenjang?: string): Mapel[] {
  const normKelas = normalizeKelasCode(kelas);
  const resolvedJenjang = normalizeJenjang(jenjang);
  const isSd = resolvedJenjang === "SD" && ["I", "II", "III", "IV", "V", "VI"].includes(normKelas);
  const isPkbm = resolvedJenjang === "PKBM";

  return mapelList.filter(m => {
    const kode = m.kode.toUpperCase();

    // Respect per-class exclusion when an optional subject is deleted for a specific grade level
    if (Array.isArray(m.excludedKelas) && m.excludedKelas.some(k => normalizeKelasCode(k) === normKelas)) {
      return false;
    }

    if (isSd) {
      // IPS is removed only from SD Merdeka structure (valid in SMP/SMA/SMK/PKBM B-C)
      if (kode === "IPS") {
        return false;
      }
      // IPAS & Bahasa Inggris wajib di SD mulai Kelas III, IV, V, VI (Permendikdasmen 13/2025)
      if (kode === "IPAS" || kode === "BING") {
        return ["III", "IV", "V", "VI"].includes(normKelas);
      }
      // Koding dan Kecerdasan Artifisial is for SD Class V and Class VI (optional/deletable)
      if (kode === "KODING" || m.nama.toLowerCase().includes("koding")) {
        return ["V", "VI"].includes(normKelas);
      }
    }

    if (isPkbm) {
      const isPaketA = ["I", "II", "III", "IV", "V", "VI"].includes(normKelas);
      const isPaketB = ["VII", "VIII", "IX"].includes(normKelas);
      const isPaketC = ["X", "XI", "XII"].includes(normKelas);
      if (isPaketA) {
        if (kode === "IPA" || kode === "IPS" || kode === "SEJ") return false;
        // Tabel 27 Permendikdasmen 13/2025: Paket A Fase A (I-II) tanpa IPAS & Bahasa Inggris
        if (kode === "IPAS" || kode === "BING") return ["III", "IV", "V", "VI"].includes(normKelas);
      } else if (isPaketB) {
        if (kode === "IPAS" || kode === "SEJ") return false;
      } else if (isPaketC) {
        if (kode === "IPAS") return false;
      }
    }

    if (resolvedJenjang === "SLB") {
      const isSdlb = ["I", "II", "III", "IV", "V", "VI"].includes(normKelas);
      if (isSdlb) {
        if (kode === "IPA" || kode === "IPS" || kode === "KTR_SLB") return false;
        // Tabel 16-20 Permendikdasmen 13/2025: SDLB Kelas III-VI wajib IPAS & Bahasa Inggris
        if (kode === "IPAS" || kode === "BING") return ["III", "IV", "V", "VI"].includes(normKelas);
      } else {
        if (kode === "IPAS") return false;
      }
    }

    return true;
  });
}

export function isMapelLocked(kode: string, jenjang?: string): boolean {
  const norm = kode.toUpperCase();
  const lockedKodes = JENJANG_META[normalizeJenjang(jenjang)].lockedKodes;
  return lockedKodes.includes(norm);
}

export function normalizeSemesterNumber(semester?: string): "1" | "2" {
  const raw = String(semester || "").toLowerCase();
  if (raw.includes("2") || raw.includes("genap")) return "2";
  return "1";
}

export function normalizeSemesterLabel(semester?: string): string {
  return normalizeSemesterNumber(semester) === "2" ? "2 (Genap)" : "1 (Ganjil)";
}

export function filterTPsBySemester(tpList: TP[], semester?: string): TP[] {
  const targetSem = normalizeSemesterNumber(semester);
  return (Array.isArray(tpList) ? tpList : []).filter(
    (t) => normalizeSemesterNumber(t?.semester || "1") === targetSem
  );
}

export function buildAcademicTermKey(tahunPelajaran?: string, semester?: string): string {
  const cleanTapel = String(tahunPelajaran || "2025/2026").trim().replace(/\s+/g, "");
  const semDigit = normalizeSemesterNumber(semester);
  return `${cleanTapel}__S${semDigit}`;
}

export function formatAcademicTermLabel(tahunPelajaran?: string, semester?: string): string {
  const tapel = String(tahunPelajaran || "2025/2026").trim();
  const semLabel = normalizeSemesterLabel(semester);
  return `TA ${tapel} · Smt ${semLabel}`;
}

export function getNextAcademicYear(tahunPelajaran?: string): string {
  const match = String(tahunPelajaran || "").match(/(\d{4})\s*[/\-]\s*(\d{4})/);
  if (match) {
    const y1 = parseInt(match[1], 10);
    const y2 = parseInt(match[2], 10);
    if (Number.isFinite(y1) && Number.isFinite(y2)) {
      return `${y1 + 1}/${y2 + 1}`;
    }
  }
  const singleYear = String(tahunPelajaran || "").match(/(\d{4})/);
  const baseYear = singleYear ? parseInt(singleYear[1], 10) : new Date().getFullYear();
  return `${baseYear + 1}/${baseYear + 2}`;
}

export function sortSiswaByName<T extends { nama?: string; nisn?: string; nis?: string }>(list: T[]): T[] {
  if (!Array.isArray(list) || list.length <= 1) {
    return Array.isArray(list) ? [...list] : [];
  }
  return [...list].sort((a, b) => {
    const nameA = String(a?.nama || "").trim();
    const nameB = String(b?.nama || "").trim();
    const cmp = nameA.localeCompare(nameB, "id", { sensitivity: "base" });
    if (cmp !== 0) return cmp;
    const nisnA = String(a?.nisn || "").trim();
    const nisnB = String(b?.nisn || "").trim();
    const nisnCmp = nisnA.localeCompare(nisnB, "id", { numeric: true });
    if (nisnCmp !== 0) return nisnCmp;
    return String(a?.nis || "").trim().localeCompare(String(b?.nis || "").trim(), "id", { numeric: true });
  });
}

export function normalizeParalelLockKey(paralel?: string): string {
  const raw = String(paralel || "").trim().toUpperCase();
  if (!raw || raw === "SEMUA" || raw === "ALL" || raw === "-") return "SEMUA";
  return raw;
}

export function buildClassLockKey(termKey: string, kelas: string, paralel?: string): string {
  const normKelas = normalizeKelasCode(kelas);
  const normParalel = normalizeParalelLockKey(paralel);
  return `${String(termKey || "").trim()}__${normKelas}__${normParalel}`;
}

export function getClassLockStatus(
  classLocks: Record<string, ClassLockRecord> | undefined,
  termKey: string,
  kelas: string,
  paralel?: string
): ClassLockRecord | null {
  if (!classLocks || typeof classLocks !== "object") return null;
  const specificKey = buildClassLockKey(termKey, kelas, paralel);
  const specific = classLocks[specificKey];
  if (specific?.locked) return specific;
  const normParalel = normalizeParalelLockKey(paralel);
  if (normParalel !== "SEMUA") {
    const gradeWide = classLocks[buildClassLockKey(termKey, kelas, "SEMUA")];
    if (gradeWide?.locked) return gradeWide;
  }
  return null;
}

export function isKepsekOrAdminUser(user?: { role?: string; jabatan?: string } | null): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  const jab = String(user.jabatan || "").toLowerCase();
  return jab.includes("kepala sekolah") || jab.includes("kepsek");
}

export type FaseKurikulum = "Fondasi" | "A" | "B" | "C" | "D" | "E" | "F";

export function getFaseFromKelas(kelas: string, jenjang?: string): FaseKurikulum {
  const norm = normalizeKelasCode(kelas);
  if (normalizeJenjang(jenjang) === "PAUD" || ["KB", "A", "B"].includes(norm)) return "Fondasi";
  if (norm === "I" || norm === "II") return "A";
  if (norm === "III" || norm === "IV") return "B";
  if (norm === "V" || norm === "VI") return "C";
  if (norm === "VII" || norm === "VIII" || norm === "IX") return "D";
  if (norm === "X") return "E";
  if (norm === "XI" || norm === "XII" || norm === "XIII") return "F";
  return "C";
}

export function isPramukaEkstra(nama?: string): boolean {
  return String(nama || "").toLowerCase().includes("pramuka");
}

export function isBtqEkstra(nama?: string): boolean {
  const lower = String(nama || "").toLowerCase().trim();
  return (
    /\bbtq\b/.test(lower) ||
    lower.includes("baca tulis al-qur") ||
    lower.includes("baca tulis alqur") ||
    lower.includes("baca tulis qur")
  );
}

export function isSiswaIslam(agama?: string): boolean {
  return String(agama || "").toLowerCase().includes("islam");
}

export function getEkstraRequirementType(nama?: string): "wajib" | "semi_islam" | "pilihan" {
  if (isPramukaEkstra(nama)) return "wajib";
  if (isBtqEkstra(nama)) return "semi_islam";
  return "pilihan";
}

export function getDefaultEkstraValue(
  siswa: { agama?: string },
  ekstra: { nama?: string }
): string {
  if (isPramukaEkstra(ekstra.nama)) return "Baik";
  if (isBtqEkstra(ekstra.nama) && isSiswaIslam(siswa.agama)) return "Baik";
  return "";
}

export function getEffectiveEkstraValue(
  siswa: { id: string; agama?: string },
  ekstra: { id: string; nama?: string },
  siswaEkstra: SiswaEkstraMap
): string {
  const raw = siswaEkstra?.[`${siswa.id}_${ekstra.id}`];
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed !== "") {
    if (trimmed === "- Tidak Ikut -" && isPramukaEkstra(ekstra.nama)) {
      return "Baik";
    }
    return trimmed;
  }
  return getDefaultEkstraValue(siswa, ekstra);
}

export function formatEkstraPredikatDisplay(predikat: string): string {
  const trimmed = String(predikat || "").trim();
  const lower = trimmed.toLowerCase();
  if (lower === "sangat baik" || lower === "a") return "A (Sangat Baik)";
  if (lower === "baik" || lower === "b") return "B (Baik)";
  if (lower === "cukup" || lower === "c") return "C (Cukup)";
  if (lower === "kurang" || lower === "d") return "D (Kurang)";
  return trimmed;
}

export function parseEkstraValue(fullVal: string): { predikat: string; keterangan: string } {
  const trimmed = String(fullVal || "").trim();
  if (!trimmed || trimmed === "- Tidak Ikut -") {
    return { predikat: "", keterangan: "" };
  }
  const openIdx = trimmed.indexOf("(");
  if (openIdx !== -1 && trimmed.endsWith(")")) {
    return {
      predikat: trimmed.slice(0, openIdx).trim(),
      keterangan: trimmed.slice(openIdx + 1, trimmed.lastIndexOf(")")).trim()
    };
  }
  return { predikat: trimmed, keterangan: "" };
}
