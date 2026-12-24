import React, { useEffect, useState } from "react";
import { BackupSnapshotMeta, DatabaseState } from "../types";
import {
  AlertCircle,
  ArchiveRestore,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload
} from "lucide-react";

interface BackupRestoreProps {
  db: DatabaseState;
  authToken?: string;
  onRestoreSuccess: (nextDb: DatabaseState) => void;
  onUnauthorized?: () => void;
  addLog: (msg: string) => void;
  isViewingArchive?: boolean;
}

interface ParsedUploadPreview {
  rawBundle: any;
  fileName: string;
  exportedAt?: number;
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

function formatDateId(ts?: number): string {
  if (!ts) return "-";
  try {
    return new Date(ts).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "-";
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BackupRestore({
  db,
  authToken,
  onRestoreSuccess,
  onUnauthorized,
  addLog,
  isViewingArchive = false
}: BackupRestoreProps) {
  const [snapshots, setSnapshots] = useState<BackupSnapshotMeta[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [snapshotLabel, setSnapshotLabel] = useState<string>("");
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState<boolean>(false);
  const [isExportingFile, setIsExportingFile] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingRestoreSnapshot, setPendingRestoreSnapshot] = useState<BackupSnapshotMeta | null>(null);

  const [uploadPreview, setUploadPreview] = useState<ParsedUploadPreview | null>(null);
  const [confirmFileRestore, setConfirmFileRestore] = useState<boolean>(false);

  const [fillMode, setFillMode] = useState<"empty_only" | "overwrite">("empty_only");
  const [isFillingTestData, setIsFillingTestData] = useState<boolean>(false);
  const [confirmFillTestData, setConfirmFillTestData] = useState<boolean>(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    title: string;
    detail: string;
  } | null>(null);

  const authHeaders = (jsonContent = false): Record<string, string> => {
    const h: Record<string, string> = {};
    if (jsonContent) h["Content-Type"] = "application/json";
    if (authToken) h["Authorization"] = `Bearer ${authToken}`;
    return h;
  };

  const apiFetch = async (url: string, init: RequestInit = {}) => {
    const resp = await fetch(url, init);
    if (resp.status === 401) {
      onUnauthorized?.();
    }
    return resp;
  };

  const handleFillTestData = async () => {
    if (isViewingArchive || isFillingTestData) return;
    setIsFillingTestData(true);
    setBanner(null);
    try {
      const resp = await apiFetch("/api/admin/fill-test-data", {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({ mode: fillMode })
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.status === "success" && json?.data) {
        onRestoreSuccess(json.data);
        setConfirmFillTestData(false);
        addLog(`Pengisian data uji selesai (${fillMode === "overwrite" ? "timpa semua" : "isi kosong saja"}).`);
        setBanner({
          type: "success",
          title: "Pengisian Data Uji Selesai",
          detail: json.message || "Seluruh nilai sumatif, kokurikuler, dan absensi berhasil diisi."
        });
        void loadSnapshots();
      } else {
        setBanner({
          type: "error",
          title: "Gagal Mengisi Data Uji",
          detail: json?.message || `Terjadi kesalahan (HTTP ${resp.status}).`
        });
      }
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal menghubungi server (${err?.message || "network error"}).`
      });
    } finally {
      setIsFillingTestData(false);
    }
  };

  const loadSnapshots = async () => {
    if (!authToken) return;
    setIsLoadingList(true);
    try {
      const resp = await apiFetch("/api/backup/list", {
        headers: authHeaders(false)
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.status === "success" && Array.isArray(json.snapshots)) {
        setSnapshots(json.snapshots);
      } else {
        setBanner({
          type: "error",
          title: "Gagal Memuat Daftar Snapshot",
          detail: json?.message || `Server merespons status HTTP ${resp.status}.`
        });
      }
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Memuat Daftar Snapshot",
        detail: err?.message || "Koneksi ke server terputus saat mengambil daftar cadangan."
      });
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    void loadSnapshots();
  }, [authToken]);

  const handleDownloadBackupFile = async () => {
    setIsExportingFile(true);
    setBanner(null);
    try {
      const resp = await apiFetch("/api/backup/export", {
        headers: authHeaders(false)
      });
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => null);
        throw new Error(errJson?.message || `HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const dateStr = new Date().toISOString().slice(0, 10);
      const cleanNpsn = String(db.sekolah.npsn || "sekolah").replace(/[^a-zA-Z0-9_-]/g, "");
      const fileName = `Backup_Raport_${cleanNpsn}_${dateStr}.json`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      addLog(`Mengunduh file backup lengkap database: ${fileName}`);
      setBanner({
        type: "success",
        title: "File Backup Berhasil Diunduh",
        detail: `Cadangan penuh database sekolah tersimpan sebagai ${fileName}.`
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Mengunduh File Backup",
        detail: err?.message || "Terjadi kesalahan saat mengekspor database."
      });
    } finally {
      setIsExportingFile(false);
    }
  };

  const handleCreateCloudSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    setIsCreatingSnapshot(true);
    setBanner(null);
    try {
      const resp = await apiFetch("/api/backup/create", {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({ label: snapshotLabel.trim() })
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || json?.status !== "success") {
        throw new Error(json?.message || `HTTP ${resp.status}`);
      }
      setSnapshotLabel("");
      await loadSnapshots();
      addLog(`Membuat snapshot backup cloud: ${json.snapshot?.label || "Manual"}`);
      setBanner({
        type: "success",
        title: "Snapshot Cloud Berhasil Disimpan",
        detail: json.message || "Cadangan database tersimpan di penyimpanan server."
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Menyimpan Snapshot Cloud",
        detail: err?.message || "Terjadi kesalahan saat menyimpan snapshot."
      });
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewingArchive) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = "";
    setBanner(null);
    setConfirmFileRestore(false);
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const candidate =
          parsed?.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
            ? parsed.data
            : parsed;

        if (
          !candidate ||
          typeof candidate !== "object" ||
          !candidate.sekolah ||
          !Array.isArray(candidate.guru) ||
          !Array.isArray(candidate.siswa) ||
          !Array.isArray(candidate.mapel) ||
          !Array.isArray(candidate.tp) ||
          !candidate.nilai ||
          typeof candidate.nilai !== "object"
        ) {
          setUploadPreview(null);
          setBanner({
            type: "error",
            title: "File Backup Tidak Valid",
            detail: "Struktur file JSON tidak cocok dengan format database RaportMerdeka SD."
          });
          return;
        }

        setUploadPreview({
          rawBundle: parsed,
          fileName: file.name,
          exportedAt: typeof parsed.exportedAt === "number" ? parsed.exportedAt : parsed.createdAt,
          summary: {
            namaSekolah: String(candidate.sekolah.namaSekolah || "-"),
            tahunPelajaran: String(candidate.sekolah.tahunPelajaran || "-"),
            semester: String(candidate.sekolah.semester || "-"),
            guruCount: candidate.guru.length,
            siswaCount: candidate.siswa.length,
            mapelCount: candidate.mapel.length,
            tpCount: candidate.tp.length,
            nilaiCount: Object.keys(candidate.nilai).length
          }
        });
      } catch {
        setUploadPreview(null);
        setBanner({
          type: "error",
          title: "Gagal Membaca File JSON",
          detail: "File yang dipilih bukan dokumen JSON yang valid."
        });
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const handleRestoreFromFile = async () => {
    if (isViewingArchive || !uploadPreview) return;
    setIsRestoring(true);
    setBanner(null);
    try {
      const resp = await apiFetch("/api/backup/restore-file", {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({ backup: uploadPreview.rawBundle })
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || json?.status !== "success" || !json.data) {
        throw new Error(json?.message || `HTTP ${resp.status}`);
      }
      onRestoreSuccess(json.data);
      setUploadPreview(null);
      setConfirmFileRestore(false);
      await loadSnapshots();
      addLog(`Restore database berhasil dari file ${uploadPreview.fileName}.`);
      setBanner({
        type: "success",
        title: "Database Berhasil Dipulihkan dari File",
        detail: "Seluruh data sekolah, guru, siswa, mapel, TP, nilai, dan absensi telah dipulihkan. Cadangan pengaman otomatis dibuat sebelum restore."
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Restore Database Gagal",
        detail: err?.message || "Gagal memulihkan database dari file."
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const handleRestoreFromSnapshot = async (snap: BackupSnapshotMeta) => {
    if (isViewingArchive) return;
    setIsRestoring(true);
    setBanner(null);
    try {
      const resp = await apiFetch(`/api/backup/restore/${encodeURIComponent(snap.id)}`, {
        method: "POST",
        headers: authHeaders(true)
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || json?.status !== "success" || !json.data) {
        throw new Error(json?.message || `HTTP ${resp.status}`);
      }
      onRestoreSuccess(json.data);
      setPendingRestoreSnapshot(null);
      await loadSnapshots();
      addLog(`Restore database berhasil dari snapshot "${snap.label}".`);
      setBanner({
        type: "success",
        title: "Database Berhasil Dipulihkan dari Snapshot Cloud",
        detail: `Data dipulihkan ke versi "${snap.label}". Cadangan pengaman otomatis dibuat sebelum restore.`
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Memulihkan Snapshot",
        detail: err?.message || "Terjadi kesalahan saat memulihkan snapshot."
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const handleDownloadSnapshot = async (snap: BackupSnapshotMeta) => {
    try {
      const resp = await apiFetch(`/api/backup/download/${encodeURIComponent(snap.id)}`, {
        headers: authHeaders(false)
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${snap.id}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Mengunduh Snapshot",
        detail: err?.message || "Tidak dapat mengunduh snapshot."
      });
    }
  };

  const handleDeleteSnapshot = async (snap: BackupSnapshotMeta) => {
    if (isViewingArchive) return;
    setDeletingId(snap.id);
    try {
      const resp = await apiFetch(`/api/backup/${encodeURIComponent(snap.id)}`, {
        method: "DELETE",
        headers: authHeaders(false)
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || json?.status !== "success") {
        throw new Error(json?.message || `HTTP ${resp.status}`);
      }
      await loadSnapshots();
      addLog(`Menghapus snapshot backup: ${snap.label}`);
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Gagal Menghapus Snapshot",
        detail: err?.message || "Tidak dapat menghapus snapshot."
      });
    } finally {
      setDeletingId(null);
    }
  };

  const activeNilaiCount = Object.keys(db.nilai || {}).length;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Page Heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>Integrasi & Keamanan</span>
            <span aria-hidden="true">/</span>
            <span className="text-blue-600 dark:text-blue-400 font-medium">Backup & Restore</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
            Backup & Restore Database Sekolah
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cadangkan seluruh data rapor ke file JSON lokal atau snapshot cloud server, dan pulihkan kapan saja dengan pengaman otomatis.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-lg">
          <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span>Revisi Cloud: <strong>#{db.revision || 1}</strong></span>
        </div>
      </div>

      {isViewingArchive && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Sedang melihat arsip periode lalu (Mode Baca). Pembuatan snapshot baru, restore, dan penghapusan cadangan dinonaktifkan. Anda tetap dapat mengunduh file cadangan.</span>
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`rounded-xl border p-4 flex items-start gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-100"
              : "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-100"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5 flex-1">
            <p className="text-xs font-bold">{banner.title}</p>
            <p className="text-xs opacity-90">{banner.detail}</p>
          </div>
        </div>
      )}

      {/* Active Data Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Sekolah Aktif</span>
          <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 truncate mt-1" title={db.sekolah.namaSekolah}>
            {db.sekolah.namaSekolah || "-"}
          </span>
          <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
            {db.sekolah.tahunPelajaran} • {db.sekolah.semester}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Guru / PTK</span>
          <span className="block text-xl font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {db.guru.length}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Data Murid</span>
          <span className="block text-xl font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {db.siswa.length}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Mata Pelajaran</span>
          <span className="block text-xl font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {db.mapel.length}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Tujuan Pembelajaran</span>
          <span className="block text-xl font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {db.tp.length}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-semibold">Entri Nilai</span>
          <span className="block text-xl font-extrabold font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            {activeNilaiCount}
          </span>
        </div>
      </div>

      {/* Two-Column Action Cards: Backup & Restore File */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Card 1: Backup Data */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                1. Buat Cadangan (Backup)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Unduh arsip database JSON ke komputer Anda atau simpan sebagai checkpoint di server cloud.
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Unduh File Backup Lengkap (.json)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mencakup profil sekolah, guru, murid, mapel, TP, nilai, absensi, ekstra, dan riwayat kirim Dapodik.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackupFile}
                disabled={isExportingFile}
                className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                {isExportingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{isExportingFile ? "Menyiapkan..." : "Unduh Backup (.json)"}</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleCreateCloudSnapshot} className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
            <label
              htmlFor="backup-snapshot-label"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Simpan Checkpoint Snapshot di Server Cloud
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="backup-snapshot-label"
                type="text"
                disabled={isViewingArchive}
                value={snapshotLabel}
                onChange={e => setSnapshotLabel(e.target.value)}
                placeholder="Contoh: Sebelum Input Nilai SAS Genap"
                maxLength={100}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={isViewingArchive || isCreatingSnapshot}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                {isCreatingSnapshot ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
                <span>{isCreatingSnapshot ? "Menyimpan..." : "Buat Snapshot Cloud"}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 2: Restore dari File JSON */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                2. Pulihkan dari File Backup (Restore)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Unggah file <code className="font-mono">.json</code> hasil unduhan backup untuk memulihkan database sekolah.
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-100 dark:border-amber-900/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <ArchiveRestore className="w-4 h-4" />
            </div>
          </div>

          <label className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-5 text-center transition-colors ${isViewingArchive ? "opacity-55 cursor-not-allowed" : "hover:border-blue-500 hover:bg-blue-50/30 cursor-pointer"}`}>
            <Upload className="w-6 h-6 text-slate-400" />
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {isViewingArchive ? "Restore Dinonaktifkan pada Mode Baca Arsip" : "Pilih File Backup (.json) dari Komputer"}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Sistem akan memvalidasi struktur data dan menampilkan pratinjau sebelum menimpa data aktif.
              </p>
            </div>
            <input
              type="file"
              accept=".json,application/json"
              disabled={isViewingArchive}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {uploadPreview && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileJson className="w-4 h-4 text-amber-600 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{uploadPreview.fileName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Diekspor: {formatDateId(uploadPreview.exportedAt)} • {uploadPreview.summary.namaSekolah}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadPreview(null);
                    setConfirmFileRestore(false);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2 text-center bg-white/80 dark:bg-slate-900/70 rounded-lg p-2.5 border border-amber-200/60 dark:border-amber-900/40 text-xs">
                <div>
                  <span className="block text-[10px] text-slate-400">Guru</span>
                  <span className="font-mono font-bold">{uploadPreview.summary.guruCount}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Siswa</span>
                  <span className="font-mono font-bold">{uploadPreview.summary.siswaCount}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Mapel</span>
                  <span className="font-mono font-bold">{uploadPreview.summary.mapelCount}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">TP</span>
                  <span className="font-mono font-bold">{uploadPreview.summary.tpCount}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Nilai</span>
                  <span className="font-mono font-bold">{uploadPreview.summary.nilaiCount}</span>
                </div>
              </div>

              {!confirmFileRestore ? (
                <button
                  type="button"
                  disabled={isViewingArchive}
                  onClick={() => setConfirmFileRestore(true)}
                  className="w-full py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  Lanjutkan Proses Restore dari File Ini
                </button>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Data aktif saat ini akan diganti dengan isi file backup. Server akan otomatis membuat cadangan pengaman sebelum memulihkan.
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmFileRestore(false)}
                      disabled={isRestoring}
                      className="flex-1 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      Batalkan
                    </button>
                    <button
                      type="button"
                      onClick={handleRestoreFromFile}
                      disabled={isViewingArchive || isRestoring}
                      className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isRestoring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArchiveRestore className="w-4 h-4" />}
                      <span>{isRestoring ? "Memulihkan..." : "Konfirmasi Restore Sekarang"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Card: Isi Data Uji Realistis (Semua Kelas) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Isi Data Uji Realistis (Semua Kelas)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              Mengisi secara otomatis <b>Nilai Sumatif (TP) &amp; SAS</b>, <b>Nilai Kokurikuler &amp; Deskripsi</b>, serta <b>Absensi &amp; Catatan Wali Kelas</b> untuk seluruh siswa aktif di semua kelas. Server otomatis menyimpan snapshot cadangan pengaman sebelum mengisi data agar dapat di-restore kapan saja.
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="fill-test-mode"
                value="empty_only"
                checked={fillMode === "empty_only"}
                onChange={() => {
                  setFillMode("empty_only");
                  setConfirmFillTestData(false);
                }}
                disabled={isViewingArchive || isFillingTestData}
                className="accent-emerald-600"
              />
              <span>Hanya isi yang masih kosong (aman)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="fill-test-mode"
                value="overwrite"
                checked={fillMode === "overwrite"}
                onChange={() => {
                  setFillMode("overwrite");
                  setConfirmFillTestData(false);
                }}
                disabled={isViewingArchive || isFillingTestData}
                className="accent-amber-600"
              />
              <span>Timpa semua dengan nilai uji</span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => setConfirmFillTestData(true)}
            disabled={isViewingArchive || isFillingTestData || isRestoring}
            className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
          >
            {isFillingTestData ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isFillingTestData ? "Mengisi Semua Kelas..." : "Isi Data Uji Semua Kelas"}</span>
          </button>
        </div>

        {confirmFillTestData && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-100">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Konfirmasi Pengisian Data Uji ({fillMode === "overwrite" ? "Timpa Semua" : "Isi Kosong Saja"})
                </p>
                <p className="opacity-85 mt-0.5">
                  Akan memproses seluruh siswa aktif di semua kelas. Backup otomatis dibuat terlebih dahulu sebelum data disimpan ke database cloud.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmFillTestData(false)}
                disabled={isFillingTestData}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleFillTestData()}
                disabled={isFillingTestData}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isFillingTestData ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{isFillingTestData ? "Memproses..." : "Ya, Isi Sekarang"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Card 3: Cloud Backup History Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              3. Riwayat Snapshot Cadangan Server Cloud
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Snapshot tersimpan aman di server agar Anda dapat melakukan rollback jika terjadi kesalahan input atau migrasi data.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadSnapshots()}
            disabled={isLoadingList}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? "animate-spin" : ""}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* Inline Confirmation Banner for Cloud Snapshot Restore */}
        {pendingRestoreSnapshot && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-100">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Konfirmasi Restore Snapshot: &ldquo;{pendingRestoreSnapshot.label}&rdquo;
                </p>
                <p className="opacity-85 mt-0.5">
                  Berisi {pendingRestoreSnapshot.summary.guruCount} guru, {pendingRestoreSnapshot.summary.siswaCount} siswa, {pendingRestoreSnapshot.summary.nilaiCount} entri nilai. Cadangan pengaman otomatis akan dibuat terlebih dahulu.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingRestoreSnapshot(null)}
                disabled={isRestoring}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleRestoreFromSnapshot(pendingRestoreSnapshot)}
                disabled={isRestoring}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isRestoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArchiveRestore className="w-3.5 h-3.5" />}
                <span>{isRestoring ? "Memulihkan..." : "Ya, Restore Snapshot Ini"}</span>
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Waktu Cadangan</th>
                <th className="px-3.5 py-2.5 font-semibold">Label Snapshot</th>
                <th className="px-3.5 py-2.5 font-semibold text-center">Tipe</th>
                <th className="px-3.5 py-2.5 font-semibold">Ringkasan Data</th>
                <th className="px-3.5 py-2.5 font-semibold text-right">Ukuran</th>
                <th className="px-3.5 py-2.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {snapshots.map(snap => (
                <tr key={snap.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {formatDateId(snap.createdAt)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-bold text-slate-800 dark:text-slate-100">{snap.label}</div>
                    <div className="text-[10px] text-slate-400">Oleh: {snap.createdBy}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-center">
                    {snap.type === "auto" ? (
                      <span className="inline-flex px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                        Otomatis
                      </span>
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold text-[10px]">
                        Manual
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    {snap.summary.guruCount} Guru • {snap.summary.siswaCount} Siswa • {snap.summary.nilaiCount} Nilai
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-slate-500">
                    {formatBytes(snap.sizeBytes)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadSnapshot(snap)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        title="Unduh file JSON snapshot"
                      >
                        Unduh
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingRestoreSnapshot(snap)}
                        disabled={isViewingArchive || isRestoring}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(snap)}
                        disabled={isViewingArchive || deletingId === snap.id}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        title="Hapus snapshot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {snapshots.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    {isLoadingList
                      ? "Memuat daftar cadangan cloud..."
                      : "Belum ada snapshot cadangan tersimpan di server. Klik 'Buat Snapshot Cloud' untuk membuat cadangan pertama."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
