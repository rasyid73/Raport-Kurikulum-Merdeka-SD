/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Sekolah {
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

export function normalizeKelasCode(kelas: string): string {
  const raw = String(kelas || "").trim().toUpperCase().replace(/^KELAS\s+/i, "");
  const arabicToRoman: Record<string, string> = {
    "1": "I",
    "2": "II",
    "3": "III",
    "4": "IV",
    "5": "V",
    "6": "VI"
  };
  return arabicToRoman[raw] || raw;
}

export function getMapelForKelas(mapelList: Mapel[], kelas: string): Mapel[] {
  const normKelas = normalizeKelasCode(kelas);
  return mapelList.filter(m => {
    const kode = m.kode.toUpperCase();
    
    // IPS is completely removed from the Merdeka structure
    if (kode === "IPS") {
      return false;
    }

    // Respect per-class exclusion when an optional subject is deleted for a specific grade level
    if (Array.isArray(m.excludedKelas) && m.excludedKelas.some(k => normalizeKelasCode(k) === normKelas)) {
      return false;
    }
    
    // IPAS is only for classes III, IV, V, VI
    if (kode === "IPAS") {
      return ["III", "IV", "V", "VI"].includes(normKelas);
    }
    
    // Koding dan Kecerdasan Artifisial is for Class V and Class VI (optional/deletable)
    if (kode === "KODING" || m.nama.toLowerCase().includes("koding")) {
      return ["V", "VI"].includes(normKelas);
    }
    
    return true;
  });
}

export function isMapelLocked(kode: string): boolean {
  const norm = kode.toUpperCase();
  const lockedKodes = ["PAIBP", "PP", "BINDO", "MTK", "IPAS", "PJOK", "SBD", "BING"];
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

export function getFaseFromKelas(kelas: string): "A" | "B" | "C" {
  const norm = normalizeKelasCode(kelas);
  if (norm === "I" || norm === "II") return "A";
  if (norm === "III" || norm === "IV") return "B";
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
