import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  UploadCloud
} from "lucide-react";

interface DapodikDualModePanelProps {
  mode: "agent" | "upload";
  authToken?: string;
  npsn: string;
  isViewingArchive?: boolean;
  onUnauthorized?: () => void;
  onImported?: () => boolean | void | Promise<boolean | void>;
}

interface AgentStatusData {
  configured: boolean;
  tokenSuffix: string;
  createdAt: number;
  npsn: string;
  schoolId: string;
  ingestUrl: string;
  pushQueueUrl?: string;
  reportPushUrl?: string;
  pendingPushCount?: number;
  lastPullAt: number;
  lastPullSource: string;
  lastPullSummary: string;
  lastPushAt?: number;
  lastPushSummary?: string;
}

interface AgentQueueJob {
  id: string;
  kind: "matev" | "nilai";
  semesterId: string;
  status: "pending" | "done" | "partial" | "error" | string;
  label: string;
  rowCount: number;
  sentCount: number;
  failedCount: number;
  endpoint?: string;
  note?: string;
  errorMessage?: string;
  createdAt: number;
  finishedAt?: number;
}

type JsonSlotKey = "sekolah" | "gtk" | "rombel" | "pesertaDidik";

const JSON_SLOTS: Array<{ key: JsonSlotKey; label: string; hint: string }> = [
  { key: "sekolah", label: "getSekolah.json", hint: "Identitas sekolah, NPSN, & deteksi jenjang" },
  { key: "gtk", label: "getGtk.json / getPTK.json", hint: "Data guru / PTK (upsert by ptk_id)" },
  { key: "rombel", label: "getRombonganBelajar.json", hint: "Daftar kelas, wali kelas, & pembelajaran" },
  { key: "pesertaDidik", label: "getPesertaDidik.json", hint: "Data siswa (upsert by peserta_didik_id)" }
];

