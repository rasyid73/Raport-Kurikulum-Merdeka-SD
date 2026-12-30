import React, { Suspense, lazy, useState, useEffect, useRef, useMemo } from "react";
import {
  AbsenSiswa,
  AcademicTermArchive,
  AuthSession,
  BobotNilaiRapor,
  ClassLockRecord,
  DatabaseState,
  GradDocMetadataEntry,
  GradSettings,
  KatrolBackupRecord,
  LastAcademicPromotionRecord,
  RaporSettings,
  Sekolah,
  Guru,
  Siswa,
  Mapel,
  TP,
  NilaiMap,
  AbsenMap,
  Ekstra,
  SiswaEkstraMap,
  buildAcademicTermKey,
  filterTPsBySemester,
  formatAcademicTermLabel,
  formatKelasLabel,
  getClassLockStatus,
  getDefaultMapelForJenjang,
  getGraduationKelas,
  getKelasListForJenjang,
  getMapelForKelas,
  getNextAcademicYear,
  getNextKelasInJenjang,
  isGraduationKelas,
  isKepsekOrAdminUser,
  normalizeJenjang,
  normalizeKelasCode,
  normalizeSemesterNumber,
  sortSiswaByName
} from "./types";
import { normalizeBobotRapor } from "./utils/gradeCalculator";
import { analyzeClassReadiness, analyzeDapodikSyncProgress } from "./utils/raporReadiness";
import { APP_THEMES, buildThemeStyleCss, getAppTheme, resolveValidThemeId } from "./utils/themes";
import { showAlert, showConfirm } from "./utils/uiFeedback";
import { formatNamaGuru } from "./utils/nameFormatter";
import LoginPage from "./components/LoginPage";
import { GlobalFeedbackLayer } from "./components/GlobalFeedbackLayer";
import {
  ArchiveRestore,
  School,
  Users,
  BookOpen,
  Database,
  Link2,
  Printer,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Sliders,
  Award,
  Calendar,
  Layers,
  Sparkles,
  Info,
  Sun,
  Moon,
  TrendingUp,
  X,
  Check,
  Server,
  AlertCircle,
  Clock,
  KeyRound,
  ShieldAlert,
  History,
  GraduationCap,
  ArrowRight,
  ChevronDown,
  RotateCcw,
  Search,
  Menu,
  Settings,
  Save,
  CheckCircle2,
  Scale
} from "lucide-react";

const Dashboard = lazy(() => import("./components/Dashboard"));
const DataGuru = lazy(() => import("./components/DataGuru"));
const DataSiswa = lazy(() => import("./components/DataSiswa"));
const MapelDanTP = lazy(() => import("./components/MapelDanTP"));
const InputNilai = lazy(() => import("./components/InputNilai"));
const EkstraAbsen = lazy(() => import("./components/EkstraAbsen"));
const KatrolNilai = lazy(() => import("./components/KatrolNilai"));
const CetakRaport = lazy(() => import("./components/CetakRaport"));
const Kokurikuler = lazy(() => import("./components/Kokurikuler"));
const LegerNilai = lazy(() => import("./components/LegerNilai").then((m) => ({ default: m.LegerNilai })));
const WhatsAppModal = lazy(() => import("./components/WhatsAppModal"));
const DapodikServices = lazy(() => import("./components/DapodikServices"));
const KelulusanIjazah = lazy(() => import("./components/KelulusanIjazah"));
const BackupRestore = lazy(() => import("./components/BackupRestore"));
const Pengaturan = lazy(() => import("./components/Pengaturan"));
const RaporChatbot = lazy(() => import("./components/RaporChatbot"));

