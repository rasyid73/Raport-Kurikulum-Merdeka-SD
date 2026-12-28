import React, { useMemo, useState } from "react";
import {
  AuthSession,
  BobotNilaiRapor,
  DatabaseState,
  GradSettings,
  JENJANG_META,
  JENJANG_OPTIONS,
  JenjangSekolah,
  RaporSettings,
  Sekolah,
  formatAcademicTermLabel,
  formatKelasLabel,
  getKelasListForJenjang,
  normalizeJenjang
} from "../types";
import { normalizeBobotRapor } from "../utils/gradeCalculator";
import { APP_THEMES } from "../utils/themes";
import { showAlert } from "../utils/uiFeedback";
import {
  ArchiveRestore,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Cloud,
  Database,
  GraduationCap,
  KeyRound,
  Link2,
  LogOut,
  Moon,
  Palette,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  School,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  User,
  Wifi,
  WifiOff
} from "lucide-react";

interface PengaturanProps {
  db: DatabaseState;
  authSession: AuthSession;
  isAdmin: boolean;
  isMurid: boolean;
  isViewingArchive: boolean;
  isOffline: boolean;
  saveStatus: "saved" | "saving" | "unsaved";
  syncStatus: string;
  activeOnlineClients: number;
  isDarkMode: boolean;
  selectedTheme: string;
  selectedClass: string;
  selectedParalel: string;
  isLoggingOut: boolean;
  isNewAcademicYearCancellationAvailable: boolean;
  onUpdateSekolah: (sekolah: Sekolah) => void;
  onApplyJenjangDefaultMapel?: (jenjang: JenjangSekolah) => void;
  onUpdateBobotRapor: (nextBobot: BobotNilaiRapor) => void;
  onUpdateGradSettings: (nextGradSettings: GradSettings) => void;
  onUpdateRaporSettings: (patch: Partial<RaporSettings>) => void;
  onToggleDarkMode: () => void;
  onSelectTheme: (themeId: string) => void;
  onSelectClass: (kelas: string) => void;
  onSelectParalel: (paralel: string) => void;
  onToggleOffline: () => void;
  onFlushSaveNow: () => Promise<boolean>;
  onPullFromCloud: () => Promise<void>;
  onOpenPasswordModal: () => void;
  onOpenAcademicManager: () => void;
  onOpenRevertPromoModal: () => void;
  onNavigateMenu: (menuId: string) => void;
  onLogout: () => Promise<void> | void;
}

type SettingsTabId = "sekolah" | "penilaian" | "akademik" | "tampilan" | "akun";

const SENI_BUDAYA_OPTIONS = ["Seni Rupa", "Seni Musik", "Seni Tari", "Seni Teater"];

