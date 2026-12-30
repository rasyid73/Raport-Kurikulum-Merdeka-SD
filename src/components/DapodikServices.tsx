import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DapodikSyncState,
  DatabaseState,
  Guru,
  JENJANG_META,
  Sekolah,
  Siswa,
  formatKelasLabel,
  getKelasListForJenjang,
  getMapelForKelas,
  normalizeJenjang,
  normalizeKelasCode,
  sortSiswaByName
} from "../types";
import {
  calculateSubjectBreakdown,
  isMapelActiveForStudent
} from "../utils/gradeCalculator";
import {
  AlertCircle,
  BookCheck,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  DownloadCloud,
  Eye,
  EyeOff,
  GraduationCap,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  Users,
  Terminal,
  FileJson
} from "lucide-react";
import DapodikDualModePanel from "./DapodikDualModePanel";

interface DapodikServicesProps {
  db: DatabaseState;
  updateSekolah: (sekolah: Sekolah) => void;
  onBulkAddSiswa: (siswa: Omit<Siswa, "id">[]) => void;
  onBulkAddGuru: (guru: Omit<Guru, "id">[]) => void;
  onPullStatusChange?: (isPulling: boolean) => void;
  onSyncSuccess?: () => void | boolean | Promise<void | boolean>;
  onServerDbSynced?: (nextDb: DatabaseState) => void;
  authToken?: string;
  onUnauthorized?: () => void;
  isViewingArchive?: boolean;
}

type DapodikSubTab = "pull" | "push_nilai" | "cek_nilai";

interface SyncTargets {
  sekolah: boolean;
  gtk: boolean;
  rombel: boolean;
  pesertaDidik: boolean;
}

type ProgressStatus = "idle" | "running" | "done" | "error" | "skipped";

interface TargetProgressState {
  percent: number;
  status: ProgressStatus;
  detail: string;
}

type SyncProgressMap = Record<keyof SyncTargets, TargetProgressState>;

const INITIAL_PROGRESS: SyncProgressMap = {
  sekolah: { percent: 0, status: "idle", detail: "Siap ditarik" },
  gtk: { percent: 0, status: "idle", detail: "Siap ditarik" },
  rombel: { percent: 0, status: "idle", detail: "Siap ditarik" },
  pesertaDidik: { percent: 0, status: "idle", detail: "Siap ditarik" }
};

interface TunnelStatusBanner {
  type: "success" | "error" | "info";
  title: string;
  detail: string;
  latencyMs?: number;
  summary?: {
    sekolahUpdated: boolean;
    guruCount: number;
    rombelCount: number;
    siswaCount: number;
    tahunPelajaran?: string;
    semester?: string;
    nipKepalaSekolah?: string;
  };
  warnings?: string[];
}

function isLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "localhost.localdomain" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const m172 = lower.match(/^172\.(\d+)\./);
  if (m172) {
    const second = parseInt(m172[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function deriveDapodikSemesterId(tahunPelajaran: string, semester: string): string {
  const yearMatch = String(tahunPelajaran || "").match(/(\d{4})/);
  const startYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const semLower = String(semester || "").toLowerCase();
  const semDigit = semLower.includes("1") || semLower.includes("ganjil") || semLower.includes("gasal") ? "1" : "2";
  return `${startYear}${semDigit}`;
}

function getPredikatNilai(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  return "D";
}

function resolveMapelKktp(mapel?: { kktp?: number }): number {
  const n = Number(mapel?.kktp);
  if (!Number.isFinite(n)) return 75;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function formatDateTimeId(ts?: number): string {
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

export default function DapodikServices({
  db,
  updateSekolah,
  onBulkAddSiswa,
  onBulkAddGuru,
  onPullStatusChange,
  onSyncSuccess,
  onServerDbSynced,
  authToken,
  onUnauthorized,
  isViewingArchive = false
}: DapodikServicesProps) {
  const [activeTab, setActiveTab] = useState<DapodikSubTab>("pull");
  const [pullMode, setPullMode] = useState<"tunnel" | "agent" | "upload">("tunnel");

  const [tunnelUrl, setTunnelUrl] = useState<string>(() => {
    try {
      return localStorage.getItem("dapodik_tunnel_url") || "";
    } catch {
      return "";
    }
  });
  const [npsn, setNpsn] = useState<string>(() => db.sekolah.npsn || "");
  // Access Token is kept strictly in active session memory (never persisted to storage)
  const [accessToken, setAccessToken] = useState<string>("");
  const [showToken, setShowToken] = useState<boolean>(false);

  const [semesterId, setSemesterId] = useState<string>(() =>
    deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester)
  );

  // Sync semesterId when sekolah metadata changes unless edited manually
  const prevDerivedSemRef = useRef<string>(deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester));
  useEffect(() => {
    const nextDerived = deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester);
    if (nextDerived !== prevDerivedSemRef.current) {
      prevDerivedSemRef.current = nextDerived;
      setSemesterId(nextDerived);
    }
  }, [db.sekolah.tahunPelajaran, db.sekolah.semester]);

  // Tab 1 (Pull) states
  const [targets, setTargets] = useState<SyncTargets>({
    sekolah: true,
    gtk: true,
    rombel: true,
    pesertaDidik: true
  });
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncStepLabel, setSyncStepLabel] = useState<string>("");
  const [progressMap, setProgressMap] = useState<SyncProgressMap>(INITIAL_PROGRESS);
  const activeTickerRef = useRef<number | null>(null);
  const lastRombelLookupRef = useRef<Record<string, { kelas: string; paralel: string; nama: string }> | undefined>(undefined);
  const lastGtkLookupRef = useRef<Array<Record<string, any>> | undefined>(undefined);
  const [statusBanner, setStatusBanner] = useState<TunnelStatusBanner | null>(null);
  const [pulledRombelPreview, setPulledRombelPreview] = useState<
    Array<{ nama: string; kelas: string; paralel: string; waliKelas: string }>
  >([]);

  // Tab 2 (Push Nilai) states
  const [pushKelas, setPushKelas] = useState<string>("Semua");
  const [pushParalel, setPushParalel] = useState<string>("Semua");
  const [pushMapelId, setPushMapelId] = useState<string>("Semua");
  const [isTestingNilai, setIsTestingNilai] = useState<boolean>(false);
  const [isSendingMatev, setIsSendingMatev] = useState<boolean>(false);
  const [matevProgressText, setMatevProgressText] = useState<string>("");
  const cancelMatevRef = useRef<boolean>(false);
  const activeTestJobIdRef = useRef<string | null>(null);
  const cancelTestRequestedRef = useRef<boolean>(false);
  const [isSendingNilai, setIsSendingNilai] = useState<boolean>(false);
  const [isQueueingAgent, setIsQueueingAgent] = useState<"matev" | "nilai" | null>(null);
  const [isResettingMatev, setIsResettingMatev] = useState<boolean>(false);
  const [showResetMatevModal, setShowResetMatevModal] = useState<boolean>(false);
  const [agentPendingCount, setAgentPendingCount] = useState<number>(0);
  const [pushTransport, setPushTransport] = useState<"local_bridge" | "tunnel">(() => {
    try {
      const saved = sessionStorage.getItem("erapor_push_transport");
      return saved === "tunnel" ? "tunnel" : "local_bridge";
    } catch {
      return "local_bridge";
    }
  });
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => {
    try {
      return sessionStorage.getItem("erapor_bridge_url") || "http://127.0.0.1:5775";
    } catch {
      return "http://127.0.0.1:5775";
    }
  });
  const [bridgeKey, setBridgeKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem("erapor_bridge_key") || "";
    } catch {
      return "";
    }
  });
  const [bridgeStatus, setBridgeStatus] = useState<"idle" | "checking" | "connected" | "error">("idle");
  const [bridgeCmdCopied, setBridgeCmdCopied] = useState<boolean>(false);
  const [isDownloadingAgentScript, setIsDownloadingAgentScript] = useState<boolean>(false);
  const [pushFeedback, setPushFeedback] = useState<{
    type: "success" | "error" | "info";
    title: string;
    detail: string;
    meta?: string;
  } | null>(null);

  // Tab 3 (Cek Nilai Terkirim) states
  const [cekKelas, setCekKelas] = useState<string>("Semua");
  const [cekParalel, setCekParalel] = useState<string>("Semua");
  const [cekMapelId, setCekMapelId] = useState<string>("Semua");
  const [cekStatusFilter, setCekStatusFilter] = useState<"semua" | "sesuai" | "berbeda" | "belum">("semua");
  const [cekSearch, setCekSearch] = useState<string>("");
  const [isCheckingLive, setIsCheckingLive] = useState<boolean>(false);
  const [liveCheckResult, setLiveCheckResult] = useState<{
    checkedAt: number;
    matevCheck?: { ok: boolean; httpStatus: number; count: number; note: string };
    nilaiCheck?: { ok: boolean; endpoint: string; httpStatus: number; count: number; note: string };
    dapodikMatevRows: any[];
    dapodikNilaiRows: any[];
    localSyncState?: DapodikSyncState;
    errorMessage?: string;
  } | null>(null);

  const parseSafeApiResponse = async (response: Response) => {
    const contentType = response.headers.get("content-type") || "";
    const rawText = await response.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    const isGatewayTimeout = [502, 503, 504, 524].includes(response.status);
    const isHtmlWarmup =
      !isGatewayTimeout &&
      (contentType.toLowerCase().includes("text/html") ||
        rawText.trim().toLowerCase().startsWith("<!doctype html"));

    if (!parsed || typeof parsed !== "object") {
      const compactSnippet = rawText.replace(/\s+/g, " ").trim().slice(0, 140);
      return {
        ok: false,
        status: response.status,
        isHtmlWarmup,
        data: null,
        errorMessage: isGatewayTimeout
          ? `Server proxy/tunnel timeout (HTTP ${response.status}). Endpoint Dapodik terlalu lambat merespons atau tunnel sedang sibuk. Silakan coba lagi.`
          : isHtmlWarmup
          ? "Server pratinjau baru aktif dari mode siaga atau sesi perlu disegarkan. Muat ulang halaman lalu coba kembali."
          : compactSnippet
          ? `Respons server bukan JSON valid (HTTP ${response.status}, ${contentType || "unknown"}): ${compactSnippet}`
          : `Respons server kosong / terputus (HTTP ${response.status}). Coba ulangi atau periksa kestabilan tunnel.`
      };
    }
    return {
      ok: response.ok && (parsed.status === "success" || parsed.status === "running" || parsed.status === "done"),
      status: response.status,
      isHtmlWarmup: false,
      data: parsed,
      errorMessage: parsed.message || parsed.result?.message || `Permintaan gagal (HTTP ${response.status}).`
    };
  };

  const fetchApiWithWarmupRetry = async (url: string, body: Record<string, any>) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify(body)
      });
      const parsed = await parseSafeApiResponse(response);
      if (response.status === 401 && parsed.data?.errorSource !== "dapodik") {
        onUnauthorized?.();
      }
      if (!parsed.isHtmlWarmup || attempt === 2) {
        return parsed;
      }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    return {
      ok: false,
      status: 0,
      isHtmlWarmup: true,
      data: null,
      errorMessage: "Server pratinjau belum merespons JSON. Muat ulang halaman lalu coba kembali."
    };
  };

  useEffect(() => {
    if (!npsn && db.sekolah.npsn) {
      setNpsn(db.sekolah.npsn);
    }
  }, [db.sekolah.npsn, npsn]);

  useEffect(() => {
    try {
      if (tunnelUrl.trim()) {
        localStorage.setItem("dapodik_tunnel_url", tunnelUrl.trim());
      } else {
        localStorage.removeItem("dapodik_tunnel_url");
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [tunnelUrl]);

  const getTunnelProviderLabel = (rawUrl?: string): string => {
    const val = String(rawUrl || "").toLowerCase();
    if (/trycloudflare\.com|cloudflare/i.test(val)) return "Cloudflare Tunnel";
    if (/ngrok(-free)?\.(app|dev|io)|ngrok\.com/i.test(val)) return "ngrok";
    return "tunnel HTTPS";
  };

  const urlValidation = useMemo(() => {
    const raw = tunnelUrl.trim();
    if (!raw) {
      return { isValid: false, origin: "", message: "" };
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:") {
        return {
          isValid: false,
          origin: "",
          message: "URL Tunnel harus menggunakan protokol https:// (bukan http://)."
        };
      }
      if (isLocalOrPrivateHost(parsed.hostname)) {
        return {
          isValid: false,
          origin: "",
          message: "Gunakan URL HTTPS publik dari Cloudflare Tunnel atau ngrok, bukan alamat lokal."
        };
      }
      return {
        isValid: true,
        origin: parsed.origin,
        message: `URL HTTPS valid: ${parsed.origin}/WebService/...`
      };
    } catch {
      return {
        isValid: false,
        origin: "",
        message: "Format URL belum valid. Contoh: https://nama-tunnel.trycloudflare.com"
      };
    }
  }, [tunnelUrl]);

  const activeSiswa = useMemo(
    () => db.siswa.filter(s => normalizeKelasCode(s.kelas) !== "LULUS"),
    [db.siswa]
  );

  const availableRombels = useMemo(() => {
    const map = new Map<string, { kelas: string; paralel: string; rombonganBelajarId?: string }>();
    activeSiswa.forEach(s => {
      const k = normalizeKelasCode(s.kelas);
      const p = String(s.paralel || "A").trim().toUpperCase();
      const rk = `${k}::${p}`;
      if (!map.has(rk)) {
        map.set(rk, { kelas: k, paralel: p, rombonganBelajarId: s.rombonganBelajarId });
      }
    });
    const jenjang = normalizeJenjang(db.sekolah.jenjang);
    const order = getKelasListForJenjang(jenjang);
    if (map.size === 0) {
      order.forEach(k => {
        map.set(`${k}::A`, { kelas: k, paralel: "A" });
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      const ka = order.indexOf(a.kelas);
      const kb = order.indexOf(b.kelas);
      if (ka !== kb) return (ka === -1 ? 99 : ka) - (kb === -1 ? 99 : kb);
      return a.paralel.localeCompare(b.paralel);
    });
  }, [activeSiswa, db.sekolah.jenjang]);

  const effectiveSyncState: DapodikSyncState = useMemo(
    () => db.dapodikSyncState || liveCheckResult?.localSyncState || { matevSent: {}, nilaiSent: {} },
    [db.dapodikSyncState, liveCheckResult?.localSyncState]
  );

  const cleanSemId = semesterId.trim() || deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester);

  // Mata Evaluasi preview rows for Tab 2
  const matevPreviewRows = useMemo(() => {
    if (activeTab !== "push_nilai") return [];
    const rows: Array<{
      key: string;
      semesterId: string;
      kelas: string;
      paralel: string;
      mapelId: string;
      kodeMapel: string;
      namaMapel: string;
      kktp: number;
      rombonganBelajarId?: string;
      ptkId?: string;
      waliKelas: string;
      sentRecord?: NonNullable<DapodikSyncState["matevSent"]>[string];
    }> = [];

    availableRombels.forEach(rombel => {
      if (pushKelas !== "Semua" && rombel.kelas !== pushKelas) return;
      if (pushParalel !== "Semua" && rombel.paralel !== pushParalel) return;

      const wali = db.guru.find(
        g =>
          normalizeKelasCode(g.kelas) === rombel.kelas &&
          String(g.paralel || "").trim().toUpperCase() === rombel.paralel
      );

      const mapels = getMapelForKelas(db.mapel, rombel.kelas, db.sekolah.jenjang);
      mapels.forEach(m => {
        if (pushMapelId !== "Semua" && m.id !== pushMapelId) return;
        const key = `${cleanSemId}_${rombel.kelas}_${rombel.paralel}_${m.id}`;
        rows.push({
          key,
          semesterId: cleanSemId,
          kelas: rombel.kelas,
          paralel: rombel.paralel,
          mapelId: m.id,
          kodeMapel: m.kode,
          namaMapel: m.nama,
          kktp: resolveMapelKktp(m),
          rombonganBelajarId: rombel.rombonganBelajarId,
          ptkId: wali?.ptkId,
          waliKelas: wali?.nama || "-",
          sentRecord: effectiveSyncState.matevSent?.[key]
        });
      });
    });

    return rows;
  }, [activeTab, availableRombels, pushKelas, pushParalel, pushMapelId, db.guru, db.mapel, cleanSemId, effectiveSyncState.matevSent]);

  const isMatevRowCompletelySent = (row: (typeof matevPreviewRows)[number]): boolean => {
    const rec = row.sentRecord;
    if (!rec) return false;
    const isIpasLike =
      /\bipas\b|ilmu pengetahuan alam dan sosial/i.test(`${row.kodeMapel} ${row.namaMapel}`);
    if (isIpasLike && Array.isArray(rec.sentTargets) && rec.sentTargets.length > 0) {
      const joined = rec.sentTargets.map(t => t.toLowerCase());
      const hasIpa = joined.some(t => t.includes("alam") || /\bipa\b/.test(t));
      const hasIps = joined.some(t => t.includes("sosial") || /\bips\b/.test(t));
      return hasIpa && hasIps;
    }
    return true;
  };

  const matevUnsentRows = useMemo(
    () => matevPreviewRows.filter(r => !isMatevRowCompletelySent(r)),
    [matevPreviewRows]
  );
  const matevSentAlreadyCount = matevPreviewRows.length - matevUnsentRows.length;

  // Nilai Rapor computed rows for Tab 2 & Tab 3
  const buildComputedNilaiRows = (filterKelas: string, filterParalel: string, filterMapelId: string) => {
    const rows: Array<{
      key: string;
      semesterId: string;
      siswaId: string;
      siswaNama: string;
      agama?: string;
      nisn: string;
      pesertaDidikId?: string;
      rombonganBelajarId?: string;
      kelas: string;
      paralel: string;
      mapelId: string;
      kodeMapel: string;
      namaMapel: string;
      kktp: number;
      nilaiRapor: number;
      predikat: string;
      sentRecord?: NonNullable<DapodikSyncState["nilaiSent"]>[string];
    }> = [];

    const mapelsByKelas = new Map<string, ReturnType<typeof getMapelForKelas>>();
    activeSiswa.forEach(siswa => {
      const k = normalizeKelasCode(siswa.kelas);
      const p = String(siswa.paralel || "A").trim().toUpperCase();
      if (filterKelas !== "Semua" && k !== filterKelas) return;
      if (filterParalel !== "Semua" && p !== filterParalel) return;

      let classMapels = mapelsByKelas.get(k);
      if (!classMapels) {
        classMapels = getMapelForKelas(db.mapel, k, db.sekolah.jenjang);
        mapelsByKelas.set(k, classMapels);
      }
      classMapels.forEach(mapel => {
        if (filterMapelId !== "Semua" && mapel.id !== filterMapelId) return;
        if (!isMapelActiveForStudent(mapel, db.mapel, siswa)) return;

        const breakdown = calculateSubjectBreakdown(
          siswa.id,
          mapel.id,
          siswa.kelas,
          db.tp,
          db.nilai,
          db.bobotRapor
        );
        if (breakdown.naSmt === null) return;

        const roundedScore = Math.round(breakdown.naSmt);
        const key = `${cleanSemId}_${siswa.id}_${mapel.id}`;
        rows.push({
          key,
          semesterId: cleanSemId,
          siswaId: siswa.id,
          siswaNama: siswa.nama,
          agama: siswa.agama,
          nisn: siswa.nisn || "-",
          pesertaDidikId: siswa.pesertaDidikId,
          rombonganBelajarId: siswa.rombonganBelajarId,
          kelas: k,
          paralel: p,
          mapelId: mapel.id,
          kodeMapel: mapel.kode,
          namaMapel: mapel.nama,
          kktp: resolveMapelKktp(mapel),
          nilaiRapor: roundedScore,
          predikat: getPredikatNilai(roundedScore),
          sentRecord: effectiveSyncState.nilaiSent?.[key]
        });
      });
    });

    return rows;
  };

  const pushNilaiRows = useMemo(
    () => (activeTab === "push_nilai" ? buildComputedNilaiRows(pushKelas, pushParalel, pushMapelId) : []),
    [activeTab, activeSiswa, pushKelas, pushParalel, pushMapelId, db.mapel, db.tp, db.nilai, db.bobotRapor, cleanSemId, effectiveSyncState.nilaiSent]
  );

  // Reconciliation rows for Tab 3
  const checkReconciliationRows = useMemo(() => {
    if (activeTab !== "cek_nilai") return [];
    const baseRows = buildComputedNilaiRows(cekKelas, cekParalel, cekMapelId);
    const liveNilaiList = liveCheckResult?.dapodikNilaiRows || [];

    return baseRows.map(row => {
      // Try matching live Dapodik nilai row with SD Kurikulum Merdeka <-> Dapodik Matev aliases
      const normText = (v: string) =>
        v.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
      const mapelMatchesDapodikLabel = (kode: string, nama: string, remoteLabel: string): boolean => {
        const c = normText(kode).replace(/\s+/g, "");
        const n = normText(nama);
        const r = normText(remoteLabel);
        if (!r) return false;
        if (r === c || r === n) return true;
        if (c === "dawet" || n.includes("dawet")) return r.includes("dawet") || r.includes("banjarnegara");
        if (c === "jawa" || c === "bjw" || n.includes("jawa")) return r.includes("jawa");
        if (c === "bing" || c === "big" || n.includes("inggris")) return r.includes("inggris");
        if (c === "koding" || c === "coding" || n.includes("koding")) return r.includes("koding") || r.includes("artifisial");
        if (c === "ipas" || n.includes("ilmu pengetahuan alam dan sosial")) {
          return r.includes("ipas") || r.includes("ilmu pengetahuan alam") || r.includes("ilmu pengetahuan sosial") || /\bipa\b/.test(r) || /\bips\b/.test(r);
        }
        if (c === "pp" || c === "ppkn") return r.includes("pancasila") || r.includes("kewarganegaraan") || r.includes("ppkn");
        if (c === "mtk" || c === "mat") return r.includes("matematika");
        if (c === "bindo" || c === "bin" || c === "bind") return r.includes("indonesia");
        if (c === "sbd" || c === "sbdp" || c === "seni") return r.includes("seni");
        if (c === "pjok") return r.includes("jasmani") || r.includes("olahraga") || r.includes("pjok");
        if (c === "paibp" || c === "pabp" || c === "pai") return r.includes("agama") || r.includes("islam");
        return Boolean(n && (r.includes(n) || n.includes(r)));
      };
      const liveMatch = liveNilaiList.find((lr: any) => {
        const lPdId = String(lr.peserta_didik_id || "").trim();
        const lNisn = String(lr.nisn || "").trim();
        const lMapel = String(lr.nm_mata_evaluasi || lr.nama_mapel || lr.kode_mapel || lr.mata_pelajaran_id || "").trim();
        const studentMatch =
          (row.pesertaDidikId && lPdId && lPdId === row.pesertaDidikId) ||
          (row.nisn && row.nisn !== "-" && lNisn && lNisn === row.nisn);
        return studentMatch && mapelMatchesDapodikLabel(row.kodeMapel, row.namaMapel, lMapel);
      });

      const liveScoreRaw = liveMatch
        ? Number(liveMatch.nilai_rapor ?? liveMatch.nilai_akhir ?? liveMatch.nilai)
        : NaN;
      const hasLiveScore = Number.isFinite(liveScoreRaw);
      const sentScore = row.sentRecord?.nilaiRapor;
      const remoteScore = hasLiveScore ? Math.round(liveScoreRaw) : sentScore;

      let statusKey: "sesuai" | "berbeda" | "belum" = "belum";
      if (remoteScore !== undefined) {
        statusKey = remoteScore === row.nilaiRapor ? "sesuai" : "berbeda";
      }

      return {
        ...row,
        remoteScore,
        remoteSource: hasLiveScore ? "Dapodik Live" : row.sentRecord ? `Log Kirim (${row.sentRecord.endpoint || "postNilai"})` : "-",
        sentAt: row.sentRecord?.sentAt,
        diff: remoteScore !== undefined ? row.nilaiRapor - remoteScore : null,
        statusKey
      };
    });
  }, [activeSiswa, cekKelas, cekParalel, cekMapelId, db.mapel, db.tp, db.nilai, db.bobotRapor, cleanSemId, effectiveSyncState.nilaiSent, liveCheckResult]);

  const filteredCheckRows = useMemo(() => {
    const q = cekSearch.trim().toLowerCase();
    return checkReconciliationRows.filter(row => {
      if (cekStatusFilter !== "semua" && row.statusKey !== cekStatusFilter) return false;
      if (q) {
        const hit =
          row.siswaNama.toLowerCase().includes(q) ||
          row.nisn.toLowerCase().includes(q) ||
          row.namaMapel.toLowerCase().includes(q) ||
          row.kodeMapel.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [checkReconciliationRows, cekStatusFilter, cekSearch]);

  const checkKpiSummary = useMemo(() => {
    const total = checkReconciliationRows.length;
    let sesuai = 0;
    let berbeda = 0;
    let belum = 0;
    checkReconciliationRows.forEach(r => {
      if (r.statusKey === "sesuai") sesuai++;
      else if (r.statusKey === "berbeda") berbeda++;
      else belum++;
    });
    return { total, sesuai, berbeda, belum };
  }, [checkReconciliationRows]);

  const anyTargetSelected = targets.sekolah || targets.gtk || targets.rombel || targets.pesertaDidik;
  const isBusy = isTesting || isSyncing || isTestingNilai || isSendingMatev || isSendingNilai || isCheckingLive || isQueueingAgent !== null || isResettingMatev;

  const toggleTarget = (key: keyof SyncTargets) => {
    setTargets(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const validateCredentialsInput = (
    onInvalid: (title: string, detail: string) => void
  ): boolean => {
    if (!urlValidation.isValid) {
      onInvalid(
        "URL Tunnel HTTPS Tidak Valid",
        urlValidation.message || "Masukkan URL Tunnel HTTPS Dapodik yang valid terlebih dahulu."
      );
      return false;
    }
    if (!npsn.trim()) {
      onInvalid("NPSN Sekolah Kosong", "Masukkan NPSN Sekolah sebelum melanjutkan.");
      return false;
    }
    if (!accessToken.trim()) {
      onInvalid(
        "Access Token Diperlukan",
        "Tempel Access Token Web Service Dapodik di formulir terlebih dahulu."
      );
      return false;
    }
    return true;
  };

  const handleCancelTest = () => {
    cancelTestRequestedRef.current = true;
    const jobId = activeTestJobIdRef.current;
    if (jobId) {
      const headers: Record<string, string> = {};
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }
      void fetch(`/api/dapodik/tunnel/test-cancel/${encodeURIComponent(jobId)}`, {
        method: "POST",
        headers,
        credentials: "same-origin"
      }).catch(() => {});
    }
  };

  const pollDapodikTestJob = async (
    payload: Record<string, any>,
    onProgress: (phase: string, elapsedSec: number) => void
  ): Promise<{ ok: boolean; data: any; errorMessage: string }> => {
    cancelTestRequestedRef.current = false;
    activeTestJobIdRef.current = null;
    const startRes = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/test-start", payload);
    if (!startRes.ok || !startRes.data?.jobId) {
      return {
        ok: false,
        data: startRes.data,
        errorMessage: startRes.errorMessage || "Gagal memulai pengujian koneksi Dapodik."
      };
    }
    const jobId = String(startRes.data.jobId);
    activeTestJobIdRef.current = jobId;
    const headers: Record<string, string> = {};
    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }
    const maxPolls = 110; // safety guard (>90s)
    let currentPhase = String(startRes.data.phase || "Menghubungi Dapodik...");
    try {
      for (let i = 0; i < maxPolls; i++) {
        if (cancelTestRequestedRef.current) {
          return {
            ok: false,
            data: null,
            errorMessage: "Pengujian koneksi dibatalkan."
          };
        }
        const delayMs = i === 0 ? 500 : i < 5 ? 800 : 1200;
        await new Promise(resolve => setTimeout(resolve, delayMs));
        if (cancelTestRequestedRef.current) {
          return {
            ok: false,
            data: null,
            errorMessage: "Pengujian koneksi dibatalkan."
          };
        }
        const statusResp = await fetch(`/api/dapodik/tunnel/test-status/${encodeURIComponent(jobId)}`, {
          method: "GET",
          headers,
          credentials: "same-origin"
        });
        const parsed = await parseSafeApiResponse(statusResp);
        if (statusResp.status === 401 && parsed.data?.errorSource !== "dapodik") {
          onUnauthorized?.();
        }
        if (!parsed.ok || !parsed.data) {
          if (parsed.isHtmlWarmup && i < maxPolls - 1) continue;
          return {
            ok: false,
            data: parsed.data?.result || parsed.data,
            errorMessage: parsed.data?.result?.message || parsed.errorMessage || "Gagal membaca status pengujian koneksi."
          };
        }
        const st = parsed.data.status;
        const elapsedSec = Math.max(0, Math.round(Number(parsed.data.elapsedMs || 0) / 1000));
        if (st === "running") {
          if (parsed.data.phase) {
            currentPhase = String(parsed.data.phase);
          }
          onProgress(currentPhase, elapsedSec);
          continue;
        }
        if (st === "done" && parsed.data.result) {
          return { ok: true, data: parsed.data.result, errorMessage: "" };
        }
        return {
          ok: false,
          data: parsed.data.result || parsed.data,
          errorMessage: parsed.data.result?.message || parsed.errorMessage || "Pengujian koneksi Dapodik gagal."
        };
      }
      const tunnelLabel = getTunnelProviderLabel(String(payload.tunnelUrl || urlValidation.origin || ""));
      return {
        ok: false,
        data: null,
        errorMessage:
          tunnelLabel === "Cloudflare Tunnel"
            ? "Pengujian koneksi Dapodik melewati batas waktu tunggu. Pastikan cloudflared/Dapodik lokal aktif (request yang tertahan atau dibatalkan klien akan memicu log timeout / context canceled di cloudflared)."
            : `Pengujian koneksi Dapodik melewati batas waktu tunggu. Pastikan ${tunnelLabel} dan Dapodik lokal aktif lalu coba lagi.`
      };
    } finally {
      activeTestJobIdRef.current = null;
      cancelTestRequestedRef.current = false;
    }
  };

  const handleTestConnection = async () => {
    if (
      !validateCredentialsInput((title, detail) =>
        setStatusBanner({ type: "error", title, detail })
      )
    ) {
      return;
    }

    setIsTesting(true);
    setStatusBanner({
      type: "info",
      title: "Menguji Koneksi ke Dapodik...",
      detail: "Menghubungi getSekolah melalui tunnel HTTPS (batas waktu 35 detik)..."
    });
    try {
      const parsed = await pollDapodikTestJob(
        {
          tunnelUrl: urlValidation.origin,
          npsn: npsn.trim(),
          token: accessToken.trim(),
          mode: "basic"
        },
        (phase, elapsedSec) => {
          const tunnelLabel = getTunnelProviderLabel(urlValidation.origin);
          const slowHint =
            tunnelLabel === "Cloudflare Tunnel"
              ? " Respons mulai lambat — periksa terminal cloudflared (membatalkan uji akan memicu context canceled)."
              : ` Respons mulai lambat — periksa terminal ${tunnelLabel} Anda.`;
          setStatusBanner({
            type: "info",
            title: `Menguji Koneksi ke Dapodik... (${elapsedSec} dtk)`,
            detail: `${phase}${elapsedSec >= 12 ? slowHint : ""}`
          });
        }
      );
      if (parsed.ok && parsed.data) {
        setStatusBanner({
          type: "success",
          title: "Koneksi Web Service Dapodik Berhasil",
          detail: parsed.data.message || `Terhubung ke ${parsed.data.schoolName || npsn.trim()}.`,
          latencyMs: parsed.data.latencyMs
        });
      } else {
        setStatusBanner({
          type: "error",
          title: "Gagal Terhubung ke Dapodik",
          detail: parsed.errorMessage,
          latencyMs: parsed.data?.latencyMs
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Tidak dapat menghubungi server proxy (${err?.message || "network error"}).`
      });
    } finally {
      setIsTesting(false);
    }
  };

  const validateSemesterIdInput = (
    onInvalid: (title: string, detail: string) => void
  ): boolean => {
    if (!/^\d{5}$/.test(cleanSemId)) {
      onInvalid(
        "Semester ID Dapodik Tidak Valid",
        `Semester ID harus tepat 5 digit angka (contoh: ${deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester)}).`
      );
      return false;
    }
    return true;
  };

  const saveBridgePrefs = (mode: "local_bridge" | "tunnel", urlVal: string, keyVal: string) => {
    try {
      sessionStorage.setItem("erapor_push_transport", mode);
      sessionStorage.setItem("erapor_bridge_url", urlVal);
      sessionStorage.setItem("erapor_bridge_key", keyVal);
    } catch {}
  };

  const getCleanBridgeBase = () => bridgeUrl.trim().replace(/\/+$/, "") || "http://127.0.0.1:5775";

  const callLocalBridge = async (endpointPath: string, payload?: any, timeoutMs = 90000) => {
    const base = getCleanBridgeBase();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${endpointPath}`, {
        method: payload ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(bridgeKey.trim() ? { "X-Agent-Key": bridgeKey.trim().toUpperCase() } : {})
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        signal: ctrl.signal
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok && json.ok !== false, status: res.status, data: json };
    } finally {
      clearTimeout(timer);
    }
  };

  const recordDirectResultToCloud = async (payload: {
    kind: "matev" | "nilai";
    semesterId: string;
    endpoint: string;
    totalSourceCount: number;
    succeededItems: any[];
  }) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
    const res = await fetch("/api/dapodik/agent/record-direct-result", {
      method: "POST",
      headers,
      credentials: "same-origin",
      body: JSON.stringify(payload)
    });
    if (res.status === 401) {
      onUnauthorized?.();
      return null;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.data) {
      onServerDbSynced?.(data.data);
    }
    return { ok: res.ok, data };
  };

  const handleDownloadAgentFromPushTab = async () => {
    setIsDownloadingAgentScript(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
      const res = await fetch("/api/dapodik/agent/script", { headers, credentials: "same-origin" });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) {
        setPushFeedback({
          type: "error",
          title: "Gagal Mengunduh Sync Agent",
          detail: `Server mengembalikan HTTP ${res.status}.`
        });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "raport-sync-agent.mjs";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Gagal Mengunduh Sync Agent",
        detail: err?.message || "network error"
      });
    } finally {
      setIsDownloadingAgentScript(false);
    }
  };

  // Tab 2 handlers: Tes Koneksi Nilai, Kirim Matev, Kirim Nilai Rapor
  const handleTestNilaiConnection = async () => {
    if (
      !validateSemesterIdInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }
    if (pushTransport === "local_bridge") {
      if (!bridgeKey.trim()) {
        setPushFeedback({
          type: "error",
          title: "Kode Pairing Wajib Diisi",
          detail: "Jalankan node raport-sync-agent.mjs --serve di PC operator, lalu tempel Kode Pairing (6 karakter) yang muncul di terminal."
        });
        return;
      }
      setIsTestingNilai(true);
      setBridgeStatus("checking");
      setPushFeedback({
        type: "info",
        title: "Menguji Sync Agent Lokal...",
        detail: `Menghubungi ${getCleanBridgeBase()} lalu memeriksa Dapodik lokal...`
      });
      try {
        const res = await callLocalBridge("/test-nilai", { semesterId: cleanSemId }, 60000);
        if (res.ok) {
          setBridgeStatus("connected");
          setPushFeedback({
            type: "success",
            title: "Tes Koneksi Sync Agent Lokal Berhasil",
            detail: res.data.message || "Terhubung ke Dapodik lokal tanpa tunnel.",
            meta: `Latency ${res.data.latencyMs || 0} ms • ${res.data.rombelCount || 0} rombel • Semester ${cleanSemId}`
          });
        } else {
          setBridgeStatus("error");
          setPushFeedback({
            type: "error",
            title: "Tes Koneksi Sync Agent Gagal",
            detail: res.data?.message || `HTTP ${res.status}`
          });
        }
      } catch (err: any) {
        setBridgeStatus("error");
        const inIframe = typeof window !== "undefined" && window.self !== window.top;
        setPushFeedback({
          type: "error",
          title: "Sync Agent Lokal Tidak Terjangkau",
          detail: inIframe
            ? `Browser memblokir akses ke ${getCleanBridgeBase()} dari dalam preview/iframe AI Studio. Buka e-Rapor di tab browser terpisah (bukan di dalam iframe) lalu izinkan akses jaringan lokal saat Chrome bertanya.`
            : `Pastikan perintah --serve sedang berjalan di ${getCleanBridgeBase()} dan izinkan akses jaringan lokal (Local Network Access) di browser Anda (${err?.message || "fetch failed"}).`
        });
      } finally {
        setIsTestingNilai(false);
      }
      return;
    }
    if (
      !validateCredentialsInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }
    setIsTestingNilai(true);
    setPushFeedback({
      type: "info",
      title: "Menguji Koneksi Pengiriman Nilai...",
      detail: "Menghubungi Dapodik & membaca daftar Mata Evaluasi (getMatevRapor)..."
    });
    try {
      const parsed = await pollDapodikTestJob(
        {
          tunnelUrl: urlValidation.origin,
          npsn: npsn.trim(),
          token: accessToken.trim(),
          semesterId: cleanSemId,
          mode: "nilai"
        },
        (phase, elapsedSec) => {
          setPushFeedback({
            type: "info",
            title: `Menguji Koneksi Pengiriman Nilai... (${elapsedSec} dtk)`,
            detail: `${phase}${elapsedSec >= 20 ? " Server Dapodik lokal sedang memproses — mohon tunggu." : ""}`
          });
        }
      );
      if (parsed.ok && parsed.data) {
        setPushFeedback({
          type: "success",
          title: "Tes Koneksi Kirim Nilai Berhasil",
          detail: parsed.data.message,
          meta: `Latency ${parsed.data.latencyMs || 0} ms • Semester ID ${parsed.data.semesterId || cleanSemId}${
            parsed.data.matevAvailable ? " • getMatevRapor Aktif" : ""
          }`
        });
      } else {
        setPushFeedback({
          type: "error",
          title: "Tes Koneksi Pengiriman Nilai Gagal",
          detail: parsed.errorMessage
        });
      }
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Tidak dapat menghubungi proxy (${err?.message || "network error"}).`
      });
    } finally {
      setIsTestingNilai(false);
    }
  };

  const handleSendMatev = async (forceResendAll = false) => {
    if (isViewingArchive) {
      setPushFeedback({
        type: "error",
        title: "Mode Baca Arsip Aktif",
        detail: "Pengiriman Mata Evaluasi ke Dapodik dinonaktifkan saat membuka arsip periode lalu."
      });
      return;
    }
    if (
      !validateSemesterIdInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }
    if (matevPreviewRows.length === 0) {
      setPushFeedback({
        type: "error",
        title: "Daftar Mata Evaluasi Kosong",
        detail: "Tidak ada Mata Evaluasi yang cocok dengan filter Kelas / Mapel terpilih."
      });
      return;
    }

    const shouldResumeOnlyUnsent =
      !forceResendAll && matevSentAlreadyCount > 0 && matevUnsentRows.length > 0;
    const targetRows = shouldResumeOnlyUnsent ? matevUnsentRows : matevPreviewRows;
    const skippedAlreadySentCount = shouldResumeOnlyUnsent ? matevSentAlreadyCount : 0;

    if (pushTransport === "local_bridge") {
      if (!bridgeKey.trim()) {
        setPushFeedback({
          type: "error",
          title: "Kode Pairing Wajib Diisi",
          detail: "Jalankan node raport-sync-agent.mjs --serve di PC operator, lalu tempel Kode Pairing (6 karakter)."
        });
        return;
      }
      cancelMatevRef.current = false;
      setIsSendingMatev(true);
      setMatevProgressText("Menghubungi Sync Agent...");
      let totalOk = 0;
      let totalFailed = 0;
      let lastEndpoint = "postMatevRapor";
      let lastErr = "";
      const CHUNK = 25;
      try {
        for (let i = 0; i < targetRows.length; i += CHUNK) {
          if (cancelMatevRef.current) break;
          const slice = targetRows.slice(i, i + CHUNK);
          const doneSoFar = Math.min(i + slice.length, targetRows.length);
          setMatevProgressText(`Matev ${doneSoFar}/${targetRows.length}...`);
          const res = await callLocalBridge(
            "/push-matev",
            {
              semesterId: cleanSemId,
              rows: slice.map(r => ({
                key: r.key,
                semesterId: r.semesterId,
                kelas: r.kelas,
                paralel: r.paralel,
                mapelId: r.mapelId,
                kodeMapel: r.kodeMapel,
                namaMapel: r.namaMapel,
                kktp: r.kktp,
                rombonganBelajarId: r.rombonganBelajarId,
                ptkId: r.ptkId,
                waliKelas: r.waliKelas
              }))
            },
            120000
          );
          if (res.status === 401 || res.status === 403) {
            lastErr = res.data?.message || `HTTP ${res.status}`;
            setBridgeStatus("error");
            break;
          }
          setBridgeStatus("connected");
          const succeeded = Array.isArray(res.data?.succeededItems) ? res.data.succeededItems : [];
          if (res.data?.endpoint) lastEndpoint = String(res.data.endpoint);
          if (res.data?.errorMessage) lastErr = String(res.data.errorMessage);
          totalFailed += Number(res.data?.failedCount || 0);
          if (succeeded.length > 0) {
            totalOk += succeeded.length;
            await recordDirectResultToCloud({
              kind: "matev",
              semesterId: cleanSemId,
              endpoint: lastEndpoint,
              totalSourceCount: targetRows.length,
              succeededItems: succeeded
            });
          } else if (!res.ok) {
            break;
          }
        }
        if (totalOk > 0) {
          setPushFeedback({
            type: totalFailed > 0 ? "info" : "success",
            title: cancelMatevRef.current
              ? "Pengiriman Matev Dibatalkan Sebagian"
              : totalFailed > 0
              ? "Kirim Matev Selesai Sebagian"
              : "Kirim Mata Evaluasi Berhasil",
            detail: `${totalOk} mapel/rombel terkirim via Sync Agent Lokal (${totalFailed} gagal/dilewati).${lastErr ? ` Catatan: ${lastErr}` : ""}`,
            meta: `Endpoint: ${lastEndpoint} • Tanpa Tunnel`
          });
        } else {
          setPushFeedback({
            type: "error",
            title: "Gagal Mengirim Mata Evaluasi",
            detail: lastErr || "Tidak ada baris Matev yang berhasil dikirim ke Dapodik lokal."
          });
        }
      } catch (err: any) {
        setBridgeStatus("error");
        setPushFeedback({
          type: "error",
          title: "Sync Agent Lokal Tidak Terjangkau",
          detail: `Pastikan perintah --serve sedang berjalan (${err?.message || "fetch failed"}).`
        });
      } finally {
        setIsSendingMatev(false);
        setMatevProgressText("");
      }
      return;
    }

    if (
      !validateCredentialsInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }

    cancelMatevRef.current = false;
    setIsSendingMatev(true);
    setMatevProgressText("Menyiapkan...");
    setPushFeedback({
      type: "info",
      title: shouldResumeOnlyUnsent
        ? `Melanjutkan ${targetRows.length} Mata Evaluasi Belum Terkirim...`
        : "Menyiapkan Pengiriman Mata Evaluasi...",
      detail: shouldResumeOnlyUnsent
        ? `Melewati ${skippedAlreadySentCount} Mata Evaluasi yang sudah terkirim. Memadankan ${targetRows.length} sisa data dari Dapodik...`
        : `Mengambil & memadankan data rombel/pembelajaran dari Dapodik untuk ${targetRows.length} Mata Evaluasi...`
    });
    try {
      const payloadItems = targetRows.map(r => ({
        key: r.key,
        semesterId: r.semesterId,
        kelas: r.kelas,
        paralel: r.paralel,
        mapelId: r.mapelId,
        kodeMapel: r.kodeMapel,
        namaMapel: r.namaMapel,
        kktp: r.kktp,
        rombonganBelajarId: r.rombonganBelajarId,
        ptkId: r.ptkId,
        waliKelas: r.waliKelas
      }));

      // Phase 1: fetch & cache rombel/matev once, resolve matched keys & sequential order
      const prepRes = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/send-matev", {
        tunnelUrl: urlValidation.origin,
        npsn: npsn.trim(),
        token: accessToken.trim(),
        semesterId: cleanSemId,
        prepareOnly: true,
        includeExistingMatev: true,
        matevList: payloadItems
      });

      if (!prepRes.ok || !prepRes.data) {
        setPushFeedback({
          type: "error",
          title: "Gagal Menyiapkan Mata Evaluasi",
          detail: prepRes.errorMessage
        });
        return;
      }

      const matchedKeys: string[] = Array.isArray(prepRes.data.matchedKeys)
        ? prepRes.data.matchedKeys
        : [];
      const orderByKey: Record<string, number> =
        prepRes.data.orderByKey && typeof prepRes.data.orderByKey === "object"
          ? prepRes.data.orderByKey
          : {};
      const unmatchedItems: Array<{
        key: string;
        kelas: string;
        paralel: string;
        kodeMapel: string;
        namaMapel: string;
        reason?: string;
      }> = Array.isArray(prepRes.data.unmatchedItems) ? prepRes.data.unmatchedItems : [];
      const samplePembLabels: string[] = Array.isArray(prepRes.data.samplePembLabels)
        ? prepRes.data.samplePembLabels
        : [];
      const matchedTargets: Array<{
        key: string;
        targetNamaEvaluasi?: string;
        noUrut?: number;
        isAlreadyInDapodik?: boolean;
        isExpandedSplit?: boolean;
        dapodikMatevOverride?: {
          idEvaluasi?: string;
          mataPelajaranId?: number;
          pembelajaranId?: string;
          nmMataEvaluasi?: string;
          noUrut?: number;
        };
      }> = Array.isArray(prepRes.data.matchedTargets) ? prepRes.data.matchedTargets : [];
      const rombelFetchNote = String(prepRes.data.rombelFetchNote || "");
      const hasHomeroomGuruKelas = Boolean(prepRes.data.hasHomeroomGuruKelas);
      const homeroomGuidance = String(prepRes.data.homeroomGuidance || "");
      const alreadyExistingCount = Number(prepRes.data.alreadyExistingCount || 0);
      const ipasExpandedCount = Number(prepRes.data.ipasExpandedCount || 0);
      const kodingSkippedCount = Number(prepRes.data.kodingSkippedCount || 0);

      if (matchedKeys.length === 0) {
        const nonKodingUnmatched = unmatchedItems.filter(it => it.reason !== "not_in_dapodik");
        const sampleUnmatched = Array.from(
          new Set(nonKodingUnmatched.map(it => `${it.kodeMapel}:${it.namaMapel}`))
        ).slice(0, 5);
        const missingReason = !prepRes.data.hasCachedRombel && unmatchedItems.every(it => it.reason === "rombel_uuid")
          ? "ID rombel UUID belum terpadankan — jalankan Tarik Data Dapodik (Rombel) terlebih dahulu."
          : sampleUnmatched.length === 0 && kodingSkippedCount > 0
          ? "Mapel yang dipilih (Koding dan Kecerdasan Artifisial) memang tidak tersedia di Matev Rapor Dapodik."
          : `mata_pelajaran_id angka dari Dapodik belum ditemukan untuk: ${sampleUnmatched.join(", ")}.`;
        const pembInfo = samplePembLabels.length > 0
          ? ` Contoh Matev/pembelajaran di Dapodik: ${samplePembLabels.join(", ")}.`
          : rombelFetchNote
          ? ` (${rombelFetchNote}; existing matev: ${prepRes.data.existingMatevCount ?? 0}).`
          : "";
        const guruKelasSuffix = homeroomGuidance ? ` ${homeroomGuidance}` : "";
        setPushFeedback({
          type: "error",
          title: "Gagal Mengirim Mata Evaluasi ke Dapodik",
          detail: `Tidak ada Mata Evaluasi yang siap dikirim karena ${missingReason}${pembInfo}${guruKelasSuffix}`
        });
        return;
      }

      const itemByKey = new Map(payloadItems.map(it => [it.key, it]));
      const sentTargetsByKey = new Map<string, string[]>(
        targetRows
          .filter(r => Array.isArray(r.sentRecord?.sentTargets) && r.sentRecord!.sentTargets!.length > 0)
          .map(r => [r.key, r.sentRecord!.sentTargets!.map(t => t.trim().toLowerCase())])
      );
      const orderedSendList = (matchedTargets.length > 0
        ? matchedTargets.map(mt => ({
            base: itemByKey.get(mt.key),
            targetNamaEvaluasi: mt.targetNamaEvaluasi,
            noUrut: mt.noUrut ?? orderByKey[mt.key],
            isAlreadyInDapodik: Boolean(mt.isAlreadyInDapodik),
            isExpandedSplit: Boolean(mt.isExpandedSplit),
            dapodikMatevOverride: mt.dapodikMatevOverride
          }))
        : matchedKeys.map(k => ({
            base: itemByKey.get(k),
            targetNamaEvaluasi: undefined,
            noUrut: orderByKey[k],
            isAlreadyInDapodik: false,
            isExpandedSplit: false,
            dapodikMatevOverride: undefined
          }))
      )
        .filter((entry): entry is typeof entry & { base: (typeof payloadItems)[number] } => Boolean(entry.base))
        .filter(entry => {
          if (!shouldResumeOnlyUnsent) return true;
          const prevSent = sentTargetsByKey.get(entry.base.key);
          if (!prevSent || !entry.targetNamaEvaluasi) return true;
          return !prevSent.includes(entry.targetNamaEvaluasi.trim().toLowerCase());
        });

      if (orderedSendList.length === 0) {
        setPushFeedback({
          type: "success",
          title: "Semua Mata Evaluasi Sudah Terkirim",
          detail: `Tidak ada sisa target yang perlu dikirim${skippedAlreadySentCount > 0 ? ` (${skippedAlreadySentCount} sudah terkirim sebelumnya)` : ""}.`
        });
        return;
      }

      const waitCooldown = async (ms: number, reasonText: string) => {
        if (cancelMatevRef.current) return;
        setMatevProgressText("Menunggu Dapodik...");
        setPushFeedback({
          type: "info",
          title: "Menjeda Sejenak Agar Dapodik Tidak Sibuk",
          detail: reasonText,
          meta: sentCount > 0 ? `${sentCount} berhasil sejauh ini` : undefined
        });
        const step = 250;
        for (let elapsed = 0; elapsed < ms; elapsed += step) {
          if (cancelMatevRef.current) return;
          await new Promise(resolve => setTimeout(resolve, Math.min(step, ms - elapsed)));
        }
      };

      // Phase 2: send each matched Mata Evaluasi target one-by-one with cancel support, breathing cooldown & circuit breaker
      let sentCount = 0;
      let lastEndpoint = "postMatevRapor";
      const failedNotes: string[] = [];
      let consecutiveGatewayFailures = 0;
      let abortedByGateway = false;
      let abortedByUser = false;
      let skippedCount = 0;

      for (let i = 0; i < orderedSendList.length; i++) {
        if (cancelMatevRef.current) {
          abortedByUser = true;
          skippedCount = orderedSendList.length - i;
          break;
        }
        const entry = orderedSendList[i];
        const item = entry.base;
        const displayLabel = entry.targetNamaEvaluasi && entry.targetNamaEvaluasi !== item.namaMapel
          ? `${entry.targetNamaEvaluasi} (dari ${item.namaMapel})`
          : item.namaMapel;
        setMatevProgressText(`Mengirim ${i + 1}/${orderedSendList.length}...`);
        setPushFeedback({
          type: "info",
          title: `${entry.isAlreadyInDapodik ? "Memperbarui" : "Mengirim"} Mata Evaluasi (${i + 1}/${orderedSendList.length})`,
          detail: `Sedang mengirim ${displayLabel} (${item.kelas}-${item.paralel}) ke Dapodik...`,
          meta: sentCount > 0 ? `${sentCount} berhasil sejauh ini` : undefined
        });

        let needsSuccessPause = false;
        let needsTimeoutCooldown = false;
        try {
          const rowRes = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/send-matev", {
            tunnelUrl: urlValidation.origin,
            npsn: npsn.trim(),
            token: accessToken.trim(),
            semesterId: cleanSemId,
            skipDiscovery: true,
            matevList: [
              {
                ...item,
                noUrut: entry.noUrut,
                dapodikMatevOverride: entry.dapodikMatevOverride
              }
            ]
          });

          if (rowRes.ok && rowRes.data) {
            sentCount += 1;
            consecutiveGatewayFailures = 0;
            needsSuccessPause = i + 1 < orderedSendList.length;
            if (rowRes.data.endpoint) {
              lastEndpoint = rowRes.data.endpoint;
            }
            if (rowRes.data.data) {
              onServerDbSynced?.(rowRes.data.data);
            }
          } else {
            failedNotes.push(`${item.kelas}-${item.paralel} ${displayLabel}: ${rowRes.errorMessage}`);
            const upStatus = Number(rowRes.data?.upstreamStatus || rowRes.status || 0);
            const looksLikeGatewayError =
              Boolean(rowRes.data?.isGatewayError) ||
              [502, 503, 504, 520, 521, 522, 523, 524].includes(upStatus) ||
              /timeout|bad gateway|http 50[234]|http 52\d/i.test(String(rowRes.errorMessage || ""));
            if (looksLikeGatewayError) {
              consecutiveGatewayFailures += 1;
              if (consecutiveGatewayFailures >= 2) {
                abortedByGateway = true;
                skippedCount = orderedSendList.length - (i + 1);
                break;
              }
              needsTimeoutCooldown = i + 1 < orderedSendList.length;
            } else {
              consecutiveGatewayFailures = 0;
            }
          }
        } catch (rowErr: any) {
          failedNotes.push(
            `${item.kelas}-${item.paralel} ${displayLabel}: ${rowErr?.message || "network error"}`
          );
          consecutiveGatewayFailures += 1;
          if (consecutiveGatewayFailures >= 2) {
            abortedByGateway = true;
            skippedCount = orderedSendList.length - (i + 1);
            break;
          }
          needsTimeoutCooldown = i + 1 < orderedSendList.length;
        }

        if (needsTimeoutCooldown) {
          await waitCooldown(
            4000,
            "Menunggu Dapodik selesai memproses (4 detik) sebelum mencoba data berikutnya... Tutup sementara tab browser Dapodik agar server lokal tidak sibuk."
          );
        } else if (needsSuccessPause) {
          await waitCooldown(
            1500,
            `Berhasil mengirim ${displayLabel} (${item.kelas}-${item.paralel}). Memberi jeda 1,5 detik sebelum data berikutnya...`
          );
        }
      }

      const kodingOnlySkipped = unmatchedItems.filter(it => it.reason === "not_in_dapodik");
      const otherUnmatched = unmatchedItems.filter(it => it.reason !== "not_in_dapodik");
      if (kodingOnlySkipped.length > 0) {
        failedNotes.push(`Dilewati otomatis (${kodingOnlySkipped.length}): Koding dan Kecerdasan Artifisial tidak ada di Matev Rapor Dapodik.`);
      }
      if (otherUnmatched.length > 0) {
        const skippedNames = Array.from(new Set(otherUnmatched.map(it => it.namaMapel))).slice(0, 6);
        const pembHint = samplePembLabels.length > 0
          ? ` | Matev/Pembelajaran Dapodik: ${samplePembLabels.slice(0, 8).join(", ")}`
          : "";
        const sdHint = hasHomeroomGuruKelas && normalizeJenjang(db.sekolah.jenjang) === "SD"
          ? " | Mapel kelas SD tergabung di 'Guru Kelas SD/MI/SLB (400200000)'; klik 1. Tes Koneksi Kirim Nilai / Cek Nilai lebih dulu agar ID Matev Rapor Dapodik yang sudah ada terbaca."
          : "";
        failedNotes.push(`Belum terpadankan (${otherUnmatched.length}): ${skippedNames.join(", ")}${pembHint}${sdHint}`);
      }

      const totalCount = orderedSendList.length + otherUnmatched.length;
      const failCount = Math.max(0, totalCount - sentCount);
      const mappingHints: string[] = [];
      if (skippedAlreadySentCount > 0) mappingHints.push(`${skippedAlreadySentCount} sudah terkirim sebelumnya dilewati`);
      if (alreadyExistingCount > 0) mappingHints.push(`${alreadyExistingCount} sudah ada di Dapodik`);
      if (ipasExpandedCount > 0) mappingHints.push("IPAS dipetakan ke IPA & IPS");
      if (kodingOnlySkipped.length > 0) mappingHints.push("Koding & KA dilewati");
      const mappingSummary = mappingHints.length > 0 ? ` [${mappingHints.join(" • ")}]` : "";

      const stopNote = abortedByGateway
        ? ` Pengiriman dihentikan otomatis setelah 2 kali gagal berturut-turut (${skippedCount} sisa data belum terkirim). Progres yang berhasil sudah tersimpan otomatis — klik kembali tombol 2. Lanjutkan Kirim Matev untuk mengirim sisa yang belum terkirim.`
        : abortedByUser
        ? ` Pengiriman dibatalkan (${skippedCount} sisa data belum dikirim). Progres yang berhasil sudah tersimpan otomatis dan bisa dilanjutkan kapan saja.`
        : "";
      const detailSuffix = failedNotes.length > 0
        ? ` (${failCount > 0 ? `${failCount} belum terkirim` : "catatan"}: ${failedNotes.slice(0, 3).join("; ")})`
        : "";

      setPushFeedback({
        type: sentCount > 0 ? "success" : "error",
        title: sentCount > 0
          ? abortedByUser
            ? "Pengiriman Mata Evaluasi Dibatalkan"
            : abortedByGateway
            ? "Pengiriman Mata Evaluasi Terhenti"
            : "Kirim Mata Evaluasi Selesai"
          : abortedByUser
          ? "Pengiriman Mata Evaluasi Dibatalkan"
          : "Gagal Mengirim Mata Evaluasi ke Dapodik",
        detail: sentCount > 0
          ? `Berhasil mengirim ${sentCount} dari ${totalCount} target Mata Evaluasi ke Dapodik (${lastEndpoint}).${mappingSummary}${stopNote}${detailSuffix}`
          : `Tidak ada Mata Evaluasi yang berhasil dikirim dari ${totalCount} target.${mappingSummary}${stopNote}${detailSuffix}`,
        meta: sentCount > 0
          ? `Endpoint: ${lastEndpoint} • ${sentCount}/${totalCount} Mata Evaluasi`
          : undefined
      });
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal mengirim Mata Evaluasi (${err?.message || "network error"}).`
      });
    } finally {
      cancelMatevRef.current = false;
      setIsSendingMatev(false);
      setMatevProgressText("");
    }
  };

  const handleExportNilaiCsv = () => {
    if (pushNilaiRows.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "NISN",
      "Nama Siswa",
      "Agama",
      "Kelas",
      "Paralel",
      "Kode Mapel",
      "Mata Pelajaran",
      "KKM/KKTP",
      "NA SMT",
      "Predikat",
      "Rombongan Belajar ID",
      "Peserta Didik ID"
    ];
    const lines = [
      headers.map(esc).join(";"),
      ...pushNilaiRows.map(r =>
        [
          r.nisn,
          r.siswaNama,
          r.agama || "",
          r.kelas,
          r.paralel,
          r.kodeMapel,
          r.namaMapel,
          r.kktp,
          r.nilaiRapor,
          r.predikat,
          r.rombonganBelajarId || "",
          r.pesertaDidikId || ""
        ]
          .map(esc)
          .join(";")
      )
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nilai-rapor-dapodik-${(npsn || db.sekolah.npsn || "sekolah").trim()}-${cleanSemId || "sem"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSendNilaiRapor = async () => {
    if (isViewingArchive) {
      setPushFeedback({
        type: "error",
        title: "Mode Baca Arsip Aktif",
        detail: "Pengiriman Nilai Rapor ke Dapodik dinonaktifkan saat membuka arsip periode lalu."
      });
      return;
    }
    if (
      !validateSemesterIdInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }
    if (pushNilaiRows.length === 0) {
      setPushFeedback({
        type: "error",
        title: "Belum Ada Nilai Rapor Siap Kirim",
        detail: "Pastikan data siswa sudah ditarik dan nilai sumatif / SAS sudah diinput pada filter yang dipilih."
      });
      return;
    }

    if (pushTransport === "local_bridge") {
      if (!bridgeKey.trim()) {
        setPushFeedback({
          type: "error",
          title: "Kode Pairing Wajib Diisi",
          detail: "Jalankan node raport-sync-agent.mjs --serve di PC operator, lalu tempel Kode Pairing (6 karakter)."
        });
        return;
      }
      setIsSendingNilai(true);
      setPushFeedback({
        type: "info",
        title: "Mengirim Nilai Rapor via Sync Agent Lokal...",
        detail: `Mengirim ${pushNilaiRows.length} nilai ke Dapodik lokal tanpa tunnel...`
      });
      const CHUNK = 250;
      let totalOk = 0;
      let totalFailed = 0;
      let lastEndpoint = "postNilai";
      let lastErr = "";
      try {
        for (let i = 0; i < pushNilaiRows.length; i += CHUNK) {
          const slice = pushNilaiRows.slice(i, i + CHUNK);
          const doneSoFar = Math.min(i + slice.length, pushNilaiRows.length);
          setPushFeedback({
            type: "info",
            title: `Mengirim Nilai Rapor (${doneSoFar}/${pushNilaiRows.length})...`,
            detail: "Mengirim batch melalui Sync Agent Lokal ke Dapodik..."
          });
          const res = await callLocalBridge(
            "/push-nilai",
            {
              semesterId: cleanSemId,
              rows: slice.map(r => ({
                key: r.key,
                semesterId: r.semesterId,
                siswaId: r.siswaId,
                siswaNama: r.siswaNama,
                agama: r.agama,
                nisn: r.nisn,
                pesertaDidikId: r.pesertaDidikId,
                rombonganBelajarId: r.rombonganBelajarId,
                kelas: r.kelas,
                paralel: r.paralel,
                mapelId: r.mapelId,
                kodeMapel: r.kodeMapel,
                namaMapel: r.namaMapel,
                kktp: r.kktp,
                nilaiRapor: r.nilaiRapor,
                predikat: r.predikat
              }))
            },
            120000
          );
          if (res.status === 401 || res.status === 403) {
            lastErr = res.data?.message || `HTTP ${res.status}`;
            setBridgeStatus("error");
            break;
          }
          setBridgeStatus("connected");
          const succeeded = Array.isArray(res.data?.succeededItems) ? res.data.succeededItems : [];
          if (res.data?.endpoint) lastEndpoint = String(res.data.endpoint);
          if (res.data?.errorMessage) lastErr = String(res.data.errorMessage);
          totalFailed += Number(res.data?.failedCount || 0);
          if (succeeded.length > 0) {
            totalOk += succeeded.length;
            await recordDirectResultToCloud({
              kind: "nilai",
              semesterId: cleanSemId,
              endpoint: lastEndpoint,
              totalSourceCount: pushNilaiRows.length,
              succeededItems: succeeded
            });
          } else if (!res.ok) {
            break;
          }
        }
        if (totalOk > 0) {
          setPushFeedback({
            type: "success",
            title: "Kirim Nilai Rapor Berhasil",
            detail: `${totalOk} nilai terkirim ke Dapodik via Sync Agent Lokal${totalFailed > 0 ? ` (${totalFailed} dilewati)` : ""}.`,
            meta: `Endpoint: ${lastEndpoint} • Tanpa Tunnel`
          });
        } else {
          setPushFeedback({
            type: "error",
            title: "Gagal Mengirim Nilai Rapor",
            detail: lastErr || "Tidak ada nilai yang berhasil dikirim ke Dapodik lokal."
          });
        }
      } catch (err: any) {
        setBridgeStatus("error");
        setPushFeedback({
          type: "error",
          title: "Sync Agent Lokal Tidak Terjangkau",
          detail: `Pastikan perintah --serve sedang berjalan (${err?.message || "fetch failed"}).`
        });
      } finally {
        setIsSendingNilai(false);
      }
      return;
    }

    if (
      !validateCredentialsInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }

    setIsSendingNilai(true);
    setPushFeedback(null);
    try {
      const parsed = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/send-nilai", {
        tunnelUrl: urlValidation.origin,
        npsn: npsn.trim(),
        token: accessToken.trim(),
        semesterId: cleanSemId,
        nilaiList: pushNilaiRows.map(r => ({
          key: r.key,
          semesterId: r.semesterId,
          siswaId: r.siswaId,
          siswaNama: r.siswaNama,
          agama: r.agama,
          nisn: r.nisn,
          pesertaDidikId: r.pesertaDidikId,
          rombonganBelajarId: r.rombonganBelajarId,
          kelas: r.kelas,
          paralel: r.paralel,
          mapelId: r.mapelId,
          kodeMapel: r.kodeMapel,
          namaMapel: r.namaMapel,
          kktp: r.kktp,
          nilaiRapor: r.nilaiRapor,
          predikat: r.predikat
        }))
      });
      if (parsed.ok && parsed.data) {
        if (parsed.data.data) {
          onServerDbSynced?.(parsed.data.data);
        }
        setPushFeedback({
          type: "success",
          title: "Kirim Nilai Rapor ke Dapodik Berhasil",
          detail: parsed.data.message,
          meta: `Endpoint: ${parsed.data.endpoint} • ${parsed.data.sentCount} Nilai Rapor`
        });
      } else {
        setPushFeedback({
          type: "error",
          title: "Gagal Mengirim Nilai Rapor ke Dapodik",
          detail: parsed.errorMessage
        });
      }
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal mengirim Nilai Rapor (${err?.message || "network error"}).`
      });
    } finally {
      setIsSendingNilai(false);
    }
  };

  useEffect(() => {
    if (activeTab !== "push_nilai") return;
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
    fetch("/api/dapodik/agent/queue-status", { headers, credentials: "same-origin" })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!cancelled && data?.status === "success" && Number.isFinite(Number(data.pendingCount))) {
          setAgentPendingCount(Number(data.pendingCount));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTab, authToken]);

  const handleQueuePushAgent = async (kind: "matev" | "nilai") => {
    if (isViewingArchive) {
      setPushFeedback({
        type: "error",
        title: "Mode Baca Arsip Aktif",
        detail: "Antrean kirim ke Sync Agent dinonaktifkan saat membuka arsip periode lalu."
      });
      return;
    }
    if (
      !validateSemesterIdInput((title, detail) =>
        setPushFeedback({ type: "error", title, detail })
      )
    ) {
      return;
    }

    const matevTargets = matevSentAlreadyCount > 0 && matevUnsentRows.length > 0
      ? matevUnsentRows
      : matevPreviewRows;
    const sourceCount = kind === "matev" ? matevTargets.length : pushNilaiRows.length;
    if (sourceCount === 0) {
      setPushFeedback({
        type: "error",
        title: kind === "matev" ? "Daftar Mata Evaluasi Kosong" : "Belum Ada Nilai Rapor Siap Kirim",
        detail: "Pastikan filter Kelas / Paralel / Mapel memiliki data yang siap dikirim."
      });
      return;
    }

    setIsQueueingAgent(kind);
    setPushFeedback(null);
    try {
      const rows = kind === "matev"
        ? matevTargets.map(r => ({
            key: r.key,
            semesterId: r.semesterId,
            kelas: r.kelas,
            paralel: r.paralel,
            mapelId: r.mapelId,
            kodeMapel: r.kodeMapel,
            namaMapel: r.namaMapel,
            kktp: r.kktp,
            rombonganBelajarId: r.rombonganBelajarId,
            ptkId: r.ptkId,
            waliKelas: r.waliKelas
          }))
        : pushNilaiRows.map(r => ({
            key: r.key,
            semesterId: r.semesterId,
            siswaId: r.siswaId,
            siswaNama: r.siswaNama,
            nisn: r.nisn,
            pesertaDidikId: r.pesertaDidikId,
            rombonganBelajarId: r.rombonganBelajarId,
            kelas: r.kelas,
            paralel: r.paralel,
            mapelId: r.mapelId,
            kodeMapel: r.kodeMapel,
            namaMapel: r.namaMapel,
            kktp: r.kktp,
            nilaiRapor: r.nilaiRapor,
            predikat: r.predikat
          }));

      const scopeParts = [
        pushKelas !== "Semua" ? `Kelas ${pushKelas}` : "Semua Kelas",
        pushParalel !== "Semua" ? pushParalel : ""
      ].filter(Boolean).join("-");
      const label = kind === "matev"
        ? `Matev ${scopeParts} (${rows.length} mapel/rombel • Smt ${cleanSemId})`
        : `Nilai ${scopeParts} (${rows.length} nilai • Smt ${cleanSemId})`;

      const parsed = await fetchApiWithWarmupRetry("/api/dapodik/agent/queue-push", {
        kind,
        semesterId: cleanSemId,
        label,
        rows
      });

      if (parsed.ok && parsed.data) {
        if (Number.isFinite(Number(parsed.data.pendingCount))) {
          setAgentPendingCount(Number(parsed.data.pendingCount));
        }
        setPushFeedback({
          type: "success",
          title: kind === "matev"
            ? "Matev Masuk Antrean Sync Agent"
            : "Nilai Rapor Masuk Antrean Sync Agent",
          detail: parsed.data.message || "Jalankan node raport-sync-agent.mjs --push-only di PC operator Dapodik.",
          meta: `${rows.length} baris menunggu`
        });
      } else {
        setPushFeedback({
          type: "error",
          title: "Gagal Mengantrekan ke Sync Agent",
          detail: parsed.errorMessage
        });
      }
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal membuat antrean Sync Agent (${err?.message || "network error"}).`
      });
    } finally {
      setIsQueueingAgent(null);
    }
  };

  const handleExportQueuePacket = async () => {
    setPushFeedback(null);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
      const res = await fetch("/api/dapodik/agent/queue-export", {
        method: "GET",
        headers,
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setPushFeedback({
          type: "error",
          title: "Gagal Mengunduh Paket Antrean",
          detail: err.message || `Server mengembalikan HTTP ${res.status}.`
        });
        return;
      }
      const blob = await res.blob();
      const safeNpsn = (npsn || "sekolah").replace(/[^0-9A-Za-z_-]/g, "");
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = `antrean-dapodik-${safeNpsn}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      setPushFeedback({
        type: "success",
        title: "Paket Antrean Diunduh",
        detail: `Jalankan di PC Dapodik: $env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK"; node raport-sync-agent.mjs --file antrean-dapodik-${safeNpsn}.json — lalu unggah file hasil-kirim-dapodik-*.json lewat tombol Impor Hasil.`
      });
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal mengunduh paket antrean (${err?.message || "network error"}).`
      });
    }
  };

  const handleImportAgentReport = async (file: File | null) => {
    if (!file || isViewingArchive) return;
    setPushFeedback(null);
    try {
      const parsed = JSON.parse(await file.text());
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
      const res = await fetch("/api/dapodik/agent/import-report", {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify(parsed)
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPushFeedback({
          type: "error",
          title: "Gagal Mengimpor Hasil Kirim",
          detail: data.message || `Server mengembalikan HTTP ${res.status}.`
        });
        return;
      }
      if (Number.isFinite(Number(data.pendingCount))) {
        setAgentPendingCount(Number(data.pendingCount));
      }
      if (data.data) {
        onServerDbSynced?.(data.data);
      }
      setPushFeedback({
        type: "success",
        title: "Hasil Kirim Berhasil Diimpor",
        detail: data.message || "Status pengiriman Matev/Nilai berhasil diperbarui."
      });
    } catch {
      setPushFeedback({
        type: "error",
        title: "File Tidak Valid",
        detail: "Pastikan memilih file hasil-kirim-dapodik-*.json yang dihasilkan oleh raport-sync-agent.mjs."
      });
    }
  };

  const handleResetMatev = async () => {
    if (isViewingArchive || isResettingMatev) return;
    setIsResettingMatev(true);
    setPushFeedback(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
      const res = await fetch("/api/dapodik/agent/reset-matev", {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify({ semesterId: cleanSemId || undefined })
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPushFeedback({
          type: "error",
          title: "Gagal Mereset Kirim Matev",
          detail: data.message || `Server mengembalikan HTTP ${res.status}.`
        });
        return;
      }
      setShowResetMatevModal(false);
      if (Number.isFinite(Number(data.pendingCount))) {
        setAgentPendingCount(Number(data.pendingCount));
      }
      setLiveCheckResult(prev =>
        prev
          ? {
              ...prev,
              localSyncState: data.dapodikSyncState || {
                ...(prev.localSyncState || { matevSent: {}, nilaiSent: {} }),
                matevSent: {}
              }
            }
          : prev
      );
      if (data.data) {
        onServerDbSynced?.(data.data);
      }
      setPushFeedback({
        type: "success",
        title: "Status Kirim Matev Direset",
        detail:
          data.message ||
          "Seluruh status terkirim dan antrean Matev telah dibersihkan. Semua mapel/rombel siap diantrekan ulang dari awal."
      });
    } catch (err: any) {
      setPushFeedback({
        type: "error",
        title: "Kesalahan Jaringan",
        detail: `Gagal mereset status Kirim Matev (${err?.message || "network error"}).`
      });
    } finally {
      setIsResettingMatev(false);
    }
  };

  // Tab 3 handler: Cek Nilai Rapor Terkirim (Live)
  const handleCheckNilaiDapodik = async () => {
    if (
      !validateCredentialsInput((title, detail) =>
        setLiveCheckResult({
          checkedAt: Date.now(),
          dapodikMatevRows: [],
          dapodikNilaiRows: [],
          errorMessage: `${title}: ${detail}`
        })
      ) ||
      !validateSemesterIdInput((title, detail) =>
        setLiveCheckResult({
          checkedAt: Date.now(),
          dapodikMatevRows: [],
          dapodikNilaiRows: [],
          errorMessage: `${title}: ${detail}`
        })
      )
    ) {
      return;
    }

    setIsCheckingLive(true);
    try {
      const parsed = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/check-nilai", {
        tunnelUrl: urlValidation.origin,
        npsn: npsn.trim(),
        token: accessToken.trim(),
        semesterId: cleanSemId
      });
      if (parsed.ok && parsed.data) {
        setLiveCheckResult({
          checkedAt: Date.now(),
          matevCheck: parsed.data.matevCheck,
          nilaiCheck: parsed.data.nilaiCheck,
          dapodikMatevRows: Array.isArray(parsed.data.dapodikMatevRows) ? parsed.data.dapodikMatevRows : [],
          dapodikNilaiRows: Array.isArray(parsed.data.dapodikNilaiRows) ? parsed.data.dapodikNilaiRows : [],
          localSyncState: parsed.data.localSyncState
        });
      } else {
        setLiveCheckResult({
          checkedAt: Date.now(),
          dapodikMatevRows: [],
          dapodikNilaiRows: [],
          errorMessage: parsed.errorMessage
        });
      }
    } catch (err: any) {
      setLiveCheckResult({
        checkedAt: Date.now(),
        dapodikMatevRows: [],
        dapodikNilaiRows: [],
        errorMessage: `Tidak dapat memeriksa data ke Dapodik (${err?.message || "network error"}).`
      });
    } finally {
      setIsCheckingLive(false);
    }
  };

  useEffect(() => {
    return () => {
      if (activeTickerRef.current !== null) {
        window.clearInterval(activeTickerRef.current);
        activeTickerRef.current = null;
      }
    };
  }, []);

  const stopActiveTicker = () => {
    if (activeTickerRef.current !== null) {
      window.clearInterval(activeTickerRef.current);
      activeTickerRef.current = null;
    }
  };

  const beginStepProgress = (key: keyof SyncTargets, detail: string) => {
    stopActiveTicker();
    setProgressMap(prev => ({
      ...prev,
      [key]: { percent: 12, status: "running", detail }
    }));
    activeTickerRef.current = window.setInterval(() => {
      setProgressMap(prev => {
        const current = prev[key];
        if (!current || current.status !== "running") return prev;
        if (current.percent >= 88) return prev;
        const step = Math.max(2, Math.round((90 - current.percent) * 0.18));
        return {
          ...prev,
          [key]: {
            ...current,
            percent: Math.min(88, current.percent + step)
          }
        };
      });
    }, 220);
  };

  const finishStepProgress = (
    key: keyof SyncTargets,
    status: "done" | "error",
    detail: string
  ) => {
    stopActiveTicker();
    setProgressMap(prev => ({
      ...prev,
      [key]: {
        percent: status === "done" ? 100 : prev[key].percent,
        status,
        detail
      }
    }));
  };

  const cancelPendingProgress = () => {
    setProgressMap(prev => {
      const next = { ...prev };
      (Object.keys(next) as Array<keyof SyncTargets>).forEach(k => {
        if (next[k].status === "idle") {
          next[k] = {
            percent: 0,
            status: "skipped",
            detail: "Dibatalkan karena tahap sebelumnya gagal"
          };
        }
      });
      return next;
    });
  };

  const handlePullAndSync = async () => {
    if (isViewingArchive) {
      setStatusBanner({
        type: "error",
        title: "Mode Baca Arsip Aktif",
        detail: "Sinkronisasi dan penarikan data Dapodik dinonaktifkan saat membuka arsip periode lalu."
      });
      return;
    }
    if (
      !validateCredentialsInput((title, detail) =>
        setStatusBanner({ type: "error", title, detail })
      )
    ) {
      return;
    }
    if (!anyTargetSelected) {
      setStatusBanner({
        type: "error",
        title: "Tidak Ada Data Dipilih",
        detail: "Centang minimal satu kategori data di panel kanan untuk disinkronkan."
      });
      return;
    }

    setIsSyncing(true);
    setSyncStepLabel("Menyiapkan penarikan data...");
    onPullStatusChange?.(true);
    setStatusBanner(null);

    setProgressMap({
      sekolah: targets.sekolah
        ? { percent: 0, status: "idle", detail: "Menunggu giliran..." }
        : { percent: 0, status: "skipped", detail: "Dilewati" },
      gtk: targets.gtk
        ? { percent: 0, status: "idle", detail: "Menunggu giliran..." }
        : { percent: 0, status: "skipped", detail: "Dilewati" },
      rombel: targets.rombel
        ? { percent: 0, status: "idle", detail: "Menunggu giliran..." }
        : { percent: 0, status: "skipped", detail: "Dilewati" },
      pesertaDidik: targets.pesertaDidik
        ? { percent: 0, status: "idle", detail: "Menunggu giliran..." }
        : { percent: 0, status: "skipped", detail: "Dilewati" }
    });

    const updateStepDetail = (key: keyof SyncTargets, detail: string) => {
      setProgressMap(prev => {
        const current = prev[key];
        if (!current || current.status !== "running") return prev;
        return {
          ...prev,
          [key]: { ...current, detail }
        };
      });
    };

    const requestPullStep = async (
      stepKey: keyof SyncTargets,
      baseDetail: string,
      stepTargets: Partial<SyncTargets>,
      rombelLookup?: Record<string, { kelas: string; paralel: string; nama: string }>,
      gtkLookup?: Array<Record<string, any>>
    ) => {
      const payloadBody = {
        tunnelUrl: urlValidation.origin,
        npsn: npsn.trim(),
        token: accessToken.trim(),
        targets: {
          sekolah: Boolean(stepTargets.sekolah),
          gtk: Boolean(stepTargets.gtk),
          rombel: Boolean(stepTargets.rombel),
          pesertaDidik: Boolean(stepTargets.pesertaDidik)
        },
        rombelLookup: rombelLookup || lastRombelLookupRef.current,
        gtkLookup: gtkLookup || lastGtkLookupRef.current
      };

      const startRes = await fetchApiWithWarmupRetry("/api/dapodik/tunnel/pull-start", payloadBody);
      if (startRes.status === 404) {
        return fetchApiWithWarmupRetry("/api/dapodik/tunnel/pull", payloadBody);
      }
      if (!startRes.data || startRes.data.status !== "accepted" || !startRes.data.jobId) {
        return startRes;
      }

      const jobId = String(startRes.data.jobId);
      const headers: Record<string, string> = {};
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }

      const pollStartedAt = Date.now();
      const maxPollMs = stepTargets.pesertaDidik ? 185000 : 75000;
      let consecutiveNetErrors = 0;

      while (Date.now() - pollStartedAt < maxPollMs) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        try {
          const pollResp = await fetch(`/api/dapodik/tunnel/pull-status/${encodeURIComponent(jobId)}`, {
            method: "GET",
            headers,
            credentials: "same-origin"
          });
          if (pollResp.status === 401) {
            onUnauthorized?.();
          }
          const pollParsed = await parseSafeApiResponse(pollResp);
          if (pollParsed.isHtmlWarmup) {
            consecutiveNetErrors++;
            if (consecutiveNetErrors <= 4) continue;
            return pollParsed;
          }
          if (!pollResp.ok || !pollParsed.data) {
            return pollParsed;
          }
          consecutiveNetErrors = 0;

          const jobState = pollParsed.data;
          const elapsedSec = Math.max(1, Math.round((jobState.elapsedMs || Date.now() - pollStartedAt) / 1000));

          if (jobState.status === "running") {
            const phaseLabel = jobState.phase ? `${jobState.phase}` : baseDetail;
            updateStepDetail(stepKey, `${phaseLabel} (${elapsedSec} dtk)`);
            continue;
          }

          const finalPayload = jobState.result;
          const httpStatus = jobState.httpStatus || (jobState.status === "done" ? 200 : 422);
          return {
            ok: jobState.status === "done" && finalPayload?.status === "success",
            status: httpStatus,
            isHtmlWarmup: false,
            data: finalPayload,
            errorMessage:
              finalPayload?.message ||
              `Permintaan Dapodik gagal (HTTP ${httpStatus}).`
          };
        } catch (pollErr: any) {
          consecutiveNetErrors++;
          if (consecutiveNetErrors > 4) {
            return {
              ok: false,
              status: 0,
              isHtmlWarmup: false,
              data: null,
              errorMessage: `Koneksi ke server saat memantau progres terputus (${pollErr?.message || "network error"}).`
            };
          }
        }
      }

      return {
        ok: false,
        status: 408,
        isHtmlWarmup: false,
        data: null,
        errorMessage: stepTargets.pesertaDidik
          ? "Penarikan Data Siswa (getPesertaDidik) melewati batas waktu tunggu (>3 menit). Pastikan Dapodik tidak sedang hang/sibuk lalu coba tarik ulang hanya Data Siswa."
          : "Penarikan data Dapodik melewati batas waktu tunggu."
      };
    };

    let activeStepKey: keyof SyncTargets | null = null;
    let hasCommittedChanges = false;
    try {
      const allWarnings: string[] = [];
      let sekolahUpdated = false;
      let guruCount = 0;
      let rombelCount = 0;
      let siswaCount = 0;
      let latestRombelLookup: Record<string, { kelas: string; paralel: string; nama: string }> | undefined =
        lastRombelLookupRef.current;
      let latestGtkLookup: Array<Record<string, any>> | undefined = lastGtkLookupRef.current;
      let pulledGuruRows: Array<Omit<Guru, "id">> = [];
      let currentSekolah: Sekolah = { ...db.sekolah };
      let resolvedKepsekNamaFromDapodik = false;
      let resolvedKepsekNipFromDapodik = false;
      let resolvedTapelFromDapodik = false;
      let resolvedSemesterFromDapodik = false;

      if (targets.sekolah) {
        activeStepKey = "sekolah";
        setSyncStepLabel("Menarik Identitas Sekolah (getSekolah)...");
        beginStepProgress("sekolah", "Menarik profil sekolah...");
        const stepSek = await requestPullStep("sekolah", "Menarik profil sekolah...", { sekolah: true });
        if (!stepSek.ok) {
          finishStepProgress("sekolah", "error", "Gagal menarik data");
          cancelPendingProgress();
          setStatusBanner({
            type: "error",
            title: "Sinkronisasi Dapodik Gagal",
            detail: stepSek.errorMessage
          });
          return;
        }
        const pulledSek = stepSek.data?.data?.sekolah;
        const validJenjangs = ["PAUD", "SD", "SMP", "SMA", "SMK", "PKBM", "SLB"];
        const detectedJenjangFromDapodik =
          pulledSek?.jenjang && validJenjangs.includes(String(pulledSek.jenjang).toUpperCase())
            ? normalizeJenjang(pulledSek.jenjang)
            : undefined;
        if (pulledSek) {
          if (pulledSek.namaKepalaSekolah) resolvedKepsekNamaFromDapodik = true;
          if (pulledSek.nipKepalaSekolah) resolvedKepsekNipFromDapodik = true;
          if (pulledSek.tahunPelajaran) resolvedTapelFromDapodik = true;
          if (pulledSek.semester) resolvedSemesterFromDapodik = true;

          currentSekolah = {
            ...currentSekolah,
            ...(detectedJenjangFromDapodik ? { jenjang: detectedJenjangFromDapodik } : {}),
            ...(pulledSek.jenisSekolah === "Negeri" || pulledSek.jenisSekolah === "Swasta"
              ? { jenisSekolah: pulledSek.jenisSekolah }
              : {}),
            ...(pulledSek.sekolahId ? { sekolahId: String(pulledSek.sekolahId) } : {}),
            ...(pulledSek.bentukPendidikanId ? { bentukPendidikanId: String(pulledSek.bentukPendidikanId) } : {}),
            ...(pulledSek.bentukPendidikanStr ? { bentukPendidikanStr: String(pulledSek.bentukPendidikanStr) } : {}),
            namaSekolah: pulledSek.namaSekolah || currentSekolah.namaSekolah,
            npsn: pulledSek.npsn || currentSekolah.npsn,
            nss: pulledSek.nss || currentSekolah.nss,
            alamatSekolah: pulledSek.alamatSekolah || currentSekolah.alamatSekolah,
            kodePos: pulledSek.kodePos || currentSekolah.kodePos,
            desaKelurahan: pulledSek.desaKelurahan || currentSekolah.desaKelurahan,
            kecamatan: pulledSek.kecamatan || currentSekolah.kecamatan,
            kabupatenKota: pulledSek.kabupatenKota || currentSekolah.kabupatenKota,
            provinsi: pulledSek.provinsi || currentSekolah.provinsi,
            website: pulledSek.website || currentSekolah.website,
            email: pulledSek.email || currentSekolah.email,
            namaKepalaSekolah: pulledSek.namaKepalaSekolah || currentSekolah.namaKepalaSekolah,
            nipKepalaSekolah: pulledSek.nipKepalaSekolah || currentSekolah.nipKepalaSekolah,
            pemerintahDaerah:
              pulledSek.pemerintahDaerah ||
              currentSekolah.pemerintahDaerah ||
              (pulledSek.kabupatenKota ? `PEMERINTAH KABUPATEN ${String(pulledSek.kabupatenKota).toUpperCase()}` : ""),
            tahunPelajaran: pulledSek.tahunPelajaran || currentSekolah.tahunPelajaran,
            semester: pulledSek.semester || currentSekolah.semester
          };
          updateSekolah(currentSekolah);
          sekolahUpdated = true;
          hasCommittedChanges = true;
        }
        if (Array.isArray(stepSek.data?.warnings)) {
          allWarnings.push(...stepSek.data.warnings);
        }
        finishStepProgress(
          "sekolah",
          "done",
          pulledSek?.namaSekolah
            ? `Selesai (${pulledSek.namaSekolah}${detectedJenjangFromDapodik ? ` • ${detectedJenjangFromDapodik}` : ""})`
            : "Selesai (Diperbarui)"
        );
      }

      if (targets.gtk) {
        activeStepKey = "gtk";
        setSyncStepLabel("Menarik Data Guru / PTK (getGtk)...");
        beginStepProgress("gtk", "Menarik data GTK...");
        const stepGtk = await requestPullStep("gtk", "Menarik data GTK...", { gtk: true });
        if (!stepGtk.ok) {
          finishStepProgress("gtk", "error", "Gagal menarik data");
          cancelPendingProgress();
          if (hasCommittedChanges) {
            await onSyncSuccess?.();
          }
          setStatusBanner({
            type: "error",
            title: "Sinkronisasi Dapodik Gagal",
            detail: stepGtk.errorMessage
          });
          return;
        }
        const stepWarnings: string[] = Array.isArray(stepGtk.data?.warnings) ? stepGtk.data.warnings : [];
        if (stepWarnings.length > 0) {
          allWarnings.push(...stepWarnings);
        }
        if (Array.isArray(stepGtk.data?.gtkLookup)) {
          latestGtkLookup = stepGtk.data.gtkLookup;
          lastGtkLookupRef.current = latestGtkLookup;
        }
        const activeMetaGtk = stepGtk.data?.activeMeta || {};
        const pulledGuru = stepGtk.data?.data?.guru;
        if (Array.isArray(pulledGuru) && pulledGuru.length > 0) {
          pulledGuruRows = pulledGuru;
          onBulkAddGuru(pulledGuru);
          guruCount = pulledGuru.length;
          hasCommittedChanges = true;

          if (targets.sekolah) {
            const kepsek = pulledGuru.find((g: any) =>
              String(g.jabatan || "").toLowerCase().includes("kepala sekolah")
            );
            const nextNamaKepsek =
              !resolvedKepsekNamaFromDapodik && (activeMetaGtk.namaKepalaSekolah || kepsek?.nama)
                ? activeMetaGtk.namaKepalaSekolah || kepsek.nama
                : currentSekolah.namaKepalaSekolah;
            const candidateNip =
              activeMetaGtk.nipKepalaSekolah ||
              (kepsek?.nip && kepsek.nip !== "-" ? kepsek.nip : "");
            const nextNipKepsek =
              !resolvedKepsekNipFromDapodik && candidateNip
                ? candidateNip
                : currentSekolah.nipKepalaSekolah;
            const nextTapel =
              !resolvedTapelFromDapodik && activeMetaGtk.tahunPelajaran
                ? activeMetaGtk.tahunPelajaran
                : currentSekolah.tahunPelajaran;
            const nextSemester =
              !resolvedSemesterFromDapodik && activeMetaGtk.semester
                ? activeMetaGtk.semester
                : currentSekolah.semester;

            if (nextNamaKepsek !== currentSekolah.namaKepalaSekolah) resolvedKepsekNamaFromDapodik = true;
            if (nextNipKepsek !== currentSekolah.nipKepalaSekolah || candidateNip) resolvedKepsekNipFromDapodik = true;
            if (activeMetaGtk.tahunPelajaran) resolvedTapelFromDapodik = true;
            if (activeMetaGtk.semester) resolvedSemesterFromDapodik = true;

            if (
              nextNamaKepsek !== currentSekolah.namaKepalaSekolah ||
              nextNipKepsek !== currentSekolah.nipKepalaSekolah ||
              nextTapel !== currentSekolah.tahunPelajaran ||
              nextSemester !== currentSekolah.semester
            ) {
              currentSekolah = {
                ...currentSekolah,
                namaKepalaSekolah: nextNamaKepsek,
                nipKepalaSekolah: nextNipKepsek,
                tahunPelajaran: nextTapel,
                semester: nextSemester
              };
              updateSekolah(currentSekolah);
            }
          }
          finishStepProgress("gtk", "done", `Selesai (${guruCount} PTK)`);
        } else if (stepWarnings.some(w => w.toLowerCase().includes("getgtk"))) {
          finishStepProgress("gtk", "error", "Gagal menarik GTK");
        } else {
          finishStepProgress("gtk", "done", "Selesai (0 PTK)");
        }
      }

      if (targets.rombel) {
        activeStepKey = "rombel";
        setSyncStepLabel("Menarik Data Kelas / Rombel...");
        beginStepProgress("rombel", "Menarik & menautkan kelas...");
        const stepRombel = await requestPullStep("rombel", "Menarik & menautkan kelas...", { rombel: true }, undefined, latestGtkLookup);
        if (!stepRombel.ok) {
          finishStepProgress("rombel", "error", "Gagal menarik data");
          cancelPendingProgress();
          if (hasCommittedChanges) {
            await onSyncSuccess?.();
          }
          setStatusBanner({
            type: "error",
            title: "Sinkronisasi Dapodik Gagal",
            detail: stepRombel.errorMessage
          });
          return;
        }
        const stepWarnings: string[] = Array.isArray(stepRombel.data?.warnings) ? stepRombel.data.warnings : [];
        if (stepWarnings.length > 0) {
          allWarnings.push(...stepWarnings);
        }
        const activeMetaRombel = stepRombel.data?.activeMeta || {};
        if (targets.sekolah && (!resolvedTapelFromDapodik || !resolvedSemesterFromDapodik)) {
          const nextTapel =
            !resolvedTapelFromDapodik && activeMetaRombel.tahunPelajaran
              ? activeMetaRombel.tahunPelajaran
              : currentSekolah.tahunPelajaran;
          const nextSemester =
            !resolvedSemesterFromDapodik && activeMetaRombel.semester
              ? activeMetaRombel.semester
              : currentSekolah.semester;
          if (activeMetaRombel.tahunPelajaran) resolvedTapelFromDapodik = true;
          if (activeMetaRombel.semester) resolvedSemesterFromDapodik = true;
          if (
            nextTapel !== currentSekolah.tahunPelajaran ||
            nextSemester !== currentSekolah.semester
          ) {
            currentSekolah = {
              ...currentSekolah,
              tahunPelajaran: nextTapel,
              semester: nextSemester
            };
            updateSekolah(currentSekolah);
            hasCommittedChanges = true;
          }
        }
        const pulledData = stepRombel.data?.data || {};
        if (targets.gtk && Array.isArray(pulledData.guru) && pulledData.guru.length > 0) {
          pulledGuruRows = pulledData.guru;
          onBulkAddGuru(pulledGuruRows);
          guruCount = pulledGuruRows.length;
          hasCommittedChanges = true;
        }
        if (Array.isArray(pulledData.rombel)) {
          setPulledRombelPreview(pulledData.rombel);
          rombelCount = pulledData.rombel.length;
        }
        if (stepRombel.data?.rombelLookup && typeof stepRombel.data.rombelLookup === "object") {
          latestRombelLookup = stepRombel.data.rombelLookup;
          lastRombelLookupRef.current = latestRombelLookup;
        }
        if (rombelCount === 0 && stepWarnings.some(w => w.toLowerCase().includes("getrombonganbelajar"))) {
          finishStepProgress("rombel", "error", "Gagal menarik kelas");
        } else {
          finishStepProgress("rombel", "done", `Selesai (${rombelCount} kelas)`);
        }
      }

      if (targets.pesertaDidik) {
        activeStepKey = "pesertaDidik";
        setSyncStepLabel("Menarik Data Siswa / Peserta Didik...");
        beginStepProgress("pesertaDidik", "Menarik data peserta didik...");
        const stepPd = await requestPullStep("pesertaDidik", "Menarik data peserta didik...", { pesertaDidik: true }, latestRombelLookup);
        if (!stepPd.ok) {
          finishStepProgress("pesertaDidik", "error", "Gagal menarik data");
          cancelPendingProgress();
          if (hasCommittedChanges) {
            await onSyncSuccess?.();
          }
          setStatusBanner({
            type: "error",
            title: "Sinkronisasi Dapodik Gagal",
            detail: hasCommittedChanges
              ? `${stepPd.errorMessage} (Catatan: Data Sekolah/Guru/Kelas yang sudah ditarik pada tahap sebelumnya telah tersimpan. Anda dapat mencentang "Data Siswa" saja lalu tarik ulang.)`
              : stepPd.errorMessage
          });
          return;
        }
        const activeMetaPd = stepPd.data?.activeMeta || {};
        if (targets.sekolah && (!resolvedTapelFromDapodik || !resolvedSemesterFromDapodik)) {
          const nextTapel =
            !resolvedTapelFromDapodik && activeMetaPd.tahunPelajaran
              ? activeMetaPd.tahunPelajaran
              : currentSekolah.tahunPelajaran;
          const nextSemester =
            !resolvedSemesterFromDapodik && activeMetaPd.semester
              ? activeMetaPd.semester
              : currentSekolah.semester;
          if (
            nextTapel !== currentSekolah.tahunPelajaran ||
            nextSemester !== currentSekolah.semester
          ) {
            currentSekolah = {
              ...currentSekolah,
              tahunPelajaran: nextTapel,
              semester: nextSemester
            };
            updateSekolah(currentSekolah);
          }
        }
        const pulledSiswa = stepPd.data?.data?.siswa;
        if (Array.isArray(pulledSiswa) && pulledSiswa.length > 0) {
          const sortedPulledSiswa = sortSiswaByName(pulledSiswa);
          onBulkAddSiswa(sortedPulledSiswa);
          siswaCount = sortedPulledSiswa.length;
        }
        if (Array.isArray(stepPd.data?.warnings)) {
          allWarnings.push(...stepPd.data.warnings);
        }
        finishStepProgress("pesertaDidik", "done", `Selesai (${siswaCount} siswa)`);
      }

      activeStepKey = null;
      const cloudSaved = await onSyncSuccess?.();

      setStatusBanner({
        type: "success",
        title: "Sinkronisasi Data Dapodik Selesai",
        detail:
          cloudSaved === false
            ? "Data terpilih berhasil ditarik dari Web Service Dapodik dan disimpan di cache lokal browser (menunggu koneksi cloud)."
            : "Data terpilih berhasil ditarik dari Web Service Dapodik dan otomatis tersimpan ke cloud database.",
        summary: {
          sekolahUpdated,
          guruCount,
          rombelCount,
          siswaCount,
          tahunPelajaran: sekolahUpdated ? currentSekolah.tahunPelajaran : undefined,
          semester: sekolahUpdated ? currentSekolah.semester : undefined,
          nipKepalaSekolah: sekolahUpdated ? currentSekolah.nipKepalaSekolah : undefined
        },
        warnings: allWarnings
      });
    } catch (err: any) {
      if (activeStepKey) {
        finishStepProgress(activeStepKey, "error", "Koneksi terputus");
      }
      cancelPendingProgress();
      setStatusBanner({
        type: "error",
        title: "Kesalahan Koneksi Sinkronisasi",
        detail: `Gagal menarik data Dapodik (${err?.message || "network error"}).`
      });
    } finally {
      stopActiveTicker();
      setIsSyncing(false);
      setSyncStepLabel("");
      onPullStatusChange?.(false);
    }
  };

  const progressBarsMeta: Array<{
    key: keyof SyncTargets;
    label: string;
    barColor: string;
    iconBg: string;
    icon: React.ReactNode;
  }> = [
    {
      key: "sekolah",
      label: "Identitas Sekolah (getSekolah)",
      barColor: "bg-blue-600 dark:bg-blue-500",
      iconBg: "text-blue-600 dark:text-blue-400",
      icon: <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
    },
    {
      key: "gtk",
      label: "Data Guru / PTK (getGtk)",
      barColor: "bg-indigo-600 dark:bg-indigo-500",
      iconBg: "text-indigo-600 dark:text-indigo-400",
      icon: <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
    },
    {
      key: "rombel",
      label: "Data Kelas (getRombonganBelajar)",
      barColor: "bg-amber-500 dark:bg-amber-400",
      iconBg: "text-amber-600 dark:text-amber-400",
      icon: <GraduationCap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
    },
    {
      key: "pesertaDidik",
      label: "Data Siswa (getPesertaDidik)",
      barColor: "bg-emerald-600 dark:bg-emerald-500",
      iconBg: "text-emerald-600 dark:text-emerald-400",
      icon: <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
    }
  ];

  const syncOptions: Array<{
    key: keyof SyncTargets;
    title: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      key: "sekolah",
      title: "Identitas Sekolah (getSekolah)",
      description: "Nama sekolah, NPSN, alamat, kontak, nama & NIP Kepala Sekolah, serta Tahun Pelajaran & Semester aktif.",
      icon: <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
    },
    {
      key: "gtk",
      title: "Data Guru / PTK (getGtk)",
      description: "Nama & gelar, NIP/NUPTK, jabatan PTK, status kepegawaian, dan penugasan.",
      icon: <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
    },
    {
      key: "rombel",
      title: "Data Kelas / Rombel (getRombonganBelajar)",
      description: "Nama kelas reguler, tingkat, dan penautan otomatis Wali Kelas.",
      icon: <GraduationCap className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
    },
    {
      key: "pesertaDidik",
      title: "Data Siswa / Peserta Didik (getPesertaDidik)",
      description: "NIPD/NIS, NISN, biodata, orang tua, dan penempatan rombel aktif.",
      icon: <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
    }
  ];

  const renderConnectionCredentialsCard = (showSemesterInput: boolean) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Koneksi Web Service Dapodik (HTTPS Tunnel)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {activeTab === "pull"
              ? "Tarik data Sekolah, GTK, Rombel, dan Peserta Didik secara aman melalui server proxy."
              : "Gunakan tunnel HTTPS & Access Token Web Service Dapodik untuk kirim mata evaluasi, kirim nilai rapor, dan verifikasi data."}
          </p>
        </div>
        <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
          <Link2 className="w-4 h-4" />
        </div>
      </div>

      <div className="space-y-4">
        {/* URL Tunnel HTTPS Dapodik */}
        <div>
          <label
            htmlFor="dapodik-tunnel-url"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            URL Tunnel HTTPS Dapodik <span className="text-rose-500">*</span>
          </label>
          <input
            id="dapodik-tunnel-url"
            type="url"
            value={tunnelUrl}
            onChange={e => setTunnelUrl(e.target.value)}
            placeholder="https://nama-tunnel-anda.trycloudflare.com"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
          />
          {urlValidation.message ? (
            <p
              className={`mt-1.5 text-xs truncate ${
                urlValidation.isValid
                  ? "text-emerald-600 dark:text-emerald-400 font-medium"
                  : "text-rose-600 dark:text-rose-400 font-medium"
              }`}
              title={urlValidation.message}
            >
              {urlValidation.message}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
              Masukkan URL HTTPS publik dari Cloudflare Tunnel atau ngrok yang meneruskan port 5774.
            </p>
          )}
        </div>

        {/* NPSN, Access Token, and optional Semester ID */}
        <div className={`grid grid-cols-1 ${showSemesterInput ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}>
          <div>
            <label
              htmlFor="dapodik-npsn"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              NPSN Sekolah <span className="text-rose-500">*</span>
            </label>
            <input
              id="dapodik-npsn"
              type="text"
              value={npsn}
              onChange={e => setNpsn(e.target.value)}
              placeholder="Masukkan NPSN Sekolah"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
            />
          </div>

          {showSemesterInput && (
            <div>
              <label
                htmlFor="dapodik-semester-id"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Semester ID Dapodik <span className="text-rose-500">*</span>
              </label>
              <input
                id="dapodik-semester-id"
                type="text"
                maxLength={5}
                value={semesterId}
                onChange={e => setSemesterId(e.target.value.replace(/\D/g, "").slice(0, 5))}
                placeholder="20252"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
              {semesterId.trim().length > 0 && semesterId.trim().length < 5 ? (
                <p className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Semester ID harus tepat 5 digit angka (contoh: {deriveDapodikSemesterId(db.sekolah.tahunPelajaran, db.sekolah.semester)}).
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Otomatis dari {db.sekolah.tahunPelajaran} ({db.sekolah.semester}).
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="dapodik-access-token"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Access Token Web Service <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                id="dapodik-access-token"
                type={showToken ? "text" : "password"}
                value={accessToken}
                onChange={e => setAccessToken(e.target.value)}
                autoComplete="off"
                placeholder="Tempel Access Token Web Service"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowToken(prev => !prev)}
                aria-label={showToken ? "Sembunyikan token" : "Tampilkan token"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer transition-colors"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Token hanya disimpan sementara di memori sesi aktif.
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Breadcrumb & Page Heading + Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>Integrasi</span>
            <span aria-hidden="true">/</span>
            <span className="text-blue-600 dark:text-blue-400 font-medium">Sinkronisasi Dapodik</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
            Sinkronisasi & Pengiriman Nilai Dapodik
          </h1>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab("pull")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "pull"
                ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>Tarik Data Dapodik</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("push_nilai")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "push_nilai"
                ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Kirim Nilai ke Dapodik</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("cek_nilai")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "cek_nilai"
                ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Cek Nilai Terkirim</span>
          </button>
        </div>
      </div>

      {isViewingArchive && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Mode Baca Arsip:</strong> Anda sedang melihat arsip periode lalu. Penarikan data serta pengiriman Mata Evaluasi dan Nilai Rapor ke Dapodik dinonaktifkan. Kembali ke periode aktif untuk melakukan sinkronisasi.
          </span>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: TARIK DATA DAPODIK (Existing Pull Flow)                    */}
      {/* ================================================================= */}
      {activeTab === "pull" && (
        <div className="space-y-4">
          {/* Dual-Mode Ingestion Switcher */}
          <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPullMode("tunnel")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                pullMode === "tunnel"
                  ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Tunnel HTTPS</span>
            </button>
            <button
              type="button"
              onClick={() => setPullMode("agent")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                pullMode === "agent"
                  ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Sync Agent (Tanpa Tunnel)</span>
            </button>
            <button
              type="button"
              onClick={() => setPullMode("upload")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                pullMode === "upload"
                  ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs border border-slate-200/80 dark:border-slate-700"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Upload JSON Dapodik</span>
            </button>
          </div>

          {pullMode !== "tunnel" && (
            <DapodikDualModePanel
              mode={pullMode}
              authToken={authToken}
              npsn={npsn || db.sekolah.npsn || ""}
              isViewingArchive={isViewingArchive}
              onUnauthorized={onUnauthorized}
              onImported={onSyncSuccess}
            />
          )}

          {pullMode === "tunnel" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-5">
            {renderConnectionCredentialsCard(false)}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={isBusy}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {isTesting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <Link2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  )}
                  <span>{isTesting ? "Menguji Koneksi..." : "Uji Koneksi Dapodik"}</span>
                </button>

                {isTesting && (
                  <button
                    type="button"
                    onClick={handleCancelTest}
                    className="px-3.5 py-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-200 text-xs font-bold cursor-pointer transition-colors"
                  >
                    Batalkan
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePullAndSync}
                  disabled={isViewingArchive || isBusy || !anyTargetSelected}
                  className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                  <span>{isSyncing ? (syncStepLabel || "Menarik & Menyinkronkan...") : "Tarik & Sinkronkan Data"}</span>
                </button>
              </div>

              {/* Progress Bars Sinkronisasi Dapodik (0-100%) */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Progress Sinkronisasi Dapodik
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    0% – 100%
                  </span>
                </div>

                <div className="space-y-3">
                  {progressBarsMeta.map(bar => {
                    const state = progressMap[bar.key];
                    const isTargetActive = targets[bar.key];
                    const displayPercent = state.status === "idle" && !isTargetActive ? 0 : state.percent;
                    const displayDetail =
                      state.status === "idle" && !isTargetActive ? "Tidak dicentang" : state.detail;
                    const fillClass =
                      state.status === "error"
                        ? "bg-rose-500 dark:bg-rose-500"
                        : bar.barColor;

                    return (
                      <div key={bar.key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            {bar.icon}
                            <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                              {bar.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[11px] ${
                                state.status === "done"
                                  ? "text-emerald-600 dark:text-emerald-400 font-medium"
                                  : state.status === "error"
                                  ? "text-rose-600 dark:text-rose-400 font-medium"
                                  : state.status === "running"
                                  ? `${bar.iconBg} font-medium`
                                  : "text-slate-400 dark:text-slate-500"
                              }`}
                            >
                              {displayDetail}
                            </span>
                            <span className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 w-10 text-right">
                              {displayPercent}%
                            </span>
                          </div>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={bar.label}
                          aria-valuenow={displayPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="w-full h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ease-out ${fillClass}`}
                            style={{ width: `${displayPercent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status / Result Feedback Banner */}
              {statusBanner && (
                <div
                  role="status"
                  className={`rounded-lg border p-4 space-y-2.5 ${
                    statusBanner.type === "success"
                      ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-100"
                      : statusBanner.type === "info"
                      ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-100"
                      : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-100"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {statusBanner.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : statusBanner.type === "info" ? (
                      <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5 animate-spin" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold">{statusBanner.title}</p>
                        {typeof statusBanner.latencyMs === "number" && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {statusBanner.latencyMs} ms
                          </span>
                        )}
                      </div>
                      <p className="text-xs opacity-90 leading-relaxed">{statusBanner.detail}</p>
                    </div>
                  </div>

                  {statusBanner.summary && (
                    <div className="space-y-2.5 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/60 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <span className="block text-[11px] opacity-75">Sekolah</span>
                          <span className="font-bold font-mono tabular-nums">
                            {statusBanner.summary.sekolahUpdated ? "Diperbarui" : "Dilewati"}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] opacity-75">Guru / PTK</span>
                          <span className="font-bold font-mono tabular-nums">
                            {statusBanner.summary.guruCount} data
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] opacity-75">Rombel</span>
                          <span className="font-bold font-mono tabular-nums">
                            {statusBanner.summary.rombelCount} kelas
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] opacity-75">Peserta Didik</span>
                          <span className="font-bold font-mono tabular-nums">
                            {statusBanner.summary.siswaCount} siswa
                          </span>
                        </div>
                      </div>
                      {statusBanner.summary.sekolahUpdated && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-emerald-200/50 dark:border-emerald-800/40">
                          <div>
                            <span className="block text-[11px] opacity-75">NIP Kepala Sekolah</span>
                            <span className="font-bold font-mono tabular-nums">
                              {statusBanner.summary.nipKepalaSekolah || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] opacity-75">Tahun Pelajaran</span>
                            <span className="font-bold font-mono tabular-nums">
                              {statusBanner.summary.tahunPelajaran || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] opacity-75">Semester Aktif</span>
                            <span className="font-bold font-mono tabular-nums">
                              {statusBanner.summary.semester || "-"}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {statusBanner.warnings && statusBanner.warnings.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                      Catatan: {statusBanner.warnings.join(" · ")}
                    </p>
                  )}
                </div>
              )}
            </div>

            {pulledRombelPreview.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Ringkasan Penautan Rombel & Wali Kelas
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {pulledRombelPreview.length} rombel
                  </span>
                </div>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Rombel</th>
                        <th className="px-3 py-2 font-semibold">Kelas</th>
                        <th className="px-3 py-2 font-semibold">Paralel</th>
                        <th className="px-3 py-2 font-semibold">Wali Kelas Tertaut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {pulledRombelPreview.map((item, idx) => (
                        <tr key={`${item.nama}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{item.nama}</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">{item.kelas}</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">{item.paralel}</td>
                          <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{item.waliKelas}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Right Column */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Pilih Data yang Disinkronkan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Data dicocokkan otomatis berdasarkan NIP/NUPTK, Nama Kelas, dan NISN/NIS agar tidak menimbulkan duplikasi.
                </p>
              </div>

              <div className="space-y-2.5">
                {syncOptions.map(option => {
                  const isChecked = targets[option.key];
                  return (
                    <label
                      key={option.key}
                      className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                        isChecked
                          ? "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          : "border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isViewingArchive || isBusy}
                        onChange={() => toggleTarget(option.key)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 accent-blue-600 focus:ring-blue-500 cursor-pointer shrink-0 disabled:opacity-50"
                      />
                      <div className="mt-0.5">{option.icon}</div>
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                          {option.title}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {option.description}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Panduan Singkat Dapodik Web Service
              </h2>
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal pl-4">
                <li>
                  Buka aplikasi Dapodik sekolah Anda, masuk ke menu{" "}
                  <strong className="text-slate-800 dark:text-slate-100">Pengaturan &rarr; Web Service</strong>.
                </li>
                <li>
                  Tambahkan koneksi baru (IP{" "}
                  <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">127.0.0.1</code>{" "}
                  atau{" "}
                  <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">localhost</code>
                  ), lalu salin <strong className="text-slate-800 dark:text-slate-100">Access Token</strong>.
                </li>
                <li>
                  Pastikan tunnel HTTPS meneruskan ke{" "}
                  <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">http://localhost:5774</code>.
                </li>
                <li>
                  Klik <strong className="text-slate-800 dark:text-slate-100">Uji Koneksi Dapodik</strong> lalu tekan{" "}
                  <strong className="text-slate-800 dark:text-slate-100">Tarik &amp; Sinkronkan Data</strong>.
                </li>
              </ol>
            </div>
          </div>
        </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: KIRIM NILAI KE DAPODIK                                     */}
      {/* ================================================================= */}
      {activeTab === "push_nilai" && (
        <div className="space-y-6">
          {/* Pilihan Jalur Kirim */}
          <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 w-fit">
            <button
              type="button"
              onClick={() => {
                setPushTransport("local_bridge");
                saveBridgePrefs("local_bridge", bridgeUrl, bridgeKey);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                pushTransport === "local_bridge"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Sync Agent Lokal (Tanpa Tunnel)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPushTransport("tunnel");
                saveBridgePrefs("tunnel", bridgeUrl, bridgeKey);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                pushTransport === "tunnel"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>URL Tunnel (Cloudflare / ngrok)</span>
            </button>
          </div>

          {pushTransport === "local_bridge" ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Kirim Langsung via Sync Agent Lokal (Tanpa Tunnel)</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Jalankan sekali di PowerShell PC operator Dapodik, lalu tempel <strong>Kode Pairing</strong> yang muncul agar tombol 1, 2, dan 3 langsung bekerja.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadAgentFromPushTab()}
                  disabled={isDownloadingAgentScript}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isDownloadingAgentScript ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>Unduh raport-sync-agent.mjs</span>
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2">
                <code className="text-[11px] font-mono text-slate-700 dark:text-slate-200 overflow-x-auto flex-1 whitespace-nowrap">
                  $env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK_ANDA"; node raport-sync-agent.mjs --serve
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText('$env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK_ANDA"; node raport-sync-agent.mjs --serve');
                    setBridgeCmdCopied(true);
                    setTimeout(() => setBridgeCmdCopied(false), 1800);
                  }}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {bridgeCmdCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{bridgeCmdCopied ? "Tersalin" : "Salin"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Alamat Bridge Lokal
                  </label>
                  <input
                    type="text"
                    value={bridgeUrl}
                    onChange={e => {
                      setBridgeUrl(e.target.value);
                      saveBridgePrefs(pushTransport, e.target.value, bridgeKey);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-100"
                    placeholder="http://127.0.0.1:5775"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Kode Pairing (dari terminal)
                  </label>
                  <input
                    type="text"
                    value={bridgeKey}
                    onChange={e => {
                      const val = e.target.value.toUpperCase().slice(0, 12);
                      setBridgeKey(val);
                      saveBridgePrefs(pushTransport, bridgeUrl, val);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono uppercase tracking-wider text-slate-800 dark:text-slate-100"
                    placeholder="Contoh: A1B2C3"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Semester ID Dapodik
                  </label>
                  <input
                    type="text"
                    value={semesterId}
                    onChange={e => setSemesterId(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-100"
                    placeholder="20261"
                  />
                </div>
              </div>
              {bridgeStatus === "connected" && (
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Sync Agent Lokal terhubung — tombol 1, 2, dan 3 siap digunakan.
                </p>
              )}
            </div>
          ) : (
            renderConnectionCredentialsCard(true)
          )}

          {/* Step 1 + Target Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Alur Pengiriman Nilai Rapor ke Dapodik
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Urutan pengiriman resmi: (1) Tes Koneksi &rarr; (2) Kirim Mata Evaluasi (Matev) &rarr; (3) Kirim Nilai Rapor (NA SMT).
                </p>
              </div>
              {effectiveSyncState.lastPushAt && (
                <div className="text-right">
                  <span className="block text-[10px] uppercase font-bold text-slate-400">Pengiriman Terakhir</span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {formatDateTimeId(effectiveSyncState.lastPushAt)}
                  </span>
                </div>
              )}
            </div>

            {/* Filter Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Filter Kelas
                </label>
                <select
                  value={pushKelas}
                  onChange={e => setPushKelas(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  <option value="Semua">Semua ({JENJANG_META[normalizeJenjang(db.sekolah.jenjang)].kelasRangeLabel})</option>
                  {getKelasListForJenjang(db.sekolah.jenjang).map(k => (
                    <option key={k} value={k}>{formatKelasLabel(k, db.sekolah.jenjang)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Filter Paralel / Rombel
                </label>
                <select
                  value={pushParalel}
                  onChange={e => setPushParalel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  <option value="Semua">Semua Paralel</option>
                  {["A", "B", "C", "D"].map(p => (
                    <option key={p} value={p}>Paralel {p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Filter Mata Pelajaran
                </label>
                <select
                  value={pushMapelId}
                  onChange={e => setPushMapelId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  <option value="Semua">Semua Mata Pelajaran</option>
                  {db.mapel.map(m => (
                    <option key={m.id} value={m.id}>{m.kode} - {m.nama}</option>
                  ))}
                </select>
              </div>
            </div>

            {normalizeJenjang(db.sekolah.jenjang) === "SD" && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-800 dark:text-slate-100">Pemetaan Otomatis Matev Dapodik SD:</span>{" "}
                Pendidikan Pancasila → PPKn • Matematika → Matematika (Umum) • <strong>IPAS → IPA &amp; IPS</strong> • Seni &amp; Budaya → Seni Budaya dan Keterampilan • Mulok (B. Inggris, B. Jawa, Dawet Ayu Banjarnegara) dipadankan dengan Guru Kelas • <strong>Koding &amp; KA</strong> dilewati otomatis karena tidak tersedia di Matev Rapor Dapodik.
              </div>
            )}

            {/* 3 Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleTestNilaiConnection}
                disabled={isBusy}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isTestingNilai ? <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> : <ShieldCheck className="w-4 h-4 text-blue-600" />}
                <span>{isTestingNilai ? "Menguji Koneksi Nilai..." : "1. Tes Koneksi Kirim Nilai"}</span>
              </button>

              {isTestingNilai && (
                <button
                  type="button"
                  onClick={handleCancelTest}
                  className="px-3.5 py-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  Batalkan
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSendMatev(false)}
                disabled={isViewingArchive || isBusy || matevPreviewRows.length === 0}
                className="px-4 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isSendingMatev ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookCheck className="w-4 h-4" />}
                <span>
                  {isSendingMatev
                    ? (matevProgressText || "Mengirim Mata Evaluasi...")
                    : matevSentAlreadyCount > 0 && matevUnsentRows.length > 0
                    ? `2. Lanjutkan Kirim Matev (${matevUnsentRows.length})`
                    : matevSentAlreadyCount > 0 && matevUnsentRows.length === 0
                    ? `2. Kirim Ulang Matev (${matevPreviewRows.length})`
                    : `2. Kirim Mata Evaluasi (${matevPreviewRows.length})`}
                </span>
              </button>

              {!isSendingMatev && matevSentAlreadyCount > 0 && matevUnsentRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSendMatev(true)}
                  disabled={isViewingArchive || isBusy}
                  className="px-3 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50 text-amber-800 dark:text-amber-200 text-xs font-bold cursor-pointer transition-colors"
                  title="Kirim ulang seluruh Mata Evaluasi termasuk yang sudah berstatus Terkirim"
                >
                  Kirim Ulang Semua ({matevPreviewRows.length})
                </button>
              )}

              {isSendingMatev && (
                <button
                  type="button"
                  onClick={() => {
                    cancelMatevRef.current = true;
                  }}
                  className="px-3.5 py-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  Batalkan
                </button>
              )}

              <button
                type="button"
                onClick={handleSendNilaiRapor}
                disabled={isViewingArchive || isBusy || pushNilaiRows.length === 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isSendingNilai ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{isSendingNilai ? "Mengirim Nilai Rapor..." : `3. Kirim Nilai Rapor (${pushNilaiRows.length})`}</span>
              </button>
            </div>

            {/* Alternatif Tanpa Tunnel: Kirim melalui Sync Agent Lokal */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Atau kirim tanpa tunnel lewat Sync Agent Lokal</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Antrekan lalu jalankan via <code className="font-mono">--file antrean-dapodik-{(npsn || "NPSN").replace(/[^0-9A-Za-z_-]/g, "")}.json</code> (direkomendasikan di URL preview <code className="font-mono">ais-dev</code>/<code className="font-mono">ais-pre</code>) atau <code className="font-mono">--push-only</code> di domain produksi.
                  {agentPendingCount > 0 && (
                    <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-300">
                      ({agentPendingCount} tugas menunggu)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleQueuePushAgent("matev")}
                  disabled={isViewingArchive || isBusy || matevPreviewRows.length === 0}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50 text-amber-800 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isQueueingAgent === "matev" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookCheck className="w-3.5 h-3.5" />}
                  <span>
                    Antrekan Matev ({matevSentAlreadyCount > 0 && matevUnsentRows.length > 0 ? matevUnsentRows.length : matevPreviewRows.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleQueuePushAgent("nilai")}
                  disabled={isViewingArchive || isBusy || pushNilaiRows.length === 0}
                  className="px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50 text-indigo-700 dark:text-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isQueueingAgent === "nilai" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Antrekan Nilai ({pushNilaiRows.length})</span>
                </button>
                {agentPendingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleExportQueuePacket()}
                    className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-900 dark:text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Paket (.json)</span>
                  </button>
                )}
                <label
                  className={`px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isViewingArchive ? "opacity-50 pointer-events-none" : ""
                  }`}
                >
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    disabled={isViewingArchive}
                    onChange={e => {
                      const file = e.target.files?.[0] || null;
                      e.target.value = "";
                      void handleImportAgentReport(file);
                    }}
                  />
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Impor Hasil (.json)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("pull");
                    setPullMode("agent");
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Lihat Antrean
                </button>
              </div>
            </div>

            {pushFeedback && (
              <div
                role="status"
                className={`rounded-lg border p-4 flex items-start gap-3 ${
                  pushFeedback.type === "success"
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-100"
                    : pushFeedback.type === "info"
                    ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-100"
                    : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-100"
                }`}
              >
                {pushFeedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : pushFeedback.type === "info" ? (
                  <Loader2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 animate-spin" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold">{pushFeedback.title}</p>
                    {pushFeedback.meta && (
                      <span className="text-[11px] font-mono opacity-80">{pushFeedback.meta}</span>
                    )}
                  </div>
                  <p className="text-xs opacity-90">{pushFeedback.detail}</p>
                </div>
              </div>
            )}
          </div>

          {/* Preview Tables Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Preview Mata Evaluasi */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Pratinjau Mata Evaluasi (Matev)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Komponen mapel per rombel & KKTP yang akan didaftarkan ke Dapodik.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                    {matevSentAlreadyCount > 0
                      ? `${matevSentAlreadyCount} terkirim • ${matevUnsentRows.length} belum`
                      : `${matevPreviewRows.length} baris`}
                  </span>
                  {!isViewingArchive && (matevSentAlreadyCount > 0 || agentPendingCount > 0) && (
                    <button
                      type="button"
                      onClick={() => setShowResetMatevModal(true)}
                      disabled={isBusy}
                      title="Reset status terkirim & antrean Matev agar bisa dikirim ulang dari awal"
                      className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50 text-rose-700 dark:text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto max-h-96 border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Rombel</th>
                      <th className="px-3 py-2 font-semibold">Mata Evaluasi</th>
                      <th className="px-3 py-2 font-semibold text-center whitespace-nowrap">KKM/KKTP</th>
                      <th className="px-3 py-2 font-semibold text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {matevPreviewRows.slice(0, 100).map(row => (
                      <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {row.kelas}-{row.paralel}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">{row.namaMapel}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{row.kodeMapel} · Wali: {row.waliKelas}</div>
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-slate-700 dark:text-slate-200">{row.kktp}</td>
                        <td className="px-3 py-2 text-center">
                          {isMatevRowCompletelySent(row) ? (
                            <span className="inline-flex px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                              Terkirim
                            </span>
                          ) : row.sentRecord ? (
                            <span className="inline-flex px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                              Sebagian
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[10px]">
                              Belum
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {matevPreviewRows.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                          Tidak ada Mata Evaluasi untuk filter ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {matevPreviewRows.length > 100 && (
                <p className="text-[11px] text-slate-400 text-right">
                  Menampilkan 100 dari {matevPreviewRows.length} Mata Evaluasi. Semua tetap ikut terkirim.
                </p>
              )}
            </div>

            {/* Preview Nilai Rapor */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Pratinjau Nilai Rapor Siap Kirim (NA SMT)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dihitung otomatis sesuai bobot {db.bobotRapor?.bobotSumatif ?? 50}% Sumatif & {db.bobotRapor?.bobotSas ?? 50}% SAS.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {pushNilaiRows.length} nilai siap kirim
                  </span>
                  <button
                    type="button"
                    onClick={handleExportNilaiCsv}
                    disabled={pushNilaiRows.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
                    title="Unduh CSV cadangan untuk Excel jika endpoint POST Dapodik diblokir"
                  >
                    <Download className="w-3 h-3" />
                    Ekspor CSV
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-96 border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Siswa</th>
                      <th className="px-3 py-2 font-semibold">Kelas</th>
                      <th className="px-3 py-2 font-semibold">Mapel</th>
                      <th className="px-3 py-2 font-semibold text-center whitespace-nowrap">KKM/KKTP</th>
                      <th className="px-3 py-2 font-semibold text-center">NA SMT</th>
                      <th className="px-3 py-2 font-semibold text-center">Predikat</th>
                      <th className="px-3 py-2 font-semibold text-center">Status Kirim</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pushNilaiRows.slice(0, 120).map(row => {
                      const alreadySynced = row.sentRecord && row.sentRecord.nilaiRapor === row.nilaiRapor;
                      const changedSincePush = row.sentRecord && row.sentRecord.nilaiRapor !== row.nilaiRapor;
                      const belowKktp = row.nilaiRapor < row.kktp;
                      return (
                        <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">{row.siswaNama}</div>
                            <div className="text-[10px] font-mono text-slate-400">NISN: {row.nisn}</div>
                          </td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap text-slate-700 dark:text-slate-200">{row.kelas}-{row.paralel}</td>
                          <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-300">{row.kodeMapel}</td>
                          <td className="px-3 py-2 text-center font-mono text-slate-600 dark:text-slate-300">{row.kktp}</td>
                          <td className={`px-3 py-2 text-center font-mono font-bold ${belowKktp ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-slate-100"}`}>
                            {row.nilaiRapor}
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-bold text-slate-800 dark:text-slate-100">{row.predikat}</td>
                          <td className="px-3 py-2 text-center">
                            {alreadySynced ? (
                              <span className="inline-flex px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                                Terkirim ({row.sentRecord?.nilaiRapor})
                              </span>
                            ) : changedSincePush ? (
                              <span className="inline-flex px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                                Berubah ({row.sentRecord?.nilaiRapor} &rarr; {row.nilaiRapor})
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[10px]">
                                Belum Dikirim
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {pushNilaiRows.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-10 text-center text-slate-400">
                          {activeSiswa.length === 0
                            ? "Belum ada Data Murid. Silakan tarik data dari Dapodik pada tab pertama."
                            : "Belum ada nilai sumatif/SAS yang diinput untuk filter ini."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {pushNilaiRows.length > 120 && (
                <p className="text-[11px] text-slate-400 text-right">
                  Menampilkan 120 dari {pushNilaiRows.length} entri nilai. Seluruh {pushNilaiRows.length} nilai akan dikirim saat Anda menekan tombol kirim.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: CEK NILAI RAPOR YANG TERKIRIM KE DAPODIK                   */}
      {/* ================================================================= */}
      {activeTab === "cek_nilai" && (
        <div className="space-y-6">
          {renderConnectionCredentialsCard(true)}

          {/* Live Check Trigger & KPI Cards */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Verifikasi & Rekonsiliasi Nilai Rapor Dapodik
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Bandingkan nilai rapor lokal (NA SMT) terhadap nilai yang telah dikirim atau terbaca langsung di Web Service Dapodik.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCheckNilaiDapodik}
                disabled={isBusy}
                className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                {isCheckingLive ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
                <span>{isCheckingLive ? "Memeriksa ke Dapodik..." : "Cek Nilai Rapor di Dapodik (Live)"}</span>
              </button>
            </div>

            {/* Live Check Diagnostics Banner */}
            {liveCheckResult && (
              <div
                className={`rounded-lg border p-4 space-y-2 ${
                  liveCheckResult.errorMessage
                    ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-100"
                    : "bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-slate-800 dark:text-slate-100"
                }`}
              >
                {liveCheckResult.errorMessage ? (
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{liveCheckResult.errorMessage}</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`w-4 h-4 shrink-0 ${liveCheckResult.matevCheck?.ok ? "text-emerald-600" : "text-amber-500"}`} />
                      <span>
                        <strong>Mata Evaluasi:</strong> {liveCheckResult.matevCheck?.note}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`w-4 h-4 shrink-0 ${liveCheckResult.nilaiCheck?.ok ? "text-emerald-600" : "text-amber-500"}`} />
                      <span>
                        <strong>Nilai Rapor Live:</strong> {liveCheckResult.nilaiCheck?.note}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4">
                <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Total Nilai Siap Rapor
                </span>
                <span className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
                  {checkKpiSummary.total}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
                <span className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Terkirim & Sesuai
                </span>
                <span className="text-2xl font-extrabold font-mono text-emerald-700 dark:text-emerald-400">
                  {checkKpiSummary.sesuai}
                </span>
              </div>
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4">
                <span className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Berbeda / Perlu Kirim Ulang
                </span>
                <span className="text-2xl font-extrabold font-mono text-amber-700 dark:text-amber-400">
                  {checkKpiSummary.berbeda}
                </span>
              </div>
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-4">
                <span className="block text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Belum Terkirim
                </span>
                <span className="text-2xl font-extrabold font-mono text-rose-700 dark:text-rose-400">
                  {checkKpiSummary.belum}
                </span>
              </div>
            </div>

            {/* Filters for Check Table */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select
                value={cekKelas}
                onChange={e => setCekKelas(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="Semua">Semua Kelas</option>
                {getKelasListForJenjang(db.sekolah.jenjang).map(k => (
                  <option key={k} value={k}>{formatKelasLabel(k, db.sekolah.jenjang)}</option>
                ))}
              </select>

              <select
                value={cekParalel}
                onChange={e => setCekParalel(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="Semua">Semua Paralel</option>
                {["A", "B", "C", "D"].map(p => (
                  <option key={p} value={p}>Paralel {p}</option>
                ))}
              </select>

              <select
                value={cekMapelId}
                onChange={e => setCekMapelId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="Semua">Semua Mapel</option>
                {db.mapel.map(m => (
                  <option key={m.id} value={m.id}>{m.kode} - {m.nama}</option>
                ))}
              </select>

              <select
                value={cekStatusFilter}
                onChange={e => setCekStatusFilter(e.target.value as any)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="semua">Semua Status</option>
                <option value="sesuai">Sesuai / Terkirim</option>
                <option value="berbeda">Berbeda / Perlu Kirim Ulang</option>
                <option value="belum">Belum Terkirim</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cekSearch}
                  onChange={e => setCekSearch(e.target.value)}
                  placeholder="Cari nama / NISN / mapel..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Reconciliation Table */}
            <div className="overflow-x-auto max-h-[460px] border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Siswa / NISN</th>
                    <th className="px-3 py-2.5 font-semibold">Kelas</th>
                    <th className="px-3 py-2.5 font-semibold">Mata Pelajaran</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Nilai Lokal (NA SMT)</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Nilai Terkirim / Dapodik</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Selisih</th>
                    <th className="px-3 py-2.5 font-semibold">Sumber / Waktu</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredCheckRows.slice(0, 200).map(row => (
                    <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{row.siswaNama}</div>
                        <div className="text-[10px] font-mono text-slate-400">NISN: {row.nisn}</div>
                      </td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap text-slate-700 dark:text-slate-200">{row.kelas}-{row.paralel}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{row.namaMapel}</div>
                        <div className="text-[10px] font-mono text-slate-400">{row.kodeMapel}</div>
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                        {row.nilaiRapor}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                        {row.remoteScore !== undefined ? row.remoteScore : "-"}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-slate-700 dark:text-slate-300">
                        {row.diff === null ? "-" : row.diff === 0 ? "0" : row.diff > 0 ? `+${row.diff}` : row.diff}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <div>{row.remoteSource}</div>
                        {row.sentAt && <div className="text-[10px]">{formatDateTimeId(row.sentAt)}</div>}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {row.statusKey === "sesuai" ? (
                          <span className="inline-flex px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                            Sesuai
                          </span>
                        ) : row.statusKey === "berbeda" ? (
                          <span className="inline-flex px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                            Berbeda
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold text-[10px]">
                            Belum Terkirim
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredCheckRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-10 text-center text-slate-400">
                        Tidak ada data nilai rapor yang sesuai dengan filter pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredCheckRows.length > 200 && (
              <p className="text-[11px] text-slate-400 text-right">
                Menampilkan 200 dari {filteredCheckRows.length} baris hasil rekonsiliasi.
              </p>
            )}
          </div>
        </div>
      )}

      {showResetMatevModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-matev-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 id="reset-matev-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Reset Status Kirim Matev?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Seluruh status <strong>Terkirim</strong> dan tugas antrean <strong>Matev</strong> untuk semester{" "}
                  <span className="font-mono font-semibold">{cleanSemId}</span> akan dibersihkan agar semua{" "}
                  <strong>{matevPreviewRows.length} baris</strong> dapat dikirim ulang dari awal ke Dapodik baru.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Data nilai siswa, daftar rombel, dan riwayat Kirim Nilai tidak akan dihapus.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetMatevModal(false)}
                disabled={isResettingMatev}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleResetMatev()}
                disabled={isResettingMatev}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isResettingMatev ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>{isResettingMatev ? "Mereset..." : "Ya, Reset Matev"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