export default function DapodikDualModePanel({
  mode,
  authToken,
  npsn,
  isViewingArchive = false,
  onUnauthorized,
  onImported
}: DapodikDualModePanelProps) {
  const [agentStatus, setAgentStatus] = useState<AgentStatusData | null>(null);
  const [queueJobs, setQueueJobs] = useState<AgentQueueJob[]>([]);
  const [deletingJobId, setDeletingJobId] = useState<string>("");
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [busyToken, setBusyToken] = useState(false);
  const [downloadingScript, setDownloadingScript] = useState(false);
  const [exportingQueue, setExportingQueue] = useState(false);
  const [importingReport, setImportingReport] = useState(false);
  const [newlyGeneratedToken, setNewlyGeneratedToken] = useState<string>("");
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [agentFeedback, setAgentFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [jsonFiles, setJsonFiles] = useState<Partial<Record<JsonSlotKey, { name: string; data: any }>>>({});
  const [softDeactivate, setSoftDeactivate] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    type: "success" | "error";
    title: string;
    detail: string;
  } | null>(null);

  const getHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (authToken) h["Authorization"] = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadAgentStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const [res, qRes] = await Promise.all([
        fetch("/api/dapodik/agent/status", {
          method: "GET",
          headers: getHeaders(),
          credentials: "same-origin"
        }),
        fetch("/api/dapodik/agent/queue-status", {
          method: "GET",
          headers: getHeaders(),
          credentials: "same-origin"
        }).catch(() => null)
      ]);
      if (res.status === 401 || qRes?.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status === "success") {
        setAgentStatus(data);
      }
      if (qRes && qRes.ok) {
        const qData = await qRes.json().catch(() => null);
        if (qData?.status === "success" && Array.isArray(qData.jobs)) {
          setQueueJobs(qData.jobs);
        }
      }
    } catch {
      // Non-blocking status fetch
    } finally {
      setLoadingStatus(false);
    }
  }, [getHeaders, onUnauthorized]);

  const handleDeleteQueueJob = async (jobId: string) => {
    if (isViewingArchive) return;
    setDeletingJobId(jobId);
    setAgentFeedback(null);
    try {
      const res = await fetch(`/api/dapodik/agent/queue/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
        headers: getHeaders(),
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAgentFeedback({ type: "error", text: data.message || "Gagal menghapus tugas antrean." });
        return;
      }
      await loadAgentStatus();
    } catch {
      setAgentFeedback({ type: "error", text: "Gagal menghubungi server untuk menghapus antrean." });
    } finally {
      setDeletingJobId("");
    }
  };

  useEffect(() => {
    if (mode === "agent") {
      void loadAgentStatus();
    }
  }, [mode, loadAgentStatus]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(prev => (prev === key ? "" : prev)), 2000);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const handleGenerateToken = async () => {
    if (isViewingArchive) return;
    setBusyToken(true);
    setAgentFeedback(null);
    setNewlyGeneratedToken("");
    try {
      const res = await fetch("/api/dapodik/agent/token", {
        method: "POST",
        headers: { ...getHeaders(), "Content-Type": "application/json" },
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAgentFeedback({ type: "error", text: data.message || "Gagal membuat Token Sync Agent." });
        return;
      }
      setNewlyGeneratedToken(String(data.token || ""));
      setAgentFeedback({
        type: "success",
        text: "Token Sync Agent baru aktif. Salin sekarang karena tidak akan ditampilkan kembali."
      });
      await loadAgentStatus();
    } catch {
      setAgentFeedback({ type: "error", text: "Gagal menghubungi server untuk membuat token." });
    } finally {
      setBusyToken(false);
    }
  };

  const handleRevokeToken = async () => {
    if (isViewingArchive) return;
    setBusyToken(true);
    setAgentFeedback(null);
    setNewlyGeneratedToken("");
    try {
      const res = await fetch("/api/dapodik/agent/token", {
        method: "DELETE",
        headers: getHeaders(),
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAgentFeedback({ type: "error", text: data.message || "Gagal mencabut token." });
        return;
      }
      setAgentFeedback({ type: "success", text: "Token Sync Agent telah dicabut." });
      await loadAgentStatus();
    } catch {
      setAgentFeedback({ type: "error", text: "Gagal menghubungi server untuk mencabut token." });
    } finally {
      setBusyToken(false);
    }
  };

  const handleDownloadScript = async () => {
    setDownloadingScript(true);
    setAgentFeedback(null);
    try {
      const res = await fetch("/api/dapodik/agent/script", {
        method: "GET",
        headers: getHeaders(),
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) {
        setAgentFeedback({ type: "error", text: "Gagal mengunduh skrip Sync Agent." });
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
    } catch {
      setAgentFeedback({ type: "error", text: "Gagal mengunduh skrip Sync Agent." });
    } finally {
      setDownloadingScript(false);
    }
  };

  const handleExportQueue = async (jobId?: string) => {
    setExportingQueue(true);
    setAgentFeedback(null);
    try {
      const urlPath = jobId
        ? `/api/dapodik/agent/queue-export?jobId=${encodeURIComponent(jobId)}`
        : "/api/dapodik/agent/queue-export";
      const res = await fetch(urlPath, {
        method: "GET",
        headers: getHeaders(),
        credentials: "same-origin"
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setAgentFeedback({ type: "error", text: err.message || "Gagal mengunduh paket antrean JSON." });
        return;
      }
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeNpsn = (agentStatus?.npsn || npsn || "sekolah").replace(/[^0-9A-Za-z_-]/g, "");
      a.href = dlUrl;
      a.download = `antrean-dapodik-${safeNpsn}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      setAgentFeedback({
        type: "success",
        text: `Paket antrean berhasil diunduh (antrean-dapodik-${safeNpsn}.json). Simpan satu folder dengan raport-sync-agent.mjs lalu jalankan perintah Mode File Offline di bawah.`
      });
    } catch {
      setAgentFeedback({ type: "error", text: "Gagal mengunduh paket antrean JSON." });
    } finally {
      setExportingQueue(false);
    }
  };

  const handleImportReportFile = async (file: File | null) => {
    if (!file || isViewingArchive) return;
    setImportingReport(true);
    setAgentFeedback(null);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      const res = await fetch("/api/dapodik/agent/import-report", {
        method: "POST",
        headers: { ...getHeaders(), "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(parsed)
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAgentFeedback({ type: "error", text: data.message || "Gagal mengimpor file hasil kirim." });
        return;
      }
      await loadAgentStatus();
      await onImported?.();
      setAgentFeedback({
        type: "success",
        text: data.message || "Laporan hasil kirim berhasil diimpor."
      });
    } catch {
      setAgentFeedback({
        type: "error",
        text: "File laporan bukan JSON valid. Pastikan memilih file hasil-kirim-dapodik-*.json dari Sync Agent."
      });
    } finally {
      setImportingReport(false);
    }
  };

  const handleJsonFileChange = async (slot: JsonSlotKey, file: File | null) => {
    if (!file) {
      setJsonFiles(prev => {
        const next = { ...prev };
        delete next[slot];
        return next;
      });
      return;
    }
    setImportFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setJsonFiles(prev => ({
        ...prev,
        [slot]: { name: file.name, data: parsed }
      }));
    } catch {
      setImportFeedback({
        type: "error",
        title: `File ${file.name} bukan JSON valid`,
        detail: "Pastikan file berisi output JSON langsung dari Web Service Dapodik (bukan halaman error HTML)."
      });
    }
  };

  const handleImportJson = async () => {
    if (isViewingArchive) return;
    const loadedKeys = Object.keys(jsonFiles) as JsonSlotKey[];
    if (loadedKeys.length === 0) return;

    setImporting(true);
    setImportFeedback(null);
    try {
      const payload: Record<string, any> = {
        npsn: npsn.trim() || undefined,
        softDeactivateMissing: softDeactivate
      };
      if (jsonFiles.sekolah) payload.sekolah = jsonFiles.sekolah.data;
      if (jsonFiles.gtk) payload.gtk = jsonFiles.gtk.data;
      if (jsonFiles.rombel) payload.rombel = jsonFiles.rombel.data;
      if (jsonFiles.pesertaDidik) payload.pesertaDidik = jsonFiles.pesertaDidik.data;

      const res = await fetch("/api/dapodik/import-json", {
        method: "POST",
        headers: { ...getHeaders(), "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload)
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportFeedback({
          type: "error",
          title: "Impor JSON Dapodik Gagal",
          detail: out.message || `Server mengembalikan HTTP ${res.status}.`
        });
        return;
      }
      await onImported?.();
      setImportFeedback({
        type: "success",
        title: "Impor JSON Dapodik Berhasil",
        detail: out.summary?.summaryText || "Data Dapodik berhasil digabungkan ke database sekolah."
      });
      setJsonFiles({});
    } catch {
      setImportFeedback({
        type: "error",
        title: "Gagal Mengirim File JSON",
        detail: "Koneksi ke server terputus saat mengunggah dump JSON. Coba unggah per file jika ukuran terlalu besar."
      });
    } finally {
      setImporting(false);
    }
  };

  if (mode === "agent") {
    const tokenPlaceholder = newlyGeneratedToken || "TOKEN_SYNC_AGENT";
    const safeNpsnDisplay = (agentStatus?.npsn || npsn || "NPSN").replace(/[^0-9A-Za-z_-]/g, "");
    const psOfflineCmd = `$env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK"; node raport-sync-agent.mjs --file antrean-dapodik-${safeNpsnDisplay}.json`;
    const psCmd = `$env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK"; $env:RAPORT_SYNC_TOKEN="${tokenPlaceholder}"; node raport-sync-agent.mjs`;
    const psPushCmd = `$env:DAPODIK_TOKEN="TOKEN_WS_DAPODIK"; $env:RAPORT_SYNC_TOKEN="${tokenPlaceholder}"; node raport-sync-agent.mjs --push-only`;
    const cmdCmd = `set DAPODIK_TOKEN=TOKEN_WS_DAPODIK && set RAPORT_SYNC_TOKEN=${tokenPlaceholder} && node raport-sync-agent.mjs`;
    const pendingJobs = queueJobs.filter(j => j.status === "pending");
    const formatTs = (ts?: number) =>
      ts ? new Date(ts).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "-";

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Sync Agent Lokal (Dua Arah Tanpa Tunnel)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Jalankan skrip ringan di PC operator Dapodik untuk menarik data master sekaligus mengirim antrean Matev &amp; Nilai langsung ke <code className="font-mono">127.0.0.1:5774</code> tanpa ngrok atau Cloudflare Tunnel.
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Terminal className="w-4 h-4" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-xs">
          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400">Status Token Sekolah</span>
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              {loadingStatus ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
              ) : agentStatus?.configured ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Aktif (akhiran •••{agentStatus.tokenSuffix})</span>
                </>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">Belum dibuat</span>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400">Tarik Data Terakhir</span>
            <div className="font-medium text-slate-800 dark:text-slate-200 truncate" title={agentStatus?.lastPullSummary || ""}>
              {agentStatus?.lastPullAt
                ? `${formatTs(agentStatus.lastPullAt)} (${agentStatus.lastPullSource || "agent"})`
                : "Belum ada riwayat"}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400">Antrean Kirim Matev / Nilai</span>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {pendingJobs.length > 0
                ? `${pendingJobs.length} tugas menunggu`
                : "Tidak ada antrean"}
            </div>
          </div>
        </div>

        {(agentStatus?.lastPullSummary || agentStatus?.lastPushSummary) && (
          <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
            {agentStatus?.lastPullSummary && <div>Tarik: {agentStatus.lastPullSummary}</div>}
            {agentStatus?.lastPushSummary && (
              <div>
                Kirim: {agentStatus.lastPushSummary}
                {agentStatus.lastPushAt ? ` (${formatTs(agentStatus.lastPushAt)})` : ""}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerateToken}
            disabled={isViewingArchive || busyToken}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {busyToken ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{agentStatus?.configured ? "Rotasi Token Sync Agent" : "Buat Token Sync Agent"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadScript}
            disabled={downloadingScript}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {downloadingScript ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Unduh raport-sync-agent.mjs</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportQueue()}
            disabled={exportingQueue || pendingJobs.length === 0}
            className="px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 disabled:opacity-50 text-amber-800 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {exportingQueue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileJson className="w-3.5 h-3.5" />}
            <span>Unduh Paket Antrean ({pendingJobs.length})</span>
          </button>

          <label
            className={`px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isViewingArchive || importingReport ? "opacity-50 pointer-events-none" : ""
            }`}
          >
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              disabled={isViewingArchive || importingReport}
              onChange={e => {
                const file = e.target.files?.[0] || null;
                e.target.value = "";
                void handleImportReportFile(file);
              }}
            />
            {importingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
            <span>Impor Hasil Kirim (.json)</span>
          </label>

          {agentStatus?.configured && (
            <button
              type="button"
              onClick={handleRevokeToken}
              disabled={isViewingArchive || busyToken}
              className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Cabut Token</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadAgentStatus()}
            disabled={loadingStatus}
            className="px-3 py-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
            <span>Muat ulang</span>
          </button>
        </div>

        {newlyGeneratedToken && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2">
            <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Salin Token Sync Agent Anda sekarang (hanya ditampilkan satu kali):
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-800 rounded px-2.5 py-1.5 text-slate-900 dark:text-slate-100 break-all">
                {newlyGeneratedToken}
              </code>
              <button
                type="button"
                onClick={() => void copyText(newlyGeneratedToken, "token")}
                className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedKey === "token" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === "token" ? "Tersalin" : "Salin"}</span>
              </button>
            </div>
          </div>
        )}

        {agentFeedback && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
              agentFeedback.type === "success"
                ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
                : "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200"
            }`}
          >
            {agentFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{agentFeedback.text}</span>
          </div>
        )}

        <div className="space-y-3 pt-1">
          <div className="space-y-1.5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-900 dark:text-amber-200">
              <span>Mode File Offline (Wajib di URL preview ais-dev / ais-pre)</span>
              <button
                type="button"
                onClick={() => void copyText(psOfflineCmd, "psoffline")}
                className="text-amber-800 dark:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === "psoffline" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "psoffline" ? "Tersalin" : "Salin"}</span>
              </button>
            </div>
            <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
              Alamat preview memblokir skrip CLI dengan pemeriksaan cookie browser. Unduh <strong>Paket Antrean (.json)</strong>, jalankan perintah di bawah pada PC Dapodik, lalu unggah file <code className="font-mono">hasil-kirim-dapodik-*.json</code> lewat tombol <strong>Impor Hasil Kirim</strong>.
            </p>
            <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 rounded-lg p-3 overflow-x-auto">{psOfflineCmd}</pre>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Mode Online — Tarik Data + Kirim Antrean (domain produksi tanpa cookie check)</span>
              <button
                type="button"
                onClick={() => void copyText(psCmd, "ps")}
                className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === "ps" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "ps" ? "Tersalin" : "Salin"}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 rounded-lg p-3 overflow-x-auto">{psCmd}</pre>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Hanya Kirim Antrean Matev / Nilai (lebih cepat)</span>
              <button
                type="button"
                onClick={() => void copyText(psPushCmd, "pspush")}
                className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === "pspush" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "pspush" ? "Tersalin" : "Salin"}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 rounded-lg p-3 overflow-x-auto">{psPushCmd}</pre>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Perintah CMD (Windows)</span>
              <button
                type="button"
                onClick={() => void copyText(cmdCmd, "cmd")}
                className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === "cmd" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "cmd" ? "Tersalin" : "Salin"}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 rounded-lg p-3 overflow-x-auto">{cmdCmd}</pre>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Endpoint penerima: <code className="font-mono">{agentStatus?.ingestUrl || "/api/dapodik/ingest"}</code> • Tambahkan <code className="font-mono">--pull-only</code> (hanya tarik data), <code className="font-mono">--push-only</code> (hanya kirim Matev/Nilai), atau <code className="font-mono">--soft-deactivate</code>.
          </p>
        </div>

        {queueJobs.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Riwayat &amp; Antrean Kirim Matev / Nilai
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              {queueJobs.slice(0, 8).map(job => {
                const statusBadge =
                  job.status === "pending"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                    : job.status === "done"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                    : job.status === "partial"
                    ? "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200";
                const statusLabel =
                  job.status === "pending"
                    ? "Menunggu"
                    : job.status === "done"
                    ? "Selesai"
                    : job.status === "partial"
                    ? "Sebagian"
                    : "Gagal";
                return (
                  <div key={job.id} className="px-3.5 py-2.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge}`}>
                          {statusLabel}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {job.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatTs(job.finishedAt || job.createdAt)}
                        {job.status !== "pending" ? ` • Terkirim: ${job.sentCount}/${job.rowCount}` : ""}
                        {job.endpoint ? ` • ${job.endpoint}` : ""}
                        {job.errorMessage ? ` • ${job.errorMessage}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {job.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => void handleExportQueue(job.id)}
                          disabled={exportingQueue}
                          className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer disabled:opacity-40"
                          title="Unduh paket antrean JSON tugas ini"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteQueueJob(job.id)}
                        disabled={isViewingArchive || deletingJobId === job.id}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-40"
                        title={job.status === "pending" ? "Batalkan antrean" : "Hapus riwayat"}
                      >
                        {deletingJobId === job.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  const loadedCount = Object.keys(jsonFiles).length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Upload Dump JSON Dapodik
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Unggah hasil JSON dari Web Service Dapodik secara manual. Backend menggunakan parser dan upsert UUID asli yang sama persis dengan penarikan otomatis dan Sync Agent.
          </p>
        </div>
        <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
          <FileJson className="w-4 h-4" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {JSON_SLOTS.map(slot => {
          const loaded = jsonFiles[slot.key];
          return (
            <label
              key={slot.key}
              className={`block rounded-lg border p-3.5 cursor-pointer transition-colors ${
                loaded
                  ? "border-emerald-400 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/25"
                  : "border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 bg-slate-50/60 dark:bg-slate-950/40"
              }`}
            >
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                disabled={isViewingArchive || importing}
                onChange={e => void handleJsonFileChange(slot.key, e.target.files?.[0] || null)}
              />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {slot.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {loaded ? `Siap: ${loaded.name}` : slot.hint}
                  </div>
                </div>
                {loaded ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <UploadCloud className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
              </div>
            </label>
          );
        })}
      </div>

      <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={softDeactivate}
          onChange={e => setSoftDeactivate(e.target.checked)}
          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <span>
          <strong>Soft-Deactivate data yang hilang</strong> — jika data yang diunggah adalah snapshot penuh, tandai siswa/guru asal Dapodik yang tidak tercantum sebagai <code className="font-mono">Mutasi</code> / nonaktif (nilai dan absensi tetap tersimpan aman).
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleImportJson()}
          disabled={isViewingArchive || importing || loadedCount === 0}
          className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
          <span>{importing ? "Memproses JSON..." : `Proses & Sinkronkan JSON (${loadedCount})`}</span>
        </button>

        {loadedCount > 0 && !importing && (
          <button
            type="button"
            onClick={() => setJsonFiles({})}
            className="px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Bersihkan Pilihan
          </button>
        )}
      </div>

      {importFeedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs space-y-1 ${
            importFeedback.type === "success"
              ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200"
              : "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200"
          }`}
        >
          <div className="font-bold flex items-center gap-2">
            {importFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{importFeedback.title}</span>
          </div>
          <p className="leading-relaxed">{importFeedback.detail}</p>
        </div>
      )}
    </div>
  );
}