export default function Pengaturan({
  db,
  authSession,
  isAdmin,
  isMurid,
  isViewingArchive,
  isOffline,
  saveStatus,
  syncStatus,
  activeOnlineClients,
  isDarkMode,
  selectedTheme,
  selectedClass,
  selectedParalel,
  isLoggingOut,
  isNewAcademicYearCancellationAvailable,
  onUpdateSekolah,
  onApplyJenjangDefaultMapel,
  onUpdateBobotRapor,
  onUpdateGradSettings,
  onUpdateRaporSettings,
  onToggleDarkMode,
  onSelectTheme,
  onSelectClass,
  onSelectParalel,
  onToggleOffline,
  onFlushSaveNow,
  onPullFromCloud,
  onOpenPasswordModal,
  onOpenAcademicManager,
  onOpenRevertPromoModal,
  onNavigateMenu,
  onLogout
}: PengaturanProps) {
  const availableTabs = useMemo(() => {
    const tabs: Array<{ id: SettingsTabId; label: string; icon: React.ReactNode }> = [];
    if (isAdmin) {
      tabs.push(
        { id: "sekolah", label: "Profil Sekolah", icon: <School className="w-3.5 h-3.5" /> },
        { id: "penilaian", label: "Penilaian & Rapor", icon: <Award className="w-3.5 h-3.5" /> },
        { id: "akademik", label: "Tahun Ajaran & Data", icon: <GraduationCap className="w-3.5 h-3.5" /> }
      );
    }
    tabs.push(
      { id: "tampilan", label: "Tampilan & Preferensi", icon: <Palette className="w-3.5 h-3.5" /> },
      { id: "akun", label: "Akun & Keluar", icon: <User className="w-3.5 h-3.5" /> }
    );
    return tabs;
  }, [isAdmin]);

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => (isAdmin ? "sekolah" : "tampilan"));
  const [isSavingNow, setIsSavingNow] = useState(false);
  const [isPullingNow, setIsPullingNow] = useState(false);
  const [pendingJenjangPreset, setPendingJenjangPreset] = useState<JenjangSekolah | null>(null);

  const currentJenjang = normalizeJenjang(db.sekolah.jenjang);
  const currentJenjangMeta = JENJANG_META[currentJenjang];
  const jenjangKelasList = getKelasListForJenjang(currentJenjang);

  const effectiveTab: SettingsTabId = availableTabs.some((t) => t.id === activeTab)
    ? activeTab
    : availableTabs[0].id;

  const bobot = normalizeBobotRapor(db.bobotRapor);
  const gradSettings: GradSettings = db.gradSettings || {
    bobotRapor: 70,
    bobotAsaj: 30,
    tglSertifikatKarakter: "12 Juni 2026",
    tglKelulusan: "15 Juni 2026",
    tglIjazah: "16 Juni 2026"
  };
  const raporSettings: RaporSettings = db.raporSettings || {
    tanggalCetak: "2026-06-19",
    tempatCetak: "",
    customLogoUrl: ""
  };

  const handleSekolahFieldChange = <K extends keyof Sekolah>(field: K, value: Sekolah[K]) => {
    if (!isAdmin || isViewingArchive) return;
    onUpdateSekolah({
      ...db.sekolah,
      [field]: value
    });
  };

  const handleBobotSumatifChange = (rawVal: number) => {
    if (!isAdmin || isViewingArchive) return;
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawVal) ? rawVal : 50)));
    onUpdateBobotRapor({
      bobotSumatif: clamped,
      bobotSas: 100 - clamped
    });
  };

  const handleGradWeightChange = (rawRapor: number) => {
    if (!isAdmin || isViewingArchive) return;
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawRapor) ? rawRapor : 70)));
    onUpdateGradSettings({
      ...gradSettings,
      bobotRapor: clamped,
      bobotAsaj: 100 - clamped
    });
  };

  const handleGradDateChange = (field: "tglKelulusan" | "tglIjazah" | "tglSertifikatKarakter", value: string) => {
    if (!isAdmin || isViewingArchive) return;
    onUpdateGradSettings({
      ...gradSettings,
      [field]: value
    });
  };

  const handleSaveNowClick = async () => {
    if (isMurid) return;
    setIsSavingNow(true);
    try {
      const ok = await onFlushSaveNow();
      if (ok) {
        showAlert("Seluruh pengaturan & data sekolah tersimpan dengan aman ke cloud.", "success");
      } else if (isOffline) {
        showAlert("Data tersimpan aman di cache lokal browser (Mode Offline aktif).", "info");
      }
    } finally {
      setIsSavingNow(false);
    }
  };

  const handlePullClick = async () => {
    if (isMurid) return;
    setIsPullingNow(true);
    try {
      await onPullFromCloud();
      showAlert("Data terbaru berhasil diperiksa dari server cloud.", "success");
    } finally {
      setIsPullingNow(false);
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin || isViewingArchive) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      showAlert("Ukuran logo maksimal 512 KB agar sinkronisasi tetap ringan.", "warning");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateRaporSettings({ customLogoUrl: reader.result });
        showAlert("Logo kop rapor diperbarui & otomatis tersimpan.", "success");
      }
    };
    reader.readAsDataURL(file);
  };

  const lastSyncDisplay = (() => {
    try {
      return localStorage.getItem("dapodik_last_sync_timestamp") || "-";
    } catch {
      return "-";
    }
  })();

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header & Auto-Save Status Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 font-display">
                Pengaturan Aplikasi &amp; Akun
              </h2>
              {!isMurid && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    saveStatus === "saving"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : saveStatus === "unsaved"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {saveStatus === "saving" ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      Menyimpan Otomatis...
                    </>
                  ) : saveStatus === "unsaved" ? (
                    <>
                      <Database className="w-3 h-3" />
                      {isOffline ? "Tersimpan Lokal (Offline)" : "Menunggu Sinkronisasi"}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      Semua Data Tersimpan Aman
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {isAdmin
                ? "Kelola identitas sekolah, bobot penilaian rapor, tahun ajaran, tampilan, serta keamanan akun."
                : isMurid
                ? "Atur tampilan antarmuka, kata sandi akun, dan keluar dari sesi dengan aman."
                : "Atur preferensi kelas mengajar, tampilan, sinkronisasi cloud, serta keamanan akun."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isMurid && !isViewingArchive && (
            <button
              type="button"
              onClick={handleSaveNowClick}
              disabled={isSavingNow}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Perubahan sudah otomatis tersimpan. Klik untuk memaksa sinkronisasi cloud segera."
            >
              {isSavingNow ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{isSavingNow ? "Menyinkronkan..." : "Sinkronkan Cloud"}</span>
            </button>
          )}
          <button
            id="pengaturan-header-logout-btn"
            type="button"
            onClick={() => void onLogout()}
            disabled={isLoggingOut}
            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 disabled:opacity-60 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isLoggingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
            <span>{isLoggingOut ? "Menyimpan & Keluar..." : "Keluar / Logout"}</span>
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {availableTabs.map((tab) => {
          const isActive = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`pengaturan-tab-${tab.id}`}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-all cursor-pointer ${
                isActive
                  ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Profil & Identitas Sekolah (Admin Only) */}
      {effectiveTab === "sekolah" && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <School className="w-4 h-4 text-indigo-600" />
                Identitas Satuan Pendidikan &amp; Kepala Sekolah
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Setiap perubahan pada formulir di bawah ini otomatis tersimpan ke cloud dan langsung dipakai pada kop Rapor, Leger, dan SKL/Ijazah.
              </p>
            </div>
            {isViewingArchive && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                Mode Baca Arsip (Terkunci)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Sekolah</label>
              <input
                type="text"
                disabled={isViewingArchive}
                value={db.sekolah.namaSekolah || ""}
                onChange={(e) => handleSekolahFieldChange("namaSekolah", e.target.value)}
                placeholder={`Contoh: ${currentJenjangMeta.shortLabel} NEGERI 01 CONTOH`}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Jenjang Pendidikan</label>
              <select
                id="pengaturan-jenjang-select"
                disabled={isViewingArchive}
                value={currentJenjang}
                onChange={(e) => {
                  const nextJenjang = normalizeJenjang(e.target.value);
                  handleSekolahFieldChange("jenjang", nextJenjang);
                  if (nextJenjang !== currentJenjang) {
                    const nextClasses = getKelasListForJenjang(nextJenjang);
                    if (!nextClasses.includes(selectedClass)) {
                      onSelectClass(nextClasses[0]);
                    }
                    setPendingJenjangPreset(nextJenjang);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50/40 text-xs font-bold text-indigo-900 disabled:opacity-60"
              >
                {JENJANG_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.faseLabel})
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500 mt-1">
                {currentJenjangMeta.kelasRangeLabel} · {currentJenjangMeta.faseLabel}
              </p>
            </div>

            {onApplyJenjangDefaultMapel && !isViewingArchive && (
              <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-[11px] text-indigo-900 leading-relaxed">
                  {pendingJenjangPreset ? (
                    <>
                      Jenjang diubah ke <strong>{JENJANG_META[pendingJenjangPreset].label}</strong>. Terapkan paket mata pelajaran default jenjang ini? <span className="text-indigo-700">(Data nilai &amp; siswa yang sudah ada tetap aman; daftar mapel diperbarui sesuai paket {JENJANG_META[pendingJenjangPreset].shortLabel}.)</span>
                    </>
                  ) : (
                    <>
                      Struktur aktif: <strong>{currentJenjangMeta.label}</strong> ({currentJenjangMeta.kelasRangeLabel}, {currentJenjangMeta.faseLabel}). Anda dapat memuat ulang paket mata pelajaran standar {currentJenjangMeta.shortLabel} kapan saja.
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pendingJenjangPreset && (
                    <button
                      type="button"
                      onClick={() => setPendingJenjangPreset(null)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-bold cursor-pointer"
                    >
                      Biarkan Mapel Saat Ini
                    </button>
                  )}
                  <button
                    type="button"
                    id="pengaturan-apply-jenjang-mapel-btn"
                    onClick={() => {
                      const target = pendingJenjangPreset || currentJenjang;
                      onApplyJenjangDefaultMapel(target);
                      setPendingJenjangPreset(null);
                      showAlert(
                        `Paket mata pelajaran default ${JENJANG_META[target].shortLabel} berhasil diterapkan.`,
                        "success"
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    Terapkan Paket Mapel Default {JENJANG_META[pendingJenjangPreset || currentJenjang].shortLabel}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Status Sekolah</label>
              <select
                disabled={isViewingArchive}
                value={db.sekolah.jenisSekolah || "Negeri"}
                onChange={(e) => handleSekolahFieldChange("jenisSekolah", e.target.value as "Negeri" | "Swasta")}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-60"
              >
                <option value="Negeri">{currentJenjang === "PKBM" ? "PKBM / SKB Negeri" : `${currentJenjangMeta.shortLabel} Negeri`}</option>
                <option value="Swasta">{currentJenjangMeta.shortLabel} Swasta / Yayasan</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">NPSN</label>
              <input
                type="text"
                disabled={isViewingArchive}
                value={db.sekolah.npsn || ""}
                onChange={(e) => handleSekolahFieldChange("npsn", e.target.value)}
                placeholder="8 digit NPSN"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">NSS / Kode Satdik</label>
              <input
                type="text"
                disabled={isViewingArchive}
                value={db.sekolah.nss || ""}
                onChange={(e) => handleSekolahFieldChange("nss", e.target.value)}
                placeholder="Nomor Statistik Sekolah"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Cabang Seni dan Budaya</label>
              <select
                disabled={isViewingArchive}
                value={db.sekolah.selectedSeniBudaya || "Seni Rupa"}
                onChange={(e) => handleSekolahFieldChange("selectedSeniBudaya", e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-60"
              >
                {SENI_BUDAYA_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Pemerintah Daerah / Yayasan (Kop Rapor)</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.pemerintahDaerah || ""}
                  onChange={(e) => handleSekolahFieldChange("pemerintahDaerah", e.target.value)}
                  placeholder="Contoh: PEMERINTAH KABUPATEN ..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Dinas Pendidikan</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.namaDinas || ""}
                  onChange={(e) => handleSekolahFieldChange("namaDinas", e.target.value)}
                  placeholder="Contoh: DINAS PENDIDIKAN DAN KEBUDAYAAN"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
            </div>

            <div className="md:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Kepala Sekolah</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.namaKepalaSekolah || ""}
                  onChange={(e) => handleSekolahFieldChange("namaKepalaSekolah", e.target.value)}
                  placeholder="Nama lengkap beserta gelar"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">NIP Kepala Sekolah</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.nipKepalaSekolah || ""}
                  onChange={(e) => handleSekolahFieldChange("nipKepalaSekolah", e.target.value)}
                  placeholder="NIP 18 digit atau -"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:opacity-60"
                />
              </div>
            </div>

            <div className="md:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Alamat Jalan Sekolah</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.alamatSekolah || ""}
                  onChange={(e) => handleSekolahFieldChange("alamatSekolah", e.target.value)}
                  placeholder="Jalan / RT / RW"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Kode Pos</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.kodePos || ""}
                  onChange={(e) => handleSekolahFieldChange("kodePos", e.target.value)}
                  placeholder="5 digit kode pos"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Desa / Kelurahan</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.desaKelurahan || ""}
                  onChange={(e) => handleSekolahFieldChange("desaKelurahan", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Kecamatan</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.kecamatan || ""}
                  onChange={(e) => handleSekolahFieldChange("kecamatan", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Kabupaten / Kota</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.kabupatenKota || ""}
                  onChange={(e) => handleSekolahFieldChange("kabupatenKota", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Provinsi</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.provinsi || ""}
                  onChange={(e) => handleSekolahFieldChange("provinsi", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Email Sekolah</label>
                <input
                  type="email"
                  disabled={isViewingArchive}
                  value={db.sekolah.email || ""}
                  onChange={(e) => handleSekolahFieldChange("email", e.target.value)}
                  placeholder="email@sekolah.sch.id"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Website Sekolah</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={db.sekolah.website || ""}
                  onChange={(e) => handleSekolahFieldChange("website", e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Penilaian, Cetak Rapor & Kelulusan (Admin Only) */}
      {effectiveTab === "penilaian" && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Bobot Nilai Rapor */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Bobot Formula Nilai Rapor</h3>
                <p className="text-[11px] text-slate-500">Rumus: (Bobot Sumatif × NA Sumatif) + (Bobot SAS × Nilai SAS)</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700">Bobot NA Sumatif (TP)</span>
                <span className="text-indigo-600 font-mono text-sm">{bobot.bobotSumatif}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={isViewingArchive}
                value={bobot.bobotSumatif}
                onChange={(e) => handleBobotSumatifChange(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer disabled:opacity-60"
              />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">NA Sumatif (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={isViewingArchive}
                    value={bobot.bobotSumatif}
                    onChange={(e) => handleBobotSumatifChange(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Nilai SAS (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={isViewingArchive}
                    value={bobot.bobotSas}
                    onChange={(e) => handleBobotSumatifChange(100 - Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold font-mono"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Total bobot otomatis terjaga pada angka <strong>100%</strong> dan langsung diterapkan ke Leger &amp; Rapor seluruh kelas.
              </p>
            </div>
          </div>

          {/* Pengaturan Cetak Rapor */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Pengaturan Cetak &amp; Kop Rapor</h3>
                <p className="text-[11px] text-slate-500">Tempat, tanggal penetapan rapor, dan logo resmi sekolah</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tempat Cetak / Kota</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={raporSettings.tempatCetak || ""}
                  onChange={(e) => onUpdateRaporSettings({ tempatCetak: e.target.value })}
                  placeholder={db.sekolah.kabupatenKota || "Contoh: Surakarta"}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Cetak Rapor</label>
                <input
                  type="date"
                  disabled={isViewingArchive}
                  value={raporSettings.tanggalCetak || ""}
                  onChange={(e) => onUpdateRaporSettings({ tanggalCetak: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:opacity-60"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={raporSettings.customLogoUrl || "/assets/aistudio/tutwurikanan_c9b45d0c.png"}
                  alt="Logo Sekolah"
                  className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800">Logo Kustom Kop Rapor</div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {raporSettings.customLogoUrl ? "Logo kustom terpasang" : "Menggunakan logo bawaan (Tut Wuri Handayani)"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className={`px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer ${isViewingArchive ? "pointer-events-none opacity-50" : ""}`}>
                  Unggah Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    disabled={isViewingArchive}
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                </label>
                {raporSettings.customLogoUrl && !isViewingArchive && (
                  <button
                    type="button"
                    onClick={() => onUpdateRaporSettings({ customLogoUrl: "" })}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Pengaturan Kelulusan & Ijazah Kelas VI */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Pengaturan Kelulusan, SKL &amp; Ijazah (Kelas VI)</h3>
                <p className="text-[11px] text-slate-500">Bobot Nilai Akhir Ijazah serta tanggal terbit dokumen kelulusan</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Bobot Rata-rata Rapor (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isViewingArchive}
                  value={gradSettings.bobotRapor}
                  onChange={(e) => handleGradWeightChange(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Bobot Nilai ASAJ (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isViewingArchive}
                  value={gradSettings.bobotAsaj}
                  onChange={(e) => handleGradWeightChange(100 - Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Kelulusan / SKL</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={gradSettings.tglKelulusan}
                  onChange={(e) => handleGradDateChange("tglKelulusan", e.target.value)}
                  placeholder="Contoh: 15 Juni 2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Ijazah / Transkrip</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={gradSettings.tglIjazah}
                  onChange={(e) => handleGradDateChange("tglIjazah", e.target.value)}
                  placeholder="Contoh: 16 Juni 2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Sertifikat Karakter</label>
                <input
                  type="text"
                  disabled={isViewingArchive}
                  value={gradSettings.tglSertifikatKarakter}
                  onChange={(e) => handleGradDateChange("tglSertifikatKarakter", e.target.value)}
                  placeholder="Contoh: 12 Juni 2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Tahun Ajaran, Kenaikan Kelas & Pemeliharaan (Admin Only) */}
      {effectiveTab === "akademik" && isAdmin && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Periode Akademik &amp; Kenaikan Kelas</h3>
                  <p className="text-[11px] text-slate-500">
                    Periode aktif saat ini: <strong>{formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}</strong> ·{" "}
                    {Object.keys(db.academicArchives || {}).length} arsip semester tersimpan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAcademicManager}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <GraduationCap className="w-4 h-4" />
                <span>Kelola Tahun Ajaran &amp; Kenaikan</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={`p-4 rounded-xl border ${
                isNewAcademicYearCancellationAvailable
                  ? "bg-amber-50 border-amber-200"
                  : "bg-slate-50 border-slate-200"
              }`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                      Pembatalan Lulus / Naik Kelas
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {isNewAcademicYearCancellationAvailable
                        ? "Tahun Ajaran Baru aktif. Anda dapat membatalkan kelulusan atau kenaikan kelas bagi peserta didik tertentu yang belum memenuhi syarat."
                        : "Tombol ini otomatis aktif pada Tahun Ajaran Baru setelah proses kenaikan kelas otomatis dijalankan."}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    isNewAcademicYearCancellationAvailable ? "bg-amber-200 text-amber-900" : "bg-slate-200 text-slate-600"
                  }`}>
                    {isNewAcademicYearCancellationAvailable ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!isNewAcademicYearCancellationAvailable}
                  onClick={onOpenRevertPromoModal}
                  className="mt-3 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-[11px] font-bold cursor-pointer disabled:cursor-not-allowed"
                >
                  Buka Pembatalan Lulus / Naik Kelas
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-indigo-600" />
                    Ringkasan Data Sekolah Aktif
                  </h4>
                  <div className="grid grid-cols-3 gap-2 mt-2.5 text-center">
                    <div className="p-2 rounded-lg bg-white border border-slate-200">
                      <div className="text-sm font-extrabold text-slate-900">{db.guru.length}</div>
                      <div className="text-[10px] text-slate-500">Guru</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-slate-200">
                      <div className="text-sm font-extrabold text-slate-900">
                        {db.siswa.filter((s) => (s.kelas || "").toUpperCase() !== "LULUS").length}
                      </div>
                      <div className="text-[10px] text-slate-500">Murid Aktif</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-slate-200">
                      <div className="text-sm font-extrabold text-slate-900">{Object.keys(db.nilai || {}).length}</div>
                      <div className="text-[10px] text-slate-500">Entri Nilai</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigateMenu("backup_restore")}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-amber-100 text-amber-700 shrink-0">
                  <ArchiveRestore className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">Backup &amp; Restore Database</div>
                  <div className="text-[11px] text-slate-500">Unduh cadangan JSON, buat snapshot, atau pulihkan data.</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateMenu("dapodik_services")}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">Sinkronisasi Web Service Dapodik</div>
                  <div className="text-[11px] text-slate-500">Tarik data PTK/PD atau kirim nilai rapor ke Dapodik.</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Tampilan, Preferensi Kerja & Cloud Sync (All Roles) */}
      {effectiveTab === "tampilan" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Tema & Mode Gelap */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                  <Palette className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Tema Warna &amp; Mode Layar</h3>
                  <p className="text-[11px] text-slate-500">Preferensi otomatis tersimpan di perangkat Anda</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleDarkMode}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  isDarkMode
                    ? "bg-slate-800 border-slate-700 text-amber-400"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDarkMode ? "Mode Terang" : "Mode Gelap"}</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                  Tema Gradien Aplikasi
                </span>
                <span className="text-[10px] font-mono text-slate-400">6 Tema 4-Stop</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {APP_THEMES.map((t) => {
                  const active = selectedTheme === t.id;
                  const gradBg = `linear-gradient(135deg, ${t.stops[0]} 0%, ${t.stops[1]} 35%, ${t.stops[2]} 70%, ${t.stops[3]} 100%)`;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTheme(t.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer overflow-hidden ${
                        active
                          ? "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/40"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div
                        className="h-12 w-full rounded-lg mb-2 relative flex items-end justify-between p-1.5 shadow-inner"
                        style={{ background: gradBg }}
                      >
                        <div className="flex items-center gap-1">
                          {t.stops.map((stop) => (
                            <span
                              key={stop}
                              className="w-3 h-3 rounded-full border border-white/80 shadow-xs"
                              style={{ backgroundColor: stop }}
                              title={stop}
                            />
                          ))}
                        </div>
                        {active && (
                          <span className="px-1.5 py-0.5 rounded bg-white/90 text-slate-900 text-[9px] font-extrabold shadow-xs">
                            Aktif
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-slate-900">{t.label}</span>
                        <span className="text-[9px] font-mono uppercase text-slate-400">{t.styleName}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{t.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Preferensi Kelas & Sinkronisasi */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {isMurid ? "Status Koneksi Portal" : "Preferensi Kelas & Sinkronisasi Cloud"}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isMurid ? "Status sinkronisasi data rapor Anda" : "Atur ruang kerja aktif & kontrol penyimpanan otomatis"}
                </p>
              </div>
            </div>

            {!isMurid && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Kelas Aktif</label>
                  <select
                    value={selectedClass}
                    onChange={(e) => onSelectClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold"
                  >
                    {jenjangKelasList.map((cls) => (
                      <option key={cls} value={cls}>{formatKelasLabel(cls, currentJenjang)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Rombel / Paralel</label>
                  <select
                    value={selectedParalel}
                    onChange={(e) => onSelectParalel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold"
                  >
                    <option value="Semua">Semua Room</option>
                    <option value="A">Room A</option>
                    <option value="B">Room B</option>
                    <option value="C">Room C</option>
                    <option value="D">Room D</option>
                  </select>
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  {isOffline ? (
                    <WifiOff className="w-4 h-4 text-amber-600" />
                  ) : (
                    <Wifi className="w-4 h-4 text-emerald-600" />
                  )}
                  <span>Status Jaringan: {syncStatus}</span>
                </div>
                <span className="text-[10px] font-mono font-bold text-slate-500">
                  {activeOnlineClients} perangkat aktif
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Sinkronisasi terakhir: <strong className="text-slate-700">{lastSyncDisplay}</strong>
              </div>

              {!isMurid && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onToggleOffline}
                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      isOffline
                        ? "bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700"
                        : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    {isOffline ? <Cloud className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                    <span>{isOffline ? "Aktifkan Mode Online" : "Simulasi Mode Offline"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePullClick}
                    disabled={isPullingNow || isOffline}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isPullingNow ? "animate-spin" : ""}`} />
                    <span>Tarik Data Terbaru</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Akun, Keamanan & Tombol Keluar Aman (All Roles) */}
      {effectiveTab === "akun" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Info Akun & Ganti Sandi */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-11 h-11 rounded-full bg-indigo-100 text-indigo-700 font-extrabold text-sm flex items-center justify-center shrink-0">
                {(authSession.user.nama || "U").slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 truncate">{authSession.user.nama}</h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  Peran: {authSession.user.role.toUpperCase()} · Username: {authSession.user.username}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Satuan Pendidikan</div>
                <div className="font-bold text-slate-800 mt-0.5 truncate">
                  {db.sekolah.namaSekolah || authSession.user.schoolNama || "-"}
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  NPSN: {db.sekolah.npsn || "-"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Identitas Terdaftar</div>
                <div className="font-bold text-slate-800 mt-0.5 font-mono">
                  {authSession.user.nip
                    ? `NIP ${authSession.user.nip}`
                    : authSession.user.nisn
                    ? `NISN ${authSession.user.nisn}`
                    : authSession.user.email || authSession.user.username}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {authSession.user.kelas && authSession.user.kelas !== "-"
                    ? `Kelas ${authSession.user.kelas}${authSession.user.paralel && authSession.user.paralel !== "-" ? `-${authSession.user.paralel}` : ""}`
                    : authSession.user.jabatan || "Akses Penuh"}
                </div>
              </div>
            </div>

            {authSession.user.requiresPasswordChange && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-900">
                  Anda masih menggunakan kata sandi bawaan. Demi keamanan, segera perbarui ke kata sandi pribadi.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPasswordModal}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Ganti Kata Sandi Akun</span>
            </button>
          </div>

          {/* Keluar dengan Penyimpanan Otomatis Aman */}
          <div className="bg-white border border-rose-200 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Keluar dari Aplikasi dengan Aman</h3>
                  <p className="text-[11px] text-slate-500">Proteksi data otomatis sebelum menutup sesi</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
                <p>
                  Saat Anda menekan tombol <strong>Keluar / Logout</strong>, sistem otomatis:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Mengirim seluruh perubahan nilai, absensi, profil sekolah, dan pengaturan yang masih menunggu antrean ke server cloud.</li>
                  <li>Memberi peringatan konfirmasi apabila terdapat perubahan lokal yang gagal dikirim karena gangguan jaringan.</li>
                  <li>Membersihkan cache sesi sementara dari memori browser agar data tidak diakses pengguna lain di perangkat yang sama.</li>
                </ul>
              </div>
            </div>

            <button
              id="pengaturan-panel-logout-btn"
              type="button"
              onClick={() => void onLogout()}
              disabled={isLoggingOut}
              className="w-full px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {isLoggingOut ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menyimpan Data &amp; Menutup Sesi...</span>
                </>
              ) : (
                <>
                  <LogOut className="w-4 h-4" />
                  <span>Keluar dari Aplikasi (Auto-Saved)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
