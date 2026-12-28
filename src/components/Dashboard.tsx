import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  AcademicTermArchive,
  DatabaseState,
  JENJANG_META,
  NilaiAuditEntry,
  Sekolah,
  buildAcademicTermKey,
  filterTPsBySemester,
  formatKelasLabel,
  getClassLockStatus,
  getKelasListForJenjang,
  getMapelForKelas,
  normalizeJenjang,
  normalizeKelasCode,
  normalizeSemesterNumber,
  sortSiswaByName
} from "../types";
import { showConfirm } from "../utils/uiFeedback";
import { calculateSubjectFinalScore, isMapelActiveForStudent } from "../utils/gradeCalculator";
import {
  analyzeClassReadiness,
  analyzeDapodikSyncProgress,
  analyzeTeacherAndMapelProgress
} from "../utils/raporReadiness";
import {
  School,
  Users,
  BookOpen,
  ToggleLeft,
  ToggleRight,
  Wifi,
  WifiOff,
  RefreshCw,
  Layers,
  Sparkles,
  LogIn,
  TrendingUp,
  Award,
  AlertCircle,
  Filter,
  CheckCircle,
  HelpCircle,
  User,
  ArrowUpRight,
  Activity,
  Play,
  Palette,
  GraduationCap,
  UserCheck,
  History,
  Link2,
  ClipboardCheck,
  ArrowRight,
  Scale,
  Send,
  Search,
  Clock,
  BarChart3,
  Lock,
  Unlock,
  ShieldCheck
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  Cell,
  ReferenceLine
} from "recharts";

interface DashboardProps {
  db: DatabaseState;
  updateSekolah: (sekolah: Sekolah) => void;
  syncWithServer: (forceServer?: boolean) => Promise<void>;
  isOffline: boolean;
  toggleOffline: () => void;
  syncStatus: string;
  simulatedLogs: string[];
  triggerSimulation: () => void;
  activeKelas?: string;
  activeParalel?: string;
  authToken?: string;
  isAdmin?: boolean;
  onNavigateToDapodik?: () => void;
  onOpenAcademicManager?: () => void;
  isViewingArchive?: boolean;
  onNavigateMenu?: (menuId: string) => void;
  onSelectClass?: (kelas: string) => void;
  allowedKelasList?: string[];
  canManageClassLocks?: boolean;
  onToggleClassLock?: (kelas: string, paralel: string, locked: boolean) => Promise<void> | void;
}