// Default local initial state fallback matching serverDb structure (no hardcoded school identity)
const defaultState: DatabaseState = {
  sekolah: {
    namaSekolah: "",
    npsn: "",
    nss: "",
    alamatSekolah: "",
    kodePos: "",
    desaKelurahan: "",
    kecamatan: "",
    kabupatenKota: "",
    provinsi: "",
    website: "",
    email: "",
    namaKepalaSekolah: "",
    nipKepalaSekolah: "",
    tahunPelajaran: "2025/2026",
    semester: "1 (Ganjil)",
    selectedSeniBudaya: "Seni Rupa",
    primaryColor: "#4f46e5",
    jenisSekolah: "Negeri"
  },
  guru: [],
  siswa: [],
  mapel: [
    { id: "m1", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama" },
    { id: "m2", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum" },
    { id: "m3", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum" },
    { id: "m4", kode: "MTK", nama: "Matematika", tipe: "Umum" },
    { id: "m5", kode: "IPAS", nama: "Ilmu Pengetahuan Alam dan Sosial (IPAS)", tipe: "Umum" },
    { id: "m7", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum" },
    { id: "m9", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum" },
    { id: "m8", kode: "BING", nama: "Bahasa Inggris", tipe: "Muatan Lokal" },
    { id: "m10", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Muatan Lokal" }
  ],
  tp: [],
  nilai: {},
  absen: {},
  ekstra: [
    { id: "ek1", nama: "Pramuka" },
    { id: "ek_btq", nama: "BTQ" },
    { id: "ek2", nama: "UKS" },
    { id: "ek3", nama: "Paskibra" }
  ],
  siswaEkstra: {},
  kokurikuler: {
    dimsByKelas: {},
    kaihByKelas: {}
  },
  bobotRapor: {
    bobotSumatif: 50,
    bobotSas: 50
  },
  dapodikSyncState: {
    matevSent: {},
    nilaiSent: {}
  },
  gradSettings: {
    bobotRapor: 70,
    bobotAsaj: 30,
    tglSertifikatKarakter: "12 Juni 2026",
    tglKelulusan: "15 Juni 2026",
    tglIjazah: "16 Juni 2026"
  },
  gradMetadata: {},
  raporSettings: {
    tanggalCetak: "2026-06-19",
    tempatCetak: "",
    customLogoUrl: "",
    paperSize: "a4",
    marginMm: { top: 15, right: 15, bottom: 15, left: 15 },
    showQrVerification: true,
    ttdKepsekUrl: "",
    ttdWaliByKelas: {},
    keputusanBySiswa: {},
    catatanOverrides: {},
    kokurikulerOverrides: {},
    deskripsiOverrides: {}
  },
  katrolBackups: {},
  classLocks: {},
  academicArchives: {},
  revision: 0,
  updatedAt: 0
};

const getScopedCacheKey = (session: AuthSession | null): string | null => {
  if (!session || session.user.role === "murid") return null;
  const schoolPart = (session.user.schoolId || "default")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  const identity = (session.user.username || session.user.nip || session.user.siswaId || session.user.nama || "user")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  return `raport_sd_db_${schoolPart}_${session.user.role}_${identity}`;
};

let scopedCacheTimer: ReturnType<typeof setTimeout> | null = null;
const writeScopedCacheImmediate = (session: AuthSession | null, state: DatabaseState) => {
  const key = getScopedCacheKey(session);
  if (!key) return;
  if (scopedCacheTimer) {
    clearTimeout(scopedCacheTimer);
    scopedCacheTimer = null;
  }
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
};

const saveScopedCache = (session: AuthSession | null, state: DatabaseState) => {
  const key = getScopedCacheKey(session);
  if (!key) return;
  if (scopedCacheTimer) {
    clearTimeout(scopedCacheTimer);
  }
  scopedCacheTimer = setTimeout(() => {
    scopedCacheTimer = null;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, 80);
};

const clearAllDbCaches = () => {
  try {
    localStorage.removeItem("raport_sd_db");
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("raport_sd_db_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
};

const getSiswaDiff = (local: Siswa[], server: Siswa[]) => {
  const localMap = new Map((local || []).map(s => [s.nama.toUpperCase().trim(), s]));
  const serverMap = new Map((server || []).map(s => [s.nama.toUpperCase().trim(), s]));

  const addedToLocal: string[] = [];
  (local || []).forEach(s => {
    const key = s.nama.toUpperCase().trim();
    if (!serverMap.has(key)) {
      addedToLocal.push(s.nama);
    }
  });

  const removedInLocal: string[] = [];
  (server || []).forEach(s => {
    const key = s.nama.toUpperCase().trim();
    if (!localMap.has(key)) {
      removedInLocal.push(s.nama);
    }
  });

  return { addedToLocal, removedInLocal };
};

export default function App() {
  // Never hydrate potentially sensitive student/teacher data from unauthenticated localStorage before login
  const [db, setDb] = useState<DatabaseState>(defaultState);

  useEffect(() => {
    try {
      localStorage.removeItem("raport_sd_db");
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Session stored strictly in React memory (never persisted to localStorage/sessionStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const authSessionRef = useRef<AuthSession | null>(null);
  authSessionRef.current = authSession;
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authSession?.token || null;

  // Password Change Modal state
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [oldPasswordInput, setOldPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [passwordFormError, setPasswordFormError] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [dismissedPwdBanner, setDismissedPwdBanner] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isLoggingOutRef = useRef<boolean>(false);

  const authFetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (authTokenRef.current) {
      headers.set("Authorization", `Bearer ${authTokenRef.current}`);
    }
    const response = await fetch(input, { ...init, headers });
    if (response.status === 401) {
      setAuthSession(null);
    }
    return response;
  };

  const [activeMenu, setActiveMenu] = useState<string>("dashboard");
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const handleSelectMenu = (menuId: string) => {
    setActiveMenu(menuId);
    setIsMobileSidebarOpen(false);
  };
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileSidebarOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileSidebarOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    document.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);
  const [viewingTermKey, setViewingTermKey] = useState<string>("");
  const [isAcademicModalOpen, setIsAcademicModalOpen] = useState<boolean>(false);
  const [academicActionMode, setAcademicActionMode] = useState<"archive_current" | "next_semester" | "promote_year" | "switch_term">("next_semester");
  const [targetNextYear, setTargetNextYear] = useState<string>("");
  const [targetNextSemester, setTargetNextSemester] = useState<"1 (Ganjil)" | "2 (Genap)">("2 (Genap)");
  const [keepTpOnTransition, setKeepTpOnTransition] = useState<boolean>(false);
  const [promoteStudentsFlag, setPromoteStudentsFlag] = useState<boolean>(true);
  const [switchTargetKey, setSwitchTargetKey] = useState<string>("");
  const [isTransitioningTerm, setIsTransitioningTerm] = useState<boolean>(false);

  // Admin Account Action Menu & Pembatalan Lulus / Naik Kelas Modal
  const [isAdminMenuOpen, setIsAdminMenuOpen] = useState<boolean>(false);
  const adminMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const [isRevertPromoModalOpen, setIsRevertPromoModalOpen] = useState<boolean>(false);
  const [revertPromoSearch, setRevertPromoSearch] = useState<string>("");
  const [revertPromoFilter, setRevertPromoFilter] = useState<"all" | "graduated" | "promoted" | "reverted">("all");
  const [revertSelectedIds, setRevertSelectedIds] = useState<string[]>([]);
  const [isRevertingPromo, setIsRevertingPromo] = useState<boolean>(false);

  const isAdmin = authSession?.user.role === "admin";
  const isMurid = authSession?.user.role === "murid";

  useEffect(() => {
    if (!isAdminMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (adminMenuContainerRef.current && !adminMenuContainerRef.current.contains(e.target as Node)) {
        setIsAdminMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsAdminMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isAdminMenuOpen]);

  // Preload default workspace module shortly after login so first view transitions cleanly
  useEffect(() => {
    if (!authSession) return;
    const timer = setTimeout(() => {
      if (authSession.user.role === "murid") {
        void import("./components/CetakRaport");
        void import("./components/LegerNilai");
      } else {
        void import("./components/Dashboard");
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [authSession?.user.role]);

  const activeTermKey = buildAcademicTermKey(db.sekolah.tahunPelajaran, db.sekolah.semester);
  const activeArchiveEntry =
    viewingTermKey && viewingTermKey !== activeTermKey
      ? db.academicArchives?.[viewingTermKey]
      : undefined;
  const isViewingArchive = Boolean(activeArchiveEntry);
  const isViewingArchiveRef = useRef<boolean>(false);
  isViewingArchiveRef.current = isViewingArchive;

  const effectiveDb: DatabaseState = useMemo(() => {
    if (!activeArchiveEntry) {
      return {
        ...db,
        tp: filterTPsBySemester(db.tp, db.sekolah.semester)
      };
    }
    return {
      ...db,
      sekolah: {
        ...db.sekolah,
        tahunPelajaran: activeArchiveEntry.tahunPelajaran,
        semester: activeArchiveEntry.semester
      },
      guru: activeArchiveEntry.guru || [],
      siswa: activeArchiveEntry.siswa || [],
      mapel:
        activeArchiveEntry.mapel && activeArchiveEntry.mapel.length > 0
          ? activeArchiveEntry.mapel
          : db.mapel,
      tp: filterTPsBySemester(activeArchiveEntry.tp || [], activeArchiveEntry.semester),
      nilai: activeArchiveEntry.nilai || {},
      absen: activeArchiveEntry.absen || {},
      ekstra:
        activeArchiveEntry.ekstra && activeArchiveEntry.ekstra.length > 0
          ? activeArchiveEntry.ekstra
          : db.ekstra,
      siswaEkstra: activeArchiveEntry.siswaEkstra || {},
      kokurikuler: activeArchiveEntry.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} },
      bobotRapor: activeArchiveEntry.bobotRapor || db.bobotRapor,
      raporSettings: activeArchiveEntry.raporSettings || db.raporSettings,
      katrolBackups: activeArchiveEntry.katrolBackups || {},
      dapodikSyncState: activeArchiveEntry.dapodikSyncState || { matevSent: {}, nilaiSent: {} }
    };
  }, [db, activeArchiveEntry]);

  const liveGuruRecord = useMemo(() => {
    if (isAdmin || isMurid || !authSession?.user) return null;
    return (
      effectiveDb.guru.find(
        (g) =>
          (authSession.user.guruId && g.id === authSession.user.guruId) ||
          (authSession.user.nip && g.nip === authSession.user.nip)
      ) || null
    );
  }, [isAdmin, isMurid, authSession?.user, effectiveDb.guru]);

  const currentJenjang = normalizeJenjang(effectiveDb.sekolah?.jenjang);
  const jenjangKelasList = useMemo(() => getKelasListForJenjang(currentJenjang), [currentJenjang]);
  const graduationKelas = getGraduationKelas(currentJenjang);

  const allowedGuruKelasList = useMemo<string[]>(() => {
    if (isAdmin || isMurid) return jenjangKelasList;
    const valid = jenjangKelasList;
    const multi = (
      liveGuruRecord?.assignedKelasList ||
      authSession?.user?.assignedKelasList ||
      []
    )
      .map((k) => normalizeKelasCode(k))
      .filter((k) => valid.includes(k));
    if (multi.length > 0) return Array.from(new Set(multi));
    const singleRaw = liveGuruRecord?.kelas || authSession?.user?.kelas || "";
    const singleNorm = singleRaw && singleRaw !== "-" ? normalizeKelasCode(singleRaw) : "";
    if (valid.includes(singleNorm)) return [singleNorm];
    return valid;
  }, [isAdmin, isMurid, liveGuruRecord, authSession?.user, jenjangKelasList]);

  const allowedGuruMapelIds = useMemo<string[] | null>(() => {
    if (isAdmin || isMurid) return null;
    const list =
      liveGuruRecord?.assignedMapelIds ||
      authSession?.user?.assignedMapelIds ||
      [];
    return list.length > 0 ? list : null;
  }, [isAdmin, isMurid, liveGuruRecord, authSession?.user]);

  const studentMatchesSession = (s: Siswa) => {
    if (!authSession?.user) return false;
    if (authSession.user.siswaId && s.id === authSession.user.siswaId) return true;
    const sessionNisn = (authSession.user.nisn || "").trim();
    const sNisn = (s.nisn || "").trim();
    return Boolean(sessionNisn && sNisn && sessionNisn === sNisn);
  };

  const effectiveMuridRecord = isMurid
    ? effectiveDb.siswa.find(studentMatchesSession) || null
    : null;
  const effectiveMuridRawKelas = effectiveMuridRecord?.kelas || authSession?.user.kelas || "";
  const muridClass = isMurid && effectiveMuridRawKelas ? normalizeKelasCode(effectiveMuridRawKelas) : "";
  const canMuridAccessKelulusan = useMemo(() => {
    if (!isMurid) return false;
    if (isGraduationKelas(muridClass, currentJenjang) || muridClass === "LULUS") return true;
    const userKelas = normalizeKelasCode(authSession?.user.kelas || "");
    if (isGraduationKelas(userKelas, currentJenjang) || userKelas === "LULUS") return true;
    return (Object.values(db.academicArchives || {}) as AcademicTermArchive[]).some((arch) =>
      (arch.siswa || []).some((s) => studentMatchesSession(s) && isGraduationKelas(s.kelas, currentJenjang))
    );
  }, [isMurid, muridClass, currentJenjang, authSession?.user.kelas, authSession?.user.siswaId, authSession?.user.nisn, db.academicArchives]);

  const termSelectorOptions = useMemo(() => {
    const parseYearStart = (tapel: string) => {
      const m = String(tapel || "").match(/(\d{4})/);
      return m ? parseInt(m[1], 10) : 0;
    };
    const items: Array<{ termKey: string; tahunPelajaran: string; semester: string; isActive: boolean; kelasBadge?: string }> = [];
    const seen = new Set<string>();

    const includeActiveForMurid = !isMurid || (db.siswa.some((s) => studentMatchesSession(s) && normalizeKelasCode(s.kelas) !== "LULUS"));
    if (includeActiveForMurid) {
      const activeStudent = isMurid ? db.siswa.find(studentMatchesSession) : undefined;
      seen.add(activeTermKey);
      items.push({
        termKey: activeTermKey,
        tahunPelajaran: db.sekolah.tahunPelajaran || "2025/2026",
        semester: db.sekolah.semester || "1 (Ganjil)",
        isActive: true,
        kelasBadge: activeStudent ? normalizeKelasCode(activeStudent.kelas) : undefined
      });
    }

    (Object.values(db.academicArchives || {}) as AcademicTermArchive[]).forEach((arch) => {
      if (!arch || !arch.termKey || seen.has(arch.termKey)) return;
      if (isMurid) {
        const matched = (arch.siswa || []).find(studentMatchesSession);
        if (!matched || normalizeKelasCode(matched.kelas) === "LULUS") return;
        seen.add(arch.termKey);
        items.push({
          termKey: arch.termKey,
          tahunPelajaran: arch.tahunPelajaran,
          semester: arch.semester,
          isActive: false,
          kelasBadge: normalizeKelasCode(matched.kelas)
        });
      } else {
        seen.add(arch.termKey);
        items.push({
          termKey: arch.termKey,
          tahunPelajaran: arch.tahunPelajaran,
          semester: arch.semester,
          isActive: false
        });
      }
    });

    if (items.length === 0) {
      items.push({
        termKey: activeTermKey,
        tahunPelajaran: db.sekolah.tahunPelajaran || "2025/2026",
        semester: db.sekolah.semester || "1 (Ganjil)",
        isActive: true
      });
    }

    return items.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      const yDiff = parseYearStart(b.tahunPelajaran) - parseYearStart(a.tahunPelajaran);
      if (yDiff !== 0) return yDiff;
      return Number(normalizeSemesterNumber(b.semester)) - Number(normalizeSemesterNumber(a.semester));
    });
  }, [db.sekolah.tahunPelajaran, db.sekolah.semester, db.academicArchives, db.siswa, activeTermKey, isMurid, authSession?.user.siswaId, authSession?.user.nisn]);

  // Auto-select latest historical archive for Alumni (LULUS) or adjust class when switching period
  useEffect(() => {
    if (!isMurid) return;
    if (viewingTermKey) return;
    const activeMatched = db.siswa.find(studentMatchesSession);
    if (activeMatched && normalizeKelasCode(activeMatched.kelas) === "LULUS") {
      const firstArchiveOption = termSelectorOptions.find((opt) => !opt.isActive);
      if (firstArchiveOption) {
        setViewingTermKey(firstArchiveOption.termKey);
      }
    }
  }, [isMurid, db.siswa, termSelectorOptions, viewingTermKey]);

  const handleLoginSuccess = (session: AuthSession) => {
    hasLocalUnsyncedEditsRef.current = false;
    hasPendingStructuralEditRef.current = false;
    pendingDeltaRef.current = {};
    setSyncConflictData(null);
    setDismissedPwdBanner(false);
    setViewingTermKey("");
    setIsAcademicModalOpen(false);
    setAuthSession(session);
    if (session.user.role === "murid") {
      clearAllDbCaches();
      setDb(defaultState);
      dbRef.current = defaultState;
      const sessionClasses = getKelasListForJenjang(dbRef.current.sekolah?.jenjang);
      const sessionGrad = getGraduationKelas(dbRef.current.sekolah?.jenjang);
      const normKelas = session.user.kelas ? normalizeKelasCode(session.user.kelas) : "";
      if (normKelas && sessionClasses.includes(normKelas)) {
        setSelectedClass(normKelas);
      } else if (normKelas === "LULUS") {
        setSelectedClass(sessionGrad);
      }
      const normParalel = (session.user.paralel || "").trim().toUpperCase();
      if (normParalel && ["A", "B", "C", "D"].includes(normParalel)) {
        setSelectedParalel(normParalel);
      } else {
        setSelectedParalel("Semua");
      }
      setActiveMenu("cetak_raport");
    } else if (session.user.role === "guru") {
      const validCls = getKelasListForJenjang(dbRef.current.sekolah?.jenjang);
      const multiCls = (session.user.assignedKelasList || [])
        .map((k) => normalizeKelasCode(k))
        .filter((k) => validCls.includes(k));
      if (multiCls.length > 0) {
        setSelectedClass(multiCls[0]);
      } else if (session.user.kelas && validCls.includes(normalizeKelasCode(session.user.kelas))) {
        setSelectedClass(normalizeKelasCode(session.user.kelas));
      }
      if (session.user.paralel && ["A", "B", "C", "D"].includes(session.user.paralel)) {
        setSelectedParalel(session.user.paralel);
      }
      if (activeMenu === "guru" || activeMenu === "dapodik_services" || activeMenu === "backup_restore") {
        setActiveMenu("dashboard");
      }
    }
    addLog(`Berhasil masuk sebagai ${session.user.nama} (${session.user.role.toUpperCase()}).`);
  };

  const flushAllPendingSaves = async (): Promise<boolean> => {
    if (!authTokenRef.current || authSessionRef.current?.user.role === "murid" || isViewingArchiveRef.current) {
      return true;
    }
    if (deltaTimerRef.current) {
      clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = null;
    }
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    clearDeltaRetryTimer();
    clearStructuralRetryTimer();
    writeScopedCacheImmediate(authSessionRef.current, dbRef.current);

    if (isOfflineRef.current) {
      return !hasPendingLocalEdits();
    }

    await flushPendingDelta(false);
    if (hasPendingStructuralEditRef.current) {
      await syncWithServer(false, dbRef.current);
    }
    return !hasPendingLocalEdits();
  };

  const handleLogout = async () => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    setIsLoggingOut(true);
    setIsMobileSidebarOpen(false);
    setIsAdminMenuOpen(false);
    try {
      const canAutoFlush =
        Boolean(authTokenRef.current) &&
        authSessionRef.current?.user.role !== "murid" &&
        !isViewingArchiveRef.current;

      if (canAutoFlush) {
        const cleanSaved = await flushAllPendingSaves();
        if (!cleanSaved && hasPendingLocalEdits()) {
          const msg = isOffline
            ? "Mode offline masih aktif dan terdapat perubahan data yang belum terkirim ke server cloud. Tetap keluar dari aplikasi?"
            : "Terdapat perubahan data yang belum berhasil tersinkron ke server cloud. Tetap keluar dari aplikasi?";
          const confirmed = await showConfirm(msg, {
            title: "Perubahan Belum Tersinkron",
            confirmLabel: "Tetap Keluar",
            cancelLabel: "Batal & Periksa",
            danger: true
          });
          if (!confirmed) {
            return;
          }
        }
      }

      const token = authTokenRef.current;
      if (deltaTimerRef.current) {
        clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = null;
      }
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (scopedCacheTimer) {
        clearTimeout(scopedCacheTimer);
        scopedCacheTimer = null;
      }
      clearDeltaRetryTimer();
      hasLocalUnsyncedEditsRef.current = false;
      hasPendingStructuralEditRef.current = false;
      pendingDeltaRef.current = {};
      clearAllDbCaches();
      setDb(defaultState);
      dbRef.current = defaultState;
      setAuthSession(null);
      setActiveMenu("dashboard");
      setViewingTermKey("");
      setIsAcademicModalOpen(false);
      setIsAdminMenuOpen(false);
      setIsMobileSidebarOpen(false);
      setIsRevertPromoModalOpen(false);
      setSyncConflictData(null);
      setIsPasswordModalOpen(false);
      if (token) {
        try {
          await fetch("/api/auth/logout", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
          });
        } catch {
          // Ignore network errors on sign-out
        }
      }
      try {
        const { logout: firebaseLogout } = await import("./googleAuth");
        await firebaseLogout();
      } catch {
        // Ignore Firebase sign-out errors
      }
    } finally {
      isLoggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  };

  const handleSubmitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFormError("");
    if (!oldPasswordInput || !newPasswordInput) {
      setPasswordFormError("Kata sandi lama dan baru wajib diisi.");
      return;
    }
    if (newPasswordInput.length < 6) {
      setPasswordFormError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordFormError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await authFetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: oldPasswordInput,
          newPassword: newPasswordInput
        })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.status !== "success") {
        setPasswordFormError(json?.message || "Gagal memperbarui kata sandi.");
        return;
      }
      setAuthSession((prev) =>
        prev
          ? {
              token: typeof json.token === "string" && json.token ? json.token : prev.token,
              user: {
                ...prev.user,
                ...(json.user || {}),
                requiresPasswordChange: false
              }
            }
          : prev
      );
      setIsPasswordModalOpen(false);
      setOldPasswordInput("");
      setNewPasswordInput("");
      setConfirmPasswordInput("");
      showAlert(json?.message || "Kata sandi berhasil diperbarui.", "success");
    } catch {
      setPasswordFormError("Gagal terhubung ke server untuk memperbarui kata sandi.");
    } finally {
      setIsChangingPassword(false);
    }
  };
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const isOfflineRef = useRef<boolean>(false);
  isOfflineRef.current = isOffline;
  const [syncStatus, setSyncStatus] = useState<string>("Tersinkronisasi");
  const [activeOnlineClients, setActiveOnlineClients] = useState<number>(1);
  const clientIdRef = useRef<string>("client_" + Math.random().toString(36).slice(2, 10));
  const dbRef = useRef<DatabaseState>(db);
  dbRef.current = db;
  const lastServerRevisionRef = useRef<number>(db.revision || 0);
  const hasLocalUnsyncedEditsRef = useRef<boolean>(false);
  const hasPendingStructuralEditRef = useRef<boolean>(false);
  const pendingDeltaRef = useRef<{
    nilai?: Record<string, number | null>;
    absen?: Record<string, any>;
    siswaEkstra?: Record<string, string | null>;
    kokurikuler?: Record<string, Record<string, any>>;
    bobotRapor?: BobotNilaiRapor;
    gradSettings?: GradSettings;
    gradMetadata?: Record<string, GradDocMetadataEntry>;
    raporSettings?: Partial<RaporSettings>;
    katrolBackups?: Record<string, KatrolBackupRecord | null>;
  }>({});
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deltaRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deltaRetryAttemptRef = useRef<number>(0);
  const deltaFlushInFlightRef = useRef<Promise<void> | null>(null);
  const structuralRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const structuralRetryAttemptRef = useRef<number>(0);

  const hasPendingLocalEdits = () => {
    const p = pendingDeltaRef.current;
    const hasPendingKoku = Boolean(
      p.kokurikuler &&
        Object.values(p.kokurikuler).some((map) => map && Object.keys(map).length > 0)
    );
    const hasPendingDelta = Boolean(
      (p.nilai && Object.keys(p.nilai).length > 0) ||
        (p.absen && Object.keys(p.absen).length > 0) ||
        (p.siswaEkstra && Object.keys(p.siswaEkstra).length > 0) ||
        hasPendingKoku ||
        p.bobotRapor ||
        p.gradSettings ||
        (p.gradMetadata && Object.keys(p.gradMetadata).length > 0) ||
        Boolean(p.raporSettings && Object.keys(p.raporSettings).length > 0) ||
        (p.katrolBackups && Object.keys(p.katrolBackups).length > 0)
    );
    return hasLocalUnsyncedEditsRef.current || hasPendingStructuralEditRef.current || hasPendingDelta;
  };

  const [isDapodikSyncing, setIsDapodikSyncing] = useState<boolean>(false);

  const updateLastSyncedTimestamp = () => {
    const rawMs = Date.now();
    try {
      localStorage.setItem("dapodik_last_sync_ms", rawMs.toString());
      const nowStr = new Date().toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
      localStorage.setItem("dapodik_last_sync_timestamp", nowStr);
    } catch {
      // Ignore storage write errors
    }
  };

  const [syncConflictData, setSyncConflictData] = useState<{
    local: DatabaseState;
    server: DatabaseState;
  } | null>(null);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const autoSaveTimerRef = useRef<any>(null);
  const [selectedClass, setSelectedClass] = useState<string>("V");
  const [selectedParalel, setSelectedParalel] = useState<string>("Semua"); // "Semua" or room code A, B, C

  useEffect(() => {
    if (isAdmin || isMurid) return;
    if (allowedGuruKelasList.length > 0 && !allowedGuruKelasList.includes(selectedClass)) {
      setSelectedClass(allowedGuruKelasList[0]);
    }
  }, [isAdmin, isMurid, allowedGuruKelasList, selectedClass]);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return localStorage.getItem("raport_dark_mode") === "true";
  });
  const [selectedTheme, setSelectedTheme] = useState<string>(() => {
    try {
      return resolveValidThemeId(localStorage.getItem("raport_theme"));
    } catch {
      return resolveValidThemeId(null);
    }
  });

  const toggleDarkMode = () => {
    const newValue = !isDarkMode;
    setIsDarkMode(newValue);
    localStorage.setItem("raport_dark_mode", String(newValue));
  };

  // Simulator activity reports logs
  const [simulatedLogs, setSimulatedLogs] = useState<string[]>([
    "Sistem inisialisasi sukses.",
    "Data guru & sekolah terpetakan."
  ]);

  // WhatsApp Notification Modal states & handlers
  const [isWAModalOpen, setIsWAModalOpen] = useState(false);
  const [waSelectedSiswaId, setWaSelectedSiswaId] = useState<string | null>(null);

  const handleUpdateSiswaNoHp = (siswaId: string, noHp: string) => {
    const updatedSiswa = db.siswa.map(s => s.id === siswaId ? { ...s, noHp } : s);
    updateDbState({ ...db, siswa: updatedSiswa });
    addLog(`Mengubah Nomor WhatsApp siswa [${db.siswa.find(s => s.id === siswaId)?.nama || siswaId}] menjadi: ${noHp}`);
  };

  const handleTriggerWhatsApp = (siswaId: string) => {
    setWaSelectedSiswaId(siswaId);
    setIsWAModalOpen(true);
  };

  const applyIncomingDelta = (prev: DatabaseState, delta: any, revision?: number, updatedAt?: number): DatabaseState => {
    if (!delta || typeof delta !== "object") return prev;
    const next: DatabaseState = {
      ...prev,
      nilai: { ...prev.nilai },
      absen: { ...prev.absen },
      siswaEkstra: { ...prev.siswaEkstra },
      kokurikuler: {
        ...(prev.kokurikuler || {}),
        dimsByKelas: { ...(prev.kokurikuler?.dimsByKelas || {}) },
        kaihByKelas: { ...(prev.kokurikuler?.kaihByKelas || {}) }
      },
      revision: typeof revision === "number" ? Math.max(prev.revision || 0, revision) : prev.revision,
      updatedAt: typeof updatedAt === "number" ? updatedAt : Date.now()
    };

    if (delta.nilai && typeof delta.nilai === "object") {
      for (const [k, v] of Object.entries(delta.nilai)) {
        if (v === null || v === undefined) {
          delete next.nilai[k];
        } else if (typeof v === "number" && !isNaN(v)) {
          next.nilai[k] = v;
        }
      }
    }
    if (delta.absen && typeof delta.absen === "object") {
      for (const [sid, entry] of Object.entries(delta.absen)) {
        if (entry === null) {
          delete next.absen[sid];
        } else if (entry && typeof entry === "object") {
          next.absen[sid] = {
            ...(next.absen[sid] || { sakit: 0, izin: 0, alfa: 0, catatan: "" }),
            ...(entry as any)
          };
        }
      }
    }
    if (delta.siswaEkstra && typeof delta.siswaEkstra === "object") {
      for (const [k, v] of Object.entries(delta.siswaEkstra)) {
        if (v === null || v === undefined) {
          delete next.siswaEkstra[k];
        } else {
          next.siswaEkstra[k] = String(v);
        }
      }
    }
    if (delta.kokurikuler && typeof delta.kokurikuler === "object") {
      const targetKoku = next.kokurikuler as Record<string, any>;
      for (const [field, mapObj] of Object.entries(delta.kokurikuler)) {
        if (mapObj && typeof mapObj === "object" && !Array.isArray(mapObj)) {
          targetKoku[field] = {
            ...(targetKoku[field] || {}),
            ...(mapObj as Record<string, any>)
          };
        }
      }
    }
    if (delta.bobotRapor && typeof delta.bobotRapor === "object") {
      next.bobotRapor = normalizeBobotRapor(delta.bobotRapor);
    }
    if (delta.gradSettings && typeof delta.gradSettings === "object") {
      next.gradSettings = {
        ...(next.gradSettings || defaultState.gradSettings!),
        ...delta.gradSettings
      };
    }
    if (delta.gradMetadata && typeof delta.gradMetadata === "object") {
      const nextMeta = { ...(next.gradMetadata || {}) };
      for (const [sid, entry] of Object.entries(delta.gradMetadata)) {
        if (entry && typeof entry === "object") {
          nextMeta[sid] = { ...(nextMeta[sid] || {}), ...(entry as GradDocMetadataEntry) };
        }
      }
      next.gradMetadata = nextMeta;
    }
    if (delta.raporSettings && typeof delta.raporSettings === "object") {
      const prevRapor = next.raporSettings || defaultState.raporSettings!;
      const incRapor = delta.raporSettings as Partial<RaporSettings>;
      const mergedRapor: RaporSettings = {
        ...prevRapor,
        ...(incRapor.tanggalCetak !== undefined ? { tanggalCetak: incRapor.tanggalCetak } : {}),
        ...(incRapor.tempatCetak !== undefined ? { tempatCetak: incRapor.tempatCetak } : {}),
        ...(incRapor.customLogoUrl !== undefined ? { customLogoUrl: incRapor.customLogoUrl } : {}),
        ...(incRapor.paperSize !== undefined ? { paperSize: incRapor.paperSize } : {}),
        ...(incRapor.marginMm !== undefined ? { marginMm: { ...(prevRapor.marginMm || defaultState.raporSettings!.marginMm!), ...incRapor.marginMm } } : {}),
        ...(incRapor.showQrVerification !== undefined ? { showQrVerification: incRapor.showQrVerification } : {}),
        ...(incRapor.ttdKepsekUrl !== undefined ? { ttdKepsekUrl: incRapor.ttdKepsekUrl } : {}),
        ttdWaliByKelas: { ...(prevRapor.ttdWaliByKelas || {}) },
        keputusanBySiswa: { ...(prevRapor.keputusanBySiswa || {}) },
        catatanOverrides: { ...(prevRapor.catatanOverrides || {}) },
        kokurikulerOverrides: { ...(prevRapor.kokurikulerOverrides || {}) },
        deskripsiOverrides: { ...(prevRapor.deskripsiOverrides || {}) }
      };
      for (const mapField of ["ttdWaliByKelas", "keputusanBySiswa", "catatanOverrides", "kokurikulerOverrides", "deskripsiOverrides"] as const) {
        const incMap = incRapor[mapField];
        if (incMap && typeof incMap === "object") {
          for (const [sid, val] of Object.entries(incMap)) {
            if (val === null || val === undefined) {
              delete mergedRapor[mapField]![sid];
            } else {
              mergedRapor[mapField]![sid] = String(val);
            }
          }
        }
      }
      next.raporSettings = mergedRapor;
    }
    if (delta.katrolBackups && typeof delta.katrolBackups === "object") {
      const nextBackups = { ...(next.katrolBackups || {}) };
      for (const [bKey, rec] of Object.entries(delta.katrolBackups)) {
        if (rec === null || rec === undefined) {
          delete nextBackups[bKey];
        } else {
          nextBackups[bKey] = rec as KatrolBackupRecord;
        }
      }
      next.katrolBackups = nextBackups;
    }
    if (delta.classLocks && typeof delta.classLocks === "object") {
      const nextLocks = { ...(next.classLocks || {}) };
      for (const [lKey, rec] of Object.entries(delta.classLocks)) {
        if (rec === null || rec === undefined) {
          delete nextLocks[lKey];
        } else {
          nextLocks[lKey] = rec as ClassLockRecord;
        }
      }
      next.classLocks = nextLocks;
    }
    return next;
  };

  const catchUpServerChanges = async () => {
    if (isOffline || !authTokenRef.current) return;
    try {
      const since = lastServerRevisionRef.current || 0;
      const res = await authFetch(`/api/sync/changes?sinceRevision=${since}`);
      if (!res.ok) return;
      const payload = await res.json();
      if (typeof payload.activeClients === "number") {
        setActiveOnlineClients(payload.activeClients);
      }
      if (payload.status === "full_sync_required" && payload.data) {
        const srv = payload.data;
        if (authSessionRef.current?.user.role !== "murid" && hasPendingLocalEdits()) {
          setSyncConflictData({ local: dbRef.current, server: srv });
          setSyncStatus("Konflik Terdeteksi");
          return;
        }
        lastServerRevisionRef.current = srv.revision || 1;
        dbRef.current = srv;
        setDb(srv);
        saveScopedCache(authSessionRef.current, srv);
        setSyncStatus("Tersinkronisasi");
      } else if (payload.status === "changes" && Array.isArray(payload.changes) && payload.changes.length > 0) {
        setDb(prev => {
          let next = prev;
          for (const chg of payload.changes) {
            if (chg.senderId !== clientIdRef.current) {
              next = applyIncomingDelta(next, chg.delta, chg.revision, chg.updatedAt);
            } else if (typeof chg.revision === "number") {
              next = { ...next, revision: Math.max(next.revision || 0, chg.revision) };
            }
          }
          dbRef.current = next;
          saveScopedCache(authSessionRef.current, next);
          return next;
        });
        lastServerRevisionRef.current = Math.max(lastServerRevisionRef.current, payload.revision || 0);
        setSyncStatus("Tersinkronisasi");
      }
    } catch {
      // Transient polling fallback skip
    }
  };

  // Enforce menu access rules by active role and active class
  useEffect(() => {
    if (isMurid) {
      const allowedMenus = canMuridAccessKelulusan
        ? ["cetak_raport", "leger_nilai", "kelulusan_ijazah", "pengaturan"]
        : ["cetak_raport", "leger_nilai", "pengaturan"];
      if (!allowedMenus.includes(activeMenu)) {
        setActiveMenu("cetak_raport");
      }
      return;
    }
    if (activeMenu === "kelulusan_ijazah" && !isGraduationKelas(selectedClass, currentJenjang)) {
      setActiveMenu("dashboard");
      return;
    }
    if (authSession?.user.role === "guru" && ["guru", "dapodik_services", "backup_restore"].includes(activeMenu)) {
      setActiveMenu("dashboard");
    }
  }, [activeMenu, selectedClass, graduationKelas, isMurid, canMuridAccessKelulusan, authSession?.user.role]);

  // Keep student's class/paralel selector synced when viewing archived terms
  useEffect(() => {
    if (!isMurid || !effectiveMuridRecord) return;
    const normCls = normalizeKelasCode(effectiveMuridRecord.kelas);
    if (normCls && jenjangKelasList.includes(normCls)) {
      setSelectedClass(normCls);
    }
    const normPar = (effectiveMuridRecord.paralel || "").trim().toUpperCase();
    if (normPar && ["A", "B", "C", "D"].includes(normPar)) {
      setSelectedParalel(normPar);
    }
  }, [isMurid, viewingTermKey, effectiveMuridRecord?.id, effectiveMuridRecord?.kelas, effectiveMuridRecord?.paralel]);

  // Read database state once authenticated
  useEffect(() => {
    if (authSession?.token) {
      void fetchDb();
    }
  }, [authSession?.token]);

  // Real-time WebSocket multi-user sync + polling catch-up fallback (first-frame auth without token in URL)
  useEffect(() => {
    if (isOffline || !authSession?.token) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByEffect = false;

    const connectWs = () => {
      if (closedByEffect || !authTokenRef.current) return;
      try {
        const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws-sync`);

        ws.onopen = () => {
          if (authTokenRef.current && ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "auth", token: authTokenRef.current }));
          }
          void catchUpServerChanges();
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (typeof msg.activeClients === "number") {
              setActiveOnlineClients(msg.activeClients);
            }
            if (msg.type === "connected" || msg.type === "presence") {
              if (typeof msg.revision === "number" && msg.revision > lastServerRevisionRef.current) {
                void catchUpServerChanges();
              }
            } else if (msg.type === "delta") {
              if (typeof msg.revision === "number") {
                lastServerRevisionRef.current = Math.max(lastServerRevisionRef.current, msg.revision);
              }
              if (msg.senderId !== clientIdRef.current) {
                setDb(prev => {
                  const next = applyIncomingDelta(prev, msg.delta, msg.revision, msg.updatedAt);
                  dbRef.current = next;
                  saveScopedCache(authSessionRef.current, next);
                  return next;
                });
                setSyncStatus("Tersinkronisasi");
                updateLastSyncedTimestamp();
              }
            } else if (msg.type === "full_sync" && msg.data) {
              if (typeof msg.data.revision === "number") {
                lastServerRevisionRef.current = Math.max(lastServerRevisionRef.current, msg.data.revision);
              }
              if (msg.senderId !== clientIdRef.current) {
                if (authSessionRef.current?.user.role !== "murid" && hasPendingLocalEdits()) {
                  setSyncConflictData({ local: dbRef.current, server: msg.data });
                  setSyncStatus("Konflik Terdeteksi");
                  addLog("Deteksi pembaruan master saat ada perubahan lokal belum tersimpan.");
                  return;
                }
                dbRef.current = msg.data;
                setDb(msg.data);
                saveScopedCache(authSessionRef.current, msg.data);
                setSyncStatus("Tersinkronisasi");
                updateLastSyncedTimestamp();
                addLog("Menerima pembaruan data master dari perangkat guru lain.");
              }
            }
          } catch {
            // Ignore malformed WS frames
          }
        };

        ws.onclose = () => {
          if (!closedByEffect && authTokenRef.current) {
            reconnectTimer = setTimeout(connectWs, 2500);
          }
        };
      } catch {
        reconnectTimer = setTimeout(connectWs, 3500);
      }
    };

    connectWs();
    const pollInterval = setInterval(() => {
      void catchUpServerChanges();
    }, 15000);

    return () => {
      closedByEffect = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollInterval);
      if (ws) {
        try { ws.close(); } catch {}
      }
    };
  }, [isOffline, authSession?.token]);

  const clearDeltaRetryTimer = () => {
    if (deltaRetryTimerRef.current) {
      clearTimeout(deltaRetryTimerRef.current);
      deltaRetryTimerRef.current = null;
    }
    deltaRetryAttemptRef.current = 0;
  };

  const clearStructuralRetryTimer = () => {
    if (structuralRetryTimerRef.current) {
      clearTimeout(structuralRetryTimerRef.current);
      structuralRetryTimerRef.current = null;
    }
    structuralRetryAttemptRef.current = 0;
  };

  const scheduleStructuralRetry = () => {
    if (
      structuralRetryTimerRef.current ||
      isOfflineRef.current ||
      !authTokenRef.current ||
      authSessionRef.current?.user.role === "murid" ||
      isViewingArchiveRef.current ||
      !hasPendingStructuralEditRef.current
    ) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }
    if (structuralRetryAttemptRef.current >= 5) {
      setSyncStatus("Offline Ter-cache (Batas Retry)");
      setSaveStatus("unsaved");
      return;
    }
    const delay = Math.min(30000, 3000 * Math.pow(2, structuralRetryAttemptRef.current));
    structuralRetryAttemptRef.current += 1;
    structuralRetryTimerRef.current = setTimeout(() => {
      structuralRetryTimerRef.current = null;
      if (hasPendingStructuralEditRef.current && !isOfflineRef.current && authTokenRef.current) {
        void syncWithServer(false, dbRef.current).then((ok) => {
          if (!ok && hasPendingStructuralEditRef.current) {
            scheduleStructuralRetry();
          } else if (ok) {
            clearStructuralRetryTimer();
          }
        });
      }
    }, delay);
  };

  const scheduleDeltaRetry = (keepalive = false) => {
    if (
      keepalive ||
      deltaRetryTimerRef.current ||
      isOfflineRef.current ||
      !authTokenRef.current ||
      authSessionRef.current?.user.role === "murid" ||
      isViewingArchiveRef.current
    ) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }
    if (deltaRetryAttemptRef.current >= 5) {
      setSyncStatus("Offline Ter-cache (Batas Retry)");
      setSaveStatus("unsaved");
      return;
    }
    const delay = Math.min(30000, 3000 * Math.pow(2, deltaRetryAttemptRef.current));
    deltaRetryAttemptRef.current += 1;
    deltaRetryTimerRef.current = setTimeout(() => {
      deltaRetryTimerRef.current = null;
      void flushPendingDelta(false);
    }, delay);
  };

  const flushPendingDelta = async (keepalive = false): Promise<void> => {
    if (!keepalive && deltaFlushInFlightRef.current) {
      await deltaFlushInFlightRef.current;
    }

    const runFlush = async () => {
      const currentPending = pendingDeltaRef.current;
      const hasChanges =
        (currentPending.nilai && Object.keys(currentPending.nilai).length > 0) ||
        (currentPending.absen && Object.keys(currentPending.absen).length > 0) ||
        (currentPending.siswaEkstra && Object.keys(currentPending.siswaEkstra).length > 0) ||
        (currentPending.kokurikuler && Object.values(currentPending.kokurikuler).some((map) => map && Object.keys(map).length > 0)) ||
        Boolean(currentPending.bobotRapor) ||
        Boolean(currentPending.gradSettings) ||
        (currentPending.gradMetadata && Object.keys(currentPending.gradMetadata).length > 0) ||
        Boolean(currentPending.raporSettings && Object.keys(currentPending.raporSettings).length > 0) ||
        (currentPending.katrolBackups && Object.keys(currentPending.katrolBackups).length > 0);

      if (!hasChanges) return;

      const sentSnapshot = {
        nilai: currentPending.nilai ? { ...currentPending.nilai } : undefined,
        absen: currentPending.absen ? { ...currentPending.absen } : undefined,
        siswaEkstra: currentPending.siswaEkstra ? { ...currentPending.siswaEkstra } : undefined,
        kokurikuler: currentPending.kokurikuler
          ? JSON.parse(JSON.stringify(currentPending.kokurikuler))
          : undefined,
        bobotRapor: currentPending.bobotRapor ? { ...currentPending.bobotRapor } : undefined,
        gradSettings: currentPending.gradSettings ? { ...currentPending.gradSettings } : undefined,
        gradMetadata: currentPending.gradMetadata ? { ...currentPending.gradMetadata } : undefined,
        raporSettings: currentPending.raporSettings ? JSON.parse(JSON.stringify(currentPending.raporSettings)) : undefined,
        katrolBackups: currentPending.katrolBackups ? JSON.parse(JSON.stringify(currentPending.katrolBackups)) : undefined
      };

      saveScopedCache(authSessionRef.current, dbRef.current);

      if (isOfflineRef.current || !authTokenRef.current || authSessionRef.current?.user.role === "murid") {
        setSyncStatus("Menunggu Koneksi (Lokal)");
        setSaveStatus("unsaved");
        return;
      }

      try {
        const res = await authFetch("/api/sync/delta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            delta: sentSnapshot,
            senderId: clientIdRef.current,
            actor: `Kelas ${selectedClass}-${selectedParalel}`
          }),
          keepalive
        });
        if (res.ok) {
          clearDeltaRetryTimer();
          const resJson = await res.json();
          const cur = pendingDeltaRef.current;
          if (sentSnapshot.nilai && cur.nilai) {
            for (const [k, v] of Object.entries(sentSnapshot.nilai)) {
              if (cur.nilai[k] === v) delete cur.nilai[k];
            }
          }
          if (sentSnapshot.absen && cur.absen) {
            for (const [k, v] of Object.entries(sentSnapshot.absen)) {
              if (JSON.stringify(cur.absen[k]) === JSON.stringify(v)) delete cur.absen[k];
            }
          }
          if (sentSnapshot.siswaEkstra && cur.siswaEkstra) {
            for (const [k, v] of Object.entries(sentSnapshot.siswaEkstra)) {
              if (cur.siswaEkstra[k] === v) delete cur.siswaEkstra[k];
            }
          }
          if (sentSnapshot.kokurikuler && cur.kokurikuler) {
            for (const [field, mapObj] of Object.entries(sentSnapshot.kokurikuler as Record<string, Record<string, any>>)) {
              const curMap = cur.kokurikuler[field];
              if (!mapObj || !curMap) continue;
              for (const [k, v] of Object.entries(mapObj)) {
                if (JSON.stringify(curMap[k]) === JSON.stringify(v)) delete curMap[k];
              }
            }
          }
          if (sentSnapshot.bobotRapor && cur.bobotRapor && JSON.stringify(cur.bobotRapor) === JSON.stringify(sentSnapshot.bobotRapor)) {
            delete cur.bobotRapor;
          }
          if (sentSnapshot.gradSettings && cur.gradSettings && JSON.stringify(cur.gradSettings) === JSON.stringify(sentSnapshot.gradSettings)) {
            delete cur.gradSettings;
          }
          if (sentSnapshot.gradMetadata && cur.gradMetadata) {
            for (const [k, v] of Object.entries(sentSnapshot.gradMetadata)) {
              if (JSON.stringify(cur.gradMetadata[k]) === JSON.stringify(v)) delete cur.gradMetadata[k];
            }
          }
          if (sentSnapshot.raporSettings && cur.raporSettings && JSON.stringify(cur.raporSettings) === JSON.stringify(sentSnapshot.raporSettings)) {
            delete cur.raporSettings;
          }
          if (sentSnapshot.katrolBackups && cur.katrolBackups) {
            for (const [k, v] of Object.entries(sentSnapshot.katrolBackups)) {
              if (JSON.stringify(cur.katrolBackups[k]) === JSON.stringify(v)) delete cur.katrolBackups[k];
            }
          }

          if (typeof resJson.revision === "number") {
            const nextRev = Math.max(lastServerRevisionRef.current, dbRef.current.revision || 0, resJson.revision);
            lastServerRevisionRef.current = nextRev;
            const nextUpdatedAt = resJson.updatedAt || dbRef.current.updatedAt;
            dbRef.current = { ...dbRef.current, revision: nextRev, updatedAt: nextUpdatedAt };
            setDb(prev => ({
              ...prev,
              revision: Math.max(prev.revision || 0, nextRev),
              updatedAt: nextUpdatedAt || prev.updatedAt
            }));
            saveScopedCache(authSessionRef.current, dbRef.current);
          }

          const stillHasPending = Boolean(
            (cur.nilai && Object.keys(cur.nilai).length > 0) ||
              (cur.absen && Object.keys(cur.absen).length > 0) ||
              (cur.siswaEkstra && Object.keys(cur.siswaEkstra).length > 0) ||
              (cur.kokurikuler && Object.values(cur.kokurikuler).some((map) => map && Object.keys(map).length > 0)) ||
              cur.bobotRapor ||
              cur.gradSettings ||
              (cur.gradMetadata && Object.keys(cur.gradMetadata).length > 0) ||
              (cur.raporSettings && Object.keys(cur.raporSettings).length > 0) ||
              (cur.katrolBackups && Object.keys(cur.katrolBackups).length > 0)
          );
          hasLocalUnsyncedEditsRef.current = stillHasPending || hasPendingStructuralEditRef.current;
          if (!stillHasPending && !hasPendingStructuralEditRef.current) {
            setSyncStatus("Tersinkronisasi");
            setSaveStatus("saved");
            updateLastSyncedTimestamp();
          } else if (stillHasPending && !keepalive && !deltaTimerRef.current) {
            deltaTimerRef.current = setTimeout(() => {
              deltaTimerRef.current = null;
              void flushPendingDelta(false);
            }, 250);
          }
        } else {
          const errJson = await res.json().catch(() => null);
          if (res.status === 403 && errJson?.message) {
            showAlert(errJson.message, "error");
          }
          if (res.status >= 500 || res.status === 429) {
            setSyncStatus("Gagal Kirim (Menunggu Retry)");
            setSaveStatus("unsaved");
            scheduleDeltaRetry(keepalive);
          } else {
            clearDeltaRetryTimer();
            setSyncStatus("Gagal Kirim");
            setSaveStatus("unsaved");
          }
        }
      } catch {
        setSyncStatus("Gagal Kirim (Menunggu Retry)");
        setSaveStatus("unsaved");
        scheduleDeltaRetry(keepalive);
      }
    };

    const p = runFlush();
    if (!keepalive) {
      deltaFlushInFlightRef.current = p;
    }
    try {
      await p;
    } finally {
      if (!keepalive && deltaFlushInFlightRef.current === p) {
        deltaFlushInFlightRef.current = null;
      }
    }
  };

  // Auto-flush offline queue when transitioning back to online
  useEffect(() => {
    if (isOffline || !authSession?.token || authSession.user.role === "murid") return;
    clearDeltaRetryTimer();
    clearStructuralRetryTimer();
    const syncBack = async () => {
      await flushPendingDelta(false);
      if (hasPendingStructuralEditRef.current) {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        await syncWithServer(false, dbRef.current);
      }
      await catchUpServerChanges();
    };
    void syncBack();
  }, [isOffline, authSession?.token]);

  useEffect(() => {
    const flushOnLeave = () => {
      writeScopedCacheImmediate(authSessionRef.current, dbRef.current);
      if (deltaTimerRef.current) {
        clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = null;
      }
      void flushPendingDelta(true);
      if (
        hasPendingStructuralEditRef.current &&
        !isOfflineRef.current &&
        authTokenRef.current &&
        authSessionRef.current?.user.role !== "murid" &&
        !isViewingArchiveRef.current
      ) {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        const latestPayload = {
          ...dbRef.current,
          revision: Math.max(dbRef.current.revision || 0, lastServerRevisionRef.current || 0),
          senderId: clientIdRef.current
        };
        void fetch("/api/sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authTokenRef.current}`
          },
          body: JSON.stringify(latestPayload),
          keepalive: true
        }).catch(() => {});
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushOnLeave();
      }
    };
    const handleOnline = () => {
      clearDeltaRetryTimer();
      clearStructuralRetryTimer();
      if (!isOfflineRef.current && authTokenRef.current && authSessionRef.current?.user.role !== "murid") {
        void (async () => {
          await flushPendingDelta(false);
          if (hasPendingStructuralEditRef.current) {
            await syncWithServer(false, dbRef.current);
          }
        })();
      }
    };
    window.addEventListener("beforeunload", flushOnLeave);
    window.addEventListener("pagehide", flushOnLeave);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("beforeunload", flushOnLeave);
      window.removeEventListener("pagehide", flushOnLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      clearDeltaRetryTimer();
      clearStructuralRetryTimer();
    };
  }, [selectedClass, selectedParalel]);

  const guardWritableTerm = () => {
    if (isViewingArchiveRef.current) {
      showAlert(
        "Sedang melihat arsip periode lalu (Mode Baca). Kembali ke periode aktif untuk mengubah data.",
        "warning"
      );
      return false;
    }
    return true;
  };

  const queueDeltaSync = (deltaChunk: {
    nilai?: Record<string, number | null>;
    absen?: Record<string, any>;
    siswaEkstra?: Record<string, string | null>;
    kokurikuler?: Record<string, Record<string, any>>;
    bobotRapor?: BobotNilaiRapor;
    gradSettings?: GradSettings;
    gradMetadata?: Record<string, GradDocMetadataEntry>;
    raporSettings?: Partial<RaporSettings>;
    katrolBackups?: Record<string, KatrolBackupRecord | null>;
  }) => {
    if (authSessionRef.current?.user.role === "murid") return;
    if (!guardWritableTerm()) return;
    clearDeltaRetryTimer();
    const cur = pendingDeltaRef.current;
    if (deltaChunk.nilai) {
      cur.nilai = { ...(cur.nilai || {}), ...deltaChunk.nilai };
    }
    if (deltaChunk.absen) {
      cur.absen = cur.absen || {};
      for (const [sid, entry] of Object.entries(deltaChunk.absen)) {
        cur.absen[sid] = entry === null ? null : { ...(cur.absen[sid] || {}), ...entry };
      }
    }
    if (deltaChunk.siswaEkstra) {
      cur.siswaEkstra = { ...(cur.siswaEkstra || {}), ...deltaChunk.siswaEkstra };
    }
    if (deltaChunk.kokurikuler) {
      cur.kokurikuler = cur.kokurikuler || {};
      for (const [field, mapObj] of Object.entries(deltaChunk.kokurikuler)) {
        if (mapObj && typeof mapObj === "object") {
          cur.kokurikuler[field] = { ...(cur.kokurikuler[field] || {}), ...mapObj };
        }
      }
    }
    if (deltaChunk.bobotRapor) {
      cur.bobotRapor = normalizeBobotRapor(deltaChunk.bobotRapor);
    }
    if (deltaChunk.gradSettings) {
      cur.gradSettings = { ...deltaChunk.gradSettings };
    }
    if (deltaChunk.gradMetadata) {
      cur.gradMetadata = cur.gradMetadata || {};
      for (const [sid, entry] of Object.entries(deltaChunk.gradMetadata)) {
        cur.gradMetadata[sid] = { ...(cur.gradMetadata[sid] || {}), ...entry };
      }
    }
    if (deltaChunk.raporSettings) {
      const prevR = cur.raporSettings || {};
      cur.raporSettings = {
        ...prevR,
        ...(deltaChunk.raporSettings.tanggalCetak !== undefined ? { tanggalCetak: deltaChunk.raporSettings.tanggalCetak } : {}),
        ...(deltaChunk.raporSettings.tempatCetak !== undefined ? { tempatCetak: deltaChunk.raporSettings.tempatCetak } : {}),
        ...(deltaChunk.raporSettings.customLogoUrl !== undefined ? { customLogoUrl: deltaChunk.raporSettings.customLogoUrl } : {}),
        ...(deltaChunk.raporSettings.paperSize !== undefined ? { paperSize: deltaChunk.raporSettings.paperSize } : {}),
        ...(deltaChunk.raporSettings.marginMm !== undefined ? { marginMm: { ...(prevR.marginMm || defaultState.raporSettings!.marginMm!), ...deltaChunk.raporSettings.marginMm } } : {}),
        ...(deltaChunk.raporSettings.showQrVerification !== undefined ? { showQrVerification: deltaChunk.raporSettings.showQrVerification } : {}),
        ...(deltaChunk.raporSettings.ttdKepsekUrl !== undefined ? { ttdKepsekUrl: deltaChunk.raporSettings.ttdKepsekUrl } : {}),
        ...(deltaChunk.raporSettings.ttdWaliByKelas ? { ttdWaliByKelas: { ...(prevR.ttdWaliByKelas || {}), ...deltaChunk.raporSettings.ttdWaliByKelas } } : {}),
        ...(deltaChunk.raporSettings.keputusanBySiswa ? { keputusanBySiswa: { ...(prevR.keputusanBySiswa || {}), ...deltaChunk.raporSettings.keputusanBySiswa } } : {}),
        ...(deltaChunk.raporSettings.catatanOverrides ? { catatanOverrides: { ...(prevR.catatanOverrides || {}), ...deltaChunk.raporSettings.catatanOverrides } } : {}),
        ...(deltaChunk.raporSettings.kokurikulerOverrides ? { kokurikulerOverrides: { ...(prevR.kokurikulerOverrides || {}), ...deltaChunk.raporSettings.kokurikulerOverrides } } : {}),
        ...(deltaChunk.raporSettings.deskripsiOverrides ? { deskripsiOverrides: { ...(prevR.deskripsiOverrides || {}), ...deltaChunk.raporSettings.deskripsiOverrides } } : {})
      };
    }
    if (deltaChunk.katrolBackups) {
      cur.katrolBackups = { ...(cur.katrolBackups || {}), ...deltaChunk.katrolBackups };
    }

    hasLocalUnsyncedEditsRef.current = true;
    saveScopedCache(authSessionRef.current, dbRef.current);
    setSaveStatus("saving");
    if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
    deltaTimerRef.current = setTimeout(() => {
      deltaTimerRef.current = null;
      void flushPendingDelta(false);
    }, 250);
  };

  const fetchDb = async (retryCount = 0) => {
    if (!authTokenRef.current) return;
    if (isOffline) {
      setSyncStatus("Mode Offline Bekerja");
      return;
    }
    try {
      if (retryCount === 0) {
        setSyncStatus("Menghubungkan...");
      } else {
        setSyncStatus(`Menghubungkan (${retryCount})...`);
      }
      const res = await authFetch("/api/db");
      if (res.ok) {
        const serverDb = await res.json();
        if (typeof serverDb.activeClients === "number") {
          setActiveOnlineClients(serverDb.activeClients);
        }
        const serverRev = typeof serverDb.revision === "number" ? serverDb.revision : 1;
        const localRev = dbRef.current.revision || 0;
        const isStudentSession = authSessionRef.current?.user.role === "murid";

        if (!isStudentSession && hasPendingLocalEdits() && localRev > 0 && localRev < serverRev) {
          setSyncConflictData({ local: dbRef.current, server: serverDb });
          setSyncStatus("Konflik Terdeteksi");
        } else {
          lastServerRevisionRef.current = serverRev;
          const normalizedServerDb: DatabaseState = {
            ...defaultState,
            ...serverDb,
            siswa: sortSiswaByName(Array.isArray(serverDb.siswa) ? serverDb.siswa : []),
            kokurikuler: serverDb.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} },
            bobotRapor: normalizeBobotRapor(serverDb.bobotRapor),
            dapodikSyncState: serverDb.dapodikSyncState || { matevSent: {}, nilaiSent: {} },
            gradSettings: serverDb.gradSettings || defaultState.gradSettings,
            gradMetadata: serverDb.gradMetadata || {},
            raporSettings: { ...defaultState.raporSettings, ...(serverDb.raporSettings || {}) },
            katrolBackups: serverDb.katrolBackups || {},
            academicArchives: serverDb.academicArchives || {},
            lastAcademicPromotion: serverDb.lastAcademicPromotion || undefined,
            revision: serverRev
          };
          dbRef.current = normalizedServerDb;
          setDb(normalizedServerDb);
          saveScopedCache(authSessionRef.current, normalizedServerDb);
          setSyncStatus("Tersinkronisasi");
          updateLastSyncedTimestamp();
          addLog("Mendapatkan data terbaru dari pusat cloud server.");
        }
      } else {
        throw new Error(`Server returned status ${res.status}`);
      }
    } catch (err: any) {
      console.warn("Soft handling transient fetch warning inside sandbox (expected):", err?.message || err);
      if (retryCount < 3 && authTokenRef.current) {
        const delay = retryCount === 0 ? 1000 : retryCount === 1 ? 2500 : 5000;
        addLog(`Gagal menyambung awan. Mencoba lagi dalam ${(delay / 1000).toFixed(1)}s...`);
        setTimeout(() => {
          void fetchDb(retryCount + 1);
        }, delay);
      } else {
        const cacheKey = getScopedCacheKey(authSessionRef.current);
        if (cacheKey) {
          try {
            const cached = localStorage.getItem(cacheKey);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (parsed && typeof parsed === "object" && Array.isArray(parsed.siswa)) {
                setDb({ ...defaultState, ...parsed, siswa: sortSiswaByName(parsed.siswa) });
              }
            }
          } catch {
            // Ignore malformed local cache
          }
        }
        setSyncStatus("Lokal Ter-cache");
        addLog("Sistem tersambung luring (offline) menggunakan memori browser lokal.");
      }
    }
  };

  const syncWithServer = async (forceServer = false, overrideState?: DatabaseState): Promise<boolean> => {
    if (!authTokenRef.current || authSessionRef.current?.user.role === "murid") return false;
    if (isOfflineRef.current) {
      showAlert("Anda sedang dalam mode simulasi offline. Nonaktifkan mode offline untuk mengirim ke server.", "warning");
      return false;
    }
    const baseState = overrideState || dbRef.current;
    const stateToSend = {
      ...baseState,
      revision: Math.max(baseState.revision || 0, lastServerRevisionRef.current || 0)
    };

    try {
      setSyncStatus("Sinkronisasi...");
      const url = forceServer ? "/api/sync?force=true" : "/api/sync";
      const res = await authFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...stateToSend, senderId: clientIdRef.current })
      });

      const responseData = await res.json();
      if (responseData.status === "conflict" && !forceServer) {
        setSyncConflictData({
          local: stateToSend,
          server: responseData.data
        });
        setSyncStatus("Konflik Terdeteksi");
        return false;
      } else if (res.ok && responseData.status === "success") {
        const finalData = responseData.data;
        if (finalData) {
          lastServerRevisionRef.current = finalData.revision || lastServerRevisionRef.current;
          hasLocalUnsyncedEditsRef.current = false;
          hasPendingStructuralEditRef.current = false;
          dbRef.current = finalData;
          setDb(finalData);
          saveScopedCache(authSessionRef.current, finalData);
        }
        setSyncStatus("Tersinkronisasi");
        setSaveStatus("saved");
        updateLastSyncedTimestamp();
        addLog("Sukses mengirim data lokal ke cloud database.");
        return true;
      } else {
        if (responseData?.message) {
          showAlert(responseData.message, "error");
        }
        setSyncStatus("Offline Ter-cache");
        setSaveStatus("unsaved");
        return false;
      }
    } catch (e: any) {
      console.warn("Soft handling backup sync warning inside sandbox (expected):", e?.message || e);
      setSyncStatus("Lokal Ter-cache");
      addLog("Perubahan dicadangkan secara offline di penyimpanan browser lokal.");
      return false;
    }
  };

  const handleDapodikSyncComplete = async (): Promise<boolean> => {
    updateLastSyncedTimestamp();
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const latestSnapshot: DatabaseState = {
      ...dbRef.current,
      revision: Math.max(dbRef.current.revision || 0, lastServerRevisionRef.current || 0)
    };
    dbRef.current = latestSnapshot;
    saveScopedCache(authSessionRef.current, latestSnapshot);
    if (!authTokenRef.current || isOffline) {
      setSyncStatus("Menunggu Koneksi (Lokal)");
      setSaveStatus("unsaved");
      return false;
    }
    const synced = await syncWithServer(false, latestSnapshot);
    if (synced) {
      addLog("Data Guru (Wali Kelas), Data Murid, dan Profil Sekolah dari Dapodik otomatis tersimpan ke cloud.");
    }
    return synced;
  };

  const applyServerSnapshot = (nextServerDb: DatabaseState) => {
    const normalized: DatabaseState = {
      ...defaultState,
      ...nextServerDb,
      siswa: sortSiswaByName(Array.isArray(nextServerDb.siswa) ? nextServerDb.siswa : []),
      kokurikuler: nextServerDb.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} },
      bobotRapor: normalizeBobotRapor(nextServerDb.bobotRapor),
      dapodikSyncState: nextServerDb.dapodikSyncState || { matevSent: {}, nilaiSent: {} },
      gradSettings: nextServerDb.gradSettings || defaultState.gradSettings,
      gradMetadata: nextServerDb.gradMetadata || {},
      raporSettings: { ...defaultState.raporSettings, ...(nextServerDb.raporSettings || {}) },
      katrolBackups: nextServerDb.katrolBackups || {},
      academicArchives: nextServerDb.academicArchives || {},
      lastAcademicPromotion: nextServerDb.lastAcademicPromotion || undefined,
      revision: typeof nextServerDb.revision === "number" ? nextServerDb.revision : (lastServerRevisionRef.current || 1)
    };
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    lastServerRevisionRef.current = normalized.revision || lastServerRevisionRef.current;
    hasLocalUnsyncedEditsRef.current = false;
    hasPendingStructuralEditRef.current = false;
    dbRef.current = normalized;
    setDb(normalized);
    saveScopedCache(authSessionRef.current, normalized);
    setSyncStatus("Tersinkronisasi");
    setSaveStatus("saved");
    updateLastSyncedTimestamp();
  };

  const openAcademicManager = () => {
    const semNum = normalizeSemesterNumber(db.sekolah.semester);
    setAcademicActionMode(semNum === "2" ? "promote_year" : "next_semester");
    setTargetNextYear(getNextAcademicYear(db.sekolah.tahunPelajaran));
    setTargetNextSemester(semNum === "1" ? "2 (Genap)" : "1 (Ganjil)");
    setKeepTpOnTransition(false);
    setPromoteStudentsFlag(true);
    const existingKeys = Object.keys(db.academicArchives || {}).sort();
    setSwitchTargetKey(existingKeys[existingKeys.length - 1] || "");
    setIsAcademicModalOpen(true);
  };

  const handleExecuteAcademicTransition = async () => {
    if (!isAdmin) return;
    if (isOffline) {
      showAlert("Nonaktifkan mode offline terlebih dahulu untuk memproses transisi periode ke server.", "warning");
      return;
    }
    if (academicActionMode === "switch_term" && !switchTargetKey) {
      showAlert("Pilih periode arsip yang ingin dibuka sebagai periode aktif.", "warning");
      return;
    }

    let nextYearValue = "";
    if (academicActionMode === "promote_year") {
      nextYearValue = targetNextYear.trim() || getNextAcademicYear(db.sekolah.tahunPelajaran);
      const yearMatch = nextYearValue.match(/^(\d{4})\/(\d{4})$/);
      if (!yearMatch || Number(yearMatch[2]) !== Number(yearMatch[1]) + 1 || nextYearValue === (db.sekolah.tahunPelajaran || "").trim()) {
        showAlert("Format Tahun Pelajaran tujuan harus berurutan YYYY/YYYY (misal 2026/2027) dan berbeda dari tahun aktif.", "warning");
        return;
      }
    }

    setIsTransitioningTerm(true);
    try {
      if (deltaTimerRef.current) {
        clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = null;
      }
      await flushPendingDelta(false);
      if (hasPendingStructuralEditRef.current) {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        await syncWithServer(false, dbRef.current);
      }

      const payload: Record<string, any> = { action: academicActionMode };
      if (academicActionMode === "next_semester") {
        payload.targetSemester = targetNextSemester;
        payload.keepTp = keepTpOnTransition;
      } else if (academicActionMode === "promote_year") {
        payload.targetTahunPelajaran = nextYearValue;
        payload.targetSemester = "1 (Ganjil)";
        payload.keepTp = keepTpOnTransition;
        payload.promoteStudents = promoteStudentsFlag;
      } else if (academicActionMode === "switch_term") {
        payload.targetTermKey = switchTargetKey;
      }

      const res = await authFetch("/api/academic/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.status !== "success" || !json?.data) {
        showAlert(json?.message || "Gagal memproses transisi periode akademik.", "error");
        return;
      }
      applyServerSnapshot(json.data);
      setViewingTermKey("");
      setIsAcademicModalOpen(false);
      showAlert(json.message || "Periode akademik berhasil diperbarui.", "success");
      addLog(json.message || "Transisi periode akademik berhasil.");
    } catch {
      showAlert("Gagal terhubung ke server saat memproses transisi periode akademik.", "error");
    } finally {
      setIsTransitioningTerm(false);
    }
  };

  const activePromo = db.lastAcademicPromotion;
  const activePromoRecords = useMemo<LastAcademicPromotionRecord[]>(
    () => (activePromo?.records ? Object.values(activePromo.records) : []),
    [activePromo]
  );
  const isNewAcademicYearCancellationAvailable = Boolean(
    isAdmin &&
      !isViewingArchive &&
      activePromo &&
      activePromoRecords.length > 0 &&
      String(db.sekolah.tahunPelajaran || "").trim() === String(activePromo.targetTapel || "").trim()
  );

  const openRevertPromoModal = () => {
    setIsAdminMenuOpen(false);
    setRevertPromoSearch("");
    setRevertPromoFilter("all");
    setRevertSelectedIds([]);
    setIsRevertPromoModalOpen(true);
  };

  const handleRevertPromotionAction = async (siswaIds: string[], mode: "revert" | "reapply") => {
    if (!isAdmin || !isNewAcademicYearCancellationAvailable) {
      showAlert("Pembatalan lulus / naik kelas hanya berfungsi pada Tahun Ajaran baru yang aktif.", "warning");
      return;
    }
    if (isOffline) {
      showAlert("Nonaktifkan mode offline terlebih dahulu untuk memproses pembatalan ke server.", "warning");
      return;
    }
    if (siswaIds.length === 0) return;

    setIsRevertingPromo(true);
    try {
      const res = await authFetch("/api/academic/revert-promotion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siswaIds, mode })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.status !== "success" || !json?.data) {
        showAlert(json?.message || "Gagal memperbarui status kelulusan / kenaikan kelas.", "error");
        return;
      }
      applyServerSnapshot(json.data);
      setRevertSelectedIds((prev) => prev.filter((id) => !siswaIds.includes(id)));
      showAlert(json.message || "Status peserta didik berhasil diperbarui.", "success");
      addLog(json.message || "Pembatalan lulus / naik kelas diproses oleh Admin.");
    } catch {
      showAlert("Gagal terhubung ke server saat memperbarui status peserta didik.", "error");
    } finally {
      setIsRevertingPromo(false);
    }
  };

  const addLog = (msg: string) => {
    setSimulatedLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 8)]);
  };

  // Structural state mutator (updates dbRef synchronously so sequential bulk updates & immediate cloud saves never read stale state)
  const updateDbState = (updater: DatabaseState | ((prev: DatabaseState) => DatabaseState)) => {
    if (authSessionRef.current?.user.role === "murid") return;
    if (!guardWritableTerm()) return;
    clearStructuralRetryTimer();
    const nextBase = typeof updater === "function" ? updater(dbRef.current) : updater;
    const updated: DatabaseState = { ...nextBase, updatedAt: Date.now() };
    dbRef.current = updated;
    setDb(updated);
    saveScopedCache(authSessionRef.current, updated);
    hasLocalUnsyncedEditsRef.current = true;
    hasPendingStructuralEditRef.current = true;
    setSaveStatus("saving");

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(async () => {
      autoSaveTimerRef.current = null;
      if (deltaFlushInFlightRef.current) {
        try {
          await deltaFlushInFlightRef.current;
        } catch {
          // Ignore prior flush errors
        }
      }
      const latest: DatabaseState = {
        ...dbRef.current,
        revision: Math.max(dbRef.current.revision || 0, lastServerRevisionRef.current || 0)
      };
      try {
        saveScopedCache(authSessionRef.current, latest);

        if (!isOfflineRef.current && authTokenRef.current) {
          const res = await authFetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...latest, senderId: clientIdRef.current })
          });
          const resData = await res.json().catch(() => null);
          if (res.ok && resData?.status === "conflict") {
            setSyncConflictData({ local: latest, server: resData.data });
            setSyncStatus("Konflik Terdeteksi");
            setSaveStatus("unsaved");
          } else if (res.ok && resData?.status === "success" && resData.data) {
            const nextRev = Math.max(lastServerRevisionRef.current, resData.data.revision || 0);
            lastServerRevisionRef.current = nextRev;
            const hasNewerLocalEdit = dbRef.current.updatedAt !== latest.updatedAt;
            if (!hasNewerLocalEdit) {
              hasPendingStructuralEditRef.current = false;
            }
            const nextUpdatedAt = hasNewerLocalEdit ? dbRef.current.updatedAt : (resData.data.updatedAt || dbRef.current.updatedAt);
            dbRef.current = {
              ...dbRef.current,
              revision: nextRev,
              updatedAt: nextUpdatedAt
            };
            setDb(prev => ({
              ...prev,
              revision: Math.max(prev.revision || 0, nextRev),
              updatedAt: hasNewerLocalEdit ? prev.updatedAt : (resData.data.updatedAt || prev.updatedAt)
            }));
            saveScopedCache(authSessionRef.current, dbRef.current);
            clearStructuralRetryTimer();

            hasLocalUnsyncedEditsRef.current = hasPendingLocalEdits();
            if (!hasLocalUnsyncedEditsRef.current) {
              setSyncStatus("Tersinkronisasi");
              setSaveStatus("saved");
              updateLastSyncedTimestamp();
            } else if (hasNewerLocalEdit && !autoSaveTimerRef.current) {
              scheduleStructuralRetry();
            }
          } else {
            if (res.status === 403 && resData?.message) {
              showAlert(resData.message, "error");
            }
            setSyncStatus("Offline Ter-cache");
            setSaveStatus("unsaved");
            if (res.status >= 500 || res.status === 429 || !resData) {
              scheduleStructuralRetry();
            }
          }
        } else {
          setSyncStatus("Menunggu Koneksi (Lokal)");
          setSaveStatus("unsaved");
        }
      } catch (err) {
        console.error("Auto-save failed:", err);
        setSyncStatus("Offline Ter-cache");
        setSaveStatus("unsaved");
        scheduleStructuralRetry();
      }
    }, 450);
  };

  const updateSekolah = (sekolahData: Sekolah) => {
    updateDbState(prev => ({
      ...prev,
      sekolah: sekolahData
    }));
    addLog(`Profil sekolah diperbarui: ${sekolahData.namaSekolah}.`);
  };

  // Guru CRUD mutators
  const handleAddGuru = (newGuru: Omit<Guru, "id">) => {
    const id = "g_" + Math.random().toString(36).substr(2, 9);
    updateDbState(prev => ({ ...prev, guru: [...prev.guru, { id, ...newGuru }] }));
    addLog(`Menambahkan Guru Baru: ${newGuru.nama}`);
  };

  const handleEditGuru = (editedGuru: Guru) => {
    updateDbState(prev => ({
      ...prev,
      guru: prev.guru.map(g => g.id === editedGuru.id ? editedGuru : g)
    }));
    addLog(`Memperbarui profil guru: ${editedGuru.nama}`);
  };

  const handleDeleteGuru = (id: string) => {
    const details = dbRef.current.guru.find(g => g.id === id);
    updateDbState(prev => ({
      ...prev,
      guru: prev.guru.filter(g => g.id !== id)
    }));
    addLog(`Menghapus Guru: ${details?.nama || id}`);
  };

  // Siswa CRUD mutators
  const handleBulkAddSiswa = (siswaList: Omit<Siswa, "id">[]) => {
    let addedCount = 0;
    let updatedCount = 0;

    updateDbState(prev => {
      const updatedSiswa = [...prev.siswa];
      siswaList.forEach(newS => {
        const newNisn = (newS.nisn || "").trim();
        const newNis = (newS.nis || "").trim();
        const hasValidNisn = newNisn !== "" && newNisn !== "-";
        const hasValidNis = newNis !== "" && newNis !== "-";
        const newNama = (newS.nama || "").trim().toUpperCase();

        const newPdId = (newS.pesertaDidikId || "").trim();
        const existingIdx = updatedSiswa.findIndex(s => {
          const sPdId = (s.pesertaDidikId || "").trim();
          if (newPdId && sPdId && sPdId === newPdId) return true;
          const sNisn = (s.nisn || "").trim();
          const sNis = (s.nis || "").trim();
          if (hasValidNisn && sNisn && sNisn !== "-" && sNisn === newNisn) return true;
          if (hasValidNis && sNis && sNis !== "-" && sNis === newNis) return true;
          if (!hasValidNisn && !hasValidNis && !newPdId && newNama !== "") {
            return s.nama.trim().toUpperCase() === newNama;
          }
          return false;
        });

        if (existingIdx !== -1) {
          const existing = updatedSiswa[existingIdx];
          updatedSiswa[existingIdx] = {
            ...existing,
            ...newS,
            pesertaDidikId: newPdId || existing.pesertaDidikId,
            rombonganBelajarId: newS.rombonganBelajarId || existing.rombonganBelajarId,
            statusSiswa: newS.statusSiswa || existing.statusSiswa || "Aktif",
            nama: newNama || existing.nama.toUpperCase()
          };
          updatedCount++;
        } else {
          const id = "s_" + Math.random().toString(36).substr(2, 9);
          updatedSiswa.push({
            id,
            ...newS,
            statusSiswa: newS.statusSiswa || "Aktif",
            nama: newNama
          });
          addedCount++;
        }
      });
      return { ...prev, siswa: sortSiswaByName(updatedSiswa) };
    });

    addLog(`Dapodik: Sukses memetakan ${siswaList.length} siswa (${addedCount} baru, ${updatedCount} diperbarui).`);
  };

  const handleBulkAddGuru = (guruList: Omit<Guru, "id">[]) => {
    let addedCount = 0;
    let updatedCount = 0;

    updateDbState(prev => {
      const updatedGuru = [...prev.guru];
      guruList.forEach(newG => {
        const newPtkId = (newG.ptkId || "").trim();
        const newNip = (newG.nip || "").trim();
        const hasValidNip = newNip !== "" && newNip !== "-";
        const newNamaKey = (newG.nama || "").trim().toUpperCase();
        const formattedNama = formatNamaGuru(newG.nama);

        const existingIdx = updatedGuru.findIndex(g => {
          const gPtkId = (g.ptkId || "").trim();
          if (newPtkId && gPtkId && gPtkId === newPtkId) {
            return true;
          }
          const gNip = (g.nip || "").trim();
          if (hasValidNip && gNip && gNip !== "-" && gNip === newNip) {
            return true;
          }
          return newNamaKey !== "" && g.nama.trim().toUpperCase() === newNamaKey;
        });

        if (existingIdx !== -1) {
          const existing = updatedGuru[existingIdx];
          updatedGuru[existingIdx] = {
            ...existing,
            ...newG,
            ptkId: newPtkId || existing.ptkId,
            isActive: newG.isActive !== undefined ? newG.isActive : (existing.isActive !== false),
            nama: formattedNama || formatNamaGuru(existing.nama),
            nuptk: newG.nuptk || existing.nuptk || "",
            nik: newG.nik || existing.nik || "",
            email: newG.email || existing.email || ""
          };
          updatedCount++;
        } else {
          const id = "g_" + Math.random().toString(36).substr(2, 9);
          updatedGuru.push({ id, ...newG, isActive: newG.isActive !== false, nama: formattedNama });
          addedCount++;
        }
      });
      return { ...prev, guru: updatedGuru };
    });

    addLog(`Dapodik: Sukses memetakan ${guruList.length} guru (${addedCount} baru, ${updatedCount} diperbarui).`);
  };

  const handleResetGuruPassword = async (guru: Guru, customPassword?: string): Promise<{ ok: boolean; message: string }> => {
    if (authSession?.user.role !== "admin") {
      return { ok: false, message: "Hanya Administrator yang dapat mereset kata sandi guru." };
    }
    if (!guardWritableTerm()) {
      return { ok: false, message: "Mode Baca Arsip aktif. Kembali ke periode aktif untuk mereset kata sandi guru." };
    }
    try {
      const res = await authFetch("/api/auth/guru/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guruId: guru.id,
          ...(customPassword ? { newPassword: customPassword } : {})
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.message || "Gagal mereset kata sandi guru." };
      }
      addLog(`Admin mereset kata sandi login untuk guru ${guru.nama}.`);
      return { ok: true, message: data.message || "Kata sandi guru berhasil direset." };
    } catch {
      return { ok: false, message: "Terjadi gangguan jaringan saat mereset kata sandi guru." };
    }
  };

  const handleAddSiswa = (newSiswa: Omit<Siswa, "id">) => {
    const id = "s_" + Math.random().toString(36).substr(2, 9);
    updateDbState(prev => ({ ...prev, siswa: sortSiswaByName([...prev.siswa, { id, ...newSiswa }]) }));
    addLog(`Siswa baru didaftarkan: ${newSiswa.nama}`);
  };

  const handleEditSiswa = (editedSiswa: Siswa) => {
    updateDbState(prev => ({
      ...prev,
      siswa: sortSiswaByName(prev.siswa.map(s => s.id === editedSiswa.id ? editedSiswa : s))
    }));
    addLog(`Identitas siswa diupdate: ${editedSiswa.nama}`);
  };

  const handleDeleteSiswa = (id: string) => {
    const details = dbRef.current.siswa.find(s => s.id === id);
    updateDbState(prev => {
      const nextNilai: NilaiMap = {};
      for (const [k, v] of Object.entries(prev.nilai)) {
        if (!k.startsWith(`${id}_`)) nextNilai[k] = v;
      }
      const nextAbsen = { ...prev.absen };
      delete nextAbsen[id];
      const nextEkstra: SiswaEkstraMap = {};
      for (const [k, v] of Object.entries(prev.siswaEkstra)) {
        if (!k.startsWith(`${id}_`)) nextEkstra[k] = v;
      }
      return {
        ...prev,
        siswa: prev.siswa.filter(s => s.id !== id),
        nilai: nextNilai,
        absen: nextAbsen,
        siswaEkstra: nextEkstra
      };
    });
    addLog(`Menghapus data siswa & nilai terkait: ${details?.nama || id}`);
  };

  const handleResetAllSiswa = () => {
    if (authSession?.user?.role !== "admin") return;
    updateDbState(prev => ({
      ...prev,
      siswa: [],
      nilai: {},
      absen: {},
      siswaEkstra: {}
    }));
    addLog("Database Reset: Seluruh data siswa, nilai rapor, absensi, dan ekskul telah dibersihkan.");
  };

  const handleResetAllGuru = () => {
    if (authSession?.user?.role !== "admin") return;
    updateDbState(prev => ({
      ...prev,
      guru: []
    }));
    addLog("Database Reset: Seluruh data Pendidik/Guru Wali Kelas telah dibersihkan.");
  };

  // Mapel CRUD Mutators
  const handleAddMapel = (newMapel: Omit<Mapel, "id">, targetKelas?: string) => {
    const cleanKode = newMapel.kode.trim().toUpperCase();
    const normTargetKelas = targetKelas ? normalizeKelasCode(targetKelas) : "";
    const existing = dbRef.current.mapel.find(m => m.kode.trim().toUpperCase() === cleanKode);

    if (existing && Array.isArray(existing.excludedKelas) && existing.excludedKelas.length > 0) {
      updateDbState(prev => ({
        ...prev,
        mapel: prev.mapel.map(m => {
          if (m.id !== existing.id) return m;
          const nextExcluded = normTargetKelas
            ? (m.excludedKelas || []).filter(k => normalizeKelasCode(k) !== normTargetKelas)
            : [];
          return {
            ...m,
            ...newMapel,
            kode: cleanKode,
            excludedKelas: nextExcluded.length > 0 ? nextExcluded : undefined
          };
        })
      }));
      addLog(`Mata Pelajaran diaktifkan kembali${normTargetKelas ? ` untuk Kelas ${normTargetKelas}` : ""}: ${newMapel.nama}`);
      return;
    }

    const id = "m_" + Math.random().toString(36).substr(2, 9);
    const isKoding = cleanKode === "KODING" || newMapel.nama.toLowerCase().includes("koding");
    const initialExcluded =
      isKoding && (normTargetKelas === "V" || normTargetKelas === "VI")
        ? (["V", "VI"].filter(k => k !== normTargetKelas))
        : undefined;
    updateDbState(prev => ({
      ...prev,
      mapel: [
        ...prev.mapel,
        {
          id,
          ...newMapel,
          kode: cleanKode,
          ...(initialExcluded && initialExcluded.length > 0 ? { excludedKelas: initialExcluded } : {})
        }
      ]
    }));
    addLog(`Mata Pelajaran ditambahkan: ${newMapel.nama}`);
  };

  const handleApplyJenjangDefaultMapel = (targetJenjang: ReturnType<typeof normalizeJenjang>) => {
    const presetMapels = getDefaultMapelForJenjang(targetJenjang);
    updateDbState(prev => {
      const existingByKode = new Map<string, Mapel>();
      prev.mapel.forEach(m => {
        existingByKode.set(m.kode.trim().toUpperCase(), m);
      });

      const usedMapelIds = new Set<string>();
      prev.tp.forEach(t => usedMapelIds.add(t.mapelId));
      Object.keys(prev.nilai).forEach(key => {
        const parts = key.split("_");
        if (parts.length >= 2) usedMapelIds.add(parts[1]);
      });

      const presetKodeSet = new Set(presetMapels.map(m => m.kode.trim().toUpperCase()));
      const merged: Mapel[] = presetMapels.map(preset => {
        const cleanKode = preset.kode.trim().toUpperCase();
        const existing = existingByKode.get(cleanKode);
        if (existing) {
          return {
            ...existing,
            nama: preset.nama,
            tipe: preset.tipe,
            kktp: existing.kktp ?? preset.kktp,
            excludedKelas: preset.excludedKelas
          };
        }
        return {
          ...preset,
          id: `m_${targetJenjang.toLowerCase()}_${cleanKode.toLowerCase()}_${Math.random().toString(36).slice(2, 6)}`
        };
      });

      // Pertahankan mapel lama yang sudah memiliki TP atau nilai agar data tidak hilang
      prev.mapel.forEach(m => {
        if (!presetKodeSet.has(m.kode.trim().toUpperCase()) && usedMapelIds.has(m.id)) {
          merged.push(m);
        }
      });

      return {
        ...prev,
        sekolah: {
          ...prev.sekolah,
          jenjang: targetJenjang
        },
        mapel: merged
      };
    });
    const nextClasses = getKelasListForJenjang(targetJenjang);
    if (!nextClasses.includes(selectedClass)) {
      setSelectedClass(nextClasses[0]);
    }
    addLog(`Menerapkan paket mata pelajaran default jenjang ${targetJenjang}.`);
  };

  const handleEditMapel = (editedMapel: Mapel) => {
    updateDbState(prev => ({
      ...prev,
      mapel: prev.mapel.map(m => m.id === editedMapel.id ? editedMapel : m)
    }));
    addLog(`Mata pelajaran diubah: ${editedMapel.nama}`);
  };

  const handleDeleteMapel = (id: string, targetKelas?: string) => {
    const details = dbRef.current.mapel.find(m => m.id === id);
    const normTargetKelas = targetKelas ? normalizeKelasCode(targetKelas) : "";
    const isKoding = Boolean(
      details && (details.kode.trim().toUpperCase() === "KODING" || details.nama.toLowerCase().includes("koding"))
    );

    if (details && isKoding && (normTargetKelas === "V" || normTargetKelas === "VI")) {
      const nextExcluded = Array.from(
        new Set([...(details.excludedKelas || []).map(normalizeKelasCode), normTargetKelas])
      );
      const allExcluded = ["V", "VI"].every(k => nextExcluded.includes(k));

      if (!allExcluded) {
        updateDbState(prev => {
          const removedTpIds = new Set(
            prev.tp
              .filter(t => t.mapelId === id && normalizeKelasCode(t.kelas) === normTargetKelas)
              .map(t => t.id)
          );
          const classStudentIds = new Set(
            prev.siswa
              .filter(s => normalizeKelasCode(s.kelas) === normTargetKelas)
              .map(s => s.id)
          );
          const nextNilai: NilaiMap = {};
          const marker = `_${id}_`;
          const gradMarker = `_GRAD_${normTargetKelas}_`;
          const asajMarker = `_GRAD_ASAJ_${id}`;
          for (const [k, v] of Object.entries(prev.nilai)) {
            const matchesRemovedTp = Array.from(removedTpIds).some(tpId => k.endsWith(`_${tpId}`));
            const matchesClassSas =
              (k.endsWith(`_${id}_SAS_NONTES`) || k.endsWith(`_${id}_SAS_TES`)) &&
              Array.from(classStudentIds).some(sid => k.startsWith(`${sid}${marker}`));
            const matchesGrad = k.includes(gradMarker) && k.endsWith(`_${id}`);
            const matchesAsaj = normTargetKelas === "VI" && k.endsWith(asajMarker);
            if (!matchesRemovedTp && !matchesClassSas && !matchesGrad && !matchesAsaj) {
              nextNilai[k] = v;
            }
          }
          return {
            ...prev,
            mapel: prev.mapel.map(m => (m.id === id ? { ...m, excludedKelas: nextExcluded } : m)),
            tp: prev.tp.filter(t => !(t.mapelId === id && normalizeKelasCode(t.kelas) === normTargetKelas)),
            nilai: nextNilai
          };
        });
        addLog(`Menghapus mapel ${details.nama} dari Kelas ${normTargetKelas}. TP & nilai Kelas ${normTargetKelas} dibersihkan.`);
        return;
      }
    }

    updateDbState(prev => {
      const nextNilai: NilaiMap = {};
      const marker = `_${id}_`;
      const gradEnd = `_${id}`;
      for (const [k, v] of Object.entries(prev.nilai)) {
        if (!k.includes(marker) && !(k.includes("_GRAD_") && k.endsWith(gradEnd))) {
          nextNilai[k] = v;
        }
      }
      return {
        ...prev,
        mapel: prev.mapel.filter(m => m.id !== id),
        tp: prev.tp.filter(t => t.mapelId !== id),
        nilai: nextNilai
      };
    });
    addLog(`Menghapus mapel: ${details?.nama || id}. TP & nilai terkait otomatis dibersihkan.`);
  };

  // TP CRUD Mutators
  const handleAddTP = (newTP: Omit<TP, "id">) => {
    const id = "tp_" + Math.random().toString(36).substr(2, 9);
    updateDbState(prev => ({
      ...prev,
      tp: [
        ...prev.tp,
        {
          id,
          ...newTP,
          semester: normalizeSemesterNumber(newTP.semester || prev.sekolah.semester)
        }
      ]
    }));
    addLog(`Tujuan Pembelajaran baru terdaftar: ${newTP.kode} - Kelas ${newTP.kelas}`);
  };

  const handleBulkAddTP = (newTPList: Omit<TP, "id">[]) => {
    if (!newTPList.length) return;
    updateDbState(prev => {
      const activeSem = normalizeSemesterNumber(prev.sekolah.semester);
      const stamped = newTPList.map((item) => ({
        id: "tp_" + Math.random().toString(36).substr(2, 9),
        ...item,
        semester: normalizeSemesterNumber(item.semester || activeSem)
      }));
      return { ...prev, tp: [...prev.tp, ...stamped] };
    });
    addLog(`Berhasil menambahkan ${newTPList.length} Tujuan Pembelajaran sekaligus.`);
  };

  const handleEditTP = (editedTP: TP) => {
    updateDbState(prev => {
      const activeSem = normalizeSemesterNumber(prev.sekolah.semester);
      return {
        ...prev,
        tp: prev.tp.map(t =>
          t.id === editedTP.id
            ? { ...editedTP, semester: normalizeSemesterNumber(editedTP.semester || t.semester || activeSem) }
            : t
        )
      };
    });
    addLog(`TP diubah: ${editedTP.kode}`);
  };

  const handleDeleteTP = (id: string) => {
    const details = dbRef.current.tp.find(t => t.id === id);
    updateDbState(prev => {
      const nextNilai: NilaiMap = {};
      const suffix = `_${id}`;
      for (const [k, v] of Object.entries(prev.nilai)) {
        if (!k.endsWith(suffix)) nextNilai[k] = v;
      }
      return {
        ...prev,
        tp: prev.tp.filter(t => t.id !== id),
        nilai: nextNilai
      };
    });
    addLog(`Menghapus TP: ${details?.kode || id}`);
  };

  const guardClassUnlockedForStudent = (studentId?: string, overrideKelas?: string, overrideParalel?: string): boolean => {
    const termKey = buildAcademicTermKey(dbRef.current.sekolah.tahunPelajaran, dbRef.current.sekolah.semester);
    let targetKelas = overrideKelas || selectedClass;
    let targetParalel = overrideParalel || selectedParalel;
    if (studentId) {
      const s = dbRef.current.siswa.find(item => item.id === studentId);
      if (s) {
        targetKelas = s.kelas;
        targetParalel = s.paralel;
      }
    }
    const lockRec = getClassLockStatus(dbRef.current.classLocks, termKey, targetKelas, targetParalel);
    if (lockRec?.locked) {
      showAlert(
        `Nilai Kelas ${targetKelas} sudah disetujui dan dikunci oleh ${lockRec.lockedBy || "Kepala Sekolah"}. Admin atau Kepala Sekolah harus membuka kunci terlebih dahulu untuk mengubah data.`,
        "warning"
      );
      return false;
    }
    return true;
  };

  const handleToggleClassLock = async (kelas: string, paralel: string, locked: boolean) => {
    if (!authSession?.token) return;
    try {
      const res = await fetch("/api/class-lock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authSession.token}`
        },
        body: JSON.stringify({ kelas, paralel, locked })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status === "error") {
        showAlert(data.message || "Gagal memperbarui status kunci kelas.", "error");
        return;
      }
      if (data.lockKey && data.lock) {
        setDb(prev => {
          const next = {
            ...prev,
            classLocks: { ...(prev.classLocks || {}), [data.lockKey]: data.lock },
            revision: typeof data.revision === "number" ? data.revision : prev.revision,
            updatedAt: Date.now()
          };
          dbRef.current = next;
          return next;
        });
      }
      showAlert(data.message || (locked ? "Nilai kelas berhasil dikunci." : "Kunci nilai kelas berhasil dibuka."), "success");
      addLog(data.message || `Memperbarui kunci nilai Kelas ${kelas}`);
    } catch {
      showAlert("Gagal terhubung ke server saat mengubah status kunci kelas.", "error");
    }
  };

  // Granular Delta Mutators (Safe for 12+ concurrent homeroom teachers & batch imports)
  const handleUpdateNilai = (studentId: string, mapelId: string, tpId: string, val?: number) => {
    if (!guardWritableTerm() || !guardClassUnlockedForStudent(studentId)) return;
    const key = `${studentId}_${mapelId}_${tpId}`;
    const isRemoval = val === undefined || val === null || Number.isNaN(val);

    setDb(prev => {
      const nextNilai = { ...prev.nilai };
      if (isRemoval) {
        delete nextNilai[key];
      } else {
        nextNilai[key] = val as number;
      }
      const next = { ...prev, nilai: nextNilai, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });

    queueDeltaSync({
      nilai: { [key]: isRemoval ? null : (val as number) }
    });
  };

  const handleBulkUpdateNilai = (entries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }>) => {
    if (!entries.length || !guardWritableTerm() || !guardClassUnlockedForStudent(entries[0]?.studentId)) return;
    const deltaPatch: Record<string, number | null> = {};
    setDb(prev => {
      const nextNilai = { ...prev.nilai };
      entries.forEach(({ studentId, mapelId, tpId, val }) => {
        const key = `${studentId}_${mapelId}_${tpId}`;
        const isRemoval = val === undefined || val === null || Number.isNaN(val);
        if (isRemoval) {
          delete nextNilai[key];
          deltaPatch[key] = null;
        } else {
          nextNilai[key] = val as number;
          deltaPatch[key] = val as number;
        }
      });
      const next = { ...prev, nilai: nextNilai, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });

    queueDeltaSync({ nilai: deltaPatch });
  };

  // Ekstrakurikuler Mutators
  const handleAddEkstra = (nama: string) => {
    const id = "ek_" + Math.random().toString(36).substr(2, 9);
    updateDbState(prev => ({ ...prev, ekstra: [...prev.ekstra, { id, nama }] }));
    addLog(`Menambahkan cabang ekskul: ${nama}`);
  };

  const handleDeleteEkstra = (id: string) => {
    updateDbState(prev => {
      const nextSiswaEkstra: SiswaEkstraMap = {};
      const suffix = `_${id}`;
      for (const [k, v] of Object.entries(prev.siswaEkstra)) {
        if (!k.endsWith(suffix)) nextSiswaEkstra[k] = v;
      }
      return {
        ...prev,
        ekstra: prev.ekstra.filter(e => e.id !== id),
        siswaEkstra: nextSiswaEkstra
      };
    });
    addLog(`Menghapus ekskul id ${id}`);
  };

  const handleUpdateEkstra = (id: string, nama: string) => {
    updateDbState(prev => ({
      ...prev,
      ekstra: prev.ekstra.map(e => e.id === id ? { ...e, nama } : e)
    }));
    addLog(`Mengubah cabang ekskul menjadi: ${nama}`);
  };

  const handleUpdateSiswaEkstra = (keyOrObject: string | Record<string, string>, value?: string) => {
    if (!guardWritableTerm()) return;
    const patch: Record<string, string> = typeof keyOrObject === "object"
      ? { ...keyOrObject }
      : { [keyOrObject]: value || "" };

    setDb(prev => {
      const next = {
        ...prev,
        siswaEkstra: { ...prev.siswaEkstra, ...patch },
        updatedAt: Date.now()
      };
      dbRef.current = next;
      return next;
    });

    queueDeltaSync({ siswaEkstra: patch });
  };

  // Attendance & Catatan Wali kelas delta mutator
  const handleUpdateAbsen = (studentId: string, field: "sakit" | "izin" | "alfa" | "catatan", value: any) => {
    if (!guardWritableTerm() || !guardClassUnlockedForStudent(studentId)) return;
    setDb(prev => {
      const currentStudentAbsen = prev.absen[studentId] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
      const updatedStudentAbsen = { ...currentStudentAbsen, [field]: value };
      const next = {
        ...prev,
        absen: { ...prev.absen, [studentId]: updatedStudentAbsen },
        updatedAt: Date.now()
      };
      dbRef.current = next;
      return next;
    });

    queueDeltaSync({
      absen: {
        [studentId]: { [field]: value }
      }
    });
  };

  const handleUpdateKokurikulerConfig = (
    kelasKey: string,
    type:
      | "dimsByKelas"
      | "kaihByKelas"
      | "caraByKelas"
      | "selectedTemaIdsByKelas"
      | "selectedTemaG7ByKelas"
      | "customTemasByKelas"
      | "caraLainnyaTemasByKelas"
      | "temaDimensiByKelas",
    values: any
  ) => {
    if (!guardWritableTerm()) return;
    setDb(prev => {
      const existing: Record<string, any> = prev.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} };
      const nextKoku = {
        ...existing,
        [type]: {
          ...(existing[type] || {}),
          [kelasKey]: values
        }
      };
      const next = { ...prev, kokurikuler: nextKoku, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });

    queueDeltaSync({
      kokurikuler: {
        [type]: { [kelasKey]: values }
      }
    });
  };

  const handleUpdateBobotRapor = (nextBobot: BobotNilaiRapor) => {
    if (!guardWritableTerm()) return;
    const normalized = normalizeBobotRapor(nextBobot);
    setDb(prev => {
      const next = { ...prev, bobotRapor: normalized, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ bobotRapor: normalized });
    addLog(`Bobot Nilai Rapor diubah: ${normalized.bobotSumatif}% NA SUMATIF + ${normalized.bobotSas}% NILAI SAS.`);
  };

  const handleUpdateGradSettings = (nextGradSettings: GradSettings) => {
    if (!guardWritableTerm()) return;
    setDb(prev => {
      const next = { ...prev, gradSettings: nextGradSettings, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ gradSettings: nextGradSettings });
  };

  const handleUpdateGradMetadata = (studentId: string, entry: GradDocMetadataEntry) => {
    if (!guardWritableTerm()) return;
    setDb(prev => {
      const nextMeta = {
        ...(prev.gradMetadata || {}),
        [studentId]: { ...(prev.gradMetadata?.[studentId] || {}), ...entry }
      };
      const next = { ...prev, gradMetadata: nextMeta, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ gradMetadata: { [studentId]: entry } });
  };

  const handleUpdateRaporSettings = (patch: Partial<RaporSettings>) => {
    if (!guardWritableTerm()) return;
    setDb(prev => {
      const prevRapor = prev.raporSettings || defaultState.raporSettings!;
      const merged: RaporSettings = {
        ...prevRapor,
        ...(patch.tanggalCetak !== undefined ? { tanggalCetak: patch.tanggalCetak } : {}),
        ...(patch.tempatCetak !== undefined ? { tempatCetak: patch.tempatCetak } : {}),
        ...(patch.customLogoUrl !== undefined ? { customLogoUrl: patch.customLogoUrl } : {}),
        ...(patch.paperSize !== undefined ? { paperSize: patch.paperSize } : {}),
        ...(patch.marginMm !== undefined ? { marginMm: { ...(prevRapor.marginMm || defaultState.raporSettings!.marginMm!), ...patch.marginMm } } : {}),
        ...(patch.showQrVerification !== undefined ? { showQrVerification: patch.showQrVerification } : {}),
        ...(patch.ttdKepsekUrl !== undefined ? { ttdKepsekUrl: patch.ttdKepsekUrl } : {}),
        ...(patch.ttdWaliByKelas ? { ttdWaliByKelas: { ...(prevRapor.ttdWaliByKelas || {}), ...patch.ttdWaliByKelas } } : {}),
        ...(patch.keputusanBySiswa ? { keputusanBySiswa: { ...(prevRapor.keputusanBySiswa || {}), ...patch.keputusanBySiswa } } : {}),
        ...(patch.catatanOverrides ? { catatanOverrides: { ...(prevRapor.catatanOverrides || {}), ...patch.catatanOverrides } } : {}),
        ...(patch.kokurikulerOverrides ? { kokurikulerOverrides: { ...(prevRapor.kokurikulerOverrides || {}), ...patch.kokurikulerOverrides } } : {}),
        ...(patch.deskripsiOverrides ? { deskripsiOverrides: { ...(prevRapor.deskripsiOverrides || {}), ...patch.deskripsiOverrides } } : {})
      };
      const next = { ...prev, raporSettings: merged, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ raporSettings: patch });
  };

  const handleUpdateKatrolBackup = (backupKey: string, record: KatrolBackupRecord | null) => {
    if (!guardWritableTerm()) return;
    setDb(prev => {
      const nextBackups = { ...(prev.katrolBackups || {}) };
      if (record === null) {
        delete nextBackups[backupKey];
      } else {
        nextBackups[backupKey] = record;
      }
      const next = { ...prev, katrolBackups: nextBackups, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ katrolBackups: { [backupKey]: record } });
  };

  const handleBulkUpdateAbsen = (entries: Record<string, Partial<AbsenSiswa>>) => {
    if (!guardWritableTerm()) return;
    if (!entries || Object.keys(entries).length === 0) return;
    const firstStudentId = Object.keys(entries)[0];
    if (!guardClassUnlockedForStudent(firstStudentId)) return;
    setDb(prev => {
      const nextAbsen = { ...prev.absen };
      for (const [sid, patch] of Object.entries(entries)) {
        const current = nextAbsen[sid] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
        nextAbsen[sid] = { ...current, ...patch };
      }
      const next = { ...prev, absen: nextAbsen, updatedAt: Date.now() };
      dbRef.current = next;
      return next;
    });
    queueDeltaSync({ absen: entries });
  };

  // Trigger automated background updates to simulate multidevice synchronization
  const triggerSimulationSync = () => {
    const names = ["DALIMA, S.Pd.SD", "ALIF HABIBU, S.Pd.", "BUDI SANTOSO, S.Pd."];
    const mapels = ["Bahasa Indonesia", "Matematika", "IPAS", "Pendidikan Pancasila"];
    const actions = [
      "menyimpan nilai sumatif",
      "mereset kelengkapan TP kelas V-B",
      "memperbarui catatan bimbingan siswa",
      "mengunggah daftar hadir siswa",
      "melakukan sinkronisasi awan"
    ];

    const randomName = names[Math.floor(Math.random() * names.length)];
    const randomMapel = mapels[Math.floor(Math.random() * mapels.length)];
    const randomAction = actions[Math.floor(Math.random() * actions.length)];

    addLog(`${randomName} sedang ${randomAction} (${randomMapel}).`);
  };

  const toggleOfflineMode = () => {
    const state = !isOffline;
    setIsOffline(state);
    if (state) {
      addLog("Masuk ke mode luring (Lokal). Perubahan hanya masuk ke memori komputer.");
    } else {
      addLog("Masuk ke mode daring (Cloud). Melakukan sinkronisasi otomatis.");
    }
  };

  // Calculate totals and statistics (memoized)
  const activeSiswaList = useMemo(
    () => sortSiswaByName(effectiveDb.siswa.filter(s => (s.kelas || "").trim().toUpperCase() !== "LULUS")),
    [effectiveDb.siswa]
  );

  // Dynamic branding color & gradient theme calculations (memoized)
  const activeTheme = useMemo(
    () => getAppTheme(selectedTheme),
    [selectedTheme]
  );
  const brandStyleCss = useMemo(() => buildThemeStyleCss(activeTheme), [activeTheme]);

  const isHealthyConnection = syncStatus === "Tersinkronisasi";

  if (!authSession) {
    return (
      <>
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          isDarkMode={isDarkMode}
          selectedTheme={selectedTheme}
        />
        <GlobalFeedbackLayer />
      </>
    );
  }

  return (
    <div className={`flex h-screen w-screen overflow-hidden font-sans leading-normal text-xs transition-colors duration-200 ${isDarkMode ? "dark bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"}`}>
      <style>{brandStyleCss}</style>
      
      {/* Mobile Drawer Backdrop */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] md:hidden no-print"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation - Hidden automatically on mobile (<md), slide-over drawer when opened */}
      <aside
        aria-label="Navigasi Menu Utama"
        className={`fixed inset-y-0 left-0 z-50 w-64 app-themed-sidebar flex-shrink-0 flex flex-col no-print transform transition-transform duration-200 ease-out md:static md:translate-x-0 ${
          isMobileSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-white/10 bg-slate-950/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 app-themed-logo rounded-lg flex items-center justify-center font-bold text-white text-md shadow-md shrink-0">R</div>
            <h1 className="text-md font-bold text-white leading-tight font-display truncate">
              Raport Merdeka<br />
              <span className="text-[10px] font-mono font-normal text-indigo-300 uppercase tracking-widest">v2.6.2 • Cloud</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup Menu"
            title="Tutup Menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 py-3 px-3.5 space-y-1 overflow-y-auto">
          {isMurid ? (
            <>
              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-2 mb-1.5">PORTAL HASIL BELAJAR MURID</div>

              <button
                onClick={() => handleSelectMenu("leger_nilai")}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "leger_nilai"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Leger Nilai & Ranking
              </button>

              <button
                onClick={() => handleSelectMenu("cetak_raport")}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-colors cursor-pointer ${
                  activeMenu === "cetak_raport"
                    ? "bg-slate-800 text-white ring-1 ring-inset ring-indigo-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Printer className="w-4 h-4 text-indigo-400" />
                Cetak Raport
              </button>

              {canMuridAccessKelulusan && (
                <button
                  onClick={() => handleSelectMenu("kelulusan_ijazah")}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-colors cursor-pointer ${
                    activeMenu === "kelulusan_ijazah"
                      ? "bg-slate-800 text-white ring-1 ring-inset ring-rose-500/40 font-extrabold"
                      : "text-rose-400 hover:bg-slate-800 hover:text-rose-200"
                  }`}
                >
                  <Award className="w-4 h-4 text-rose-400 shrink-0" />
                  Kelulusan & Ijazah VI
                </button>
              )}

              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-4 mb-1.5">SISTEM & AKUN</div>

              <button
                id="sidebar-pengaturan-btn"
                onClick={() => handleSelectMenu("pengaturan")}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-colors cursor-pointer ${
                  activeMenu === "pengaturan"
                    ? "bg-slate-800 text-white ring-1 ring-inset ring-indigo-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Settings className="w-4 h-4 text-indigo-400 shrink-0" />
                Pengaturan
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => handleSelectMenu("dashboard")}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-semibold tracking-wider uppercase text-left transition-colors cursor-pointer ${
                  activeMenu === "dashboard"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Sliders className="w-4 h-4" />
                0. Dashboard Utama
              </button>

              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-4 mb-1.5">DATA MASTER SEKOLAH</div>

              {isAdmin && (
                <button
                  onClick={() => handleSelectMenu("guru")}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                    activeMenu === "guru"
                      ? "bg-slate-800 text-white font-bold"
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  1. Data Guru (Wali Kelas)
                </button>
              )}

              <button
                onClick={() => handleSelectMenu("siswa")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "siswa"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Users className="w-4 h-4" />
                2. Data Murid
              </button>

              <button
                onClick={() => handleSelectMenu("mapel_tp")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "mapel_tp"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <BookOpen className="w-4 h-4" />
                3. Mata Pelajaran & TP
              </button>

              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-4 mb-1.5">PENGOLAHAN RAPORT</div>

              <button
                onClick={() => handleSelectMenu("nilai")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "nilai"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Award className="w-4 h-4" />
                4. Input Nilai Sumatif
              </button>

              <button
                onClick={() => handleSelectMenu("kokurikuler")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "kokurikuler"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Layers className="w-4 h-4 text-emerald-400" />
                5. Nilai Kokurikuler
              </button>

              <button
                onClick={() => handleSelectMenu("ekstra_absen")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "ekstra_absen"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Calendar className="w-4 h-4" />
                6. Eskul & Absensi
              </button>

              <button
                onClick={() => handleSelectMenu("leger_nilai")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "leger_nilai"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                7. Leger Nilai & Ranking
              </button>

              <button
                id="sidebar-katrol-btn"
                onClick={() => handleSelectMenu("katrol_nilai")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeMenu === "katrol_nilai"
                    ? "bg-slate-800 text-white font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Scale className="w-4 h-4 text-sky-400" />
                8. Katrol Nilai
              </button>

              <button
                onClick={() => handleSelectMenu("cetak_raport")}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-colors cursor-pointer ${
                  activeMenu === "cetak_raport"
                    ? "bg-slate-800 text-white ring-1 ring-inset ring-indigo-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Printer className="w-4 h-4 text-indigo-400" />
                9. Cetak Raport
              </button>

              {isGraduationKelas(selectedClass, currentJenjang) && (
                <button
                  onClick={() => handleSelectMenu("kelulusan_ijazah")}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-colors cursor-pointer ${
                    activeMenu === "kelulusan_ijazah"
                      ? "bg-slate-800 text-white ring-1 ring-inset ring-rose-500/40 font-extrabold"
                      : "text-rose-400 hover:bg-slate-800 hover:text-rose-200"
                  }`}
                >
                  <Award className="w-4 h-4 text-rose-400 shrink-0" />
                  Kelulusan &amp; Ijazah {selectedClass}
                </button>
              )}

              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-4 mb-1.5">INTEGRASI SINKRONISASI</div>

              {isAdmin && (
                <button
                  id="sidebar-dapodik-btn"
                  onClick={() => handleSelectMenu("dapodik_services")}
                  className={`w-full flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-all duration-200 cursor-pointer ${
                    activeMenu === "dapodik_services"
                      ? isHealthyConnection
                        ? "bg-slate-800 text-emerald-300 font-bold ring-2 ring-inset ring-emerald-500/40"
                        : "bg-slate-800 text-white font-bold ring-1 ring-inset ring-indigo-500/40"
                      : isHealthyConnection
                      ? "text-emerald-400/90 hover:bg-slate-800 hover:text-emerald-200 bg-emerald-500/5 border border-emerald-500/20 ring-1 ring-emerald-500/30"
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Link2 className={`w-4 h-4 shrink-0 transition-colors ${
                      isDapodikSyncing
                        ? "animate-spin text-indigo-400"
                        : isHealthyConnection
                        ? "text-emerald-400"
                        : "text-indigo-400"
                    }`} />
                    <span className="truncate">10. Sinkronisasi Dapodik</span>

                    {isHealthyConnection && (
                      <span className="inline-flex rounded-full h-2 w-2 bg-emerald-500 shrink-0" />
                    )}
                  </div>

                  {isDapodikSyncing && (
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                  )}
                </button>
              )}

              {isAdmin && (
                <button
                  onClick={() => handleSelectMenu("backup_restore")}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-all duration-150 cursor-pointer ${
                    activeMenu === "backup_restore"
                      ? "bg-slate-800 text-white ring-1 ring-inset ring-amber-500/40 font-bold"
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <ArchiveRestore className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">11. Backup & Restore</span>
                </button>
              )}

              <div className="text-[9px] uppercase font-bold text-slate-500 px-3 tracking-wider mt-4 mb-1.5">SISTEM &amp; PREFERENSI</div>

              <button
                id="sidebar-pengaturan-btn"
                onClick={() => handleSelectMenu("pengaturan")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-bold text-left transition-all duration-150 cursor-pointer ${
                  activeMenu === "pengaturan"
                    ? "bg-slate-800 text-white ring-1 ring-inset ring-indigo-500/40 font-bold"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Settings className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="truncate">{isAdmin ? "12. Pengaturan" : "Pengaturan"}</span>
              </button>
            </>
          )}
        </nav>

        {/* Sidebar Footer: Auto-Save Indicator & Safe Logout Button */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/40 space-y-2.5">
          <div className="px-2 py-1.5 rounded-lg bg-slate-800/70 border border-slate-700/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">{authSession.user.nama}</div>
              <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <span>{authSession.user.role}</span>
                {!isMurid && (
                  <>
                    <span>•</span>
                    <span className={
                      saveStatus === "saving"
                        ? "text-amber-400"
                        : saveStatus === "unsaved"
                        ? "text-rose-400"
                        : "text-emerald-400"
                    }>
                      {saveStatus === "saving" ? "Menyimpan..." : saveStatus === "unsaved" ? "Lokal" : "Tersimpan"}
                    </span>
                  </>
                )}
              </div>
            </div>
            {!isMurid && (
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  saveStatus === "saving"
                    ? "bg-amber-400 animate-pulse"
                    : saveStatus === "unsaved"
                    ? "bg-rose-400"
                    : "bg-emerald-400"
                }`}
                title={syncStatus}
              />
            )}
          </div>

          <button
            id="sidebar-logout-btn"
            type="button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-rose-600/90 hover:bg-rose-600 disabled:opacity-60 text-white text-xs font-extrabold transition-colors cursor-pointer shadow-xs"
            title="Simpan semua perubahan dengan aman dan keluar dari aplikasi"
          >
            {isLoggingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
            <span>{isLoggingOut ? "Menyimpan & Keluar..." : "Keluar / Logout"}</span>
          </button>
        </div>
      </aside>

      {/* Main Container Area on the right */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="h-[3px] w-full app-themed-accent-bar shrink-0 no-print" />
        {/* Top Header bar with Mobile Menu Trigger, School class, Period Switcher, and Paralel selectors */}
        <header className="min-h-14 md:h-16 app-themed-header border-b border-slate-200 px-3 sm:px-6 py-2 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 sm:gap-3 flex-shrink-0 no-print">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial">
            <button
              id="mobile-sidebar-toggle-btn"
              type="button"
              onClick={() => setIsMobileSidebarOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 shrink-0 cursor-pointer"
              aria-label="Buka Menu Navigasi"
              title="Buka Menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest block truncate">
                {db.sekolah.namaSekolah || "SEKOLAH BELUM SINKRON DAPODIK"} · {formatAcademicTermLabel(effectiveDb.sekolah.tahunPelajaran, effectiveDb.sekolah.semester)}
              </span>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-800 font-display truncate">
                  {isMurid
                    ? `Portal Murid · Kelas ${muridClass || selectedClass}${selectedParalel !== "Semua" ? `-${selectedParalel}` : ""}`
                    : `Sistem Raport Kelas ${selectedClass}-${selectedParalel === "Semua" ? "A/B" : selectedParalel}`}
                </h2>
              </div>
            </div>
          </div>

          {/* Quick grade-level, period switcher, and room filter */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2.5 shrink-0 max-w-full">
            {/* Multi-term Period Selector */}
            <div className="h-7 flex items-center gap-1.5 border border-slate-200 bg-slate-50 rounded-lg px-2">
              <History className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <select
                id="header-period-select"
                aria-label="Pilih Periode Tahun Ajaran dan Semester"
                className="font-bold text-slate-700 bg-transparent text-[11px] outline-none cursor-pointer max-w-[185px]"
                value={viewingTermKey || activeTermKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setViewingTermKey(val === activeTermKey ? "" : val);
                }}
              >
                {termSelectorOptions.map((opt) => (
                  <option key={opt.termKey} value={opt.termKey}>
                    {formatAcademicTermLabel(opt.tahunPelajaran, opt.semester)}
                    {opt.kelasBadge ? ` (Kls ${opt.kelasBadge})` : ""}
                    {opt.isActive ? " · Aktif" : " · Arsip"}
                  </option>
                ))}
              </select>
              {isAdmin && !isMurid && (
                <button
                  type="button"
                  onClick={openAcademicManager}
                  className="ml-1 pl-1.5 border-l border-slate-200 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 whitespace-nowrap cursor-pointer"
                  title="Kelola Tahun Ajaran, Semester & Kenaikan Kelas"
                >
                  Kelola TA
                </button>
              )}
            </div>

            {isMurid ? (
              <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded px-2.5 py-1">
                <span className="text-[9px] uppercase font-bold text-indigo-500 font-mono">Kelas:</span>
                <span className="font-bold text-indigo-800 text-xs">
                  Kelas {muridClass || selectedClass}{selectedParalel !== "Semua" ? ` (${selectedParalel})` : ""}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded px-2.5 py-1">
                <span className="text-[9px] uppercase font-bold text-slate-400 font-mono">Kelas Aktif:</span>
                <select
                  className="font-bold text-slate-700 bg-transparent text-xs outline-none cursor-pointer"
                  value={selectedClass}
                  onChange={e => setSelectedClass(e.target.value)}
                >
                  {(!isAdmin && !isMurid ? allowedGuruKelasList : jenjangKelasList).map(cls => (
                    <option key={cls} value={cls}>{formatKelasLabel(cls, currentJenjang)}</option>
                  ))}
                </select>

                <div className="w-px h-4 bg-slate-200 mx-1" />

                <span className="text-[9px] uppercase font-bold text-slate-400 font-mono">Paralel:</span>
                <select
                  className="font-bold text-slate-700 bg-transparent text-xs outline-none cursor-pointer"
                  value={selectedParalel}
                  onChange={e => {
                    setSelectedParalel(e.target.value);
                    addLog(`Pindah filter ujian ke Kelas ${selectedClass}-${e.target.value}`);
                  }}
                >
                  <option value="Semua">Semua Room</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
            )}

            {/* Simulated indicators */}
            <div className="flex items-center gap-2">
              {/* Dynamic Theme Option Preset Changer */}
              <div className={`h-7 flex items-center gap-1.5 border rounded-lg px-2.5 ${
                isDarkMode 
                  ? "bg-slate-800 border-slate-700 text-slate-100" 
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}>
                <span className="text-[9px] uppercase font-bold text-slate-400 font-mono">TEMA:</span>
                <select
                  className={`font-bold bg-transparent text-xs outline-none cursor-pointer ${isDarkMode ? "text-slate-100" : "text-slate-700"}`}
                  value={selectedTheme}
                  onChange={(e) => {
                    setSelectedTheme(e.target.value);
                    try {
                      localStorage.setItem("raport_theme", e.target.value);
                    } catch {
                      // Ignore quota/storage errors in private browsing mode
                    }
                    addLog(`Mengubah warna tema aplikasi ke preset: ${e.target.value.toUpperCase()}`);
                  }}
                >
                  {APP_THEMES.map((t) => (
                    <option key={t.id} className={isDarkMode ? "bg-slate-900" : "bg-white"} value={t.id}>
                      ✨ {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={toggleDarkMode}
                className={`h-7 px-2.5 rounded-lg border flex items-center justify-center gap-1.5 font-bold transition-all cursor-pointer ${
                  isDarkMode
                    ? "bg-slate-800 border-slate-700 hover:bg-slate-700 text-amber-400"
                    : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-600"
                }`}
                title={isDarkMode ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"}
              >
                {isDarkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5 fill-amber-400" />
                    <span className="text-[10px] font-mono tracking-wide">LIGHT</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-slate-500 fill-slate-500" />
                    <span className="text-[10px] font-mono tracking-wide">DARK</span>
                  </>
                )}
              </button>

              {!isMurid && !isViewingArchive && (
                <div
                  id="header-autosave-badge"
                  className={`h-7 px-2 rounded-lg border flex items-center gap-1.5 font-bold text-[10px] transition-colors ${
                    saveStatus === "saving"
                      ? "bg-amber-50 border-amber-200 text-amber-700"
                      : saveStatus === "unsaved"
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700"
                  }`}
                  title={
                    saveStatus === "saving"
                      ? "Menyimpan & menyinkronkan perubahan ke cloud secara otomatis..."
                      : saveStatus === "unsaved"
                      ? isOffline
                        ? "Perubahan tersimpan aman secara lokal (Mode Offline)"
                        : "Perubahan tersimpan lokal, mencoba sinkronisasi ulang ke cloud..."
                      : "Semua perubahan otomatis tersimpan & tersinkron ke server cloud"
                  }
                >
                  {saveStatus === "saving" ? (
                    <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                  ) : saveStatus === "unsaved" ? (
                    <Database className="w-3 h-3 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  )}
                  <span className="hidden sm:inline whitespace-nowrap">
                    {saveStatus === "saving"
                      ? "Menyimpan..."
                      : saveStatus === "unsaved"
                      ? isOffline
                        ? "Lokal (Offline)"
                        : "Sinkron Ulang..."
                      : "Auto-Save Cloud"}
                  </span>
                </div>
              )}

              {!isOffline ? (
                <div className="h-7 px-2 rounded-lg bg-emerald-50 text-emerald-700 flex items-center gap-1.5 font-bold text-[10px]" title={`Cloud Active • ${activeOnlineClients} Guru/Perangkat Terhubung`}>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{activeOnlineClients} Online</span>
                </div>
              ) : (
                <div className="h-7 w-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold" title="Lokal Offline Active">
                  <WifiOff className="w-4 h-4" />
                </div>
              )}
              {isAdmin ? (
                <div ref={adminMenuContainerRef} className="relative flex items-center gap-2 pl-2 border-l border-slate-200">
                  <button
                    id="admin-account-menu-btn"
                    type="button"
                    onClick={() => setIsAdminMenuOpen((prev) => !prev)}
                    className={`h-8 px-2.5 rounded-lg border flex items-center gap-2 transition-colors cursor-pointer ${
                      isAdminMenuOpen
                        ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                        : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800"
                    }`}
                    title="Menu Aksi Akun Admin"
                  >
                    <div className="text-right hidden sm:block leading-tight">
                      <div className="text-[11px] font-bold max-w-[140px] truncate">{authSession.user.nama}</div>
                      <div className="text-[9px] font-mono uppercase tracking-wider text-indigo-600 flex items-center justify-end gap-1">
                        <span>Aksi Admin</span>
                        {isNewAcademicYearCancellationAvailable && (
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500" title="Pembatalan Lulus/Naik Kelas Tersedia di TA Baru" />
                        )}
                      </div>
                    </div>
                    <span className="sm:hidden text-[10px] font-bold">Admin</span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${isAdminMenuOpen ? "rotate-180" : ""}`} />
                  </button>

                  {isAdminMenuOpen && (
                    <div
                      id="admin-account-actions-menu"
                      className="absolute right-0 top-10 w-80 bg-white border border-slate-200 rounded-xl shadow-2xl z-[80] overflow-hidden text-left"
                    >
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
                        <div className="text-[11px] font-extrabold text-slate-900 truncate">{authSession.user.nama}</div>
                        <div className="text-[10px] text-slate-500">
                          Menu Aksi Akun Admin · {formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}
                        </div>
                      </div>

                      <div className="p-1.5 space-y-1">
                        <button
                          id="admin-revert-promotion-menu-item"
                          type="button"
                          disabled={!isNewAcademicYearCancellationAvailable}
                          onClick={openRevertPromoModal}
                          className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors ${
                            isNewAcademicYearCancellationAvailable
                              ? "hover:bg-amber-50 text-slate-800 cursor-pointer"
                              : "opacity-55 cursor-not-allowed bg-slate-50/70 text-slate-500"
                          }`}
                        >
                          <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${isNewAcademicYearCancellationAvailable ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-500"}`}>
                            <RotateCcw className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-extrabold flex items-center justify-between gap-1.5">
                              <span>Pembatalan Lulus / Naik Kelas</span>
                              {isNewAcademicYearCancellationAvailable ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                  TA Baru
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold">
                                  Nonaktif
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                              {isNewAcademicYearCancellationAvailable
                                ? `Batalkan status lulus VI atau naik kelas I–V bagi murid yang tidak lulus/naik di TA ${activePromo?.targetTapel}.`
                                : isViewingArchive
                                ? "Tidak aktif saat membuka arsip periode lama."
                                : "Hanya berfungsi pada Tahun Ajaran Baru setelah proses kenaikan kelas otomatis."}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsAdminMenuOpen(false);
                            openAcademicManager();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 text-[11px] font-bold cursor-pointer"
                        >
                          <GraduationCap className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>Kelola Tahun Ajaran &amp; Kenaikan</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsAdminMenuOpen(false);
                            handleSelectMenu("pengaturan");
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>Pengaturan Aplikasi</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsAdminMenuOpen(false);
                            setPasswordFormError("");
                            setOldPasswordInput("");
                            setNewPasswordInput("");
                            setConfirmPasswordInput("");
                            setIsPasswordModalOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>Ganti Kata Sandi</span>
                        </button>

                        <div className="border-t border-slate-100 pt-1 mt-1">
                          <button
                            type="button"
                            disabled={isLoggingOut}
                            onClick={() => {
                              setIsAdminMenuOpen(false);
                              void handleLogout();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-red-50 disabled:opacity-60 text-rose-700 text-[11px] font-bold cursor-pointer"
                          >
                            {isLoggingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" /> : <LogOut className="w-3.5 h-3.5 shrink-0" />}
                            <span>{isLoggingOut ? "Menyimpan & Keluar..." : "Keluar Akun"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-red-50 hover:border-red-200 hover:text-red-700 disabled:opacity-60 text-slate-700 font-bold text-[10px] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Simpan data dan keluar dari akun"
                  >
                    {isLoggingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                    <span className="hidden lg:inline">{isLoggingOut ? "Menyimpan..." : "Keluar"}</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                  <div className="text-right hidden sm:block leading-tight">
                    <div className="text-[11px] font-bold text-slate-800 max-w-[150px] truncate">{authSession.user.nama}</div>
                    <div className="text-[9px] font-mono uppercase tracking-wider text-slate-500">
                      {isMurid
                        ? `Murid • NISN ${authSession.user.nisn || authSession.user.username}`
                        : `Guru${authSession.user.kelas && authSession.user.kelas !== "-" ? ` • Kls ${authSession.user.kelas}${authSession.user.paralel && authSession.user.paralel !== "-" ? `-${authSession.user.paralel}` : ""}` : ""}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordFormError("");
                      setOldPasswordInput("");
                      setNewPasswordInput("");
                      setConfirmPasswordInput("");
                      setIsPasswordModalOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-700 font-bold text-[10px] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Ubah kata sandi akun Anda"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Ganti Sandi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-red-50 hover:border-red-200 hover:text-red-700 disabled:opacity-60 text-slate-700 font-bold text-[10px] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Simpan data dan keluar dari akun"
                  >
                    {isLoggingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                    <span>{isLoggingOut ? "Menyimpan..." : "Keluar"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Content Container filled by active view */}
        <div className="flex-1 p-3 sm:p-6 space-y-4 sm:space-y-6 overflow-y-auto app-themed-canvas">

          {authSession.user.requiresPasswordChange && !dismissedPwdBanner && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-extrabold text-amber-900">Demi Keamanan Akun Anda, Segera Ganti Kata Sandi Bawaan</p>
                  <p className="text-[11px] text-amber-800">
                    {isMurid
                      ? "Anda masih menggunakan kata sandi bawaan. Buat kata sandi pribadi minimal 6 karakter agar akun tidak dapat diakses pihak lain."
                      : "Anda masih menggunakan kata sandi sementara / bawaan. Buat kata sandi pribadi minimal 6 karakter agar akun tetap aman."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordFormError("");
                    setIsPasswordModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                >
                  Ganti Kata Sandi Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedPwdBanner(true)}
                  className="px-2 py-1.5 rounded-lg text-amber-700 hover:bg-amber-100 text-xs font-semibold cursor-pointer"
                >
                  Nanti
                </button>
              </div>
            </div>
          )}
          
          {isViewingArchive && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
              <div className="flex items-start gap-2.5">
                <History className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-extrabold text-indigo-950">
                    Mode Baca Arsip · {formatAcademicTermLabel(effectiveDb.sekolah.tahunPelajaran, effectiveDb.sekolah.semester)}
                  </p>
                  <p className="text-[11px] text-indigo-800">
                    Anda sedang melihat riwayat nilai, absensi, dan rapor periode sebelumnya. Pengubahan data dikunci selama membuka arsip.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingTermKey("")}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kembali ke Periode Aktif
              </button>
            </div>
          )}

          {/* ActiveSiswaList: excludes LULUS students so they are not displayed across standard views */}
          {(() => {
            const effectiveReadOnlyStudentId = isMurid ? (effectiveMuridRecord?.id || authSession.user.siswaId) : undefined;
            return (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-20 text-slate-500 gap-2.5">
                    <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                    <span className="text-xs font-bold">Memuat modul...</span>
                  </div>
                }
              >
                {/* Active class lock banner on grading screens */}
                {!isMurid && !isViewingArchive && ["nilai", "katrol_nilai", "ekstra_absen", "kokurikuler"].includes(activeMenu) && (() => {
                  const activeTermKeyBanner = buildAcademicTermKey(effectiveDb.sekolah.tahunPelajaran, effectiveDb.sekolah.semester);
                  const activeLockBanner = getClassLockStatus(effectiveDb.classLocks, activeTermKeyBanner, selectedClass, selectedParalel);
                  if (!activeLockBanner?.locked) return null;
                  const canUnlock = isKepsekOrAdminUser(authSession.user);
                  return (
                    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-amber-950 shadow-xs">
                      <div className="text-xs font-semibold">
                        <strong>Kelas {selectedClass} Terkunci:</strong> Nilai telah disetujui dan dikunci oleh{" "}
                        <strong>{activeLockBanner.lockedBy || "Kepala Sekolah"}</strong>. Perubahan nilai dinonaktifkan sampai kunci dibuka.
                      </div>
                      {canUnlock && (
                        <button
                          type="button"
                          onClick={() => void handleToggleClassLock(selectedClass, "SEMUA", false)}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Buka Kunci Kelas {selectedClass}
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Active component view router */}
                {!isMurid && activeMenu === "dashboard" && (
                  <Dashboard
                    db={effectiveDb}
                    updateSekolah={updateSekolah}
                    syncWithServer={async (forceServer) => { await syncWithServer(forceServer); }}
                    isOffline={isOffline}
                    toggleOffline={toggleOfflineMode}
                    syncStatus={syncStatus}
                    simulatedLogs={simulatedLogs}
                    triggerSimulation={triggerSimulationSync}
                    activeKelas={selectedClass}
                    activeParalel={selectedParalel}
                    authToken={authSession.token}
                    isAdmin={isAdmin}
                    isViewingArchive={isViewingArchive}
                    onNavigateToDapodik={() => setActiveMenu("dapodik_services")}
                    onOpenAcademicManager={openAcademicManager}
                    onNavigateMenu={handleSelectMenu}
                    onSelectClass={setSelectedClass}
                    allowedKelasList={!isAdmin ? allowedGuruKelasList : undefined}
                    canManageClassLocks={isKepsekOrAdminUser(authSession.user)}
                    onToggleClassLock={handleToggleClassLock}
                  />
                )}

                {!isMurid && activeMenu === "guru" && isAdmin && (
                  <DataGuru
                    guruList={effectiveDb.guru}
                    mapelList={effectiveDb.mapel}
                    jenjang={currentJenjang}
                    onAdd={handleAddGuru}
                    onEdit={handleEditGuru}
                    onDelete={handleDeleteGuru}
                    onBulkAdd={handleBulkAddGuru}
                    onResetAll={handleResetAllGuru}
                    onResetPassword={handleResetGuruPassword}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {!isMurid && activeMenu === "siswa" && (
                  <DataSiswa
                    siswaList={activeSiswaList}
                    sekolah={effectiveDb.sekolah}
                    onAdd={handleAddSiswa}
                    onEdit={handleEditSiswa}
                    onDelete={handleDeleteSiswa}
                    onBulkAdd={handleBulkAddSiswa}
                    onTriggerWhatsApp={handleTriggerWhatsApp}
                    onResetAll={isAdmin ? handleResetAllSiswa : undefined}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {!isMurid && activeMenu === "mapel_tp" && (
                  <MapelDanTP
                    sekolah={effectiveDb.sekolah}
                    onUpdateSekolah={updateSekolah}
                    mapelList={!isAdmin && allowedGuruMapelIds ? effectiveDb.mapel.filter(m => allowedGuruMapelIds.includes(m.id)) : effectiveDb.mapel}
                    tpList={effectiveDb.tp}
                    onAddMapel={handleAddMapel}
                    onEditMapel={handleEditMapel}
                    onDeleteMapel={handleDeleteMapel}
                    onAddTP={handleAddTP}
                    onBulkAddTP={handleBulkAddTP}
                    onEditTP={handleEditTP}
                    onDeleteTP={handleDeleteTP}
                    activeKelas={selectedClass}
                    isViewingArchive={isViewingArchive}
                    authToken={authSession.token}
                  />
                )}

                {!isMurid && activeMenu === "nilai" && (
                  <InputNilai
                    siswaList={activeSiswaList}
                    mapelList={
                      !isAdmin && allowedGuruMapelIds
                        ? getMapelForKelas(effectiveDb.mapel, selectedClass, currentJenjang).filter(m => allowedGuruMapelIds.includes(m.id))
                        : getMapelForKelas(effectiveDb.mapel, selectedClass, currentJenjang)
                    }
                    tpList={effectiveDb.tp}
                    nilai={effectiveDb.nilai}
                    onUpdateNilai={handleUpdateNilai}
                    onBulkUpdateNilai={handleBulkUpdateNilai}
                    selectedClassAndParalel={{ kelas: selectedClass, paralel: selectedParalel }}
                    sekolah={effectiveDb.sekolah}
                    guruList={effectiveDb.guru}
                    bobotRapor={effectiveDb.bobotRapor}
                    onUpdateBobotRapor={handleUpdateBobotRapor}
                    isAdmin={isAdmin}
                    isViewingArchive={isViewingArchive}
                    absen={effectiveDb.absen}
                    siswaEkstra={effectiveDb.siswaEkstra}
                    onBulkUpdateAbsen={handleBulkUpdateAbsen}
                    onUpdateSiswaEkstra={handleUpdateSiswaEkstra}
                    kokurikulerConfig={effectiveDb.kokurikuler}
                    onUpdateKokurikulerConfig={handleUpdateKokurikulerConfig}
                  />
                )}

                {!isMurid && activeMenu === "ekstra_absen" && (
                  <EkstraAbsen
                    siswaList={activeSiswaList}
                    ekstraList={effectiveDb.ekstra}
                    siswaEkstra={effectiveDb.siswaEkstra}
                    absen={effectiveDb.absen}
                    onAddEkstra={handleAddEkstra}
                    onDeleteEkstra={handleDeleteEkstra}
                    onUpdateEkstra={handleUpdateEkstra}
                    onUpdateSiswaEkstra={handleUpdateSiswaEkstra}
                    onUpdateAbsen={handleUpdateAbsen}
                    selectedClassAndParalel={{ kelas: selectedClass, paralel: selectedParalel }}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {activeMenu === "leger_nilai" && (
                  <LegerNilai
                    db={{
                      ...effectiveDb,
                      siswa: activeSiswaList
                    }}
                    selectedClass={selectedClass}
                    selectedParalel={selectedParalel}
                    readOnlyStudentId={effectiveReadOnlyStudentId}
                  />
                )}

                {!isMurid && activeMenu === "kokurikuler" && (
                  <Kokurikuler
                    siswaList={activeSiswaList}
                    siswaEkstra={effectiveDb.siswaEkstra}
                    kokurikulerConfig={effectiveDb.kokurikuler}
                    onUpdateKokurikulerConfig={handleUpdateKokurikulerConfig}
                    onUpdateSiswaEkstra={handleUpdateSiswaEkstra}
                    selectedClassAndParalel={{ kelas: selectedClass, paralel: selectedParalel }}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {!isMurid && activeMenu === "katrol_nilai" && (
                  <KatrolNilai
                    siswaList={activeSiswaList}
                    mapelList={
                      !isAdmin && allowedGuruMapelIds
                        ? getMapelForKelas(effectiveDb.mapel, selectedClass, currentJenjang).filter(m => allowedGuruMapelIds.includes(m.id))
                        : getMapelForKelas(effectiveDb.mapel, selectedClass, currentJenjang)
                    }
                    tpList={effectiveDb.tp}
                    nilai={effectiveDb.nilai}
                    onBulkUpdateNilai={handleBulkUpdateNilai}
                    selectedClassAndParalel={{ kelas: selectedClass, paralel: selectedParalel }}
                    bobotRapor={effectiveDb.bobotRapor}
                    schoolId={authSession.user.schoolId || effectiveDb.sekolah.npsn || "DEFAULT"}
                    termKey={buildAcademicTermKey(effectiveDb.sekolah.tahunPelajaran, effectiveDb.sekolah.semester)}
                    katrolBackups={effectiveDb.katrolBackups || {}}
                    onUpdateKatrolBackup={handleUpdateKatrolBackup}
                    isViewingArchive={isViewingArchive}
                    onAddLog={addLog}
                    onNavigateMenu={handleSelectMenu}
                  />
                )}

                {activeMenu === "cetak_raport" && (
                  <CetakRaport
                    sekolah={effectiveDb.sekolah}
                    siswaList={activeSiswaList}
                    mapelList={getMapelForKelas(effectiveDb.mapel, selectedClass, currentJenjang)}
                    tpList={effectiveDb.tp}
                    nilai={effectiveDb.nilai}
                    absen={effectiveDb.absen}
                    ekstra={effectiveDb.ekstra}
                    siswaEkstra={effectiveDb.siswaEkstra}
                    activeClassAndParalel={{ kelas: selectedClass, paralel: selectedParalel }}
                    guruList={effectiveDb.guru}
                    onTriggerWhatsApp={handleTriggerWhatsApp}
                    authToken={authSession.token}
                    bobotRapor={effectiveDb.bobotRapor}
                    raporSettings={effectiveDb.raporSettings}
                    onUpdateRaporSettings={handleUpdateRaporSettings}
                    isAdmin={isAdmin}
                    isViewingArchive={isViewingArchive}
                    readOnlyStudentId={effectiveReadOnlyStudentId}
                    kokurikulerConfig={effectiveDb.kokurikuler}
                    onNavigateMenu={handleSelectMenu}
                  />
                )}

                {activeMenu === "kelulusan_ijazah" && (isMurid ? canMuridAccessKelulusan : isGraduationKelas(selectedClass, currentJenjang)) && (
                  <KelulusanIjazah
                    db={effectiveDb}
                    onUpdateNilai={handleUpdateNilai}
                    onBulkUpdateNilai={handleBulkUpdateNilai}
                    onUpdateGradSettings={handleUpdateGradSettings}
                    onUpdateGradMetadata={handleUpdateGradMetadata}
                    onUpdateRaporSettings={handleUpdateRaporSettings}
                    sekolah={effectiveDb.sekolah}
                    guruList={effectiveDb.guru}
                    selectedClass={isMurid ? (isGraduationKelas(muridClass, currentJenjang) ? muridClass : graduationKelas) : selectedClass}
                    selectedParalel={selectedParalel}
                    readOnlyStudentId={effectiveReadOnlyStudentId}
                    isAdmin={isAdmin}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {!isMurid && activeMenu === "dapodik_services" && isAdmin && (
                  <DapodikServices
                    db={db}
                    updateSekolah={updateSekolah}
                    onBulkAddSiswa={handleBulkAddSiswa}
                    onBulkAddGuru={handleBulkAddGuru}
                    onPullStatusChange={setIsDapodikSyncing}
                    onSyncSuccess={handleDapodikSyncComplete}
                    onServerDbSynced={applyServerSnapshot}
                    authToken={authSession.token}
                    onUnauthorized={() => setAuthSession(null)}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {!isMurid && activeMenu === "backup_restore" && isAdmin && (
                  <BackupRestore
                    db={db}
                    authToken={authSession.token}
                    onRestoreSuccess={applyServerSnapshot}
                    onUnauthorized={() => setAuthSession(null)}
                    addLog={addLog}
                    isViewingArchive={isViewingArchive}
                  />
                )}

                {activeMenu === "pengaturan" && (
                  <Pengaturan
                    db={effectiveDb}
                    authSession={authSession}
                    isAdmin={isAdmin}
                    isMurid={isMurid}
                    isViewingArchive={isViewingArchive}
                    isOffline={isOffline}
                    saveStatus={saveStatus}
                    syncStatus={syncStatus}
                    activeOnlineClients={activeOnlineClients}
                    isDarkMode={isDarkMode}
                    selectedTheme={selectedTheme}
                    selectedClass={selectedClass}
                    selectedParalel={selectedParalel}
                    isLoggingOut={isLoggingOut}
                    isNewAcademicYearCancellationAvailable={isNewAcademicYearCancellationAvailable}
                    onUpdateSekolah={updateSekolah}
                    onApplyJenjangDefaultMapel={handleApplyJenjangDefaultMapel}
                    onUpdateBobotRapor={handleUpdateBobotRapor}
                    onUpdateGradSettings={handleUpdateGradSettings}
                    onUpdateRaporSettings={handleUpdateRaporSettings}
                    onToggleDarkMode={toggleDarkMode}
                    onSelectTheme={(themeId) => {
                      setSelectedTheme(themeId);
                      try {
                        localStorage.setItem("raport_theme", themeId);
                      } catch {
                        // Ignore storage errors
                      }
                      addLog(`Mengubah warna tema aplikasi ke preset: ${themeId.toUpperCase()}`);
                    }}
                    onSelectClass={setSelectedClass}
                    onSelectParalel={setSelectedParalel}
                    onToggleOffline={toggleOfflineMode}
                    onFlushSaveNow={flushAllPendingSaves}
                    onPullFromCloud={async () => {
                      await fetchDb();
                    }}
                    onOpenPasswordModal={() => {
                      setPasswordFormError("");
                      setOldPasswordInput("");
                      setNewPasswordInput("");
                      setConfirmPasswordInput("");
                      setIsPasswordModalOpen(true);
                    }}
                    onOpenAcademicManager={openAcademicManager}
                    onOpenRevertPromoModal={openRevertPromoModal}
                    onNavigateMenu={handleSelectMenu}
                    onLogout={handleLogout}
                  />
                )}
              </Suspense>
            );
          })()}

        </div>

        {/* Footer info matching Design HTML */}
        <footer className="bg-white h-10 border-t border-slate-200 px-6 flex items-center justify-between text-[9px] text-slate-500 uppercase tracking-widest font-semibold flex-shrink-0 no-print bg-slate-50/20">
          <div className="flex gap-4">
            <span>{db.sekolah.namaSekolah || "SEKOLAH DASAR"}</span>
            <span>NPSN: {db.sekolah.npsn || "-"}</span>
            <span>Raport Merdeka</span>
          </div>
          <div className="font-bold text-slate-700 font-display">
            KURIKULUM MERDEKA SD
            {(db.sekolah.pemerintahDaerah || db.sekolah.kabupatenKota)
              ? ` — ${(db.sekolah.pemerintahDaerah || `KABUPATEN ${db.sekolah.kabupatenKota}`).toUpperCase()}`
              : ""}
          </div>
        </footer>

      </main>

      {/* Global WhatsApp Modal Integration (Lazy loaded only when opened) */}
      {isWAModalOpen && (
        <Suspense fallback={null}>
          <WhatsAppModal
            isOpen={isWAModalOpen}
            onClose={() => setIsWAModalOpen(false)}
            siswaList={activeSiswaList}
            sekolah={effectiveDb.sekolah}
            guruList={effectiveDb.guru}
            senderName={authSession.user.nama}
            mapelList={effectiveDb.mapel}
            tpList={effectiveDb.tp}
            nilaiMap={effectiveDb.nilai}
            absenMap={effectiveDb.absen}
            preselectedSiswaId={waSelectedSiswaId}
            onUpdateSiswaNoHp={handleUpdateSiswaNoHp}
            bobotRapor={effectiveDb.bobotRapor}
          />
        </Suspense>
      )}

      {/* Academic Transition & Promotion Modal */}
      {isAcademicModalOpen && isAdmin && (
        <div className="fixed inset-0 z-[88] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs no-print">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Manajemen Tahun Ajaran, Semester &amp; Kenaikan Kelas
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Periode aktif: <strong>{formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}</strong> · {Object.keys(db.academicArchives || {}).length} arsip tersimpan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAcademicModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Action Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: "next_semester", label: "Pindah Semester" },
                { id: "promote_year", label: "Kenaikan Kelas & TA Baru" },
                { id: "archive_current", label: "Simpan Arsip Saja" },
                { id: "switch_term", label: "Aktifkan Arsip Lama" }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAcademicActionMode(tab.id as any)}
                  className={`px-3 py-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    academicActionMode === tab.id
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {academicActionMode === "next_semester" && (
              <div className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Sistem akan mengarsipkan seluruh data, nilai, absensi, ekskul, dan pengaturan periode <strong>{formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}</strong> sebagai riwayat permanen, lalu membuka semester baru pada Tahun Pelajaran <strong>{db.sekolah.tahunPelajaran}</strong> dengan nilai rapor kosong untuk semester baru.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Semester Tujuan</label>
                    <select
                      value={targetNextSemester}
                      onChange={(e) => setTargetNextSemester(e.target.value as "1 (Ganjil)" | "2 (Genap)")}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      <option value="1 (Ganjil)">1 (Ganjil)</option>
                      <option value="2 (Genap)">2 (Genap)</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={keepTpOnTransition}
                        onChange={(e) => setKeepTpOnTransition(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                      />
                      Salin daftar TP dari semester sebelumnya
                    </label>
                  </div>
                </div>
              </div>
            )}

            {academicActionMode === "promote_year" && (
              <div className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Mengarsipkan periode <strong>{formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}</strong>, membuka Tahun Ajaran baru Semester 1 (Ganjil), serta memproses kenaikan kelas otomatis (Kelas I–V naik tingkat, Kelas VI menjadi Alumni/LULUS, serta menghormati penanda tinggal kelas di Cetak Raport).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Tahun Pelajaran Baru</label>
                    <input
                      type="text"
                      value={targetNextYear}
                      onChange={(e) => setTargetNextYear(e.target.value)}
                      placeholder="Contoh: 2026/2027"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-1.5 pb-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={promoteStudentsFlag}
                        onChange={(e) => setPromoteStudentsFlag(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                      />
                      Naikkan kelas murid otomatis (I→II→…→VI→Lulus)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={keepTpOnTransition}
                        onChange={(e) => setKeepTpOnTransition(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                      />
                      Bawa struktur Tujuan Pembelajaran (TP)
                    </label>
                  </div>
                </div>

                {/* Live Grade Promotion Preview */}
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-2">
                    Pratinjau Kenaikan Kelas Murid Aktif
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                    {jenjangKelasList.map((cls) => {
                      const nextLabel = getNextKelasInJenjang(cls, currentJenjang);
                      const count = db.siswa.filter((s) => normalizeKelasCode(s.kelas) === cls).length;
                      const tinggalCount = db.siswa.filter(
                        (s) =>
                          normalizeKelasCode(s.kelas) === cls &&
                          String(db.raporSettings?.keputusanBySiswa?.[s.id] || "").toLowerCase().includes("tinggal")
                      ).length;
                      return (
                        <div key={cls} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                          <div className="text-[10px] font-bold text-slate-500 flex items-center justify-center gap-1">
                            <span>{cls}</span>
                            <ArrowRight className="w-2.5 h-2.5" />
                            <span className="text-indigo-700">{nextLabel}</span>
                          </div>
                          <div className="text-sm font-black text-slate-800 font-mono tabular-nums mt-0.5">
                            {count}
                          </div>
                          {tinggalCount > 0 && (
                            <div className="text-[9px] text-amber-700 font-semibold tabular-nums">
                              {tinggalCount} tinggal
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {academicActionMode === "archive_current" && (
              <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600">
                <p className="leading-relaxed">
                  Menyimpan potret data <strong>{formatAcademicTermLabel(db.sekolah.tahunPelajaran, db.sekolah.semester)}</strong> ke dalam arsip riwayat sekolah tanpa mengubah semester aktif atau data siswa berjalan. Berguna sebelum sinkronisasi ulang Dapodik atau untuk pengisian otomatis rekap Kelas V–VI di menu Kelulusan.
                </p>
              </div>
            )}

            {academicActionMode === "switch_term" && (
              <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Mengaktifkan kembali salah satu arsip lama sebagai periode aktif (untuk koreksi nilai/rapor). Periode yang sedang aktif saat ini akan otomatis diarsipkan terlebih dahulu agar tidak ada data yang hilang.
                </p>
                {Object.keys(db.academicArchives || {}).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center text-slate-500">
                    Belum ada arsip periode sebelumnya yang tersimpan.
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Pilih Arsip Periode</label>
                    <select
                      value={switchTargetKey}
                      onChange={(e) => setSwitchTargetKey(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      {(Object.values(db.academicArchives || {}) as AcademicTermArchive[]).map((arch) => (
                        <option key={arch.termKey} value={arch.termKey}>
                          {formatAcademicTermLabel(arch.tahunPelajaran, arch.semester)} ({arch.siswa?.length || 0} siswa)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {isNewAcademicYearCancellationAvailable ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsAcademicModalOpen(false);
                    openRevertPromoModal();
                  }}
                  className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Pembatalan Lulus / Naik Kelas
                </button>
              ) : (
                <span className="text-[10px] text-slate-400">
                  Pembatalan lulus/naik kelas tersedia di menu Aksi Admin pada Tahun Ajaran baru.
                </span>
              )}
              <div className="flex justify-end gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setIsAcademicModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isTransitioningTerm || (academicActionMode === "switch_term" && !switchTargetKey)}
                  onClick={handleExecuteAcademicTransition}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {isTransitioningTerm
                    ? "Memproses..."
                    : academicActionMode === "next_semester"
                    ? "Arsipkan & Pindah Semester"
                    : academicActionMode === "promote_year"
                    ? "Arsipkan & Proses Kenaikan Kelas"
                    : academicActionMode === "archive_current"
                    ? "Simpan Arsip Sekarang"
                    : "Aktifkan Periode Arsip"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pembatalan Lulus / Naik Kelas Modal (Admin only, Tahun Ajaran Baru only) */}
      {isRevertPromoModalOpen && isAdmin && (
        <div className="fixed inset-0 z-[89] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs no-print">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Pembatalan Lulus / Naik Kelas (Tahun Ajaran Baru)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {activePromo
                      ? `Transisi TA ${activePromo.sourceTapel} → Tahun Ajaran Baru ${activePromo.targetTapel}`
                      : "Belum ada riwayat transisi Tahun Ajaran baru"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRevertPromoModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isNewAcademicYearCancellationAvailable ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Fitur Hanya Berfungsi Pada Tahun Ajaran Baru</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Pastikan Anda sedang berada di Tahun Ajaran baru hasil proses kelulusan/kenaikan kelas otomatis (bukan mode baca arsip lama).
                  </p>
                </div>
              </div>
            ) : (
              (() => {
                const gradCount = activePromoRecords.filter((r) => r.type === "graduated").length;
                const promoCount = activePromoRecords.filter((r) => r.type === "promoted").length;
                const revCount = activePromoRecords.filter((r) => Boolean(r.reverted)).length;
                const q = revertPromoSearch.trim().toLowerCase();
                const filteredRecords = activePromoRecords
                  .filter((r) => {
                    if (revertPromoFilter === "graduated") return r.type === "graduated";
                    if (revertPromoFilter === "promoted") return r.type === "promoted";
                    if (revertPromoFilter === "reverted") return Boolean(r.reverted);
                    return true;
                  })
                  .filter((r) => {
                    if (!q) return true;
                    return (
                      (r.nama || "").toLowerCase().includes(q) ||
                      (r.nisn || "").toLowerCase().includes(q) ||
                      (r.nis || "").toLowerCase().includes(q) ||
                      (r.prevKelas || "").toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) => a.prevKelas.localeCompare(b.prevKelas) || a.nama.localeCompare(b.nama, "id"));

                const revertableVisible = filteredRecords.filter((r) => !r.reverted).map((r) => r.siswaId);
                const selectedRevertable = revertSelectedIds.filter((id) =>
                  activePromoRecords.some((r) => r.siswaId === id && !r.reverted)
                );

                return (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: "all", label: `Semua (${activePromoRecords.length})` },
                          { id: "graduated", label: `Lulus Kls VI (${gradCount})` },
                          { id: "promoted", label: `Naik Kls I–V (${promoCount})` },
                          { id: "reverted", label: `Dibatalkan (${revCount})` }
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setRevertPromoFilter(tab.id as any)}
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                              revertPromoFilter === tab.id
                                ? "bg-indigo-600 border-indigo-600 text-white"
                                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div className="relative sm:w-60">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          type="text"
                          value={revertPromoSearch}
                          onChange={(e) => setRevertPromoSearch(e.target.value)}
                          placeholder="Cari nama, NISN, atau kelas..."
                          className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    {selectedRevertable.length > 0 && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 flex items-center justify-between gap-2 shrink-0">
                        <span className="text-[11px] font-bold text-amber-900">
                          {selectedRevertable.length} peserta didik dipilih untuk dibatalkan lulus/naik kelasnya
                        </span>
                        <button
                          type="button"
                          disabled={isRevertingPromo}
                          onClick={() => handleRevertPromotionAction(selectedRevertable, "revert")}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                        >
                          {isRevertingPromo ? "Memproses..." : `Batalkan Terpilih (${selectedRevertable.length})`}
                        </button>
                      </div>
                    )}

                    <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl">
                      {filteredRecords.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
                          Tidak ada data peserta didik yang cocok dengan filter pencarian.
                        </div>
                      ) : (
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                            <tr className="text-[10px] uppercase text-slate-500 font-bold">
                              <th className="py-2 px-3 w-8">
                                <input
                                  type="checkbox"
                                  aria-label="Pilih semua peserta didik yang dapat dibatalkan"
                                  checked={
                                    revertableVisible.length > 0 &&
                                    revertableVisible.every((id) => revertSelectedIds.includes(id))
                                  }
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setRevertSelectedIds(revertableVisible);
                                    } else {
                                      setRevertSelectedIds([]);
                                    }
                                  }}
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600"
                                />
                              </th>
                              <th className="py-2 px-3">Peserta Didik</th>
                              <th className="py-2 px-3">Transisi</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3 text-right">Aksi Admin</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredRecords.map((rec) => (
                              <tr key={rec.siswaId} className={rec.reverted ? "bg-amber-50/40" : "hover:bg-slate-50/80"}>
                                <td className="py-2 px-3">
                                  <input
                                    type="checkbox"
                                    disabled={Boolean(rec.reverted)}
                                    checked={revertSelectedIds.includes(rec.siswaId)}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setRevertSelectedIds((prev) => [...prev, rec.siswaId]);
                                      } else {
                                        setRevertSelectedIds((prev) => prev.filter((id) => id !== rec.siswaId));
                                      }
                                    }}
                                    className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 disabled:opacity-30"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-bold text-slate-800">{rec.nama}</div>
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    NISN: {rec.nisn || "-"} {rec.paralel ? `· Ruang ${rec.paralel}` : ""}
                                  </div>
                                </td>
                                <td className="py-2 px-3 font-mono font-bold text-[11px]">
                                  <span className="text-slate-600">Kls {rec.prevKelas}</span>
                                  <span className="mx-1 text-slate-400">→</span>
                                  <span className={rec.nextKelas === "LULUS" ? "text-emerald-700" : "text-indigo-700"}>
                                    {rec.nextKelas === "LULUS" ? "LULUS" : `Kls ${rec.nextKelas}`}
                                  </span>
                                </td>
                                <td className="py-2 px-3">
                                  {rec.reverted ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                      Dibatalkan (Tetap Kls {rec.prevKelas})
                                    </span>
                                  ) : rec.type === "graduated" ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                      Lulus Otomatis
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                                      Naik Kelas Otomatis
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {rec.reverted ? (
                                    <button
                                      type="button"
                                      disabled={isRevertingPromo}
                                      onClick={() => handleRevertPromotionAction([rec.siswaId], "reapply")}
                                      className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      Terapkan Lagi
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isRevertingPromo}
                                      onClick={() => handleRevertPromotionAction([rec.siswaId], "revert")}
                                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {rec.type === "graduated" ? "Batalkan Lulus" : "Batalkan Naik"}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </>
                );
              })()
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 shrink-0">
              <p className="text-[10px] text-slate-500">
                Murid yang dibatalkan statusnya akan kembali aktif di kelas sebelumnya ({activePromo?.sourceTapel}) pada tahun ajaran berjalan.
              </p>
              <button
                type="button"
                onClick={() => setIsRevertPromoModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {isPasswordModalOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs no-print">
          <form onSubmit={handleSubmitPasswordChange} className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Ubah Kata Sandi Akun</h3>
                  <p className="text-[11px] text-slate-500">{authSession.user.nama} ({authSession.user.role.toUpperCase()})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {passwordFormError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-semibold">
                {passwordFormError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {authSession.user.requiresPasswordChange
                    ? isMurid
                      ? "Kata Sandi Lama (Sandi Bawaan)"
                      : "Kata Sandi Lama (Sandi Sementara)"
                    : "Kata Sandi Lama"}
                </label>
                <input
                  type="password"
                  value={oldPasswordInput}
                  onChange={(e) => setOldPasswordInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Kata Sandi Baru (Minimal 6 karakter)</label>
                <input
                  type="password"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  minLength={6}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Konfirmasi Kata Sandi Baru</label>
                <input
                  type="password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  minLength={6}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isChangingPassword ? "Menyimpan..." : "Simpan Kata Sandi"}
              </button>
            </div>
          </form>
        </div>
      )}


      {/* Real-time Conflict Visualization & Safe Force-Push Prompt */}
      {syncConflictData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/85 backdrop-blur-sm font-sans animate-fade-in no-print">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full p-6 space-y-5 overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-amber-50 p-2.5 rounded-xl text-amber-600">
                  <RefreshCw className="w-6 h-6 shrink-0" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Visualisasi Konflik Sinkronisasi</h3>
                  <p className="text-[11px] text-slate-500">
                    Server mendeteksi data yang lebih baru di awan. Periksa perbedaan di bawah ini sebelum melanjutkan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSyncConflictData(null)}
                className="bg-slate-100 hover:bg-slate-200 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Side-by-Side Comparison Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto pr-1">
              
              {/* Local State Card */}
              <div className="bg-indigo-50/35 border-2 border-indigo-500/80 rounded-xl p-4 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2 pb-2 border-b border-indigo-100/50">
                    <span className="text-[11px] font-bold text-indigo-700 bg-indigo-100/65 px-2.5 py-1 rounded-full uppercase tracking-wider">
                      Lokal (Komputer Ini)
                    </span>
                    <span className="text-[9px] text-slate-400 font-mono">
                      {new Date(syncConflictData.local.updatedAt).toLocaleTimeString("id") || "-"}
                    </span>
                  </div>
                  
                  <div className="space-y-2.5 text-xs text-slate-700">
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Nama Sekolah:</span>
                      <span className="font-extrabold text-slate-800 text-[11px] truncate max-w-[120px]">
                        {syncConflictData.local.sekolah?.namaSekolah || "SD BELUM DISET"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Siswa Terdaftar:</span>
                      <span className={`font-mono font-extrabold text-[11px] ${syncConflictData.local.siswa?.length !== syncConflictData.server.siswa?.length ? "text-indigo-600 bg-indigo-100 px-1.5 py-0.5 rounded" : "text-slate-800"}`}>
                        {syncConflictData.local.siswa?.length || 0} anak
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Data PTK / Guru:</span>
                      <span className={`font-mono font-extrabold text-[11px] ${syncConflictData.local.guru?.length !== syncConflictData.server.guru?.length ? "text-indigo-600 bg-indigo-100 px-1.5 py-0.5 rounded" : "text-slate-800"}`}>
                        {syncConflictData.local.guru?.length || 0} orang
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Mata Pelajaran:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {syncConflictData.local.mapel?.length || 0} mapel
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Tujuan Pembelajaran:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {syncConflictData.local.tp?.length || 0} rincian
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white/60 p-2 rounded border border-indigo-100/50">
                      <span className="font-semibold text-slate-500 text-[11px]">Nilai Diinput:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {Object.values(syncConflictData.local.nilai || {}).flat().length} entri
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-[10px] text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-100/50 flex gap-1.5 items-start">
                  <Database className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                  <p>Ini adalah data terbaru hasil edit manual browser Anda saat ini.</p>
                </div>
              </div>

              {/* Server State Card */}
              <div className="bg-slate-100/40 border-2 border-slate-300 rounded-xl p-4 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-200">
                    <span className="text-[11px] font-bold text-slate-700 bg-slate-200 px-2.5 py-1 rounded-full uppercase tracking-wider flex items-center gap-1">
                      <Server className="w-3 h-3 text-slate-600" /> Server Cloud
                    </span>
                    <span className="text-[9px] text-slate-400 font-mono">
                      {new Date(syncConflictData.server.updatedAt).toLocaleTimeString("id") || "-"}
                    </span>
                  </div>
                  
                  <div className="space-y-2.5 text-xs text-slate-700">
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Nama Sekolah:</span>
                      <span className="font-extrabold text-slate-800 text-[11px] truncate max-w-[120px]">
                        {syncConflictData.server.sekolah?.namaSekolah || "SD BELUM DISET"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Siswa Terdaftar:</span>
                      <span className="font-mono font-extrabold text-slate-800 text-[11px]">
                        {syncConflictData.server.siswa?.length || 0} anak
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Data PTK / Guru:</span>
                      <span className="font-mono font-extrabold text-slate-800 text-[11px]">
                        {syncConflictData.server.guru?.length || 0} orang
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Mata Pelajaran:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {syncConflictData.server.mapel?.length || 0} mapel
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Tujuan Pembelajaran:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {syncConflictData.server.tp?.length || 0} rincian
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white p-2 rounded border border-slate-200">
                      <span className="font-semibold text-slate-500 text-[11px]">Nilai Diinput:</span>
                      <span className="font-mono font-bold text-slate-800 text-[11px]">
                        {Object.values(syncConflictData.server.nilai || {}).flat().length} entri
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-[10px] text-slate-600 bg-slate-100 p-2 rounded-lg border border-slate-200 flex gap-1.5 items-start">
                  <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <p>Ini adalah cadangan awan yang diselaraskan oleh perangkat lain sebelumnya.</p>
                </div>
              </div>

            </div>

            {/* Differential Smart Analytics list of specific student names differences */}
            {(() => {
              const diffs = getSiswaDiff(syncConflictData.local.siswa, syncConflictData.server.siswa);
              if (diffs.addedToLocal.length === 0 && diffs.removedInLocal.length === 0) return null;
              
              return (
                <div className="bg-amber-50/45 border border-amber-200 rounded-xl p-3.5 space-y-2 text-xs overflow-y-auto max-h-[140px]">
                  <div className="font-extrabold text-amber-800 flex items-center gap-1.5 text-[11px]">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>Rincian Perbedaan Peserta Didik (Deteksi Otomatis):</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[10.5px]">
                    {diffs.addedToLocal.length > 0 && (
                      <div className="space-y-1">
                        <p className="font-bold text-indigo-700 uppercase tracking-wider text-[9px]">
                          + Baru di Lokal Anda (Akan Diunggah):
                        </p>
                        <ul className="list-disc list-inside text-indigo-900 bg-white/65 p-1.5 rounded border border-indigo-100 max-h-[70px] overflow-y-auto">
                          {diffs.addedToLocal.map((n, idx) => (
                            <li key={idx} className="truncate font-medium">{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {diffs.removedInLocal.length > 0 && (
                      <div className="space-y-1">
                        <p className="font-bold text-rose-600 uppercase tracking-wider text-[9px]">
                          - Hanya ada di Server (Akan Terhapus jika Force Push!):
                        </p>
                        <ul className="list-disc list-inside text-rose-900 bg-white/65 p-1.5 rounded border border-rose-100 max-h-[70px] overflow-y-auto">
                          {diffs.removedInLocal.map((n, idx) => (
                            <li key={idx} className="truncate font-medium">{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Warning Message Box */}
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex gap-3 text-xs">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold text-red-800 text-[11px] uppercase tracking-wide">
                  Peringatan Keamanan Data!
                </p>
                <p className="text-[10px] text-red-700 font-medium leading-relaxed mt-0.5">
                  Jika Anda memilih <strong className="text-red-900">Force Push (Paksa Unggah)</strong>, Anda akan secara permanen menimpa semua data siswa dan nilai di awan server pusat dengan data lokal Anda saat ini. Tindakan ini tidak dapat dibatalkan!
                </p>
              </div>
            </div>

            {/* Footer buttons call to actions */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => setSyncConflictData(null)}
                className="flex-1 order-3 sm:order-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold py-2.5 px-4 rounded-xl border border-slate-200 transition-all cursor-pointer text-center"
              >
                Batal Sinkronisasi
              </button>
              
              <button
                type="button"
                onClick={() => {
                  lastServerRevisionRef.current = syncConflictData.server.revision || 1;
                  hasLocalUnsyncedEditsRef.current = false;
                  hasPendingStructuralEditRef.current = false;
                  pendingDeltaRef.current = {};
                  clearDeltaRetryTimer();
                  clearStructuralRetryTimer();
                  dbRef.current = syncConflictData.server;
                  setDb(syncConflictData.server);
                  saveScopedCache(authSessionRef.current, syncConflictData.server);
                  setSyncStatus("Tersinkronisasi");
                  setSaveStatus("saved");
                  addLog("Konflik teratasi: Menggunakan versi server cloud (Restore From Cloud).");
                  setSyncConflictData(null);
                  showAlert("Berhasil memulihkan database dari Cloud Server Pusat (Restore From Cloud).", "success");
                }}
                className="flex-1 order-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold py-2.5 px-4 rounded-xl shadow-xs transition-all cursor-pointer text-center flex items-center justify-center gap-1.5 uppercase font-sans tracking-wide"
                title="Selesaikan konflik secara masal dengan memulihkan seluruh struktur dari Cloud Database"
              >
                <Check className="w-4 h-4 text-emerald-100" />
                Restore From Cloud
              </button>

              <button
                type="button"
                onClick={async () => {
                  const localState = syncConflictData.local;
                  setSyncConflictData(null);
                  await syncWithServer(true, localState);
                  showAlert("Sukses menetapkan database lokal sebagai master server utama.", "success");
                }}
                className="flex-1 order-1 sm:order-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold py-2.5 px-4 rounded-xl shadow-xs transition-all cursor-pointer text-center flex items-center justify-center gap-1.5 uppercase font-sans tracking-wide"
                title="Selesaikan konflik secara masal dengan menjaga data lokal Anda sebagai Master database terpercaya"
              >
                <AlertCircle className="w-4 h-4 text-indigo-100" />
                Keep Local Copy As Master
              </button>
            </div>

          </div>
        </div>
      )}

      {authSession && (
        <Suspense fallback={null}>
          <RaporChatbot
            authToken={authSession.token}
            userRole={authSession.user.role}
            userName={authSession.user.nama}
            activeClass={isMurid ? (muridClass || selectedClass) : selectedClass}
            activeParalel={selectedParalel}
            contextSummary={(() => {
              if (isMurid) return undefined;
              const classReadiness = analyzeClassReadiness({
                siswaList: effectiveDb.siswa,
                mapelList: effectiveDb.mapel,
                tpList: effectiveDb.tp,
                nilai: effectiveDb.nilai,
                absen: effectiveDb.absen,
                siswaEkstra: effectiveDb.siswaEkstra,
                kokurikuler: effectiveDb.kokurikuler,
                bobotRapor: effectiveDb.bobotRapor,
                raporSettings: effectiveDb.raporSettings,
                kelas: selectedClass,
                paralel: selectedParalel,
                jenjang: currentJenjang
              });
              const dapodikStat = analyzeDapodikSyncProgress({
                sekolah: effectiveDb.sekolah,
                siswaList: effectiveDb.siswa,
                mapelList: effectiveDb.mapel,
                tpList: effectiveDb.tp,
                nilai: effectiveDb.nilai,
                bobotRapor: effectiveDb.bobotRapor,
                dapodikSyncState: effectiveDb.dapodikSyncState
              });
              return [
                `Kesiapan Kelas ${selectedClass} (${selectedParalel}): ${classReadiness.readinessPercent}% (${classReadiness.readyStudentCount}/${classReadiness.studentCount} siswa siap).`,
                `Nilai belum lengkap: ${classReadiness.missingScoreStudents.length} siswa; Absen kosong: ${classReadiness.missingAbsenCount}; Kokurikuler kosong: ${classReadiness.missingKokurikulerCount}; Nilai < KKTP: ${classReadiness.belowKktpCount}; Mapel tanpa TP: ${classReadiness.mapelsWithoutTp.length}.`,
                `Progres Dapodik Semester ID ${dapodikStat.semesterId}: Matev ${dapodikStat.totalMatevSent}/${dapodikStat.totalMatevTarget} (${dapodikStat.matevPercent}%), Nilai Rapor terkirim ${dapodikStat.totalNilaiSent}/${dapodikStat.totalNilaiPotential} (${dapodikStat.nilaiPercent}%), siap kirim ${dapodikStat.totalNilaiReady}.`
              ].join("\n");
            })()}
          />
        </Suspense>
      )}

      <GlobalFeedbackLayer />
    </div>
  );
}