export default function Dashboard({
  db,
  updateSekolah,
  syncWithServer,
  isOffline,
  toggleOffline,
  syncStatus,
  simulatedLogs,
  triggerSimulation,
  activeKelas = "Semua",
  activeParalel = "Semua",
  authToken,
  isAdmin = true,
  onNavigateToDapodik,
  onOpenAcademicManager,
  isViewingArchive = false,
  onNavigateMenu,
  onSelectClass,
  allowedKelasList,
  canManageClassLocks = false,
  onToggleClassLock
}: DashboardProps) {
  const [isEditingSchool, setIsEditingSchool] = useState(false);
  const [sekolahForm, setSekolahForm] = useState<Sekolah>({ ...db.sekolah });
  const schoolEditSnapshotRef = useRef<Sekolah>({ ...db.sekolah });

  // Audit Log state
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [auditLogs, setAuditLogs] = useState<NilaiAuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [auditKelasFilter, setAuditKelasFilter] = useState<string>("SEMUA");
  const [auditSearch, setAuditSearch] = useState("");
  const [lockingKelas, setLockingKelas] = useState<string | null>(null);

  const activeTermKeyForLocks = buildAcademicTermKey(db.sekolah.tahunPelajaran, db.sekolah.semester);

  const fetchAuditLogs = async () => {
    if (!authToken || isOffline) return;
    setAuditLoading(true);
    setAuditError("");
    try {
      const qs = new URLSearchParams();
      if (auditKelasFilter && auditKelasFilter !== "SEMUA") qs.set("kelas", auditKelasFilter);
      if (auditSearch.trim()) qs.set("search", auditSearch.trim());
      qs.set("limit", "150");
      const res = await fetch(`/api/audit-logs?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status === "error") {
        setAuditError(data.message || "Gagal memuat riwayat audit perubahan nilai.");
        return;
      }
      setAuditLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      setAuditError("Tidak dapat terhubung ke server untuk memuat riwayat audit.");
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (showAuditPanel) {
      void fetchAuditLogs();
    }
  }, [showAuditPanel, auditKelasFilter]);

  useEffect(() => {
    if (!isEditingSchool) {
      setSekolahForm({ ...db.sekolah });
    }
  }, [db.sekolah, isEditingSchool]);

  const currentJenjang = normalizeJenjang(db.sekolah.jenjang);
  const currentJenjangMeta = JENJANG_META[currentJenjang];
  const jenjangKelasList = getKelasListForJenjang(currentJenjang);

  const readinessSummaries = useMemo(() => {
    const allClasses = allowedKelasList && allowedKelasList.length > 0
      ? allowedKelasList
      : jenjangKelasList;
    return allClasses
      .map((k) =>
        analyzeClassReadiness({
          siswaList: db.siswa,
          mapelList: db.mapel,
          tpList: db.tp,
          nilai: db.nilai,
          absen: db.absen,
          siswaEkstra: db.siswaEkstra,
          kokurikuler: db.kokurikuler,
          bobotRapor: db.bobotRapor,
          raporSettings: db.raporSettings,
          kelas: k,
          jenjang: currentJenjang
        })
      )
      .filter((r) => r.studentCount > 0 || r.kelas === activeKelas);
  }, [db, allowedKelasList, activeKelas, currentJenjang, jenjangKelasList]);

  const schoolReadinessAvg = useMemo(() => {
    const populated = readinessSummaries.filter((r) => r.studentCount > 0);
    if (populated.length === 0) return 0;
    return Math.round(
      populated.reduce((acc, r) => acc + r.readinessPercent, 0) / populated.length
    );
  }, [readinessSummaries]);

  // Principal monitoring: per-Guru & per-Mapel grading progress
  const [monitorTab, setMonitorTab] = useState<"guru" | "mapel">("guru");
  const [monitorKelasFilter, setMonitorKelasFilter] = useState<string>("Semua");
  const [monitorSearch, setMonitorSearch] = useState<string>("");

  const teacherAndMapelProgress = useMemo(
    () =>
      analyzeTeacherAndMapelProgress({
        guruList: db.guru,
        siswaList: db.siswa,
        mapelList: db.mapel,
        tpList: db.tp,
        nilai: db.nilai,
        bobotRapor: db.bobotRapor,
        kelasFilter: !isAdmin && allowedKelasList && allowedKelasList.length === 1
          ? allowedKelasList[0]
          : monitorKelasFilter,
        jenjang: currentJenjang
      }),
    [db.guru, db.siswa, db.mapel, db.tp, db.nilai, db.bobotRapor, monitorKelasFilter, isAdmin, allowedKelasList, currentJenjang]
  );

  const filteredTeacherRows = useMemo(() => {
    const q = monitorSearch.trim().toLowerCase();
    return teacherAndMapelProgress.teacherProgress.filter((row) => {
      if (!isAdmin && allowedKelasList && allowedKelasList.length > 0) {
        const overlaps = row.coveredKelas.some((k) => allowedKelasList.includes(k));
        if (!overlaps) return false;
      }
      if (!q) return true;
      return (
        row.guru.nama.toLowerCase().includes(q) ||
        String(row.guru.nip || "").toLowerCase().includes(q) ||
        String(row.guru.jabatan || "").toLowerCase().includes(q) ||
        row.coveredMapels.some((m) => m.nama.toLowerCase().includes(q) || m.kode.toLowerCase().includes(q))
      );
    });
  }, [teacherAndMapelProgress.teacherProgress, monitorSearch, isAdmin, allowedKelasList]);

  const filteredMapelRows = useMemo(() => {
    const q = monitorSearch.trim().toLowerCase();
    return teacherAndMapelProgress.mapelProgress.filter((row) => {
      if (!q) return true;
      return (
        row.mapel.nama.toLowerCase().includes(q) ||
        row.mapel.kode.toLowerCase().includes(q) ||
        row.mapel.tipe.toLowerCase().includes(q)
      );
    });
  }, [teacherAndMapelProgress.mapelProgress, monitorSearch]);

  const dapodikProgress = useMemo(
    () =>
      analyzeDapodikSyncProgress({
        sekolah: db.sekolah,
        siswaList: db.siswa,
        mapelList: db.mapel,
        tpList: db.tp,
        nilai: db.nilai,
        bobotRapor: db.bobotRapor,
        dapodikSyncState: db.dapodikSyncState
      }),
    [db.sekolah, db.siswa, db.mapel, db.tp, db.nilai, db.bobotRapor, db.dapodikSyncState]
  );

  const handleSekolahFormChange = (patch: Partial<Sekolah>) => {
    const next = { ...sekolahForm, ...patch };
    setSekolahForm(next);
    updateSekolah(next);
  };

  // Dapodik school profile sync states
  const [dapodikSchoolHost, setDapodikSchoolHost] = useState("http://localhost:5774");
  const [dapodikSchoolToken, setDapodikSchoolToken] = useState("");
  const [isSyncingSchool, setIsSyncingSchool] = useState(false);
  const [schoolSyncMessage, setSchoolSyncMessage] = useState<string | null>(null);
  const [schoolSyncState, setSchoolSyncState] = useState<"success" | "error" | null>(null);
  const [fetchedSchoolData, setFetchedSchoolData] = useState<Sekolah | null>(null);

  const handleDapodikSchoolSync = async (forceSimulation: boolean) => {
    setIsSyncingSchool(true);
    setSchoolSyncMessage(null);
    setSchoolSyncState(null);
    setFetchedSchoolData(null);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }
      const resp = await fetch("/api/dapodik/sync", {
        method: "POST",
        headers,
        body: JSON.stringify({
          host: dapodikSchoolHost,
          token: dapodikSchoolToken || "DAPODIK_DEV_TOKEN_SECRET",
          type: "sekolah",
          forceSimulation
        })
      });

      const res = await resp.json();
      if (res.status === "success") {
        setFetchedSchoolData(res.data);
        setSchoolSyncState("success");
        setSchoolSyncMessage(`Dapodik: ${res.message}. Klik 'Terapkan Profil Sekolah' di bawah untuk memperbarui.`);
      } else {
        setSchoolSyncState("error");
        setSchoolSyncMessage(`Sinkronisasi Gagal: ${res.message}`);
      }
    } catch (e: any) {
      setSchoolSyncState("error");
      setSchoolSyncMessage(`Error: Gagal tersambung ke router sinkronisasi. ${e.message}`);
    } finally {
      setIsSyncingSchool(false);
    }
  };

  const handleCommitSchoolSync = () => {
    if (fetchedSchoolData) {
      updateSekolah(fetchedSchoolData);
      setSekolahForm({ ...fetchedSchoolData });
      setFetchedSchoolData(null);
      setSchoolSyncMessage("Profil sekolah sukses disinkronkan & diperbarui dari Dapodik Web Service!");
      setSchoolSyncState("success");
    }
  };

  const safeGetStorage = (key: string, fallback: string): string => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  };

  // Active students exclude LULUS alumni and are sorted alphabetically (A-Z)
  const activeSiswaList = useMemo(
    () => sortSiswaByName(db.siswa.filter(s => (s.kelas || "").trim().toUpperCase() !== "LULUS")),
    [db.siswa]
  );

  // Analytical Dashboard Filter States
  const uniqueKelas = useMemo(
    () => Array.from(new Set(activeSiswaList.map(s => s.kelas))).sort(),
    [activeSiswaList]
  );
  const uniqueParalel = useMemo(
    () => ["Semua", ...Array.from(new Set(activeSiswaList.map(s => s.paralel))).sort()],
    [activeSiswaList]
  );

  const selectedKelas = activeKelas;
  const selectedParalel = activeParalel;
  const [dashboardSemester, setDashboardSemester] = useState<string>(db.sekolah.semester || "1 (Ganjil)");

  // Local/Sandbox Connection Monitor States
  interface ConnectionToast {
    id: string;
    message: string;
    type: "error" | "success" | "warning";
    timestamp: string;
  }
  const [connectionToasts, setConnectionToasts] = useState<ConnectionToast[]>([]);
  const [dapodikHost, setDapodikHost] = useState(() => safeGetStorage("dapodik_host", "http://localhost:5774"));
  const [dapodikToken, setDapodikToken] = useState(() => safeGetStorage("dapodik_token", ""));
  const [connectionMode, setConnectionMode] = useState(() => safeGetStorage("dapodik_connection_mode", "sandbox"));
  const [healthStatus, setHealthStatus] = useState<"online" | "offline" | "sandbox">("sandbox");
  const [latencyValue, setLatencyValue] = useState<number | null>(45);
  const [uptimePercent, setUptimePercent] = useState<number>(100);
  const [isPinging, setIsPinging] = useState(false);
  const [recentPings, setRecentPings] = useState<number[]>([45, 42, 48, 44, 46]);
  const [isAlertActive, setIsAlertActive] = useState(false);

  const addConnectionToast = (message: string, type: "error" | "success" | "warning") => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 9);
    const newToast = {
      id,
      message,
      type,
      timestamp: new Date().toLocaleTimeString("id-ID")
    };
    setConnectionToasts(prev => [newToast, ...prev].slice(0, 5));
    setTimeout(() => {
      setConnectionToasts(prev => prev.filter(t => t.id !== id));
    }, 6000);
  };

  // Sync state observer (event-driven, no background polling)
  useEffect(() => {
    const handleStorageChange = () => {
      setDapodikHost(safeGetStorage("dapodik_host", "http://localhost:5774"));
      setDapodikToken(safeGetStorage("dapodik_token", ""));
      setConnectionMode(safeGetStorage("dapodik_connection_mode", "sandbox"));
    };

    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const performConnectionCheck = async (isManual = false) => {
    const mode = safeGetStorage("dapodik_connection_mode", "sandbox");
    const host = safeGetStorage("dapodik_host", "http://localhost:5774");
    const token = safeGetStorage("dapodik_token", "");

    setIsPinging(true);
    
    if (mode === "sandbox") {
      setTimeout(() => {
        const fakeLat = Math.floor(Math.random() * 20) + 30; // 30-50ms
        setLatencyValue(fakeLat);
        setHealthStatus("sandbox");
        setUptimePercent(100);
        setRecentPings(prev => [...prev.slice(-4), fakeLat]);
        setIsPinging(false);
        if (isManual) {
          addConnectionToast("Koneksi Sandbox Dapodik berhasil diverifikasi dengan respon cepat!", "success");
        }
      }, 500);
      return;
    }

    const cleanHost = host.replace(/\/$/, "");
    const startTime = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    try {
      await fetch(`${cleanHost}/ws/sekolah`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${token || "test"}`
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const duration = Math.round(performance.now() - startTime);
      
      setLatencyValue(duration);
      setHealthStatus("online");
      setRecentPings(prev => [...prev.slice(-4), duration]);
      setIsAlertActive(false);
      setIsPinging(false);
      if (isManual) {
        addConnectionToast("Sukses! Berhasil terhubung langsung ke PC Dapodik.", "success");
      }
    } catch {
      clearTimeout(timeoutId);
      setLatencyValue(null);
      setHealthStatus("offline");
      setRecentPings(prev => [...prev.slice(-4), -1]);
      setIsPinging(false);
      setIsAlertActive(true);
      if (isManual) {
        addConnectionToast(`Endpoint Dapodik di ${host} tidak dapat dijangkau dari browser. Gunakan menu Sinkronisasi Dapodik dengan tunnel HTTPS.`, "warning");
      }
    }
  };

  // Manual Dapodik endpoint check only (avoids automatic mixed-content polling on HTTPS deployments)

  // Local parallel summary filter states for performance summary widget inside #school-guru-split
  const [summaryKelas, setSummaryKelas] = useState<string>("");
  const [summaryParalel, setSummaryParalel] = useState<string>("Semua");

  useEffect(() => {
    if (activeKelas && activeKelas !== "Semua") {
      setSummaryKelas(activeKelas);
    } else if (uniqueKelas.length > 0 && !summaryKelas) {
      setSummaryKelas(uniqueKelas[0]);
    }
  }, [activeKelas, uniqueKelas.length]);

  useEffect(() => {
    if (activeParalel) {
      setSummaryParalel(activeParalel);
    }
  }, [activeParalel]);

  useEffect(() => {
    if (db.sekolah.semester) {
      setDashboardSemester(db.sekolah.semester);
    }
  }, [db.sekolah.semester]);

  // Filter students (active only, sorted A-Z)
  const filteredSiswa = useMemo(() => sortSiswaByName(activeSiswaList.filter(s => {
    const matchKelas = activeKelas === "Semua" || s.kelas === activeKelas;
    const matchParalel = selectedParalel === "Semua" || s.paralel === selectedParalel;
    return matchKelas && matchParalel;
  })), [activeSiswaList, activeKelas, selectedParalel]);

  // Applicable subjects for currently selected class filter
  const activeClassMapels = useMemo(
    () => (activeKelas === "Semua" ? db.mapel : getMapelForKelas(db.mapel, activeKelas, currentJenjang)),
    [db.mapel, activeKelas]
  );

  // Comparison States
  const [chartMode, setChartMode] = useState<"mapel" | "semester" | "siswa">("semester");
  const [selectedSiswaIds, setSelectedSiswaIds] = useState<string[]>([]);
  const [comparisonMapelId, setComparisonMapelId] = useState<string>("semua");
  const [selectedIndividualSiswaId, setSelectedIndividualSiswaId] = useState<string>("all");
  const [selectedIndividualSiswaIds, setSelectedIndividualSiswaIds] = useState<string[]>([]);
  const [isSiswaDropdownOpen, setIsSiswaDropdownOpen] = useState(false);

  // Synchronize dynamic selectedIndividualSiswaId based on length of multi-selected IDs
  useEffect(() => {
    if (selectedIndividualSiswaIds.length === 0) {
      setSelectedIndividualSiswaId("all");
    } else if (selectedIndividualSiswaIds.length === 1) {
      setSelectedIndividualSiswaId(selectedIndividualSiswaIds[0]);
    } else {
      setSelectedIndividualSiswaId("multi");
    }
  }, [selectedIndividualSiswaIds]);

  // Synchronize default selected students for comparison when filteredSiswa or active configurations change
  useEffect(() => {
    if (filteredSiswa.length > 0) {
      // Select first 5 students by default so the chart is automatically alive
      setSelectedSiswaIds(filteredSiswa.slice(0, 5).map(s => s.id));
    } else {
      setSelectedSiswaIds([]);
    }
    setSelectedIndividualSiswaId("all");
    setSelectedIndividualSiswaIds([]);
  }, [activeKelas, selectedParalel, db.siswa]);

  const getSiswaTrendData = () => {
    const activeMapels = comparisonMapelId === "semua" 
      ? activeClassMapels 
      : activeClassMapels.filter(m => m.id === comparisonMapelId);
    
    let maxTpsCount = 0;
    const mapelTpsMap: { [mapelId: string]: any[] } = {};
    
    activeMapels.forEach(m => {
      const tps = db.tp
        .filter(t => t.mapelId === m.id && (activeKelas === "Semua" || t.kelas === activeKelas))
        .sort((a, b) => a.kode.localeCompare(b.kode, undefined, { numeric: true, sensitivity: 'base' }));
      mapelTpsMap[m.id] = tps;
      if (tps.length > maxTpsCount) {
        maxTpsCount = tps.length;
      }
    });

    const chartPointsCount = Math.max(maxTpsCount, 2);
    const chartData = [];
    
    for (let i = 0; i < chartPointsCount; i++) {
      const dataPoint: { [key: string]: any } = {
        name: `TP ${i + 1}`
      };
      
      filteredSiswa.forEach(s => {
        let totalScore = 0;
        let count = 0;
        activeMapels.forEach(m => {
          if (!isMapelActiveForStudent(m, db.mapel, s)) return;
          const tps = mapelTpsMap[m.id] || [];
          const tp = tps[i];
          if (tp) {
            const score = db.nilai[`${s.id}_${m.id}_${tp.id}`];
            if (score !== undefined && score !== null) {
              totalScore += score;
              count++;
            }
          }
        });
        if (count > 0) {
          dataPoint[s.nama] = Math.round((totalScore / count) * 10) / 10;
        }
      });
      chartData.push(dataPoint);
    }
    
    return chartData;
  };

  // Calculate Class Average over sequential TP milestones
  const getTrendData = () => {
    const activeMapels = activeClassMapels;
    
    let maxTpsCount = 0;
    const mapelTpsMap: { [mapelId: string]: any[] } = {};
    
    activeMapels.forEach(m => {
      const tps = db.tp
        .filter(t => t.mapelId === m.id && (activeKelas === "Semua" || t.kelas === activeKelas))
        .sort((a, b) => a.kode.localeCompare(b.kode, undefined, { numeric: true, sensitivity: 'base' }));
      mapelTpsMap[m.id] = tps;
      if (tps.length > maxTpsCount) {
        maxTpsCount = tps.length;
      }
    });

    const chartPointsCount = Math.max(maxTpsCount, 2);
    const chartData = [];
    
    for (let i = 0; i < chartPointsCount; i++) {
      const dataPoint: { [key: string]: any } = {
        name: `TP ${i + 1}`
      };
      
      activeMapels.forEach(m => {
        const tps = mapelTpsMap[m.id] || [];
        const tp = tps[i];
        if (tp) {
          let totalScore = 0;
          let studentCount = 0;
          filteredSiswa.forEach(s => {
            if (!isMapelActiveForStudent(m, db.mapel, s)) return;
            const score = db.nilai[`${s.id}_${m.id}_${tp.id}`];
            if (score !== undefined && score !== null) {
              totalScore += score;
              studentCount++;
            }
          });
          
          if (studentCount > 0) {
            const average = totalScore / studentCount;
            dataPoint[m.nama] = Math.round(average * 10) / 10;
          }
        }
      });
      chartData.push(dataPoint);
    }
    
    return chartData;
  };

  // Calculate Class Average over sequential Semester Milestones (TP, Non-Tes, Tes, Nilai Rapor)
  const getSemesterTrendData = () => {
    const milestones = [
      { key: "tpAvg", label: "Formatif (TP)" },
      { key: "nonTes", label: "Sumatif Tengah (Non-Tes)" },
      { key: "tes", label: "Sumatif Akhir (Tes)" },
      { key: "finalScore", label: "Nilai Rapor Akhir" }
    ];

    const chartData = milestones.map(ms => {
      const dataPoint: { [key: string]: any } = {
        name: ms.label
      };

      activeClassMapels.forEach(m => {
        let totalVal = 0;
        let count = 0;

        filteredSiswa.forEach(s => {
          if (!isMapelActiveForStudent(m, db.mapel, s)) return;
          if (ms.key === "tpAvg") {
            const tps = db.tp.filter(t => t.mapelId === m.id && (activeKelas === "Semua" || t.kelas === activeKelas));
            let tpSum = 0;
            let tpCount = 0;
            tps.forEach(tp => {
              const score = db.nilai[`${s.id}_${m.id}_${tp.id}`];
              if (score !== undefined && score !== null) {
                tpSum += score;
                tpCount++;
              }
            });
            if (tpCount > 0) {
              totalVal += (tpSum / tpCount);
              count++;
            }
          } else if (ms.key === "nonTes") {
            const nonTes = db.nilai[`${s.id}_${m.id}_NONTES`];
            if (nonTes !== undefined && nonTes !== null) {
              totalVal += nonTes;
              count++;
            }
          } else if (ms.key === "tes") {
            const tes = db.nilai[`${s.id}_${m.id}_TES`];
            if (tes !== undefined && tes !== null) {
              totalVal += tes;
              count++;
            }
          } else if (ms.key === "finalScore") {
            const finalVal = calculateSubjectFinalScore(s.id, m.id, s.kelas, db.tp, db.nilai, db.bobotRapor);
            if (finalVal !== null && finalVal !== undefined) {
              totalVal += finalVal;
              count++;
            }
          }
        });

        if (count > 0) {
          dataPoint[m.nama] = Math.round((totalVal / count) * 10) / 10;
        }
      });

      return dataPoint;
    });

    return chartData;
  };

  // Get current global achievements of Rombel (using complete final subject scores)
  const getMapelAverages = () => {
    return activeClassMapels.map(m => {
      let totalScore = 0;
      let count = 0;
      
      filteredSiswa.forEach(s => {
        if (!isMapelActiveForStudent(m, db.mapel, s)) return;
        const score = calculateSubjectFinalScore(s.id, m.id, s.kelas, db.tp, db.nilai, db.bobotRapor);
        if (score !== null) {
          totalScore += score;
          count++;
        }
      });
      
      const average = count > 0 ? Math.round((totalScore / count) * 10) / 10 : 0;
      
      let color = "#0ea5e9";
      if (m.tipe === "Agama") color = "#6366f1";
      else if (m.tipe === "Muatan Lokal") color = "#ec4899";
      else if (m.kode === "MTK") color = "#f59e0b";
      else if (m.kode === "PP") color = "#10b981";
      
      return {
        id: m.id,
        kode: m.kode,
        nama: m.nama.length > 25 ? m.kode || m.nama.substring(0, 22) + "..." : m.nama,
        fullNama: m.nama,
        average: average,
        color: color
      };
    }).filter(item => item.average > 0);
  };

  // Compute passing statistics across class-applicable subjects and KKTP
  const getKktpStats = () => {
    let tuntasList = 0;
    let bimbinganList = 0;
    let totalStudentsGraded = 0;
    const studentGradesList: Array<{ id: string; nama: string; avg: number; status: string }> = [];
    
    filteredSiswa.forEach(s => {
      const sMapels = getMapelForKelas(db.mapel, s.kelas, currentJenjang);
      let studentSum = 0;
      let studentCount = 0;
      let kktpSum = 0;
      
      sMapels.forEach(m => {
        if (!isMapelActiveForStudent(m, db.mapel, s)) return;
        const finalScore = calculateSubjectFinalScore(s.id, m.id, s.kelas, db.tp, db.nilai, db.bobotRapor);
        if (finalScore !== null) {
          studentSum += finalScore;
          kktpSum += (m.kktp ?? 75);
          studentCount++;
        }
      });
      
      if (studentCount > 0) {
        const avg = Math.round((studentSum / studentCount) * 10) / 10;
        const avgKktp = kktpSum / studentCount;
        totalStudentsGraded++;
        const status = avg >= avgKktp ? "Tuntas" : "Perlu Bimbingan";
        if (avg >= avgKktp) {
          tuntasList++;
        } else {
          bimbinganList++;
        }
        studentGradesList.push({
          id: s.id,
          nama: s.nama,
          avg,
          status
        });
      }
    });

    const isGraded = totalStudentsGraded > 0;
    const tuntasPercent = isGraded ? Math.round((tuntasList / totalStudentsGraded) * 100) : 0;
    const bimbinganPercent = isGraded ? Math.round((bimbinganList / totalStudentsGraded) * 100) : 0;
    
    return {
      tuntas: tuntasList,
      bimbingan: bimbinganList,
      total: totalStudentsGraded,
      tuntasPercent,
      bimbinganPercent,
      studentGradesList: studentGradesList.sort((a, b) => b.avg - a.avg)
    };
  };

  // Performance calculations for locally selected summary rombel
  const getSummaryRombelStats = () => {
    const activeSummaryKelas = summaryKelas || uniqueKelas[0] || (activeSiswaList.length > 0 ? activeSiswaList[0].kelas : "");
    const activeSummaryParalel = summaryParalel || "Semua";

    const localStudents = activeSiswaList.filter(s => {
      const matchKelas = activeSummaryKelas === "" || s.kelas === activeSummaryKelas;
      const matchParalel = activeSummaryParalel === "Semua" || s.paralel === activeSummaryParalel;
      return matchKelas && matchParalel;
    });

    const summaryMapels = activeSummaryKelas ? getMapelForKelas(db.mapel, activeSummaryKelas, currentJenjang) : db.mapel;
    let tuntasList = 0;
    let bimbinganList = 0;
    let totalGraded = 0;
    let sumScoreOfAllGraded = 0;
    const studentGrades: Array<{ id: string; nama: string; avg: number; status: string; paralel: string }> = [];

    localStudents.forEach(s => {
      let studentSum = 0;
      let studentCount = 0;
      let kktpSum = 0;

      summaryMapels.forEach(m => {
        if (!isMapelActiveForStudent(m, db.mapel, s)) return;
        const score = calculateSubjectFinalScore(s.id, m.id, s.kelas, db.tp, db.nilai, db.bobotRapor);
        if (score !== null) {
          studentSum += score;
          kktpSum += (m.kktp ?? 75);
          studentCount++;
        }
      });

      if (studentCount > 0) {
        const avg = Math.round((studentSum / studentCount) * 10) / 10;
        const avgKktp = kktpSum / studentCount;
        totalGraded++;
        sumScoreOfAllGraded += avg;
        const status = avg >= avgKktp ? "Tuntas" : "Perlu Bimbingan";
        if (avg >= avgKktp) {
          tuntasList++;
        } else {
          bimbinganList++;
        }
        studentGrades.push({
          id: s.id,
          nama: s.nama,
          avg,
          status,
          paralel: s.paralel
        });
      }
    });

    const averageRombelScore = totalGraded > 0 ? Math.round((sumScoreOfAllGraded / totalGraded) * 10) / 10 : 0;
    const tuntasPercent = totalGraded > 0 ? Math.round((tuntasList / totalGraded) * 100) : 0;
    const bimbinganPercent = totalGraded > 0 ? Math.round((bimbinganList / totalGraded) * 100) : 0;

    const sortedGrades = [...studentGrades].sort((a, b) => b.avg - a.avg);
    const topSiswa = sortedGrades[0] || null;
    const lowestSiswa = sortedGrades[sortedGrades.length - 1] || null;

    return {
      students: localStudents,
      totalStudents: localStudents.length,
      totalGraded,
      averageRombelScore,
      tuntasList,
      bimbinganList,
      tuntasPercent,
      bimbinganPercent,
      topSiswa,
      lowestSiswa,
      studentGrades: sortedGrades
    };
  };

  const trendData = useMemo(
    () => (chartMode === "mapel" ? getTrendData() : []),
    [chartMode, activeClassMapels, db.tp, db.mapel, db.nilai, activeKelas, filteredSiswa]
  );
  const semesterTrendData = useMemo(
    () => (chartMode === "semester" ? getSemesterTrendData() : []),
    [chartMode, activeClassMapels, db.tp, db.mapel, db.nilai, db.bobotRapor, activeKelas, filteredSiswa]
  );
  const siswaTrendData = useMemo(
    () => (chartMode === "siswa" ? getSiswaTrendData() : []),
    [chartMode, comparisonMapelId, activeClassMapels, db.tp, db.mapel, db.nilai, activeKelas, filteredSiswa]
  );
  const mapelAverages = useMemo(
    () => getMapelAverages(),
    [activeClassMapels, filteredSiswa, db.mapel, db.tp, db.nilai, db.bobotRapor]
  );
  const kktpStats = useMemo(
    () => getKktpStats(),
    [filteredSiswa, db.mapel, db.tp, db.nilai, db.bobotRapor]
  );
  const rombelStats = useMemo(
    () => getSummaryRombelStats(),
    [summaryKelas, summaryParalel, uniqueKelas, activeSiswaList, db.mapel, db.tp, db.nilai, db.bobotRapor]
  );
  const colorsPalette = ["#0ea5e9", "#6366f1", "#ec4899", "#f59e0b", "#10b981", "#14b8a6", "#8b5cf6", "#f43f5e"];

  // Individual Student Calculations for Personal Progress
  const currentIndividualSiswa = activeSiswaList.find(s => s.id === selectedIndividualSiswaId);
  
  const getIndividualDetails = () => {
    if (!currentIndividualSiswa) return { details: [], overallAvg: 0, tuntasCount: 0, bimbinganCount: 0, rank: "-" };

    const studentMapels = getMapelForKelas(db.mapel, currentIndividualSiswa.kelas, currentJenjang).filter(m =>
      isMapelActiveForStudent(m, db.mapel, currentIndividualSiswa)
    );
    let totalSum = 0;
    let totalCount = 0;
    let tuntasMapelCount = 0;
    let bimbinganMapelCount = 0;

    const details = studentMapels.map(m => {
      const kktpThreshold = m.kktp ?? 75;
      const tps = db.tp.filter(t => t.mapelId === m.id && t.kelas === currentIndividualSiswa.kelas);
      const tpGrades = tps.map(tp => {
        const score = db.nilai[`${currentIndividualSiswa.id}_${m.id}_${tp.id}`];
        return { tp, score };
      }).filter(x => x.score !== undefined && x.score !== null) as { tp: typeof db.tp[0]; score: number }[];

      let tpSum = 0;
      tpGrades.forEach(g => { tpSum += g.score; });
      const tpAvg = tpGrades.length > 0 ? tpSum / tpGrades.length : null;

      const nonTes = db.nilai[`${currentIndividualSiswa.id}_${m.id}_NONTES`];
      const tes = db.nilai[`${currentIndividualSiswa.id}_${m.id}_TES`];
      const finalScore = calculateSubjectFinalScore(currentIndividualSiswa.id, m.id, currentIndividualSiswa.kelas, db.tp, db.nilai, db.bobotRapor);

      if (finalScore !== null) {
        totalSum += finalScore;
        totalCount++;
        if (finalScore >= kktpThreshold) {
          tuntasMapelCount++;
        } else {
          bimbinganMapelCount++;
        }
      }

      return {
        mapel: m,
        kktpThreshold,
        tpGrades,
        tpAvg,
        nonTes,
        tes,
        finalScore,
        status: finalScore !== null ? (finalScore >= kktpThreshold ? "Tuntas" : "Perlu Bimbingan") : "Belum Bernilai"
      };
    });

    const overallAvg = totalCount > 0 ? Math.round((totalSum / totalCount) * 10) / 10 : 0;

    // Rank of the current student in active filtered list using full final score
    const ranking = filteredSiswa.map(s => {
      const sMapels = getMapelForKelas(db.mapel, s.kelas, currentJenjang).filter(m => isMapelActiveForStudent(m, db.mapel, s));
      let sSum = 0;
      let sCount = 0;
      sMapels.forEach(m => {
        const score = calculateSubjectFinalScore(s.id, m.id, s.kelas, db.tp, db.nilai, db.bobotRapor);
        if (score !== null) {
          sSum += score;
          sCount++;
        }
      });
      const avg = sCount > 0 ? sSum / sCount : 0;
      return { id: s.id, avg };
    }).sort((a, b) => b.avg - a.avg);

    const rIdx = ranking.findIndex(r => r.id === currentIndividualSiswa.id);
    const rank = rIdx !== -1 ? rIdx + 1 : "-";

    return { details, overallAvg, tuntasCount: tuntasMapelCount, bimbinganCount: bimbinganMapelCount, rank };
  };

  const indv = useMemo(
    () => getIndividualDetails(),
    [currentIndividualSiswa, db.mapel, db.tp, db.nilai, db.bobotRapor, filteredSiswa]
  );

  const studentMapelChartData = useMemo(() => (currentIndividualSiswa ? indv.details
    .filter(item => item.finalScore !== null)
    .map(item => ({
      name: item.mapel.kode,
      namaLengkap: item.mapel.nama,
      "Nilai Akhir": Math.round(item.finalScore! * 10) / 10,
      "Rerata TP": item.tpAvg !== null ? Math.round(item.tpAvg * 10) / 10 : 0,
      "Ujian Semester": item.tes !== undefined ? item.tes : 0,
      color: item.finalScore! >= item.kktpThreshold ? "#10b981" : "#f43f5e"
    })) : []), [currentIndividualSiswa, indv]);

  const studentTpChartData = useMemo(() => (currentIndividualSiswa ? indv.details.flatMap(item => 
    item.tpGrades.map(g => ({
      name: `${item.mapel.kode}-${g.tp.kode}`,
      mapelName: item.mapel.nama,
      tpDesc: g.tp.deskripsi,
      tpKode: g.tp.kode,
      kktp: item.kktpThreshold,
      "Nilai": g.score,
      color: g.score >= item.kktpThreshold ? "#10b981" : "#f43f5e"
    }))
  ).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : []), [currentIndividualSiswa, indv]);

  const getStudentMapelScore = (studentId: string, mapelId: string) => {
    const student = activeSiswaList.find(s => s.id === studentId);
    const kelasTarget = student?.kelas || activeKelas;
    const score = calculateSubjectFinalScore(studentId, mapelId, kelasTarget, db.tp, db.nilai, db.bobotRapor);
    return score !== null ? Math.round(score * 10) / 10 : null;
  };

  const getStudentOverallAvg = (studentId: string) => {
    const student = activeSiswaList.find(s => s.id === studentId);
    const studentMapels = student
      ? getMapelForKelas(db.mapel, student.kelas, currentJenjang).filter(m => isMapelActiveForStudent(m, db.mapel, student))
      : activeClassMapels;
    let totalSum = 0;
    let totalCount = 0;

    studentMapels.forEach(m => {
      const score = getStudentMapelScore(studentId, m.id);
      if (score !== null) {
        totalSum += score;
        totalCount++;
      }
    });

    return totalCount > 0 ? Math.round((totalSum / totalCount) * 10) / 10 : 0;
  };

  const multiStudentChartData = useMemo(() => {
    if (selectedIndividualSiswaIds.length <= 1) return [];
    return activeClassMapels.map(m => {
      const item: any = {
        name: m.kode,
        namaLengkap: m.nama
      };

      selectedIndividualSiswaIds.forEach(id => {
        const student = activeSiswaList.find(s => s.id === id);
        if (student) {
          const score = getStudentMapelScore(id, m.id);
          item[student.nama.toUpperCase()] = score !== null ? score : 0;
        }
      });

      return item;
    });
  }, [selectedIndividualSiswaIds, activeClassMapels, activeSiswaList, activeKelas, db.tp, db.nilai, db.bobotRapor]);

  const totalSiswa = activeSiswaList.length;
  const rombelKeys = new Set<string>();
  activeSiswaList.forEach(s => {
    const k = (s.kelas || "").trim().toUpperCase();
    const p = (s.paralel || "A").trim().toUpperCase();
    if (k && k !== "-") rombelKeys.add(`${k}-${p}`);
  });
  db.guru.forEach(g => {
    const k = (g.kelas || "").trim().toUpperCase();
    const p = (g.paralel || "A").trim().toUpperCase();
    if (k && k !== "-" && k !== "LULUS") rombelKeys.add(`${k}-${p}`);
  });
  const totalRombel = rombelKeys.size;
  const totalGuru = db.guru.length;
  const totalMapel = activeClassMapels.length;
  const totalEkstra = db.ekstra.length;
  const muatanLokal = activeClassMapels.filter(m => m.tipe === "Muatan Lokal").length;

  const [historyStudentKey, setHistoryStudentKey] = useState<string>("all");

  const longitudinalData = useMemo(() => {
    const activeTermKey = buildAcademicTermKey(db.sekolah.tahunPelajaran, db.sekolah.semester);
    const termMap = new Map<string, AcademicTermArchive & { isActive?: boolean }>();

    Object.values(db.academicArchives || {}).forEach((arch) => {
      if (!arch || !arch.termKey) return;
      termMap.set(arch.termKey, { ...arch, isActive: false });
    });

    termMap.set(activeTermKey, {
      termKey: activeTermKey,
      tahunPelajaran: db.sekolah.tahunPelajaran || "2025/2026",
      semester: db.sekolah.semester || "1 (Ganjil)",
      archivedAt: db.updatedAt || Date.now(),
      guru: db.guru,
      siswa: db.siswa,
      mapel: db.mapel,
      tp: db.tp,
      nilai: db.nilai,
      absen: db.absen,
      ekstra: db.ekstra,
      siswaEkstra: db.siswaEkstra,
      kokurikuler: db.kokurikuler,
      bobotRapor: db.bobotRapor,
      raporSettings: db.raporSettings,
      dapodikSyncState: db.dapodikSyncState,
      isActive: true
    });

    const parseYearStart = (tapel: string) => {
      const m = String(tapel || "").match(/(\d{4})/);
      return m ? parseInt(m[1], 10) : 0;
    };

    const sortedTerms = Array.from(termMap.values()).sort((a, b) => {
      const yDiff = parseYearStart(a.tahunPelajaran) - parseYearStart(b.tahunPelajaran);
      if (yDiff !== 0) return yDiff;
      return Number(normalizeSemesterNumber(a.semester)) - Number(normalizeSemesterNumber(b.semester));
    });

    const studentDirectoryMap = new Map<string, { key: string; id: string; nisn: string; nama: string; latestKelas: string }>();
    sortedTerms.forEach((term) => {
      (term.siswa || []).forEach((s) => {
        const nisnClean = (s.nisn || "").trim();
        const lookupKey = nisnClean && nisnClean !== "-" ? `nisn:${nisnClean}` : `id:${s.id}`;
        studentDirectoryMap.set(lookupKey, {
          key: lookupKey,
          id: s.id,
          nisn: nisnClean,
          nama: (s.nama || "-").toUpperCase(),
          latestKelas: normalizeKelasCode(s.kelas) || "-"
        });
      });
    });

    const studentDirectory = Array.from(studentDirectoryMap.values()).sort((a, b) =>
      a.nama.localeCompare(b.nama, "id")
    );

    const timeline = sortedTerms.map((term) => {
      const nonGradSiswa = (term.siswa || []).filter(
        (s) => normalizeKelasCode(s.kelas) !== "LULUS"
      );

      let targetStudents = nonGradSiswa;
      let studentKelasInTerm = "";

      if (historyStudentKey !== "all") {
        const matched = nonGradSiswa.find((s) => {
          const nisnClean = (s.nisn || "").trim();
          const key = nisnClean && nisnClean !== "-" ? `nisn:${nisnClean}` : `id:${s.id}`;
          return key === historyStudentKey || `id:${s.id}` === historyStudentKey;
        });
        if (matched) {
          targetStudents = [matched];
          studentKelasInTerm = normalizeKelasCode(matched.kelas);
        } else {
          targetStudents = [];
        }
      }

      let totalScore = 0;
      let gradedPairs = 0;
      let tuntasPairs = 0;

      targetStudents.forEach((s) => {
        const sMapels = getMapelForKelas(term.mapel || db.mapel, s.kelas, currentJenjang).filter((m) =>
          isMapelActiveForStudent(m, term.mapel || db.mapel, s)
        );
        sMapels.forEach((m) => {
          const score = calculateSubjectFinalScore(
            s.id,
            m.id,
            s.kelas,
            filterTPsBySemester(term.tp || [], term.semester),
            term.nilai || {},
            term.bobotRapor || db.bobotRapor
          );
          if (score !== null) {
            totalScore += score;
            gradedPairs++;
            if (score >= (m.kktp ?? 75)) {
              tuntasPairs++;
            }
          }
        });
      });

      const avg = gradedPairs > 0 ? Math.round((totalScore / gradedPairs) * 10) / 10 : null;
      const tuntasPct = gradedPairs > 0 ? Math.round((tuntasPairs / gradedPairs) * 100) : null;
      const semNum = normalizeSemesterNumber(term.semester);

      return {
        termKey: term.termKey,
        shortLabel: `${term.tahunPelajaran} S${semNum}`,
        tahunPelajaran: term.tahunPelajaran,
        semester: term.semester,
        isActive: Boolean(term.isActive),
        siswaCount: targetStudents.length,
        totalSiswaTerm: nonGradSiswa.length,
        kelasLabel: studentKelasInTerm || (historyStudentKey === "all" ? "I-VI" : "-"),
        rataRata: avg,
        ketuntasan: tuntasPct,
        gradedCount: gradedPairs
      };
    });

    return { timeline, studentDirectory, archiveCount: Object.keys(db.academicArchives || {}).length };
  }, [db, historyStudentKey]);

  const hasSchoolProfile = Boolean((db.sekolah.namaSekolah || "").trim() || (db.sekolah.npsn || "").trim());

  const handleSaveSchool = (e: React.FormEvent) => {
    e.preventDefault();
    updateSekolah(sekolahForm);
    setIsEditingSchool(false);
  };

  const handleCancelEditSchool = () => {
    updateSekolah(schoolEditSnapshotRef.current);
    setSekolahForm({ ...schoolEditSnapshotRef.current });
    setIsEditingSchool(false);
  };

  return (
    <div id="dashboard-view" className="space-y-6">
      {/* Sync and Connection Notification Bar & Live Dapodik Health Monitor (Desktop only; hidden on Mobile & Tablet) */}
      <div id="sync-notification-bar" className="hidden lg:grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card 1: Cloud Sync Controls (5 Cols) */}
        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-full mt-0.5 ${isOffline ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
              {isOffline ? <WifiOff className="w-5 h-5" /> : <Wifi className="w-5 h-5" />}
            </div>
            <div>
              <div className="font-semibold text-slate-800 flex items-center gap-2">
                Koneksi Cloud: {isOffline ? "Offline (Internal)" : "Online (Sinkronisasi Awan)"}
                <span className={`w-2.5 h-2.5 rounded-full ${isOffline ? "bg-amber-500" : "bg-emerald-500"}`} />
              </div>
              <p className="text-xs text-slate-500 leading-tight mt-1">
                {isOffline 
                  ? "Perubahan disimpan secara lokal. Sambungkan ke cloud untuk sinkronisasi antar guru." 
                  : "Sinkronisasi otomatis aktif. Update data real-time antar guru kelas secara aman."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-slate-200">
            <button
              id="toggle-offline-btn"
              onClick={toggleOffline}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                isOffline
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                  : "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100"
              }`}
            >
              {isOffline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOffline ? "Hubungkan Cloud" : "Simulasi Offline"}
            </button>

            {!isOffline && (
              <button
                id="sync-now-btn"
                onClick={() => syncWithServer(true)}
                className="bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Tarik Cloud
              </button>
            )}
            
            <button
              id="sync-push-btn"
              onClick={() => syncWithServer(false)}
              disabled={isOffline}
              className="bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Kirim Cloud
            </button>
          </div>
        </div>

        {/* Card 2: Deep Dapodik Web Service Monitor & Diagnostik (7 Cols) */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-4 text-slate-100 flex flex-col justify-between shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div className="p-1 bg-sky-950 text-sky-400 rounded-md">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold font-sans text-slate-300">DAPODIK WEB SERVICE HEALTH</span>
                <span className="text-[10px] text-slate-500 block">Konektor Sinkronisasi Kurikulum Merdeka</span>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono leading-none font-bold ${
                healthStatus === "sandbox"
                  ? "bg-teal-950 text-teal-300 border border-teal-800"
                  : healthStatus === "online"
                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                    : "bg-rose-950 text-rose-300 border border-rose-800"
              }`}>
                {healthStatus === "sandbox" ? "● DEPLOYED SANDBOX" : healthStatus === "online" ? "● DIRECT LINK ACTIVE" : "● CONNECTION TIMEOUT"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-3">
            <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/40">
              <span className="text-[9px] text-slate-500 uppercase block font-mono">Status Jalur</span>
              <span className={`text-xs font-bold leading-none mt-1 block ${
                healthStatus === "offline" ? "text-rose-400" : "text-emerald-400"
              }`}>
                {healthStatus === "sandbox" ? "Relay Simulasi" : healthStatus === "online" ? "PC Host Hidup" : "Sistem OffLine"}
              </span>
            </div>

            <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/40">
              <span className="text-[9px] text-slate-500 uppercase block font-mono">Laten Deteksi</span>
              <span className="text-xs font-bold text-slate-200 leading-none mt-1 block font-mono">
                {latencyValue !== null ? `${latencyValue} ms` : "---"}
              </span>
            </div>

            <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/40">
              <span className="text-[9px] text-slate-500 uppercase block font-mono">Tingkat Uptime</span>
              <span className="text-xs font-bold text-sky-400 leading-none mt-1 block font-mono">
                {uptimePercent}%
              </span>
            </div>

            <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/40">
              <span className="text-[9px] text-slate-500 uppercase block font-mono">Dapodik Host</span>
              <span className="text-[10px] font-semibold text-slate-300 leading-none mt-1 block truncate font-mono" title={dapodikHost}>
                {dapodikHost.replace(/^https?:\/\//, "")}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2 items-center justify-between border-t border-slate-800">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-500 font-mono">Pulse Beats:</span>
              <div className="flex gap-1">
                {recentPings.map((p, idx) => (
                  <span 
                    key={idx} 
                    className={`w-2 h-2 rounded-full inline-block transition-transform duration-200 ${
                      p === -1 
                        ? "bg-rose-500 shadow-xs" 
                        : p < 50 
                          ? "bg-emerald-500 shadow-xs" 
                          : "bg-sky-500"
                    }`}
                    title={p === -1 ? "Offline" : `${p}ms`}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-[10px] text-slate-400 flex items-center gap-1 truncate max-w-[200px]">
                Mode: <b className="text-slate-200">{connectionMode === "sandbox" ? "Cloud Sandbox" : "PC Lokal (5774)"}</b>
              </span>
              <button
                id="smart-ping-test-btn"
                onClick={() => performConnectionCheck(true)}
                disabled={isPinging}
                className="bg-sky-600 disabled:opacity-50 hover:bg-sky-700 text-white font-sans font-bold text-[11px] px-2.5 py-1 rounded-md cursor-pointer flex items-center gap-1 transition-colors ml-auto shadow-xs"
              >
                <Activity className={`w-3 h-3 ${isPinging ? "animate-spin" : ""}`} />
                {isPinging ? "Pinging..." : "Uji Koneksi Pintar"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Top Counters Grid */}
      <div id="dashboard-counters-grid" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-gradient-to-br from-teal-500 to-teal-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-teal-300 opacity-20">
            <Users className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Jumlah Siswa</span>
          <span className="text-3xl font-extrabold font-display leading-none">{totalSiswa}</span>
          <span className="text-[10px] bg-teal-400/30 rounded px-1.5 py-0.5 w-max">Peserta Didik Aktif</span>
        </div>

        <div className="bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-amber-300 opacity-20">
            <GraduationCap className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Jumlah Rombel</span>
          <span className="text-3xl font-extrabold font-display leading-none">{totalRombel}</span>
          <span className="text-[10px] bg-amber-400/30 rounded px-1.5 py-0.5 w-max">Rombongan Belajar</span>
        </div>

        <div className="bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-indigo-300 opacity-20">
            <UserCheck className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Jumlah Guru</span>
          <span className="text-3xl font-extrabold font-display leading-none">{totalGuru}</span>
          <span className="text-[10px] bg-indigo-400/30 rounded px-1.5 py-0.5 w-max">Pendidik & PTK</span>
        </div>

        <div className="bg-gradient-to-br from-sky-500 to-sky-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-sky-300 opacity-20">
            <BookOpen className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Jumlah Mapel</span>
          <span className="text-3xl font-extrabold font-display leading-none">{totalMapel}</span>
          <span className="text-[10px] bg-sky-400/30 rounded px-1.5 py-0.5 w-max">Kurikulum Merdeka</span>
        </div>

        <div className="bg-gradient-to-br from-pink-500 to-pink-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-pink-300 opacity-20">
            <Sparkles className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Jumlah Ekstra</span>
          <span className="text-3xl font-extrabold font-display leading-none">{totalEkstra}</span>
          <span className="text-[10px] bg-pink-400/30 rounded px-1.5 py-0.5 w-max">Kegiatan Siswa</span>
        </div>

        <div className="bg-gradient-to-br from-emerald-500 to-emerald-600 rounded-xl p-4 text-white shadow-sm flex flex-col justify-between h-28 relative overflow-hidden">
          <div className="absolute right-2 bottom-2 text-emerald-300 opacity-20">
            <Layers className="w-16 h-16" />
          </div>
          <span className="text-xs font-semibold tracking-wide uppercase opacity-90">Muatan Lokal</span>
          <span className="text-3xl font-extrabold font-display leading-none">{muatanLokal}</span>
          <span className="text-[10px] bg-emerald-400/30 rounded px-1.5 py-0.5 w-max">Kearifan Lokal</span>
        </div>
      </div>

      {/* SECTION: REKAP PROGRES & CHECKLIST KESIAPAN RAPOR SELURUH KELAS */}
      <div id="dashboard-rapor-readiness-panel" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-50 to-emerald-50/30 dark:from-slate-900 dark:to-emerald-950/20">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Rekap Progres Penilaian &amp; Kesiapan Rapor {isAdmin ? "Seluruh Kelas (Kepala Sekolah / Admin)" : "Kelas Ampuan"}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pantau kelengkapan TP, nilai sumatif/SAS, absensi, kokurikuler, dan nilai di bawah KKTP sebelum pencetakan rapor.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && onOpenAcademicManager && !isViewingArchive && (
              <button
                type="button"
                onClick={onOpenAcademicManager}
                className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <GraduationCap className="w-3.5 h-3.5" /> Kenaikan Kelas / TA Baru
              </button>
            )}
            <div className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold font-mono tabular-nums">
              Rata-rata Siap: {schoolReadinessAvg}%
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {readinessSummaries.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-400">
              Belum ada siswa aktif terdaftar di rombongan belajar.
            </div>
          ) : (
            readinessSummaries.map((item) => {
              const isCurrent = item.kelas === activeKelas;
              const jumpTo = (menuId: string) => {
                onSelectClass?.(item.kelas);
                onNavigateMenu?.(menuId);
              };

              return (
                <div
                  key={item.kelas}
                  className={`rounded-xl border p-3.5 space-y-3 transition-all ${
                    isCurrent
                      ? "border-indigo-300 dark:border-indigo-700 bg-indigo-50/30 dark:bg-indigo-950/20"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          Kelas {item.kelas}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                            Aktif
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.studentCount} Siswa · {item.totalMapelCount} Mapel
                      </p>
                    </div>
                    <span
                      className={`text-sm font-black font-mono tabular-nums px-2 py-1 rounded-lg ${
                        item.isFullyReady
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : item.readinessPercent >= 70
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                      }`}
                    >
                      {item.readinessPercent}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        item.isFullyReady
                          ? "bg-emerald-500"
                          : item.readinessPercent >= 70
                          ? "bg-amber-500"
                          : "bg-rose-500"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, item.readinessPercent))}%` }}
                    />
                  </div>

                  {/* Status Checklist Chips */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className={`px-2 py-1 rounded border flex items-center justify-between ${
                      item.mapelsWithoutTp.length === 0
                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300"
                    }`}>
                      <span>TP Mapel</span>
                      <span className="font-mono font-bold">
                        {item.mapelsWithoutTp.length === 0 ? "Lengkap" : `-${item.mapelsWithoutTp.length} Mapel`}
                      </span>
                    </div>

                    <div className={`px-2 py-1 rounded border flex items-center justify-between ${
                      item.missingScoreStudents.length === 0
                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
                        : "border-rose-200 bg-rose-50/60 text-rose-700 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-300"
                    }`}>
                      <span>Nilai</span>
                      <span className="font-mono font-bold">
                        {item.missingScoreStudents.length === 0 ? "Lengkap" : `${item.missingScoreStudents.length} Kosong`}
                      </span>
                    </div>

                    <div className={`px-2 py-1 rounded border flex items-center justify-between ${
                      item.missingAbsenStudents.length === 0
                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300"
                    }`}>
                      <span>Absen</span>
                      <span className="font-mono font-bold">
                        {item.missingAbsenStudents.length === 0 ? "Lengkap" : `${item.missingAbsenStudents.length} Kosong`}
                      </span>
                    </div>

                    <div className={`px-2 py-1 rounded border flex items-center justify-between ${
                      item.missingKokurikulerStudents.length === 0
                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300"
                    }`}>
                      <span>Kokurikuler</span>
                      <span className="font-mono font-bold">
                        {item.missingKokurikulerStudents.length === 0 ? "Lengkap" : `${item.missingKokurikulerStudents.length} Kosong`}
                      </span>
                    </div>
                  </div>

                  {item.belowKktpDetails.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                      <span>{item.belowKktpDetails.length} nilai siswa di bawah KKTP</span>
                      {onNavigateMenu && (
                        <button
                          type="button"
                          onClick={() => jumpTo("katrol_nilai")}
                          className="underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Scale className="w-3 h-3" /> Katrol
                        </button>
                      )}
                    </div>
                  )}

                  {onNavigateMenu && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => jumpTo("nilai")}
                        className="px-2.5 py-1 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 dark:bg-slate-800 dark:hover:bg-indigo-950 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        Input Nilai
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpTo("ekstra_absen")}
                        className="px-2.5 py-1 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 dark:bg-slate-800 dark:hover:bg-indigo-950 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        Absen
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpTo("cetak_raport")}
                        className="ml-auto px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        Cetak Rapor <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Status Kunci Nilai Kelas */}
                  {(() => {
                    const lockRec = getClassLockStatus(db.classLocks, activeTermKeyForLocks, item.kelas, "SEMUA");
                    const isLocked = Boolean(lockRec?.locked);
                    const isBusyLock = lockingKelas === item.kelas;
                    return (
                      <div className={`mt-2 pt-2 border-t flex items-center justify-between gap-2 text-[10px] ${
                        isLocked
                          ? "border-amber-200 dark:border-amber-900/60"
                          : "border-slate-100 dark:border-slate-800"
                      }`}>
                        <span className={`inline-flex items-center gap-1 font-bold ${
                          isLocked ? "text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400"
                        }`}>
                          {isLocked ? (
                            <>
                              <Lock className="w-3 h-3 shrink-0" />
                              Dikunci ({lockRec?.lockedBy || "Kepsek"})
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3 shrink-0" />
                              Belum Dikunci
                            </>
                          )}
                        </span>
                        {canManageClassLocks && onToggleClassLock && !isViewingArchive && (
                          <button
                            type="button"
                            disabled={isBusyLock}
                            onClick={async () => {
                              const ok = await showConfirm(
                                isLocked
                                  ? `Buka kunci nilai Kelas ${item.kelas}? Setelah dibuka, guru dapat kembali mengubah nilai kelas ini.`
                                  : `Setujui dan kunci nilai Kelas ${item.kelas}? Selama dikunci, tidak ada perubahan nilai yang diizinkan hingga Admin atau Kepala Sekolah membukanya.`,
                                {
                                  title: isLocked ? `Buka Kunci Kelas ${item.kelas}` : `Setujui & Kunci Kelas ${item.kelas}`,
                                  confirmLabel: isLocked ? "Buka Kunci" : "Kunci Nilai",
                                  danger: !isLocked
                                }
                              );
                              if (!ok) return;
                              setLockingKelas(item.kelas);
                              try {
                                await onToggleClassLock(item.kelas, "SEMUA", !isLocked);
                              } finally {
                                setLockingKelas(null);
                              }
                            }}
                            className={`px-2 py-1 rounded font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                              isLocked
                                ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            {isBusyLock ? "..." : isLocked ? "Buka Kunci" : "Kunci Nilai"}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* SECTION: RIWAYAT AUDIT PERUBAHAN NILAI */}
      <div id="dashboard-audit-log-panel" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAuditPanel(prev => !prev)}
          className="w-full p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left bg-slate-50/60 hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Riwayat Audit Perubahan Nilai
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Catatan otomatis siapa yang mengubah nilai, waktu perubahan, dan nilai lama ke baru.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 self-start sm:self-center">
            {showAuditPanel ? "Tutup Riwayat" : "Lihat Riwayat Audit"}
          </span>
        </button>

        {showAuditPanel && (
          <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={auditKelasFilter}
                onChange={e => setAuditKelasFilter(e.target.value)}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 font-semibold"
              >
                <option value="SEMUA">Semua Kelas</option>
                {jenjangKelasList.map(k => (
                  <option key={k} value={k}>{formatKelasLabel(k, currentJenjang)}</option>
                ))}
              </select>
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") void fetchAuditLogs();
                  }}
                  placeholder="Cari nama guru, siswa, mapel, atau TP..."
                  className="w-full border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800"
                />
              </div>
              <button
                type="button"
                onClick={() => void fetchAuditLogs()}
                disabled={auditLoading}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${auditLoading ? "animate-spin" : ""}`} /> Muat Ulang
              </button>
            </div>

            {auditError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2.5 text-xs">
                {auditError}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2 border-b border-slate-200 dark:border-slate-700">Waktu</th>
                    <th className="px-3 py-2 border-b border-slate-200 dark:border-slate-700">Pengubah</th>
                    <th className="px-3 py-2 border-b border-slate-200 dark:border-slate-700">Siswa / Kelas</th>
                    <th className="px-3 py-2 border-b border-slate-200 dark:border-slate-700">Mapel & TP</th>
                    <th className="px-3 py-2 border-b border-slate-200 dark:border-slate-700 text-center">Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLoading ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                        Memuat riwayat audit perubahan nilai...
                      </td>
                    </tr>
                  ) : auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                        Belum ada riwayat perubahan nilai yang tercatat pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map(log => (
                      <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 whitespace-nowrap font-mono text-[10px] text-slate-500">
                          {new Date(log.timestamp).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-bold text-slate-800 dark:text-slate-100">{log.actorName}</div>
                          <div className="text-[10px] text-slate-400 capitalize">{log.actorRole}</div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">{log.siswaNama}</div>
                          <div className="text-[10px] text-slate-500">Kelas {log.kelas}{log.paralel && log.paralel !== "-" ? `-${log.paralel}` : ""}</div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">{log.mapelKode}</div>
                          <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">{log.tpKode}</div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-center font-mono text-xs font-bold">
                          <span className="text-slate-400">{log.oldValue === null ? "-" : log.oldValue}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span className={log.newValue === null ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"}>
                            {log.newValue === null ? "Hapus" : log.newValue}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* SECTION: RINGKASAN PROGRES PENILAIAN PER GURU & MATA PELAJARAN (KEPALA SEKOLAH) */}
      <div
        id="dashboard-principal-progress-panel"
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-start sm:items-center gap-3">
            <span className="p-2 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {isAdmin
                  ? "Monitoring Kepala Sekolah: Progres Penilaian per Guru & Mata Pelajaran"
                  : "Progres Penilaian per Guru & Mata Pelajaran"}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Rekap ketuntasan pengisian TP, nilai siswa ternilai, dan siswa di bawah KKTP untuk supervisi sebelum pembagian rapor.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented switcher: Per Guru vs Per Mapel */}
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setMonitorTab("guru")}
                className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  monitorTab === "guru"
                    ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Per Guru ({filteredTeacherRows.length})
              </button>
              <button
                type="button"
                onClick={() => setMonitorTab("mapel")}
                className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  monitorTab === "mapel"
                    ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Per Mata Pelajaran ({filteredMapelRows.length})
              </button>
            </div>

            {isAdmin && (
              <select
                aria-label="Filter Kelas Monitoring"
                value={monitorKelasFilter}
                onChange={(e) => setMonitorKelasFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="Semua">Semua Kelas</option>
                {jenjangKelasList.map((k) => (
                  <option key={k} value={k}>
                    {formatKelasLabel(k, currentJenjang)}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={monitorSearch}
                onChange={(e) => setMonitorSearch(e.target.value)}
                placeholder={monitorTab === "guru" ? "Cari nama guru / NIP..." : "Cari mata pelajaran..."}
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-indigo-400 w-44 sm:w-52"
              />
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {(() => {
          const activeRows = monitorTab === "guru" ? filteredTeacherRows : filteredMapelRows;
          const lengkapCount = activeRows.filter((r) => r.status === "Lengkap").length;
          const berjalanCount = activeRows.filter((r) => r.status === "Berjalan").length;
          const belumCount = activeRows.filter((r) => r.status === "Belum Mulai").length;
          const belowKktpTotal = activeRows.reduce((s, r) => s + r.belowKktpCount, 0);

          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 dark:border-slate-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                    Progres Keseluruhan
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {teacherAndMapelProgress.overallCompletionPercent}%
                  </span>
                </div>
                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  {monitorTab === "guru" ? "Guru" : "Mapel"}
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                    Sudah Lengkap (100%)
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {lengkapCount}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Siap
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                    Sedang Berjalan / Belum
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {berjalanCount} <span className="text-xs text-slate-400">/</span>{" "}
                    <span className="text-rose-600 dark:text-rose-400">{belumCount}</span>
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Pantau
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                    Nilai &lt; KKTP Terdeteksi
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    {belowKktpTotal}
                  </span>
                </div>
                {belowKktpTotal > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("katrol_nilai")}
                    className="px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    Katrol Nilai
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Table Content */}
        <div className="p-4 sm:p-5 overflow-x-auto">
          {monitorTab === "guru" ? (
            filteredTeacherRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Tidak ada data guru yang sesuai dengan filter saat ini.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Nama Guru &amp; Jabatan</th>
                    <th className="py-2.5 px-3">Kelas / Rombel</th>
                    <th className="py-2.5 px-3">Mapel Ampuan</th>
                    <th className="py-2.5 px-3 text-right font-mono tabular-nums">TP Siap</th>
                    <th className="py-2.5 px-3 min-w-[160px]">Progres Input Nilai</th>
                    <th className="py-2.5 px-3 text-right font-mono tabular-nums">&lt; KKTP</th>
                    <th className="py-2.5 px-3">Status</th>
                    {onNavigateMenu && <th className="py-2.5 pl-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTeacherRows.map((row) => {
                    const targetClass = row.coveredKelas[0];
                    const statusStyle =
                      row.status === "Lengkap"
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                        : row.status === "Berjalan"
                        ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800"
                        : row.status === "Belum Mulai"
                        ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800"
                        : "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700";

                    const barColor =
                      row.status === "Lengkap"
                        ? "bg-emerald-500"
                        : row.completionPercent >= 50
                        ? "bg-amber-500"
                        : "bg-rose-500";

                    return (
                      <tr key={row.guru.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{row.guru.nama}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.guru.jabatan || "Guru"} · NIP/ID: <span className="font-mono">{row.guru.nip || row.guru.nuptk || "-"}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {row.coveredKelas.length > 0
                            ? `Kls ${row.coveredKelas.join(", ")}${row.paralelScope !== "Semua" ? ` (${row.paralelScope})` : ""}`
                            : "Non-Kelas"}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[200px]">
                          {row.coveredMapels.length === 0 ? (
                            <span className="text-slate-400">-</span>
                          ) : row.isGuruMapel ? (
                            <span className="font-medium">
                              {row.coveredMapels.map((m) => m.kode || m.nama).join(", ")}
                            </span>
                          ) : (
                            <span>Semua Mapel Kelas ({row.coveredMapels.length})</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {row.tpReadyCount}/{row.tpExpectedCount}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.gradedCells}/{row.expectedCells} entri
                            </span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {row.completionPercent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(0, row.completionPercent))}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          <span className={row.belowKktpCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}>
                            {row.belowKktpCount}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${statusStyle}`}>
                            {row.status}
                          </span>
                        </td>
                        {onNavigateMenu && (
                          <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                            {targetClass ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectClass?.(targetClass);
                                  onNavigateMenu(row.tpReadyCount < row.tpExpectedCount ? "mapel_tp" : "nilai");
                                }}
                                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 dark:bg-slate-800 dark:hover:bg-indigo-950 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                              >
                                {row.tpReadyCount < row.tpExpectedCount ? "Cek TP" : "Buka Nilai"}
                              </button>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : filteredMapelRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Tidak ada mata pelajaran yang sesuai dengan filter saat ini.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Mata Pelajaran</th>
                  <th className="py-2.5 px-3">Kelas Aktif</th>
                  <th className="py-2.5 px-3 text-right font-mono tabular-nums">Jml TP</th>
                  <th className="py-2.5 px-3 min-w-[160px]">Siswa Ternilai</th>
                  <th className="py-2.5 px-3 text-right font-mono tabular-nums">Rata-rata</th>
                  <th className="py-2.5 px-3 text-right font-mono tabular-nums">&lt; KKTP</th>
                  <th className="py-2.5 px-3">Status</th>
                  {onNavigateMenu && <th className="py-2.5 pl-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMapelRows.map((row) => {
                  const statusStyle =
                    row.status === "Lengkap"
                      ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                      : row.status === "Berjalan"
                      ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800"
                      : row.status === "Belum Mulai"
                      ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800"
                      : "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700";

                  const barColor =
                    row.status === "Lengkap"
                      ? "bg-emerald-500"
                      : row.completionPercent >= 50
                      ? "bg-amber-500"
                      : "bg-rose-500";

                  return (
                    <tr key={row.mapel.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {row.mapel.nama}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{row.mapel.kode}</span> · {row.mapel.tipe} · KKTP {row.mapel.kktp ?? 75}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        Kls {row.coveredKelas.join(", ")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {row.totalTpCount} TP ({row.classesWithTp}/{row.coveredKelas.length} kls)
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.gradedStudents}/{row.expectedStudents} siswa
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {row.completionPercent}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${Math.min(100, Math.max(0, row.completionPercent))}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100">
                        {row.averageScore !== null ? row.averageScore : "-"}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                        <span className={row.belowKktpCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}>
                          {row.belowKktpCount}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${statusStyle}`}>
                          {row.status}
                        </span>
                      </td>
                      {onNavigateMenu && (
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              if (row.coveredKelas[0]) onSelectClass?.(row.coveredKelas[0]);
                              onNavigateMenu(row.belowKktpCount > 0 ? "katrol_nilai" : "nilai");
                            }}
                            className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 dark:bg-slate-800 dark:hover:bg-indigo-950 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                          >
                            {row.belowKktpCount > 0 ? "Katrol" : "Buka Nilai"}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* SECTION: PROGRES PENGIRIMAN NILAI RAPOR KE DAPODIK */}
      <div
        id="dashboard-dapodik-delivery-panel"
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-start sm:items-center gap-3">
            <span className="p-2 rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
              <Send className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Progres Pengiriman Nilai Rapor ke Dapodik
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Semester ID Dapodik <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{dapodikProgress.semesterId}</span> · Mata Evaluasi (Matev) &amp; Pengiriman Nilai Rapor
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 text-xs font-extrabold font-mono tabular-nums">
              Total Terkirim: {dapodikProgress.overallPercent}%
            </span>
            {isAdmin && onNavigateToDapodik && (
              <button
                type="button"
                onClick={onNavigateToDapodik}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Kelola &amp; Kirim ke Dapodik
              </button>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Two main progress tracks: Matev & Nilai Rapor */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
                    1. Mata Evaluasi (Matev) Rombel
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Prasyarat pemetaan mapel sebelum kirim nilai
                  </span>
                </div>
                <span className="text-base font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-300">
                  {dapodikProgress.matevPercent}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, dapodikProgress.matevPercent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                <span>Terkirim: {dapodikProgress.totalMatevSent} Matev</span>
                <span>Target: {dapodikProgress.totalMatevTarget} Matev</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
                    2. Nilai Rapor Siswa Terkirim
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Nilai rapor siap kirim saat ini: <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">{dapodikProgress.totalNilaiReady}</strong> dari {dapodikProgress.totalNilaiPotential}
                  </span>
                </div>
                <span className="text-base font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                  {dapodikProgress.nilaiPercent}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, dapodikProgress.nilaiPercent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                <span>Terkirim: {dapodikProgress.totalNilaiSent} Nilai</span>
                <span>Target: {dapodikProgress.totalNilaiPotential} Nilai</span>
              </div>
            </div>
          </div>

          {/* Per-Class Dapodik Breakdown */}
          {dapodikProgress.perClass.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {dapodikProgress.perClass.map((cls) => (
                <div
                  key={cls.kelas}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 bg-slate-50/50 dark:bg-slate-800/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                      Kelas {cls.kelas}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums font-bold text-sky-700 dark:text-sky-300">
                      {cls.nilaiPercent}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cls.nilaiPercent === 100
                          ? "bg-emerald-500"
                          : cls.nilaiPercent > 0
                          ? "bg-sky-500"
                          : "bg-slate-400"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, cls.nilaiPercent))}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums space-y-0.5">
                    <div>Matev: {cls.matevSent}/{cls.matevTotal}</div>
                    <div>Nilai: {cls.nilaiSent}/{cls.nilaiPotential} (Siap: {cls.nilaiReady})</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Last sync metadata bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {dapodikProgress.lastPushAt ? (
                <span>
                  Pengiriman terakhir:{" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {new Date(dapodikProgress.lastPushAt).toLocaleString("id-ID")}
                  </strong>
                  {dapodikProgress.lastPushSummary ? ` · ${dapodikProgress.lastPushSummary}` : ""}
                </span>
              ) : (
                <span>Belum ada riwayat pengiriman Matev/Nilai Rapor ke Web Service Dapodik pada semester ini.</span>
              )}
            </div>
            {!isAdmin && (
              <span className="text-slate-400">
                Pengiriman ke server Dapodik dilakukan oleh Operator / Admin Sekolah.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SECTION: ANALYTICS DASHBOARD */}
      <div id="analytics-dashboard-panel" className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-visible">
        {/* Panel Header & Controls */}
        <div className="bg-gradient-to-r from-slate-50 to-indigo-50/30 p-5 border-b border-slate-200 flex flex-wrap gap-4 items-center justify-between rounded-t-xl">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-indigo-100 text-indigo-700 block">
              <TrendingUp className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-800">Dasbor Analitik Perkembangan Kelas</h2>
              <p className="text-[11px] text-slate-500 font-sans">Pantau pergerakan rata-rata nilai belajar siswa per Tujuan Pembelajaran (TP) secara dinamis</p>
            </div>
          </div>

          {/* Student Focus / Multi-Compare Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsSiswaDropdownOpen(prev => !prev)}
              className="bg-white border border-slate-200 hover:border-indigo-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-indigo-600" />
              <span>
                {selectedIndividualSiswaIds.length === 0
                  ? `Semua Siswa (${filteredSiswa.length})`
                  : selectedIndividualSiswaIds.length === 1
                    ? `Siswa: ${activeSiswaList.find(s => s.id === selectedIndividualSiswaIds[0])?.nama || "1 Terpilih"}`
                    : `Bandingkan ${selectedIndividualSiswaIds.length} Siswa`}
              </span>
            </button>

            {isSiswaDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-30 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Pilih Siswa (1 = Profil, &gt;1 = Bandingkan)</span>
                  <div className="flex items-center gap-1.5">
                    {selectedIndividualSiswaIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedIndividualSiswaIds([])}
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsSiswaDropdownOpen(false)}
                      className="text-[10px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1">
                  {filteredSiswa.length === 0 ? (
                    <div className="text-[11px] text-slate-400 italic py-2 text-center">Tidak ada siswa di rombel ini</div>
                  ) : (
                    filteredSiswa.map(s => {
                      const isChecked = selectedIndividualSiswaIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer text-xs transition-colors ${
                            isChecked ? "bg-indigo-50 text-indigo-800 font-bold" : "hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedIndividualSiswaIds(prev =>
                                prev.includes(s.id) ? prev.filter(id => id !== s.id) : [...prev, s.id]
                              );
                            }}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 cursor-pointer"
                          />
                          <span className="truncate flex-1">{s.nama}</span>
                          <span className="font-mono text-[10px] text-slate-400">{s.kelas}-{s.paralel}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Dynamic Charts & KPI Analytics */}
        <div className="p-6 space-y-6">
          {filteredSiswa.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center space-y-4">
              <div className="p-3 bg-amber-50 rounded-full text-amber-600">
                <Users className="w-8 h-8" />
              </div>
              <div className="max-w-md">
                <h4 className="font-bold text-slate-800 text-sm">Tidak Ada Siswa Terdaftar</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed font-sans">
                  Siswa pada rombongan belajar Kelas & Paralel ( Kelas {activeKelas} / Rombel {selectedParalel} ) terpilih tidak ditemukan.
                </p>
              </div>
            </div>
          ) : mapelAverages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center space-y-4">
              <div className="p-3 bg-amber-50 rounded-full text-amber-600">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div className="max-w-md">
                <h4 className="font-bold text-slate-800 text-sm">Belum Ada Data Nilai Terinput</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed font-sans">
                  Pelajaran di Kelas & Paralel ({activeKelas}-{selectedParalel}) terpilih belum memiliki nilai. 
                  Silakan masuk ke menu <strong>Input Nilai</strong> untuk mengisi capaian siswa agar grafik dapat digenerate otomatis.
                </p>
              </div>
            </div>
          ) : selectedIndividualSiswaId === "multi" ? (
            /* Multi-student Comparison side-by-side progress dashboard panel */
            <div className="space-y-6">
              {/* 1. COMPARATIVE SUMMARY METRIC HEADER CARD */}
              <div id="multi-student-comparison-header" className="bg-gradient-to-r from-indigo-50/60 to-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="p-2.5 rounded-lg bg-indigo-500/10 text-indigo-700 font-extrabold flex-shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Komparasi Perkembangan Belajar Siswa</h3>
                    <p className="text-[10.5px] text-slate-500 font-sans mt-0.5 leading-relaxed">
                      Membandingkan pencapaian nilai formatif & sumatif untuk <b>{selectedIndividualSiswaIds.length} siswa</b> pilihan pada rombel aktif
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold">
                  {selectedIndividualSiswaIds.map((id, idx) => {
                    const sName = activeSiswaList.find(s => s.id === id)?.nama.toUpperCase() || "SISWA";
                    const textColors = [
                      "text-indigo-700",
                      "text-emerald-700",
                      "text-rose-700",
                      "text-amber-700",
                      "text-cyan-700",
                    ];
                    return (
                      <span key={id} className={`uppercase ${textColors[idx % textColors.length]}`}>
                        ● {sName}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* 2. RECHARTS SIDE-BY-SIDE BAR CHART COMPONENT */}
              <div className="border border-slate-200 rounded-xl p-5 shadow-xs bg-white space-y-4">
                <div>
                  <h3 className="text-xs font-bold text-slate-800">Visualisasi Analisis Nilai Akhir Per Mata Pelajaran (Side-by-Side)</h3>
                  <p className="text-[10px] text-slate-400 font-sans">Perbandingan capaian kriteria ketuntasan dari masing-masing siswa yang dipilih (KKTP: 75)</p>
                </div>

                <div className="h-72 sm:h-80 w-full text-xs font-semibold">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={multiStudentChartData} margin={{ top: 15, right: 10, left: -25, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis 
                        dataKey="name" 
                        stroke="#94a3b8" 
                        tickLine={false}
                        style={{ fill: '#64748b', fontWeight: 'bold', fontSize: '10px' }}
                      />
                      <YAxis 
                        domain={[0, 100]} 
                        stroke="#94a3b8" 
                        tickLine={false}
                        style={{ fill: '#64748b' }}
                      />
                      <Tooltip 
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-slate-800 p-3 rounded-lg text-slate-100 max-w-xs text-[10.5px] space-y-2 shadow-md border-0 text-left">
                                <p className="font-extrabold border-b border-slate-700 pb-1 text-sky-400">{data.namaLengkap}</p>
                                <div className="space-y-1">
                                  {payload.map((p, idx) => (
                                    <p key={idx} className="font-mono flex justify-between gap-6" style={{ color: p.color }}>
                                      <span>{p.name}:</span>
                                      <span className="font-bold">{p.value} / 100</span>
                                    </p>
                                  ))}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Legend 
                        verticalAlign="top" 
                        height={36} 
                        iconType="circle" 
                        iconSize={8}
                        wrapperStyle={{ fontSize: '10.5px', fontWeight: '600', textTransform: 'uppercase' }}
                      />
                      <ReferenceLine y={75} stroke="#10b981" strokeDasharray="3 3" strokeWidth={1.5} label={{ value: 'Ambang KKTP (75)', fill: '#10b981', fontSize: 9, position: 'insideTopLeft', fontWeight: 'bold' }} />
                      
                      {selectedIndividualSiswaIds.map((id, index) => {
                        const student = activeSiswaList.find(s => s.id === id);
                        if (!student) return null;
                        const colors = ["#6366f1", "#10b981", "#f43f5e", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899"];
                        const color = colors[index % colors.length];
                        return (
                          <Bar 
                            key={id} 
                            dataKey={student.nama.toUpperCase()} 
                            name={student.nama} 
                            fill={color} 
                            radius={[4, 4, 0, 0]} 
                            barSize={18}
                          />
                        );
                      })}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 3. TRANSCRIPTION COMPARISON TABLE FOR DETAILED VIEW */}
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs bg-white">
                <div className="bg-slate-50 p-4 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-500">Tabel Komparasi Rincian Nilai Akhir</span>
                  <span className="text-[10px] text-indigo-600 font-bold">Ambang Ketuntasan Sesuai KKTP</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 min-w-[500px]">
                    <thead>
                      <tr className="bg-slate-50/50 text-[9.5px] font-black uppercase text-slate-400 tracking-wider border-b border-slate-200">
                        <th className="py-2.5 px-4">Subject/Mapel</th>
                        {selectedIndividualSiswaIds.map(id => {
                          const name = activeSiswaList.find(s => s.id === id)?.nama || "Siswa";
                          return (
                            <th key={id} className="py-2.5 px-3 uppercase text-center">{name}</th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeClassMapels.map(m => (
                        <tr key={m.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-extrabold text-slate-800">
                            {m.nama} <span className="text-[9.5px] text-slate-400 font-bold block">{m.kode}</span>
                          </td>
                          {selectedIndividualSiswaIds.map(id => {
                            const score = getStudentMapelScore(id, m.id);
                            const kktpVal = m.kktp ?? 75;
                            const isTuntas = score !== null && score >= kktpVal;
                            return (
                              <td key={id} className="py-2.5 px-3 text-center">
                                {score === null ? (
                                  <span className="text-slate-300 italic text-[10px]">-</span>
                                ) : (
                                  <span className={`font-mono font-extrabold text-xs ${isTuntas ? "text-emerald-600" : "text-rose-500 font-black"}`}>
                                    {score}
                                    <span className="text-[8.5px] font-extrabold uppercase ml-1 px-1 py-0.5 rounded-sm" style={{ backgroundColor: isTuntas ? '#ecfdf5' : '#fff1f2' }}>
                                      {isTuntas ? "T" : "R"}
                                    </span>
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {/* Overall Average Row */}
                      <tr className="bg-slate-50 font-extrabold border-t-2 border-slate-200/60">
                        <td className="py-3 px-4 text-indigo-900 text-[10.5px] uppercase tracking-wider">
                          RATA-RATA AKUMULATIF
                        </td>
                        {selectedIndividualSiswaIds.map(id => {
                          const avg = getStudentOverallAvg(id);
                          return (
                            <td key={id} className={`py-3 px-3 text-center font-mono font-black text-sm ${avg >= 75 ? "text-indigo-700" : "text-rose-600"}`}>
                              {avg > 0 ? avg : "-"}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : selectedIndividualSiswaId !== "all" ? (
            /* Personal Student Progress detailed breakdown view */
            <div className="space-y-6">
              {/* 1. STUDENT PROFILE CARD SUMMARY */}
              <div id="individual-student-profile-header" className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center font-black text-indigo-700 text-lg shadow-xs border border-indigo-200 uppercase">
                    {currentIndividualSiswa?.nama.charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">{currentIndividualSiswa?.nama}</h3>
                      <span className="text-[10px] font-mono text-slate-500">
                        · {currentIndividualSiswa?.nisn}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-500 font-sans mt-0.5">
                      Siswa Kelas <b>{currentIndividualSiswa?.kelas} ({currentIndividualSiswa?.paralel})</b> • Beragama <b>{currentIndividualSiswa?.agama || "Islam"}</b>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <div className="bg-white border border-slate-200 rounded-lg px-4 py-2 text-center min-w-[90px] shadow-xs">
                    <span className="text-[9px] text-slate-400 font-black uppercase tracking-wider block">Target KKTP</span>
                    <span className="text-sm font-black text-slate-900 font-mono">75</span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg px-4 py-2 text-center min-w-[90px] shadow-xs">
                    <span className="text-[9px] text-slate-400 font-black uppercase tracking-wider block">Rata-rata</span>
                    <span className={`text-sm font-black font-mono ${indv.overallAvg >= 75 ? "text-emerald-600" : "text-rose-500"}`}>
                      {indv.overallAvg > 0 ? indv.overallAvg : "-"}
                    </span>
                  </div>
                  <div className="bg-indigo-50/30 border border-indigo-200/60 rounded-lg px-4 py-2 text-center min-w-[100px] shadow-xs">
                    <span className="text-[9px] text-indigo-500 font-black uppercase tracking-wider block">Ranking Rombel</span>
                    <span className="text-sm font-black text-indigo-700 font-mono">
                      #{indv.rank} <span className="text-[10px] text-indigo-400 font-sans">dari {filteredSiswa.length}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. KPI BANNER METRICS */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="border border-emerald-200 bg-emerald-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Mata Pelajaran Tuntas</span>
                    <h3 className="text-2xl font-black text-emerald-800 leading-none">{indv.tuntasCount} Mapel</h3>
                    <p className="text-[10px] text-emerald-600 font-semibold font-sans">Memenuhi Kriteria Ketuntasan Minimum</p>
                  </div>
                  <div className="p-3 bg-emerald-100/60 rounded-lg text-emerald-700">
                    <CheckCircle className="w-6 h-6" />
                  </div>
                </div>

                <div className="border border-rose-200 bg-rose-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Perlu Intervensi</span>
                    <h3 className="text-2xl font-black text-rose-800 leading-none">{indv.bimbinganCount} Mapel</h3>
                    <p className="text-[10px] text-rose-500 font-semibold font-sans">Nilai di bawah KKTP masing-masing mapel</p>
                  </div>
                  <div className="p-3 bg-rose-100/60 rounded-lg text-rose-700">
                    <HelpCircle className="w-6 h-6" />
                  </div>
                </div>

                <div className="border border-indigo-200 bg-indigo-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">Status Evaluasi</span>
                    <h3 className="text-xl font-black text-indigo-800 leading-none">
                      {indv.overallAvg >= 75 ? "Sangat Baik" : "Bimbingan Khusus"}
                    </h3>
                    <p className="text-[10px] text-indigo-500 font-semibold font-sans">Apresiasi grafik perkembangan belajar</p>
                  </div>
                  <div className="p-3 bg-indigo-100/60 rounded-lg text-indigo-700">
                    <Award className="w-6 h-6" />
                  </div>
                </div>
              </div>

              {/* 3. CHARTS AND DETAILS TABLE */}
              <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
                {/* Subject Chart Bar col-span-2 */}
                <div className="xl:col-span-2 border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs bg-white">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">Visualisasi Nilai Per Mata Pelajaran</h3>
                    <p className="text-[10px] text-slate-400">Menyajikan komparasi prestasi belajar {currentIndividualSiswa?.nama}</p>
                  </div>
                  
                  {studentMapelChartData.length === 0 ? (
                    <div className="h-64 flex flex-col items-center justify-center p-4 text-center text-slate-400 italic text-[11px] min-h-[260px]">
                      Belum ada nilai yang terinput untuk siswa ini.
                    </div>
                  ) : (
                    <div className="h-64 sm:h-72 w-full text-xs font-semibold">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={studentMapelChartData} margin={{ top: 5, right: 10, left: -25, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis 
                            dataKey="name" 
                            stroke="#94a3b8" 
                            tickLine={false}
                            style={{ fill: '#64748b', fontWeight: 'bold' }}
                          />
                          <YAxis 
                            domain={[0, 100]} 
                            stroke="#94a3b8" 
                            tickLine={false}
                            style={{ fill: '#64748b' }}
                          />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#1e293b', borderRadius: '8px', border: 'none', color: '#f8fafc' }}
                            labelStyle={{ fontWeight: 'extrabold', color: '#38bdf8', marginBottom: '4px' }}
                          />
                          <ReferenceLine y={75} stroke="#10b981" strokeDasharray="3 3" label={{ value: 'KKTP', fill: '#10b981', fontSize: 9, position: 'insideTopLeft' }} />
                          <Bar dataKey="Nilai Akhir" radius={[4, 4, 0, 0]} barSize={16}>
                            {studentMapelChartData.map((entry: any, index: number) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Subject details table col-span-3 */}
                <div className="xl:col-span-3 border border-slate-200 rounded-xl p-4 space-y-4 overflow-x-auto shadow-xs bg-white">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">Uraian Detil Perolehan Nilai</h3>
                    <p className="text-[10px] text-slate-400 font-sans">Laporan transkrip nilai per Tujuan Pembelajaran (TP) mandiri</p>
                  </div>

                  <table className="w-full text-left border-collapse text-[10.5px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 font-sans tracking-wide uppercase font-black text-[9px]">
                        <th className="py-2.5 px-2">Mata Pelajaran</th>
                        <th className="py-2.5 px-2 text-center">Rincian TP & Skor</th>
                        <th className="py-2.5 px-2 text-center">NON-TES</th>
                        <th className="py-2.5 px-2 text-center">TES</th>
                        <th className="py-2.5 px-2 text-center">NILAI AKHIR</th>
                        <th className="py-2.5 px-2 text-center">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {indv.details.map(item => {
                        const isNoGrades = item.finalScore === null;
                        return (
                          <tr key={item.mapel.id} className="hover:bg-slate-50/50 transition-colors uppercase">
                            <td className="py-2.5 px-2 font-semibold text-slate-800">
                              <div className="leading-tight">{item.mapel.nama}</div>
                              <span className="text-[8px] bg-indigo-50 text-indigo-700 font-black px-1.5 py-0.5 rounded border border-indigo-100 whitespace-nowrap mt-1 inline-block">{item.mapel.kode}</span>
                            </td>
                            <td className="py-2.5 px-2">
                              {item.tpGrades.length === 0 ? (
                                <div className="text-[10px] text-slate-400 italic text-center">Belum ada TP dinilai</div>
                              ) : (
                                <div className="flex flex-wrap gap-1 justify-center max-w-[190px] mx-auto">
                                  {item.tpGrades.map((g, idx) => (
                                    <span 
                                      key={idx} 
                                      title={g.tp.deskripsi}
                                      className={`px-1.5 py-0.5 rounded-sm text-[9px] font-mono font-bold ${
                                        g.score >= item.kktpThreshold ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-rose-50 text-rose-700 border border-rose-100"
                                      }`}
                                    >
                                      {g.tp.kode}:<span className="font-extrabold">{g.score}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-slate-600 font-mono">
                              {item.nonTes !== undefined ? item.nonTes : "-"}
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-slate-600 font-mono">
                              {item.tes !== undefined ? item.tes : "-"}
                            </td>
                            <td className="py-2.5 px-2 text-center font-black font-mono">
                              {isNoGrades ? (
                                <span className="text-slate-400">-</span>
                              ) : (
                                <span className={item.finalScore! >= item.kktpThreshold ? "text-emerald-600" : "text-rose-500"}>
                                  {Math.round(item.finalScore! * 10) / 10}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {isNoGrades ? (
                                <span className="bg-slate-100 text-slate-400 font-bold px-1.5 py-0.5 rounded text-[8.5px]">BELUM ADA</span>
                              ) : item.finalScore! >= item.kktpThreshold ? (
                                <span className="bg-emerald-100 text-emerald-700 font-black px-1.5 py-0.5 rounded text-[8px]">TUNTAS</span>
                              ) : (
                                <span className="bg-rose-100 text-rose-700 font-black px-1.5 py-0.5 rounded text-[8px]">REMEDIAL</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* DETAILED TP ACHIEVEMENT BAR CHART FOR SELECTED STUDENT */}
              <div id="individual-student-tp-chart-panel" className="border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs bg-white">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">Visualisasi Capaian Nilai per Tujuan Pembelajaran (TP)</h3>
                    <p className="text-[10px] text-slate-400 font-sans">Menunjukkan capaian pemahaman kompetensi siswa pada setiap indikator TP (KKTP: 75)</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1 text-[9px] font-bold text-slate-500">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block"></span> Tuntas (&ge;75)
                    </span>
                    <span className="flex items-center gap-1 text-[9px] font-bold text-slate-500">
                      <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block"></span> Perlu Bimbingan (&lt;75)
                    </span>
                  </div>
                </div>
                
                {studentTpChartData.length === 0 ? (
                  <div className="h-64 flex flex-col items-center justify-center p-4 text-center text-slate-400 italic text-[11px] min-h-[260px]">
                    Belum ada nilai TP yang terinput untuk siswa ini.
                  </div>
                ) : (
                  <div className="h-64 sm:h-72 w-full text-xs font-semibold">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={studentTpChartData} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis 
                          dataKey="name" 
                          stroke="#94a3b8" 
                          tickLine={false}
                          style={{ fill: '#64748b', fontWeight: 'bold', fontSize: '9px' }}
                        />
                        <YAxis 
                          domain={[0, 100]} 
                          stroke="#94a3b8" 
                          tickLine={false}
                          style={{ fill: '#64748b' }}
                        />
                        <Tooltip 
                          content={({ active, payload }) => {
                            if (active && payload && payload.length) {
                              const data = payload[0].payload;
                              return (
                                <div className="bg-slate-800 p-2.5 rounded-lg text-slate-100 max-w-xs text-[10.5px] space-y-1 shadow-md border-0">
                                  <p className="font-extrabold text-sky-400">{data.mapelName}</p>
                                  <p className="font-bold text-slate-200 uppercase">{data.tpKode}</p>
                                  <p className="font-sans text-slate-300 leading-tight border-b border-slate-700 pb-1.5 mb-1.5">{data.tpDesc}</p>
                                  <p className="font-mono font-bold text-slate-200">
                                    Skor Capaian: <span className={data.Nilai >= (data.kktp ?? 75) ? "text-emerald-400 font-black" : "text-rose-400 font-black"}>{data.Nilai}</span> / 100
                                  </p>
                                  <p className="text-[9.5px] font-extrabold flex items-center gap-1.5">
                                    Status: 
                                    <span className={`px-1.5 py-0.5 rounded-sm font-black text-[8px] ${
                                      data.Nilai >= (data.kktp ?? 75) ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                                    }`}>
                                      {data.Nilai >= (data.kktp ?? 75) ? "TUNTAS KKTP" : "REMEDIAL / BIMBINGAN"}
                                    </span>
                                  </p>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        <ReferenceLine y={75} stroke="#10b981" strokeDasharray="3 3" strokeWidth={1} label={{ value: 'Ambang KKTP (75)', fill: '#10b981', fontSize: 9, position: 'insideTopLeft', fontWeight: 'bold' }} />
                        <Bar dataKey="Nilai" radius={[4, 4, 0, 0]} barSize={28}>
                          {studentTpChartData.map((entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* 4. COMPREHENSIVE RECOMMENDATION CARD */}
              <div id="individual-student-evaluation-panel" className="bg-gradient-to-r from-indigo-50 to-indigo-100/15 border border-indigo-200 p-5 rounded-xl space-y-2">
                <span className="text-[10.5px] uppercase font-black tracking-wider text-indigo-700 flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-indigo-600" /> Rekomendasi Bimbingan & Catatan Perkembangan Mandiri
                </span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-sans">
                  Siswa bernama <b className="uppercase text-slate-800">{currentIndividualSiswa?.nama}</b> secara akumulatif mendapatkan nilai rata-rata sebesar <b className="font-mono text-indigo-800">{indv.overallAvg}</b> dari program rujukan Tujuan Pembelajaran (TP) Kurikulum Merdeka. 
                  {indv.overallAvg >= 75 
                    ? " Hebat! Siswa telah menguasai kompetensi dasar di atas ambang minimal yang ditentukan. Teruskan pembelajaran aktif dan dorong minat belajarnya pada ranah literasi dan numerasi kelas berjalan."
                    : " Perhatian khusus diperlukan. Kami merekomendasikan guru wali kelas serta pengampu mata pelajaran terkait berkolaborasi menjadwalkan program pendampingan remedial di luar rombel belajar demi pemahaman Tujuan Pembelajaran (TP) dasar yang belum tuntas."}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* TOP KPI BANNER CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="border border-emerald-200 bg-emerald-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Persentase Ketuntasan</span>
                    <h3 className="text-2xl font-black text-emerald-800 leading-none">{kktpStats.tuntasPercent}%</h3>
                    <p className="text-[10px] text-emerald-600 font-semibold font-sans">Mencapai Target Minimum KKTP (&ge; 75)</p>
                  </div>
                  <div className="p-3 bg-emerald-100/60 rounded-lg text-emerald-700">
                    <CheckCircle className="w-6 h-6" />
                  </div>
                </div>

                <div className="border border-rose-200 bg-rose-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Perlu Intervensi</span>
                    <h3 className="text-2xl font-black text-rose-800 leading-none">{kktpStats.bimbinganPercent}%</h3>
                    <p className="text-[10px] text-rose-500 font-semibold font-sans">Memerlukan bimbingan/remedial</p>
                  </div>
                  <div className="p-3 bg-rose-100/60 rounded-lg text-rose-700">
                    <HelpCircle className="w-6 h-6" />
                  </div>
                </div>

                <div className="border border-indigo-200 bg-indigo-50/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">Rata-Rata Kelas</span>
                    <h3 className="text-2xl font-black text-indigo-800 leading-none">
                      {(mapelAverages.reduce((sum, item) => sum + item.average, 0) / (mapelAverages.length || 1)).toFixed(1)}
                    </h3>
                    <p className="text-[10px] text-indigo-500 font-semibold font-sans">Akumulasi prestasi belajar rombel</p>
                  </div>
                  <div className="p-3 bg-indigo-100/60 rounded-lg text-indigo-700">
                    <Award className="w-6 h-6" />
                  </div>
                </div>
              </div>

              {/* GRAPHS GRID PANEL */}
              <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
                {/* 1. TREND OVER TIME LINE CHART (col-span-3) */}
                <div className="xl:col-span-3 border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3 gap-3">
                    <div>
                      <h3 className="text-xs font-bold text-slate-800">
                        {chartMode === "semester" 
                          ? `Tren Rata-Rata Nilai per Mata Pelajaran Selama Satu Semester - Kelas ${activeKelas}`
                          : chartMode === "mapel"
                          ? `Tren Perkembangan Nilai per Tujuan Pembelajaran (TP) - Kelas ${activeKelas}`
                          : `Komparasi Perkembangan Nilai per Siswa - Kelas ${activeKelas}`}
                      </h3>
                      <p className="text-[10px] text-slate-400">
                        {chartMode === "semester"
                          ? "Perkembangan rata-rata kelas dari Formatif (TP), Sumatif Tengah, Sumatif Akhir, hingga Nilai Rapor."
                          : chartMode === "mapel" 
                          ? "Kenaikan/penurunan rata-rata nilai kelas per mata pelajaran berdasarkan Tujuan Pembelajaran (TP)." 
                          : "Perbandingan tren nilai antar siswa terpilih untuk evaluasi personal secara mendalam."}
                      </p>
                    </div>
                    {/* Mode Toggles */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start">
                      <button
                        type="button"
                        onClick={() => setChartMode("semester")}
                        className={`px-3 py-1 rounded-md text-[10px] font-black transition-all cursor-pointer ${
                          chartMode === "semester"
                            ? "bg-white text-emerald-800 shadow-xs"
                            : "text-slate-500 hover:text-emerald-700"
                        }`}
                      >
                        Tren Semester
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode("mapel")}
                        className={`px-3 py-1 rounded-md text-[10px] font-black transition-all cursor-pointer ${
                          chartMode === "mapel"
                            ? "bg-white text-slate-800 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Tren per TP
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode("siswa")}
                        className={`px-3 py-1 rounded-md text-[10px] font-black transition-all cursor-pointer ${
                          chartMode === "siswa"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-500 hover:text-indigo-600"
                        }`}
                      >
                        Komparasi Siswa
                      </button>
                    </div>
                  </div>

                  {/* Dynamic Siswa Selection Area if mode is 'siswa' */}
                  {chartMode === "siswa" && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3 transition-all text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {/* Mapel selector within student mode */}
                        <div className="flex items-center gap-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Mata Pelajaran:</label>
                          <select
                            className="bg-white border border-slate-200 rounded px-2 py-1 text-[11px] font-bold text-slate-700 outline-none"
                            value={comparisonMapelId}
                            onChange={e => setComparisonMapelId(e.target.value)}
                          >
                            <option value="semua">Semua Pelajaran (Rata-rata)</option>
                            {activeClassMapels.map(m => (
                              <option key={m.id} value={m.id}>{m.nama}</option>
                            ))}
                          </select>
                        </div>

                        {/* Quick Selection Actions */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedSiswaIds(filteredSiswa.map(s => s.id))}
                            className="px-2 py-0.5 border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-bold text-slate-600 rounded transition-colors cursor-pointer"
                          >
                            Pilih Semua
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedSiswaIds([])}
                            className="px-2 py-0.5 border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-bold text-slate-600 rounded transition-colors cursor-pointer"
                          >
                            Hapus Semua
                          </button>
                        </div>
                      </div>

                      {/* Filtered Student Checkboxes */}
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                        {filteredSiswa.map((s) => {
                          const isChecked = selectedSiswaIds.includes(s.id);
                          return (
                            <label
                              key={s.id}
                              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer select-none transition-all text-[10px] font-bold ${
                                isChecked
                                  ? "bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs"
                                  : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:border-slate-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="w-3 h-3 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedSiswaIds(prev => prev.filter(id => id !== s.id));
                                  } else {
                                    setSelectedSiswaIds(prev => [...prev, s.id]);
                                  }
                                }}
                              />
                              <span className="uppercase">{s.nama}</span>
                            </label>
                          );
                        })}
                        {filteredSiswa.length === 0 && (
                          <div className="text-slate-400 italic text-[10px] py-1">Tidak ada siswa di rombel aktif.</div>
                        )}
                      </div>
                    </div>
                  )}

                  {chartMode === "siswa" && selectedSiswaIds.length === 0 ? (
                    <div className="h-64 sm:h-72 w-full flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4">
                      <Users className="w-8 h-8 mb-2 text-slate-400" />
                      <p className="text-xs font-bold text-slate-700">Tidak ada siswa yang dipilih</p>
                      <p className="text-[10px] mt-0.5 text-slate-500 font-sans">Berikan tanda centang pada nama siswa di atas untuk melihat data perkembangan performa belajarnya.</p>
                    </div>
                  ) : (
                    <div className="h-64 sm:h-72 w-full text-xs font-semibold">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart 
                          data={chartMode === "semester" ? semesterTrendData : (chartMode === "mapel" ? trendData : siswaTrendData)} 
                          margin={{ top: 5, right: 10, left: -25, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis 
                            dataKey="name" 
                            stroke="#94a3b8" 
                            tickLine={false}
                            style={{ fill: '#64748b', fontWeight: 'bold' }}
                          />
                          <YAxis 
                            domain={[50, 100]} 
                            stroke="#94a3b8" 
                            tickLine={false}
                            style={{ fill: '#64748b' }}
                          />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#1e293b', borderRadius: '8px', border: 'none', color: '#f8fafc' }}
                            labelStyle={{ fontWeight: 'extrabold', color: '#38bdf8', marginBottom: '4px' }}
                            cursor={{ stroke: '#cbd5e1', strokeWidth: 1 }}
                          />
                          <Legend 
                            verticalAlign="bottom" 
                            height={36} 
                            iconType="circle"
                            iconSize={8}
                            wrapperStyle={{ fontSize: '10px', paddingTop: '11px' }}
                          />
                          {chartMode === "semester" ? (
                            activeClassMapels.map((m, idx) => {
                              const hasMapelData = semesterTrendData.some(d => d[m.nama] !== undefined);
                              if (!hasMapelData) return null;
                              return (
                                <Line
                                  key={m.id}
                                  type="monotone"
                                  dataKey={m.nama}
                                  stroke={colorsPalette[idx % colorsPalette.length]}
                                  strokeWidth={2.5}
                                  activeDot={{ r: 6 }}
                                  dot={{ r: 3, strokeWidth: 1 }}
                                />
                              );
                            })
                          ) : chartMode === "mapel" ? (
                            activeClassMapels.map((m, idx) => {
                              const hasMapelData = trendData.some(d => d[m.nama] !== undefined);
                              if (!hasMapelData) return null;
                              return (
                                <Line
                                  key={m.id}
                                  type="monotone"
                                  dataKey={m.nama}
                                  stroke={colorsPalette[idx % colorsPalette.length]}
                                  strokeWidth={2.5}
                                  activeDot={{ r: 6 }}
                                  dot={{ r: 3, strokeWidth: 1 }}
                                />
                              );
                            })
                          ) : (
                            selectedSiswaIds.map((id, idx) => {
                              const s = filteredSiswa.find(item => item.id === id);
                              if (!s) return null;
                              return (
                                <Line
                                  key={s.id}
                                  type="monotone"
                                  dataKey={s.nama}
                                  stroke={colorsPalette[idx % colorsPalette.length]}
                                  strokeWidth={2.5}
                                  activeDot={{ r: 6 }}
                                  dot={{ r: 3, strokeWidth: 1 }}
                                />
                              );
                            })
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* 2. OVERALL SUBJECT AVERAGES BAR CHART (col-span-2) */}
                <div className="xl:col-span-2 border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <h3 className="text-xs font-bold text-slate-800">Capaian Rata-Rata Mata Pelajaran</h3>
                      <p className="text-[10px] text-slate-400 font-sans">Komparasi nilai rata-rata mata pelajaran saat ini</p>
                    </div>
                  </div>

                  <div className="h-64 sm:h-72 w-full text-xs font-semibold">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={mapelAverages} layout="vertical" margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                        <XAxis 
                          type="number" 
                          domain={[0, 100]} 
                          stroke="#94a3b8"
                          tickLine={false}
                          style={{ fill: '#64748b' }}
                        />
                        <YAxis 
                          dataKey="kode" 
                          type="category" 
                          stroke="#94a3b8"
                          tickLine={false}
                          style={{ fill: '#64748b', fontWeight: 'bold' }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#1e293b', borderRadius: '8px', border: 'none', color: '#f8fafc' }}
                          formatter={(value: any) => [`${value} Poin`, 'Nilai Rata-rata']}
                        />
                        <ReferenceLine x={75} stroke="#10b981" strokeDasharray="3 3" label={{ value: 'KKTP (75)', fill: '#059669', fontSize: 9, position: 'top' }} />
                        <Bar dataKey="average" radius={[0, 4, 4, 0]} barSize={12}>
                          {mapelAverages.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* LIST OF STUDENTS ORDERED BY ACADEMIC PERFORMANCE */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* 1. Quick Info Box: List Siswa dengan Perkembangan Teratas */}
                <div className="border border-slate-200 bg-slate-50/30 rounded-xl p-4">
                  <h4 className="text-[11px] font-black uppercase text-slate-600 tracking-wider mb-3 font-sans">Analisis Siswa Berprestasi (Tertinggi)</h4>
                  <div className="space-y-2">
                    {kktpStats.studentGradesList.slice(0, 3).map((std, i) => (
                      <div key={std.id} className="bg-white rounded border border-slate-100 p-2.5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full flex items-center justify-center bg-emerald-50 text-emerald-700 font-extrabold text-[10px]">{i+1}</span>
                          <span className="font-semibold text-slate-800 uppercase">{std.nama}</span>
                        </div>
                        <span className="font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-mono">{std.avg}</span>
                      </div>
                    ))}
                    {kktpStats.studentGradesList.length === 0 && (
                      <div className="text-slate-400 text-center py-4 text-xs font-sans">Belum ada data nilai tercatat</div>
                    )}
                  </div>
                </div>

                {/* 2. Quick Info Box: List Siswa Butuh Pendampingan */}
                <div className="border border-slate-200 bg-slate-50/30 rounded-xl p-4">
                  <h4 className="text-[11px] font-black uppercase text-slate-600 tracking-wider mb-3 font-sans">Siswa Butuh Pendampingan / Remedial</h4>
                  <div className="space-y-2">
                    {kktpStats.studentGradesList.filter(s => s.status !== "Tuntas").slice(0, 3).map((std) => (
                      <div key={std.id} className="bg-white rounded border border-slate-200 p-2.5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-700 uppercase">{std.nama}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] bg-rose-50 text-rose-700 px-1.5 py-0.5 rounded font-bold font-sans">Intervensi</span>
                          <span className="font-extrabold text-rose-600 bg-rose-50 px-2 py-0.5 rounded text-[11px] font-mono">{std.avg}</span>
                        </div>
                      </div>
                    ))}
                    {kktpStats.studentGradesList.filter(s => s.status !== "Tuntas").length === 0 && (
                      <div className="bg-emerald-50/50 border border-dashed border-emerald-200 text-emerald-800 text-center py-4 rounded text-xs px-2 flex items-center justify-center gap-1.5 font-medium font-sans">
                        <CheckCircle className="w-4 h-4 text-emerald-600" /> Semua siswa telah mencapai target ketuntasan minimum (KKTP)!
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Longitudinal Academic Progress (Kelas I - VI & Lintas Semester) */}
      <div id="longitudinal-history-panel" className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-md font-bold text-slate-800 font-display">
                Perkembangan Lintas Semester &amp; Tahun Ajaran ({currentJenjangMeta.kelasRangeLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-sans">
                Rekam jejak rata-rata nilai dan ketuntasan antar semester pada jenjang {currentJenjangMeta.label} ({longitudinalData.timeline.length} periode tercatat, {longitudinalData.archiveCount} arsip tersimpan).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              id="longitudinal-student-select"
              value={historyStudentKey}
              onChange={(e) => setHistoryStudentKey(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 max-w-[260px]"
            >
              <option value="all">Semua Murid (Rata-rata Sekolah)</option>
              {longitudinalData.studentDirectory.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.nama} (Kls {st.latestKelas}{st.nisn ? ` · ${st.nisn}` : ""})
                </option>
              ))}
            </select>

            {isAdmin && onOpenAcademicManager && !isViewingArchive && (
              <button
                type="button"
                onClick={onOpenAcademicManager}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Kelola Kenaikan &amp; Semester
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 border border-slate-200 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-700 mb-3">
              Grafik Tren Nilai Lintas Periode
            </h3>
            {longitudinalData.timeline.some((t) => t.rataRata !== null) ? (
              <div className="h-60 w-full text-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={longitudinalData.timeline.map((item) => ({
                      name: item.shortLabel,
                      "Rata-Rata Nilai": item.rataRata ?? 0,
                      "Ketuntasan (%)": item.ketuntasan ?? 0
                    }))}
                    margin={{ top: 8, right: 16, left: -16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="name" stroke="#94a3b8" tickLine={false} style={{ fontSize: "10px", fontWeight: "bold" }} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" tickLine={false} style={{ fontSize: "10px" }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#1e293b", borderRadius: "8px", border: "none", color: "#f8fafc", fontSize: "11px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "6px" }} />
                    <ReferenceLine y={75} stroke="#10b981" strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="Rata-Rata Nilai" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="Ketuntasan (%)" stroke="#0d9488" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-52 flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-4">
                <p className="text-xs font-bold text-slate-600">Belum Ada Nilai Lintas Semester</p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-sm">
                  Input nilai semester berjalan dan arsipkan saat pindah semester atau kenaikan kelas untuk membentuk grafik perkembangan Kelas I hingga Kelas VI.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Tabel Riwayat Periode</span>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {longitudinalData.timeline.length} Periode
              </span>
            </div>
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-bold">Periode</th>
                    <th className="px-3 py-2 font-bold">Kelas</th>
                    <th className="px-3 py-2 font-bold text-right">Rata-rata</th>
                    <th className="px-3 py-2 font-bold text-right">Tuntas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {longitudinalData.timeline.map((row) => (
                    <tr key={row.termKey} className={row.isActive ? "bg-indigo-50/40" : "hover:bg-slate-50"}>
                      <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                        {row.shortLabel}
                        {row.isActive && <span className="ml-1.5 text-[10px] font-bold text-indigo-600">· Aktif</span>}
                      </td>
                      <td className="px-3 py-2 text-slate-600 font-semibold">{row.kelasLabel}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-slate-800 tabular-nums">
                        {row.rataRata !== null ? row.rataRata.toFixed(1) : "-"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {row.ketuntasan !== null ? `${row.ketuntasan}%` : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div id="school-guru-split" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Rombel Performance Summary Widget */}
        <div id="school-guru-split-performance" className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 lg:col-span-3 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-md font-bold text-slate-800 flex items-center gap-2 font-display">
                <TrendingUp className="w-5 h-5 text-indigo-600" />
                Ringkasan Performa Rombel & Paralel (Kelas Pintar)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-sans">Analisis hasil belajar real-time per kelompok belajar / rombel pilihan Anda.</p>
            </div>

            {/* Local Dropdown Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-extrabold text-slate-400 font-sans">Kelas:</span>
                <select
                  id="summary-kelas-select"
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 transition-all cursor-pointer"
                  value={summaryKelas}
                  onChange={(e) => setSummaryKelas(e.target.value)}
                >
                  {uniqueKelas.filter(Boolean).map(k => (
                    <option key={k} value={k}>Kelas {k}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-extrabold text-slate-400 font-sans">Paralel:</span>
                <select
                  id="summary-paralel-select"
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 transition-all cursor-pointer"
                  value={summaryParalel}
                  onChange={(e) => setSummaryParalel(e.target.value)}
                >
                  {uniqueParalel.map(p => (
                    <option key={p} value={p}>{p === "Semua" ? "Semua Paralel" : `Paralel ${p}`}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Stats Displays Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Total Siswa & Graded */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Kelompok Belajar</span>
              <div className="my-2">
                <h3 className="text-xl font-black text-slate-800 leading-none font-mono">
                  Kelas {summaryKelas || "-"}-{summaryParalel}
                </h3>
                <span className="text-[10px] text-slate-500 font-sans mt-1.5 block">
                  Total: <b>{rombelStats.totalStudents}</b> siswa ({rombelStats.totalGraded} dinilai)
                </span>
              </div>
              {/* Progress of graded */}
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden mt-1">
                <div 
                  className="bg-indigo-600 h-full transition-all duration-500" 
                  style={{ width: `${rombelStats.totalStudents > 0 ? (rombelStats.totalGraded / rombelStats.totalStudents) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Rata-Rata Rombel */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Rata-Rata Rombel</span>
              <div className="my-2">
                <div className="flex items-baseline gap-1.5">
                  <h3 className="text-3xl font-black text-teal-600 leading-none font-mono">
                    {rombelStats.averageRombelScore}
                  </h3>
                  <span className="text-xs text-slate-400 uppercase font-black font-sans">/ 100</span>
                </div>
                <span className="text-[10px] text-slate-500 font-sans mt-2 block">
                  Target KKTP Minimum: <b className="text-teal-600">75.0</b>
                </span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wide flex items-center gap-1 font-sans">
                {rombelStats.averageRombelScore >= 75 ? (
                  <span className="text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded flex items-center gap-1">
                    <CheckCircle className="w-3 h-3 text-emerald-500" /> Di Atas Target
                  </span>
                ) : rombelStats.averageRombelScore > 0 ? (
                  <span className="text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-amber-500" /> Butuh Perhatian
                  </span>
                ) : (
                  <span className="bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">Belum Ada Nilai</span>
                )}
              </div>
            </div>

            {/* Tingkat Ketuntasan */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Tingkat Ketuntasan</span>
              <div className="my-2">
                <h3 className="text-3xl font-black font-mono leading-none text-indigo-700">
                  {rombelStats.tuntasPercent}%
                </h3>
                <span className="text-[10px] text-slate-500 font-sans mt-2 block">
                  <b>{rombelStats.tuntasList}</b> dari {rombelStats.totalGraded} siswa tuntas belajar
                </span>
              </div>
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden mt-1">
                <div 
                  className="bg-indigo-600 h-full transition-all duration-500" 
                  style={{ width: `${rombelStats.tuntasPercent}%` }}
                />
              </div>
            </div>

            {/* Prestasi Rombel */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Sorotan Siswa</span>
              <div className="my-1.5 space-y-1.5 text-[11px] font-sans">
                {rombelStats.topSiswa ? (
                  <div className="flex items-center justify-between">
                    <div className="truncate flex items-center gap-1 max-w-[120px]">
                      <span className="text-[8.5px] uppercase font-bold text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded">TOP</span>
                      <span className="font-extrabold text-slate-700 uppercase truncate">
                        {rombelStats.topSiswa.nama}
                      </span>
                    </div>
                    <span className="font-bold text-[10.5px] font-mono text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
                      {rombelStats.topSiswa.avg}
                    </span>
                  </div>
                ) : (
                  <div className="text-slate-400 font-medium italic text-[10px]">Belum ada data nilai</div>
                )}

                {rombelStats.lowestSiswa && rombelStats.lowestSiswa.status !== "Tuntas" ? (
                  <div className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between">
                    <div className="truncate flex items-center gap-1 max-w-[120px]">
                      <span className="text-[8.5px] uppercase font-bold text-rose-600 bg-rose-50 px-1 py-0.5 rounded">BIMB</span>
                      <span className="font-extrabold text-slate-700 uppercase truncate">
                        {rombelStats.lowestSiswa.nama}
                      </span>
                    </div>
                    <span className="font-bold text-[10.5px] font-mono text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded shrink-0">
                      {rombelStats.lowestSiswa.avg}
                    </span>
                  </div>
                ) : rombelStats.lowestSiswa ? (
                  <div className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[10px] text-emerald-600">
                    <span className="font-bold flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Semua Tuntas!</span>
                  </div>
                ) : null}
              </div>
              <span className="text-[9px] text-slate-400 italic font-sans block mt-1">Berdasarkan rerata semua mapel</span>
            </div>
          </div>

          {/* Simple list of student progress inside selected group */}
          {rombelStats.studentGrades.length > 0 && (
            <div className="pt-2">
              <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-2 flex items-center gap-1.5 font-sans">
                <Users className="w-3.5 h-3.5 text-slate-400" /> Capaian Siswa Terdaftar (Urutan Prestasi)
              </h4>
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pr-1 py-1">
                {rombelStats.studentGrades.map((std, index) => {
                  const isTuntas = std.status === "Tuntas";
                  return (
                    <div 
                      key={std.id} 
                      className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                        isTuntas 
                          ? "bg-emerald-50/50 border-emerald-200 text-emerald-900" 
                          : "bg-rose-50/50 border-rose-200 text-rose-900"
                      }`}
                    >
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center font-extrabold text-[9px] ${
                        isTuntas ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                      }`}>
                        {index + 1}
                      </span>
                      <span className="font-bold uppercase tracking-wide text-[10.5px] max-w-[120px] truncate font-sans">{std.nama}</span>
                      <span className={`font-black font-mono text-[11px] px-1.5 py-0.5 rounded ${
                        isTuntas ? "bg-emerald-100 text-emerald-950" : "bg-rose-100 text-rose-950"
                      }`}>
                        {std.avg}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Profil Sekolah Card */}
        <div id="school-profile-card" className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 mb-4">
            <h2 className="text-md font-bold text-slate-800 flex items-center gap-2 font-display">
              <School className="w-5 h-5 text-indigo-600" />
              Profil Sekolah
            </h2>
            {isAdmin && !isViewingArchive && (
              <div className="flex items-center gap-3">
                {onOpenAcademicManager && (
                  <button
                    type="button"
                    onClick={onOpenAcademicManager}
                    className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
                  >
                    Kelola Tahun Ajaran &amp; Kenaikan Kelas
                  </button>
                )}
                <button
                  id="edit-school-btn"
                  onClick={() => {
                    if (isEditingSchool) {
                      handleCancelEditSchool();
                    } else {
                      schoolEditSnapshotRef.current = { ...db.sekolah };
                      setSekolahForm({ ...db.sekolah });
                      setIsEditingSchool(true);
                    }
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap cursor-pointer"
                >
                  {isEditingSchool ? "Batalkan" : "Edit Profil"}
                </button>
              </div>
            )}
          </div>

          {!isEditingSchool ? (
            <div className="space-y-4">
              {!hasSchoolProfile && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-extrabold text-amber-900">
                      Profil Sekolah Belum Terisi
                    </p>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      Lakukan <strong>Sinkronisasi Dapodik / Tarik Data</strong> agar nama sekolah, NPSN, alamat, dan kepala sekolah terisi otomatis, atau isi manual melalui Edit Profil.
                    </p>
                  </div>
                  {isAdmin && onNavigateToDapodik && !isViewingArchive && (
                    <button
                      type="button"
                      onClick={onNavigateToDapodik}
                      className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Tarik Data Dapodik
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 text-sm text-slate-700">
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Nama Sekolah</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.namaSekolah || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">NPSN</span>
                  <span className="font-semibold text-slate-800 font-mono tabular-nums">{db.sekolah.npsn || "-"}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="block text-xs font-medium text-slate-400 uppercase">Alamat Sekolah</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.alamatSekolah || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Kecamatan</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.kecamatan || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Kabupaten/Kota</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.kabupatenKota || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Nomor Statistik Sekolah (NSS)</span>
                  <span className="font-semibold text-slate-800 font-mono tabular-nums">{db.sekolah.nss || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Provinsi</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.provinsi || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Website Resmi</span>
                  <span className="font-semibold text-indigo-600 font-mono text-xs">{db.sekolah.website || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">E-Mail Sekolah</span>
                  <span className="font-semibold text-indigo-600 font-mono text-xs">{db.sekolah.email || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Tahun Pelajaran</span>
                  <span className="font-bold text-teal-600 tabular-nums">{db.sekolah.tahunPelajaran || "2025/2026"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Semester</span>
                  <span className="font-bold text-teal-600">{db.sekolah.semester || "1 (Ganjil)"}</span>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Kepala Sekolah</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.namaKepalaSekolah || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">NIP Kepala Sekolah</span>
                  <span className="font-semibold text-slate-800 font-mono text-xs tabular-nums">{db.sekolah.nipKepalaSekolah || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Pemerintah Daerah / Yayasan</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.pemerintahDaerah || (db.sekolah.kabupatenKota ? `PEMERINTAH ${db.sekolah.kabupatenKota.toUpperCase()}` : "-")}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Nama Dinas Pendidikan</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.namaDinas || "-"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Status / Jenis Sekolah</span>
                  <span className="font-semibold text-slate-800">{db.sekolah.jenisSekolah || "Negeri"}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 uppercase">Warna Branding</span>
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800 mt-0.5">
                    <span 
                      className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" 
                      style={{ backgroundColor: db.sekolah.primaryColor || "#4f46e5" }}
                    />
                    <span className="font-mono text-xs text-slate-600 uppercase font-bold">{db.sekolah.primaryColor || "#4f46e5"}</span>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <form id="school-edit-form" onSubmit={handleSaveSchool} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Nama Sekolah</label>
                  <input
                    type="text"
                    required
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.namaSekolah}
                    onChange={e => handleSekolahFormChange({ namaSekolah: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">NPSN</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.npsn}
                    onChange={e => handleSekolahFormChange({ npsn: e.target.value })}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-500 mb-1">Alamat Sekolah</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.alamatSekolah}
                    onChange={e => handleSekolahFormChange({ alamatSekolah: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Kode Pos</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.kodePos}
                    onChange={e => handleSekolahFormChange({ kodePos: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">NSS</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.nss}
                    onChange={e => handleSekolahFormChange({ nss: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Kelurahan/Desa</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.desaKelurahan}
                    onChange={e => handleSekolahFormChange({ desaKelurahan: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Kecamatan</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.kecamatan}
                    onChange={e => handleSekolahFormChange({ kecamatan: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Kabupaten/Kota</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.kabupatenKota}
                    onChange={e => handleSekolahFormChange({ kabupatenKota: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Provinsi</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.provinsi}
                    onChange={e => handleSekolahFormChange({ provinsi: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Website Resmi</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500 font-mono"
                    value={sekolahForm.website || ""}
                    onChange={e => handleSekolahFormChange({ website: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">E-Mail Sekolah</label>
                  <input
                    type="email"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500 font-mono"
                    value={sekolahForm.email || ""}
                    onChange={e => handleSekolahFormChange({ email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Tahun Pelajaran</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500 font-bold text-teal-600"
                    placeholder="e.g. 2025/2026"
                    value={sekolahForm.tahunPelajaran || ""}
                    onChange={e => handleSekolahFormChange({ tahunPelajaran: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Semester Aktif</label>
                  <select
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500 font-bold"
                    value={sekolahForm.semester || "1 (Ganjil)"}
                    onChange={e => handleSekolahFormChange({ semester: e.target.value })}
                  >
                    <option value="1 (Ganjil)">1 (Ganjil)</option>
                    <option value="2 (Genap)">2 (Genap)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Nama Kepala Sekolah</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.namaKepalaSekolah}
                    onChange={e => handleSekolahFormChange({ namaKepalaSekolah: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">NIP Kepala Sekolah</label>
                  <input
                    type="text"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.nipKepalaSekolah}
                    onChange={e => handleSekolahFormChange({ nipKepalaSekolah: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Pemerintah Daerah / Yayasan (Kop)</label>
                  <input
                    type="text"
                    placeholder="e.g. PEMERINTAH KABUPATEN ..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.pemerintahDaerah || ""}
                    onChange={e => handleSekolahFormChange({ pemerintahDaerah: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Nama Dinas Pendidikan (Kop)</label>
                  <input
                    type="text"
                    placeholder="e.g. DINAS PENDIDIKAN"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                    value={sekolahForm.namaDinas || ""}
                    onChange={e => handleSekolahFormChange({ namaDinas: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Jenis Sekolah</label>
                  <select
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500 font-semibold"
                    value={sekolahForm.jenisSekolah || "Negeri"}
                    onChange={e => handleSekolahFormChange({ jenisSekolah: e.target.value as "Negeri" | "Swasta" })}
                  >
                    <option value="Negeri">Negeri</option>
                    <option value="Swasta">Swasta</option>
                  </select>
                </div>

                <div className="md:col-span-2 border-t border-slate-200 pt-4 mt-2">
                  <div className="flex items-center gap-2 mb-2">
                    <Palette className="w-4 h-4 text-indigo-600" />
                    <span className="font-bold text-xs text-slate-700 uppercase tracking-wide">Warna Branding Aplikasi</span>
                  </div>
                  <p className="text-xs text-slate-400 mb-3 font-sans">
                    Ubah warna tema utama aplikasi untuk disesuaikan dengan warna resmi logo sekolah Anda.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                    {/* Native color picker */}
                    <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-2 shrink-0">
                      <input
                        type="color"
                        id="brand-primary-color-picker"
                        className="w-10 h-10 border border-slate-300 rounded cursor-pointer p-0 bg-transparent"
                        value={sekolahForm.primaryColor || "#4f46e5"}
                        onChange={e => handleSekolahFormChange({ primaryColor: e.target.value })}
                      />
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase leading-none mb-1">Pilih Warna</span>
                        <input
                          type="text"
                          maxLength={7}
                          className="w-20 font-mono text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-center outline-none focus:border-indigo-500 uppercase"
                          value={sekolahForm.primaryColor || "#4f46e5"}
                          onChange={e => {
                            let val = e.target.value;
                            if (!val.startsWith("#") && val.trim().length > 0) {
                              val = "#" + val;
                            }
                            handleSekolahFormChange({ primaryColor: val });
                          }}
                        />
                      </div>
                    </div>

                    {/* Quick Presets */}
                    <div className="w-full">
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Preset Warna Populer:</span>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { name: "Indigo (Bawaan)", hex: "#4f46e5" },
                          { name: "Ocean Blue", hex: "#0284c7" },
                          { name: "Teal Green", hex: "#0d9488" },
                          { name: "Classic Navy", hex: "#1e3a8a" },
                          { name: "Forest Green", hex: "#15803d" },
                          { name: "Burgundy Red", hex: "#991b1b" },
                          { name: "Amber Orange", hex: "#d97706" },
                          { name: "Slate Dark", hex: "#334155" }
                        ].map(preset => {
                          const isActive = (sekolahForm.primaryColor || "#4f46e5").toLowerCase() === preset.hex.toLowerCase();
                          return (
                            <button
                              key={preset.hex}
                              type="button"
                              onClick={() => handleSekolahFormChange({ primaryColor: preset.hex })}
                              className={`group relative flex items-center justify-center w-7 h-7 rounded-full border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                                isActive 
                                  ? "border-slate-800 ring-2 ring-slate-400 ring-offset-1 scale-105" 
                                  : "border-slate-300"
                              }`}
                              title={preset.name}
                            >
                              <span className="w-5 h-5 rounded-full" style={{ backgroundColor: preset.hex }} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-[11px] font-semibold text-emerald-700">
                  Setiap perubahan otomatis tersimpan &amp; tersinkron ke cloud.
                </span>
                <div className="flex justify-end gap-2">
                  <button
                    id="cancel-school-btn"
                    type="button"
                    onClick={handleCancelEditSchool}
                    className="px-4 py-2 text-xs font-semibold text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Batalkan
                  </button>
                  <button
                    id="save-school-btn"
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 cursor-pointer shadow-xs"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Profil Guru & Sim Logs Card */}
        <div id="sim-guru-card" className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-4">
          <h2 className="text-md font-bold text-slate-800 border-b border-slate-100 pb-4 flex items-center gap-2 font-display">
            <Users className="w-5 h-5 text-teal-600" />
            Integrasi Multi-Perangkat
          </h2>

          <div className="space-y-3">
            <p className="text-xs text-slate-500 leading-normal">
              Aplikasi ini menyinkronkan data antar guru di sekolah secara real-time saat perangkat terhubung ke server.
            </p>

            <button
              id="trigger-sim-sync-btn"
              onClick={triggerSimulation}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Perbarui Sinkronisasi Guru
            </button>
          </div>

          <div className="rounded-lg bg-slate-900 text-slate-300 font-mono text-[11px] p-3 h-32 overflow-y-auto space-y-1">
            <p className="text-slate-500 border-b border-slate-800 pb-1 mb-1">SINKRONISASI AKTIVITAS LOGS</p>
            {simulatedLogs.map((log, index) => (
              <div key={index} className="flex gap-1">
                <span className="text-teal-400 font-bold">&gt;</span>
                <span>{log}</span>
              </div>
            ))}
          </div>

          <div className="text-[10px] text-slate-400 text-center leading-tight">
            Sinkronisasi otomatis ke cloud server aktif secara periodik.
          </div>
        </div>
      </div>

      {/* Overview Panduan Panel */}
      <div id="quick-guide-panel" className="bg-indigo-50 rounded-xl border border-indigo-100 p-6">
        <h3 className="text-sm font-bold text-indigo-900 mb-2 font-display flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600" />
          Alur Pengisian Raport Kurikulum Merdeka:
        </h3>
        <ol className="list-decimal pl-5 text-xs text-indigo-950/80 space-y-1.5 font-sans leading-relaxed">
          <li>Pastikan <b>Data Guru</b> &amp; <b>Data Siswa</b> sudah terdaftar secara lengkap untuk cetak cover rapor.</li>
          <li>Atur daftar <b>Mata Pelajaran</b> serta tentukan <b>Tujuan Pembelajaran (TP)</b> untuk kelas Anda.</li>
          <li>Masuk ke menu <b>Input Nilai</b> untuk menginput nilai formatif dan sumatif per Tujuan Pembelajaran (TP). Nilai diolah secara real-time.</li>
          <li>Isikan nilai <b>Ekstrakurikuler</b>, absensi, dan catatan wali kelas di menu Ekstrakurikuler &amp; Absensi.</li>
          <li>Gunakan fitur <b>Dashboard Analitik &amp; AI</b> untuk melihat kemajuan belajar, statistik KKTP, dan membuat <strong>Deskripsi Rapor Otomatis</strong>.</li>
          <li>Cetak rapor secara mandiri dengan format PDF/Print ramah cetak, atau kirim ringkasan nilai ke orang tua murid melalui WhatsApp.</li>
        </ol>
      </div>

      {/* Dapodik Connection Floating Toasts Container */}
      <div id="dapodik-connection-toasts" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full font-sans pointer-events-none">
        {connectionToasts.map(toast => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-4 rounded-xl shadow-lg border flex gap-3 transform translate-y-0 transition-all duration-300 ${
              toast.type === "error" 
                ? "bg-rose-50 border-rose-200 text-rose-900" 
                : toast.type === "warning"
                  ? "bg-amber-50 border-amber-200 text-amber-900 shadow-amber-100/40"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            <div className={`p-1.5 rounded-lg h-fit ${
              toast.type === "error"
                ? "bg-rose-100 text-rose-700"
                : toast.type === "warning"
                  ? "bg-amber-100 text-amber-700"
                  : "bg-emerald-100 text-emerald-700"
            }`}>
              <AlertCircle className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex justify-between items-start">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  {toast.type === "error" ? "Koneksi Gagal" : toast.type === "warning" ? "Koneksi Bermasalah" : "Koneksi OK"}
                </span>
                <span className="font-mono text-[9px] text-slate-400">{toast.timestamp}</span>
              </div>
              <p className="text-xs font-semibold leading-tight mt-1">{toast.message}</p>
            </div>
            <button
              onClick={() => setConnectionToasts(prev => prev.filter(t => t.id !== toast.id))}
              className="text-slate-400 hover:text-slate-600 self-start p-0.5 text-base leading-none cursor-pointer"
            >
              &times;
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
