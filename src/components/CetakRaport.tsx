import React, { useMemo, useState } from "react";
import { Siswa, Mapel, TP, NilaiMap, AbsenMap, Ekstra, SiswaEkstraMap, Sekolah, Guru, BobotNilaiRapor, RaporSettings, getMapelForKelas, sortSiswaByName } from "../types";
import { Printer, Download, Sparkles, Check, FileText, ChevronRight, BookOpen, User, Map, Building, LogOut, MessageSquare, AlertTriangle, ShieldCheck, QrCode, SlidersHorizontal, PenTool, Trash2, ArrowRight, CheckCircle2 } from "lucide-react";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import QRCode from "qrcode";
import { calculateSubjectFinalScore } from "../utils/gradeCalculator";
import { formatWaliNip } from "../utils/nipFormatter";
import { showAlert } from "../utils/uiFeedback";
import { analyzeClassReadiness } from "../utils/raporReadiness";

interface CetakRaportProps {
  sekolah: Sekolah;
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  absen: AbsenMap;
  ekstra: Ekstra[];
  siswaEkstra: SiswaEkstraMap;
  activeClassAndParalel: { kelas: string; paralel: string };
  guruList: Guru[];
  onTriggerWhatsApp?: (siswaId: string) => void;
  authToken?: string;
  bobotRapor?: BobotNilaiRapor;
  raporSettings?: RaporSettings;
  onUpdateRaporSettings?: (patch: Partial<RaporSettings>) => void;
  isAdmin?: boolean;
  isViewingArchive?: boolean;
  readOnlyStudentId?: string;
  kokurikulerConfig?: {
    dimsByKelas?: Record<string, string[]>;
    kaihByKelas?: Record<string, string[]>;
  };
  onNavigateMenu?: (menuId: string) => void;
}

const getReligionTPDescription = (originalDesc: string, tpKode: string, agama: string, kelas: string): string => {
  const rel = (agama || "Islam").trim().toLowerCase();
  if (rel.includes("islam")) {
    return originalDesc;
  }
  
  const code = (tpKode || "").trim().toUpperCase();
  // Extract first number digits in code. If none, default to 1
  const numberMatches = code.match(/\d+/);
  const num = numberMatches ? parseInt(numberMatches[0], 10) : 1;
  
  if (rel.includes("kristen") || rel.includes("protestan")) {
    if (num === 1) {
      return "Memahami kisah keteladanan Yesus, tokoh Alkitab, serta pentingnya hidup rukun dalam keluarga dan lingkungan sekolah.";
    }
    if (num === 2) {
      return "Menerapkan nilai kasih dan kedisiplinan kristiani di lingkungan sekitar dalam kehidupan sehari-hari.";
    }
    if (num === 3) {
      return "Memahami makna ibadah, doa, dan pujian sebagai bentuk respon iman kristiani.";
    }
    if (num === 4) {
      return "Meneladani sikap peduli, keadilan, dan kelestarian alam ciptaan-Nya berlandaskan kasih Yesus Kristus.";
    }
    return "Menerapkan dan menghargai ajaran kasih Yesus Kristus kepada sesama dalam kehidupan sehari-hari.";
  }
  
  if (rel.includes("katolik")) {
    if (num === 1) {
      return "Memahami nilai Kerajaan Allah melalui keteladanan Yesus Kristus dan ajaran-ajaran Gereja.";
    }
    if (num === 2) {
      return "Melaksanakan doa, perayaan liturgi, sakramen, dan aksi nyata amal sebagai saksi iman Katolik.";
    }
    if (num === 3) {
      return "Mengembangkan sikap syukur atas karunia keselamatan Allah dalam persaudaraan sejati.";
    }
    if (num === 4) {
      return "Menghormati martabat luhur manusia dan merawat alam ciptaan sebagai tanggapan kasih Allah.";
    }
    return "Mewujudkan persaudaraan sejati berlandaskan tradisi dan ajaran Gereja Katolik dalam keseharian.";
  }
  
  if (rel.includes("hindu")) {
    if (num === 1) {
      return "Memahami ajaran Tri Hita Karana dan Tri Kaya Parisudha untuk keharmonisan dan kebaikan hidup.";
    }
    if (num === 2) {
      return "Menerapkan sikap dharma, bakti suci prarthana, mantram, serta tata susila Hindu sehari-hari.";
    }
    if (num === 3) {
      return "Mengimplementasikan nilai kemanusiaan Tat Twam Asi dalam interaksi bersama masyarakat luas.";
    }
    if (num === 4) {
      return "Mempraktikkan sembahyang Yadnya dan perenungan suci kehadapan Ida Sang Hyang Widhi Wasa.";
    }
    return "Menginternalisasi nilai-nilai karakter berlandaskan ajaran Susila dan Tatwa Hindu.";
  }
  
  if (rel.includes("buddha") || rel.includes("budha")) {
    if (num === 1) {
      return "Memahami ajaran Pancasila Buddhis, hukum kesunyataan, serta keteladanan agung Buddha Gautama.";
    }
    if (num === 2) {
      return "Mempraktikkan meditasi dasar kesadaran diri serta pemancaran cinta kasih universal (Metta).";
    }
    if (num === 3) {
      return "Menyadari cara kerja hukum karma (sebab-akibat) untuk menuntun ucapan dan pikiran mulia.";
    }
    if (num === 4) {
      return "Menghormati Triratna (Buddha, Dhamma, Sangha) serta khidmat menjalankan puja bakti.";
    }
    return "Melatih diri berkelakuan luhur dan bebas dari kekotoran batin sesuai ajaran Buddha Dhamma.";
  }
  
  if (rel.includes("konghucu") || rel.includes("khonghucu")) {
    if (num === 1) {
      return "Memahami ajaran keselarasan moralitas kebajikan (De) serta bakti luhur kepada orang tua (Xiao).";
    }
    if (num === 2) {
      return "Menerapkan kebajikan cinta kasih (Ren), kebenaran (Yi), kesusilaan (Li), dan kebijaksanaan (Zhi).";
    }
    if (num === 3) {
      return "Mengembangkan kejujuran, ketulusan (Cheng), serta rasa syukur dalam ibadah kepada Tian.";
    }
    if (num === 4) {
      return "Memelihara moralitas luhur kemanusiaan (Wulun) menuju karakter insan mulia (Junzi).";
    }
    return "Mengembangkan karakter mulia junzi sesuai tuntunan kitab suci Sishu dan Wujing.";
  }
  
  return originalDesc;
};

interface AISuggestion {
  saranWaliKelas: string;
  rekomendasiOrangTua: string;
  analisisKekuatan: string;
  analisisHambatan: string;
}

export default function CetakRaport({
  sekolah,
  siswaList,
  mapelList,
  tpList,
  nilai,
  absen,
  ekstra,
  siswaEkstra,
  activeClassAndParalel,
  guruList,
  onTriggerWhatsApp,
  authToken,
  bobotRapor,
  raporSettings,
  onUpdateRaporSettings,
  isAdmin = false,
  isViewingArchive = false,
  readOnlyStudentId,
  kokurikulerConfig,
  onNavigateMenu
}: CetakRaportProps) {
  const isMuridMode = Boolean(readOnlyStudentId);
  const isSchoolProfileIncomplete = !sekolah.namaSekolah?.trim() || !sekolah.npsn?.trim();
  // Navigation & Config States
  const [activeDoc, setActiveDoc] = useState<"rapor" | "sampul">("rapor");
  const [selectedSiswaId, setSelectedSiswaId] = useState<string>(readOnlyStudentId || "");
  const [selectedSemester, setSelectedSemester] = useState<string>(sekolah.semester || "2 (Genap)");
  const [isPrintAll, setIsPrintAll] = useState<boolean>(false);
  const [pdfBatchMode, setPdfBatchMode] = useState<"per_student" | "combined">("per_student");
  const [pdfBatchProgress, setPdfBatchProgress] = useState<{ current: number; total: number; currentName: string } | null>(null);
  const [aiFallbackNotice, setAiFallbackNotice] = useState<string | null>(null);
  const [qrCodeBySiswaId, setQrCodeBySiswaId] = useState<Record<string, string>>({});

  const clampMargin = (val: unknown, fallback = 15) => {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(40, Math.max(5, Math.round(num)));
  };

  const paperSize: "a4" | "f4" = raporSettings?.paperSize === "f4" ? "f4" : "a4";
  const pageW = paperSize === "f4" ? 215 : 210;
  const pageH = paperSize === "f4" ? 330 : 297;
  const marginMm = useMemo(
    () => ({
      top: clampMargin(raporSettings?.marginMm?.top, 15),
      right: clampMargin(raporSettings?.marginMm?.right, 15),
      bottom: clampMargin(raporSettings?.marginMm?.bottom, 15),
      left: clampMargin(raporSettings?.marginMm?.left, 15)
    }),
    [raporSettings?.marginMm]
  );
  const showQrVerification = raporSettings?.showQrVerification ?? true;
  const ttdKepsekUrl = raporSettings?.ttdKepsekUrl || "";
  const ttdWaliByKelas = raporSettings?.ttdWaliByKelas || {};

  const getWaliSignKey = (kelas: string, paralel: string) => {
    const k = (kelas || "").trim().toUpperCase();
    const p = (paralel || "").trim().toUpperCase();
    return p && p !== "SEMUA" && p !== "-" ? `${k}-${p}` : k;
  };

  const getWaliSignatureUrl = (kelas: string, paralel: string) => {
    const specificKey = getWaliSignKey(kelas, paralel);
    const classKey = (kelas || "").trim().toUpperCase();
    return ttdWaliByKelas[specificKey] || ttdWaliByKelas[classKey] || "";
  };

  React.useEffect(() => {
    if (readOnlyStudentId) {
      setSelectedSiswaId(readOnlyStudentId);
      setIsPrintAll(false);
    }
  }, [readOnlyStudentId]);

  // Load official Tut Wuri Handayani fallback image as base64 for synchronous PDF drawing
  const [defaultLogoBase64, setDefaultLogoBase64] = useState<string>("");

  React.useEffect(() => {
    const loadDefaultLogo = async () => {
      try {
        const response = await fetch("/tutwuri.png");
        const blob = await response.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === "string") {
            setDefaultLogoBase64(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      } catch (e) {
        console.error("Failed to load /tutwuri.png as base64 for PDF", e);
      }
    };
    loadDefaultLogo();
  }, []);

  const formatSemester = (sem: string) => {
    if (!sem) return "";
    const normalized = sem.toLowerCase();
    if (normalized.includes("2") || normalized.includes("genap") || normalized.includes("ii")) {
      return "Semester 2 (Genap)";
    }
    if (normalized.includes("1") || normalized.includes("ganjil") || normalized.includes("i")) {
      return "Semester 1 (Ganjil)";
    }
    return sem;
  };

  React.useEffect(() => {
    if (sekolah.semester) {
      setSelectedSemester(sekolah.semester);
    }
  }, [sekolah.semester]);

  const [tempatCetak, setTempatCetak] = useState<string>(
    raporSettings?.tempatCetak || sekolah.kabupatenKota || "-"
  );
  React.useEffect(() => {
    const nextTempat = raporSettings?.tempatCetak || sekolah.kabupatenKota || "-";
    setTempatCetak(nextTempat);
  }, [raporSettings?.tempatCetak, sekolah.kabupatenKota]);

  const [tanggalCetak, setTanggalCetak] = useState<string>(
    raporSettings?.tanggalCetak || "2025-12-19"
  );
  React.useEffect(() => {
    if (raporSettings?.tanggalCetak) {
      setTanggalCetak(raporSettings.tanggalCetak);
    }
  }, [raporSettings?.tanggalCetak]);
  
  // Custom Biodata options to match Page 3 (Keterangan Diri Murid)
  const [biodataForm, setBiodataForm] = useState({
    statusKeluarga: "Anak Kandung",
    anakKe: "1",
    tanggalDiterima: "2023-07-18",
    kelasDiterima: activeClassAndParalel.kelas ? `${activeClassAndParalel.kelas} ${activeClassAndParalel.paralel === "Semua" ? "A" : activeClassAndParalel.paralel}` : "I A",
    namaWali: "-",
    pekerjaanWali: "-",
    alamatWali: "-",
    noHpWali: "-",
    noTelpRumahOrtu: "-"
  });

  // Custom Rapor overrides for real-time adjustments
  const [raporForm, setRaporForm] = useState(() => {
    return {
      ulasanKokurikuler: "Dalam kegiatan Kajian dan Pembiasaan Ibadah, [NAMA] sangat baik dalam melaksanakan ibadah harian (salat, doa, membaca Al-Qur’an, dan adab dasar) secara mandiri dan benar. Sudah baik dalam membiasakan sikap religius, seperti disiplin beribadah, menjaga kebersihan, sopan, jujur, dan bertanggung jawab.",
      keputusanNaikKelas: "NAIK KE KELAS VI",
      catatanWaliKelasOverride: ""
    }
  });

  const [kokurikulerOverrides, setKokurikulerOverrides] = useState<{ [siswaId: string]: string }>(
    () => raporSettings?.kokurikulerOverrides || {}
  );
  const [catatanOverrides, setCatatanOverrides] = useState<{ [siswaId: string]: string }>(
    () => raporSettings?.catatanOverrides || {}
  );
  const [deskripsiOverrides, setDeskripsiOverrides] = useState<{ [key: string]: string }>(
    () => raporSettings?.deskripsiOverrides || {}
  );
  const [showDeskripsiEditor, setShowDeskripsiEditor] = useState(false);
  const [aiDeskLoadingKey, setAiDeskLoadingKey] = useState<string | null>(null);

  React.useEffect(() => {
    if (raporSettings?.kokurikulerOverrides) {
      setKokurikulerOverrides(raporSettings.kokurikulerOverrides);
    }
  }, [raporSettings?.kokurikulerOverrides]);

  React.useEffect(() => {
    if (raporSettings?.catatanOverrides) {
      setCatatanOverrides(raporSettings.catatanOverrides);
    }
  }, [raporSettings?.catatanOverrides]);

  React.useEffect(() => {
    if (raporSettings?.deskripsiOverrides) {
      setDeskripsiOverrides(raporSettings.deskripsiOverrides);
    }
  }, [raporSettings?.deskripsiOverrides]);

  const getDeskripsiOverrideKey = (siswaId: string, mapelId: string) => `${siswaId}_${mapelId}`;

  const resolveMapelDeskripsi = (siswaId: string, mapelId: string, computedDefault: string): string => {
    const custom = deskripsiOverrides[getDeskripsiOverrideKey(siswaId, mapelId)];
    if (custom !== undefined && custom.trim().length > 0) {
      return custom;
    }
    return computedDefault;
  };

  const handleSaveDeskripsiOverride = (siswaId: string, mapelId: string, text: string) => {
    if (isViewingArchive || isMuridMode) return;
    const key = getDeskripsiOverrideKey(siswaId, mapelId);
    setDeskripsiOverrides(prev => {
      const next = { ...prev };
      if (text.trim().length === 0) {
        delete next[key];
      } else {
        next[key] = text;
      }
      return next;
    });
    onUpdateRaporSettings?.({
      deskripsiOverrides: {
        [key]: text.trim().length === 0 ? "" : text
      }
    });
  };

  const handleGenerateMapelDeskripsi = async (siswa: Siswa, mapelItem: Mapel, avgScore: number | null) => {
    if (isViewingArchive || isMuridMode) return;
    const key = getDeskripsiOverrideKey(siswa.id, mapelItem.id);
    setAiDeskLoadingKey(key);
    try {
      const subjectTPs = tpList.filter(t => t.kelas === siswa.kelas && t.mapelId === mapelItem.id);
      const tpScores = subjectTPs.map(tp => {
        const rawSkor = nilai[`${siswa.id}_${mapelItem.id}_${tp.id}`];
        return {
          kode: tp.kode,
          deskripsi: mapelItem.tipe === "Agama"
            ? getReligionTPDescription(tp.deskripsi, tp.kode, siswa.agama, siswa.kelas)
            : tp.deskripsi,
          skor: rawSkor !== undefined ? rawSkor : null
        };
      });
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch("/api/gemini-generate-deskripsi", {
        method: "POST",
        headers,
        body: JSON.stringify({
          siswaNama: siswa.nama,
          kelas: siswa.kelas,
          mapelNama: mapelItem.tipe === "Agama"
            ? `Pendidikan Agama ${siswa.agama} dan Budi Pekerti`
            : mapelItem.nama,
          kktp: mapelItem.kktp ?? 75,
          nilaiRapor: avgScore !== null ? Math.round(avgScore) : 0,
          tpScores
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.deskripsi) {
        showAlert(data.message || "Gagal menyusun deskripsi capaian dengan AI.", "error");
        return;
      }
      handleSaveDeskripsiOverride(siswa.id, mapelItem.id, String(data.deskripsi));
      showAlert(`Deskripsi ${mapelItem.nama} untuk ${siswa.nama} berhasil dibuat dengan AI dan disimpan.`, "success");
    } catch {
      showAlert("Tidak dapat terhubung ke server AI untuk membuat deskripsi.", "error");
    } finally {
      setAiDeskLoadingKey(null);
    }
  };

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{ [key: string]: AISuggestion }>({});
  
  // Progress tracking for bulk AI simulation/request
  const [aiProgress, setAiProgress] = useState<{ current: number; total: number } | null>(null);

  // Sync custom logo from server raporSettings first, then localStorage fallback
  const [customLogoUrl, setCustomLogoUrl] = useState<string>(() => {
    if (raporSettings?.customLogoUrl) return raporSettings.customLogoUrl;
    try {
      return localStorage.getItem("rapor_custom_logo") || "";
    } catch {
      return "";
    }
  });

  React.useEffect(() => {
    if (raporSettings && raporSettings.customLogoUrl !== undefined) {
      setCustomLogoUrl(raporSettings.customLogoUrl);
    }
  }, [raporSettings?.customLogoUrl]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAdmin || isViewingArchive) {
      showAlert(
        isViewingArchive
          ? "Mode Baca Arsip aktif. Kembali ke periode aktif untuk mengubah logo sekolah."
          : "Hanya Administrator yang dapat mengubah logo sekolah.",
        "warning"
      );
      e.target.value = "";
      return;
    }
    if (!file.type || !file.type.startsWith("image/")) {
      showAlert("Format file tidak valid. Harap unggah file gambar (PNG/JPG/WEBP).", "error");
      e.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showAlert("Ukuran file logo maksimal 2 MB. Gunakan gambar PNG/JPG yang lebih ringkas.", "warning");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      showAlert("Gagal membaca file gambar logo.", "error");
      e.target.value = "";
    };
    reader.onloadend = () => {
      const base64data = reader.result as string;
      setCustomLogoUrl(base64data);
      onUpdateRaporSettings?.({ customLogoUrl: base64data });
      try {
        localStorage.setItem("rapor_custom_logo", base64data);
      } catch {
        // Quota exceeded in browser storage is safe since server syncs it
      } finally {
        e.target.value = "";
      }
      showAlert("Logo sekolah berhasil diperbarui & disinkronkan.", "success");
    };
    reader.readAsDataURL(file);
  };

  const handleResetLogo = () => {
    if (!isAdmin || isViewingArchive) {
      showAlert(
        isViewingArchive
          ? "Mode Baca Arsip aktif. Kembali ke periode aktif untuk mereset logo sekolah."
          : "Hanya Administrator yang dapat mereset logo sekolah.",
        "warning"
      );
      return;
    }
    setCustomLogoUrl("");
    onUpdateRaporSettings?.({ customLogoUrl: "" });
    try {
      localStorage.removeItem("rapor_custom_logo");
    } catch {
      // Ignore storage access errors
    }
  };

  const handleSignatureUpload = (
    target: "kepsek" | "wali",
    e: React.ChangeEvent<HTMLInputElement>,
    waliKey?: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isViewingArchive || isMuridMode) {
      showAlert("Mode Baca Arsip aktif. Tidak dapat mengubah tanda tangan.", "warning");
      e.target.value = "";
      return;
    }
    if (target === "kepsek" && !isAdmin) {
      showAlert("Hanya Administrator yang dapat mengunggah tanda tangan Kepala Sekolah.", "warning");
      e.target.value = "";
      return;
    }
    if (!file.type || !file.type.startsWith("image/")) {
      showAlert("Format file tidak valid. Harap unggah gambar PNG/JPG/WEBP.", "error");
      e.target.value = "";
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      showAlert("Ukuran gambar tanda tangan maksimal 1,5 MB.", "warning");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      showAlert("Gagal membaca file gambar tanda tangan.", "error");
      e.target.value = "";
    };
    reader.onloadend = () => {
      const base64data = reader.result as string;
      if (target === "kepsek") {
        onUpdateRaporSettings?.({ ttdKepsekUrl: base64data });
        showAlert("Tanda tangan Kepala Sekolah berhasil diperbarui & disinkronkan.", "success");
      } else if (waliKey) {
        onUpdateRaporSettings?.({ ttdWaliByKelas: { [waliKey]: base64data } });
        showAlert(`Tanda tangan Wali Kelas (${waliKey}) berhasil diperbarui & disinkronkan.`, "success");
      }
      e.target.value = "";
    };
    reader.readAsDataURL(file);
  };

  const handleResetSignature = (target: "kepsek" | "wali", waliKey?: string) => {
    if (isViewingArchive || isMuridMode) return;
    if (target === "kepsek") {
      if (!isAdmin) return;
      onUpdateRaporSettings?.({ ttdKepsekUrl: "" });
      showAlert("Tanda tangan Kepala Sekolah dikembalikan ke default.", "success");
    } else if (waliKey) {
      onUpdateRaporSettings?.({ ttdWaliByKelas: { [waliKey]: "" } });
      showAlert(`Tanda tangan Wali Kelas (${waliKey}) dikembalikan ke default.`, "success");
    }
  };

  const getKeputusanOptions = (kelas: string) => {
    const cls = (kelas || "").trim().toUpperCase();
    if (cls === "I" || cls === "1") {
      return [
        { value: "NAIK KE KELAS II", label: "NAIK KE KELAS II" },
        { value: "TINGGAL DI KELAS I", label: "TINGGAL DI KELAS I" }
      ];
    }
    if (cls === "II" || cls === "2") {
      return [
        { value: "NAIK KE KELAS III", label: "NAIK KE KELAS III" },
        { value: "TINGGAL DI KELAS II", label: "TINGGAL DI KELAS II" }
      ];
    }
    if (cls === "III" || cls === "3") {
      return [
        { value: "NAIK KE KELAS IV", label: "NAIK KE KELAS IV" },
        { value: "TINGGAL DI KELAS III", label: "TINGGAL DI KELAS III" }
      ];
    }
    if (cls === "IV" || cls === "4") {
      return [
        { value: "NAIK KE KELAS V", label: "NAIK KE KELAS V" },
        { value: "TINGGAL DI KELAS IV", label: "TINGGAL DI KELAS IV" }
      ];
    }
    if (cls === "V" || cls === "5") {
      return [
        { value: "NAIK KE KELAS VI", label: "NAIK KE KELAS VI" },
        { value: "TINGGAL DI KELAS V", label: "TINGGAL DI KELAS V" }
      ];
    }
    if (cls === "VI" || cls === "6") {
      return [
        { value: "LULUS", label: "LULUS" },
        { value: "LULUS / TAMAT BELAJAR", label: "LULUS / TAMAT BELAJAR" },
        { value: "TINGGAL DI KELAS VI", label: "TINGGAL DI KELAS VI" }
      ];
    }
    return [
      { value: `NAIK KE KELAS ${cls}`, label: `NAIK KE KELAS ${cls}` },
      { value: `TINGGAL DI KELAS ${cls}`, label: `TINGGAL DI KELAS ${cls}` }
    ];
  };

  React.useEffect(() => {
    const opts = getKeputusanOptions(activeClassAndParalel.kelas);
    if (opts.length > 0) {
      const exists = opts.some(o => o.value === raporForm.keputusanNaikKelas);
      if (!exists) {
        setRaporForm(prev => ({
          ...prev,
          keputusanNaikKelas: opts[0].value
        }));
      }
    }
  }, [activeClassAndParalel.kelas]);

  const filteredStudents = useMemo(
    () =>
      isMuridMode
        ? siswaList.filter(s => s.id === readOnlyStudentId)
        : sortSiswaByName(
            siswaList.filter(
              s => s.kelas === activeClassAndParalel.kelas && (activeClassAndParalel.paralel === "Semua" || s.paralel === activeClassAndParalel.paralel)
            )
          ),
    [siswaList, isMuridMode, readOnlyStudentId, activeClassAndParalel.kelas, activeClassAndParalel.paralel]
  );

  const currentSiswa = isMuridMode
    ? siswaList.find(s => s.id === readOnlyStudentId)
    : (siswaList.find(s => s.id === selectedSiswaId) || filteredStudents[0]);

  const classReadiness = useMemo(() => {
    if (isMuridMode) return null;
    return analyzeClassReadiness({
      siswaList,
      mapelList,
      tpList,
      nilai,
      absen,
      siswaEkstra,
      kokurikuler: kokurikulerConfig,
      bobotRapor,
      raporSettings,
      kelas: activeClassAndParalel.kelas,
      paralel: activeClassAndParalel.paralel
    });
  }, [
    isMuridMode,
    siswaList,
    mapelList,
    tpList,
    nilai,
    absen,
    siswaEkstra,
    kokurikulerConfig,
    bobotRapor,
    raporSettings,
    activeClassAndParalel.kelas,
    activeClassAndParalel.paralel
  ]);

  const formatTanggalIndo = (dateStr: string) => {
    if (!dateStr || !dateStr.trim()) return "-";
    try {
      const parts = dateStr.trim().split("-");
      if (parts.length !== 3) return dateStr;
      const tgl = parseInt(parts[2], 10);
      const bln = parseInt(parts[1], 10);
      const thn = parts[0];
      const namaBulan = [
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember"
      ];
      if (!Number.isFinite(tgl) || !Number.isFinite(bln) || bln < 1 || bln > 12 || !thn) {
        return dateStr;
      }
      return `${tgl} ${namaBulan[bln - 1]} ${thn}`;
    } catch {
      return dateStr || "-";
    }
  };

  const getFaseSiswa = (kelas: string) => {
    const cls = kelas.trim().toUpperCase();
    if (cls === "I" || cls === "II" || cls === "1" || cls === "2") return "A";
    if (cls === "III" || cls === "IV" || cls === "3" || cls === "4") return "B";
    if (cls === "V" || cls === "VI" || cls === "5" || cls === "6") return "C";
    return "D"; // Default to Merdeka Middle-High (D)
  };

  const getDefaultDecision = (kelas: string) => {
    const cls = (kelas || "").trim().toUpperCase();
    if (cls === "I" || cls === "1") return "NAIK KE KELAS II";
    if (cls === "II" || cls === "2") return "NAIK KE KELAS III";
    if (cls === "III" || cls === "3") return "NAIK KE KELAS IV";
    if (cls === "IV" || cls === "4") return "NAIK KE KELAS V";
    if (cls === "V" || cls === "5") return "NAIK KE KELAS VI";
    if (cls === "VI" || cls === "6") return "LULUS";
    return "NAIK KELAS";
  };

  const getSiswaMapelEvaluated = (siswa: Siswa) => {
    const studentReligion = (siswa.agama || "Islam").toLowerCase();
    const classMapels = getMapelForKelas(mapelList, siswa.kelas);
    
    // Core religious courses resolution
    const activeReligionMapel = classMapels.find(m => {
      if (studentReligion.includes("islam") && m.kode === "PAIBP") return true;
      if (!studentReligion.includes("islam") && m.tipe === "Agama" && m.nama.toLowerCase().includes(studentReligion)) return true;
      return false;
    }) || classMapels.find(m => m.kode === "PAIBP");

    const activeReligionId = activeReligionMapel?.id || "";

    // Mapping of results
    const evaluated = classMapels.map(m => {
      let refinedMapel = m;
      if (m.tipe === "Agama") {
        refinedMapel = {
          ...m,
          nama: `Pendidikan Agama ${siswa.agama} dan Budi Pekerti`
        };
      }

      const subjectTPs = tpList.filter(t => t.kelas === siswa.kelas && t.mapelId === m.id);
      
      const gradedTPs = subjectTPs.map(tp => {
        const score = nilai[`${siswa.id}_${m.id}_${tp.id}`];
        const refinedTp = m.tipe === "Agama" ? {
          ...tp,
          deskripsi: getReligionTPDescription(tp.deskripsi, tp.kode, siswa.agama, siswa.kelas)
        } : tp;
        return { tp: refinedTp, score };
      }).filter(x => x.score !== undefined) as { tp: TP; score: number }[];

      const finalScore = calculateSubjectFinalScore(siswa.id, m.id, siswa.kelas, tpList, nilai, bobotRapor);

      // Sorted graded TPs — only emit "Perlu peningkatan" when lowest score is strictly lower than highest score
      const sortedTPs = [...gradedTPs].sort((a, b) => b.score - a.score);
      const highest = sortedTPs.length > 0 ? sortedTPs[0] : null;
      const lowest = sortedTPs.length > 1 && sortedTPs[sortedTPs.length - 1].score < sortedTPs[0].score
        ? sortedTPs[sortedTPs.length - 1]
        : null;

      return {
        mapel: refinedMapel,
        average: finalScore,
        highest,
        lowest
      };
    });

    // Grouping
    const umum: typeof evaluated = [];
    const pilihan: typeof evaluated = [];
    const mulok: typeof evaluated = [];

    evaluated.forEach(item => {
      const namaLow = item.mapel.nama.toLowerCase();
      
      if (item.mapel.tipe === "Agama") {
        if (item.mapel.id === activeReligionId) umum.push(item);
      } else if (item.mapel.tipe === "Muatan Lokal") {
        mulok.push(item);
      } else if (namaLow.includes("seni") || item.mapel.kode === "SBD") {
        // Classify as PBM Pilihan Seni Budaya
        // Render name matching chosen Seni Budaya option
        const refinedItem = {
          ...item,
          mapel: {
            ...item.mapel,
            nama: sekolah.selectedSeniBudaya || item.mapel.nama
          }
        };
        pilihan.push(refinedItem);
      } else {
        umum.push(item);
      }
    });

    return { umum, pilihan, mulok };
  };

  React.useEffect(() => {
    let cancelled = false;
    const generateQRs = async () => {
      if (!showQrVerification) {
        setQrCodeBySiswaId({});
        return;
      }
      const targets = filteredStudents.length > 0 ? filteredStudents : (currentSiswa ? [currentSiswa] : []);
      if (targets.length === 0) {
        setQrCodeBySiswaId({});
        return;
      }
      const entries: Record<string, string> = {};
      for (const s of targets) {
        const evalData = getSiswaMapelEvaluated(s);
        const allItems = [...evalData.umum, ...evalData.pilihan, ...evalData.mulok];
        const graded = allItems.filter(x => x.average !== null);
        const avg = graded.length > 0
          ? (graded.reduce((acc, cur) => acc + (cur.average || 0), 0) / graded.length).toFixed(1)
          : "0";
        const payload = [
          "VERIFIKASI RAPOR MERDEKA",
          `Sekolah: ${sekolah.namaSekolah || "-"} (${sekolah.npsn || "-"})`,
          `Siswa: ${s.nama.toUpperCase()} | NISN: ${s.nisn || "-"}`,
          `Kelas: ${s.kelas} ${s.paralel} | ${formatSemester(selectedSemester)} ${sekolah.tahunPelajaran || "-"}`,
          `Mapel Dinilai: ${graded.length}/${allItems.length} | Rata-rata: ${avg}`
        ].join("\n");
        try {
          entries[s.id] = await QRCode.toDataURL(payload, {
            width: 120,
            margin: 1,
            errorCorrectionLevel: "M"
          });
        } catch {
          // Ignore single QR failure
        }
      }
      if (!cancelled) {
        setQrCodeBySiswaId(entries);
      }
    };
    void generateQRs();
    return () => {
      cancelled = true;
    };
  }, [
    showQrVerification,
    filteredStudents,
    currentSiswa,
    selectedSemester,
    sekolah.namaSekolah,
    sekolah.npsn,
    sekolah.tahunPelajaran,
    nilai,
    bobotRapor,
    mapelList,
    tpList
  ]);

  // --- Start of jsPDF PDF Generation Features ---
  
  // 1. Draw elegant vector logo representation
  const drawSchoolLogoInPDF = (doc: any, x: number, y: number, size: number) => {
    // 1. First choice: User custom base64 uploaded logo
    if (customLogoUrl && customLogoUrl.startsWith("data:image")) {
      try {
        const format = customLogoUrl.includes("image/jpeg") || customLogoUrl.includes("image/jpg") ? "JPEG" : "PNG";
        doc.addImage(customLogoUrl, format, x, y, size, size);
        return;
      } catch (e) {
        console.error("Failed to render custom logo inside PDF", e);
      }
    }

    // 2. Second choice: Pre-loaded base64 of official Tut Wuri Handayani fallback image
    if (defaultLogoBase64) {
      try {
        doc.addImage(defaultLogoBase64, "PNG", x, y, size, size);
        return;
      } catch (e) {
        console.error("Failed to render pre-loaded official Tut Wuri Handayani base64 logo", e);
      }
    }

    // 3. Third fallback: load relative path image directly
    try {
      doc.addImage("/tutwuri.png", "PNG", x, y, size, size);
    } catch (e) {
      console.error("Failed to render fallback relative path /tutwuri.png", e);
    }
  };

  const drawSchoolLogoInPDF_unusedForRedesign = (doc: any, x: number, y: number, size: number) => {
    if (customLogoUrl && customLogoUrl.startsWith("data:image")) {
      try {
        doc.addImage(customLogoUrl, "PNG", x, y, size, size);
        return;
      } catch (e) {
        console.error("Failed to render custom logo inside PDF", e);
      }
    }
    
    // High-fidelity vector shield fallback matching official logo_tut_wuri_handayani.png exactly (solid corporate blue pentagon shield, black outlines, white wings and fan, golden flame)
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size / 2;
    
    // Vertices of the pentagonal shield relative to the coordinate box
    const p1x = cx;
    const p1y = cy - r; // Top Center Peak

    const p2x = cx + r;
    const p2y = cy - r * 0.32; // Right Shoulder Corner

    const p3x = cx + r * 0.64;
    const p3y = cy + r * 0.86; // Bottom Right Corner

    const p4x = cx - r * 0.64;
    const p4y = cy + r * 0.86; // Bottom Left Corner

    const p5x = cx - r;
    const p5y = cy - r * 0.32; // Left Shoulder Corner

    // Draw solid corporate blue pentagram shield background (triangulated for safe jsPDF rendering)
    doc.setFillColor(48, 130, 207); // solid Kemendikbud Blue (#3082cf)
    doc.triangle(p1x, p1y, p2x, p2y, p5x, p5y, "F");
    doc.triangle(p2x, p2y, p3x, p3y, p5x, p5y, "F");
    doc.triangle(p3x, p3y, p4x, p4y, p5x, p5y, "F");

    // Draw the black thick pentagram border
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(size / 60);
    doc.line(p1x, p1y, p2x, p2y);
    doc.line(p2x, p2y, p3x, p3y);
    doc.line(p3x, p3y, p4x, p4y);
    doc.line(p4x, p4y, p5x, p5y);
    doc.line(p5x, p5y, p1x, p1y);

    // Draw white vertical fanning feathers of learn (Tunas/Bulu Kipas)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(size / 100);
    // Five vertical leaf-like ellipses representing the feathers panel
    doc.ellipse(cx, cy - r * 0.25, r * 0.1, r * 0.3, "FD"); // Center feather
    doc.ellipse(cx - r * 0.15, cy - r * 0.21, r * 0.08, r * 0.28, "FD"); // Mid-left feather
    doc.ellipse(cx + r * 0.15, cy - r * 0.21, r * 0.08, r * 0.28, "FD"); // Mid-right feather
    doc.ellipse(cx - r * 0.3, cy - r * 0.11, r * 0.07, r * 0.24, "FD"); // Outer-left feather
    doc.ellipse(cx + r * 0.3, cy - r * 0.11, r * 0.07, r * 0.24, "FD"); // Outer-right feather

    // Draw Wings (Sayap Kiri & Kanan) - layered white ellipses creating stylized feathers
    // Left Wing (Sayap Kiri)
    doc.ellipse(cx - r * 0.44, cy + r * 0.18, r * 0.32, r * 0.14, "FD");
    doc.ellipse(cx - r * 0.42, cy + r * 0.06, r * 0.35, r * 0.15, "FD");
    doc.ellipse(cx - r * 0.38, cy - r * 0.04, r * 0.36, r * 0.16, "FD");
    
    // Right Wing (Sayap Kanan)
    doc.ellipse(cx + r * 0.44, cy + r * 0.18, r * 0.32, r * 0.14, "FD");
    doc.ellipse(cx + r * 0.42, cy + r * 0.06, r * 0.35, r * 0.15, "FD");
    doc.ellipse(cx + r * 0.38, cy - r * 0.04, r * 0.36, r * 0.16, "FD");

    // Draw physical open book shape at bottom center (White pages, Black spine outline)
    // Left side page polygon
    doc.triangle(
      cx, cy + r * 0.55,
      cx - r * 0.48, cy + r * 0.55,
      cx, cy + r * 0.70,
      "FD"
    );
    doc.triangle(
      cx - r * 0.48, cy + r * 0.55,
      cx - r * 0.48, cy + r * 0.72,
      cx, cy + r * 0.70,
      "FD"
    );
    // Right side page polygon
    doc.triangle(
      cx, cy + r * 0.55,
      cx + r * 0.48, cy + r * 0.55,
      cx, cy + r * 0.70,
      "FD"
    );
    doc.triangle(
      cx + r * 0.48, cy + r * 0.55,
      cx + r * 0.48, cy + r * 0.72,
      cx, cy + r * 0.70,
      "FD"
    );
    // Spine dividing line
    doc.line(cx, cy + r * 0.55, cx, cy + r * 0.70);

    // Draw elegant central Torch (Obor)
    // Handle/Stem
    doc.rect(cx - r * 0.04, cy + r * 0.05, r * 0.08, r * 0.32, "FD");
    // Bowl
    doc.ellipse(cx, cy + r * 0.05, r * 0.12, r * 0.04, "FD");
    
    // Burning flame layers (golden outer, glowing yellow inner)
    doc.setFillColor(245, 158, 11); // solid orange/amber
    doc.ellipse(cx, cy - r * 0.12, r * 0.14, r * 0.22, "F");
    doc.setDrawColor(0, 0, 0);
    doc.ellipse(cx, cy - r * 0.12, r * 0.14, r * 0.22, "S"); // Flame black outline
    
    doc.setFillColor(254, 240, 138); // glowing inner yellow
    doc.ellipse(cx, cy - r * 0.08, r * 0.08, r * 0.14, "F");
    
    // Curved Text representation in Black following official logo branding
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(size * 0.095);
    doc.setTextColor(0, 0, 0); // Black!
    doc.text("TUT WURI", cx, cy - r * 0.55, { align: "center" });
    
    doc.setFontSize(size * 0.082);
    doc.text("HANDAYANI", cx, cy + r * 0.42, { align: "center" });
  };

  // 2. Headmaster digital signature / stamp drawer
  const drawPrincipalDigitalStampInPDF = (doc: any, x: number, y: number) => {
    // Elegant cursive quick signature
    doc.setDrawColor(44, 62, 80);
    doc.setLineWidth(0.45);
    doc.line(x + 5, y + 10, x + 15, y + 5);
    doc.line(x + 15, y + 5, x + 25, y + 15);
    doc.line(x + 25, y + 15, x + 35, y + 3);
    doc.ellipse(x + 20, y + 10, 4, 8, "S");
    doc.line(x + 2, y + 13, x + 38, y + 11);
    
    // School digital signature badge (without cryptographic claims)
    doc.setDrawColor(52, 152, 219);
    doc.setFillColor(235, 245, 251);
    doc.setLineWidth(0.25);
    doc.roundedRect(x + 2, y + 15, 36, 11, 1, 1, "FD");
    
    doc.setTextColor(41, 128, 185);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(4.5);
    doc.text("DOKUMEN DIGITAL SEKOLAH", x + 20, y + 18, { align: "center" });
    doc.setFont("Helvetica", "normal");
    doc.text(`NIP. ${sekolah.nipKepalaSekolah || "-"}`, x + 20, y + 21, { align: "center" });
    
    doc.setFontSize(3.5);
    doc.setFont("Helvetica", "italic");
    doc.setTextColor(127, 140, 141);
    doc.text("TANDA TANGAN ELEKTRONIK", x + 20, y + 24, { align: "center" });
    
    // Official purple wet-ink circular stempel overlay
    doc.setDrawColor(142, 68, 173);
    doc.setLineWidth(0.5);
    doc.circle(x - 4, y + 10, 11, "S");
    doc.setLineWidth(0.15);
    doc.circle(x - 4, y + 10, 9.5, "S");
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(3);
    doc.setTextColor(142, 68, 173);
    doc.text("KEPALA", x - 4, y + 9.5, { align: "center" });
    doc.text("SEKOLAH", x - 4, y + 11.5, { align: "center" });
    
    const stampTop = (sekolah.pemerintahDaerah || "PEMERINTAH DAERAH").toUpperCase().slice(0, 24);
    const stampBottom = (sekolah.jenisSekolah || ((sekolah.namaSekolah || "").toUpperCase().includes("SWASTA") ? "SD SWASTA" : "SD NEGERI")).toUpperCase();
    doc.setFontSize(2.3);
    doc.text(stampTop, x - 4, y + 2, { align: "center" });
    doc.text(`* ${stampBottom} *`, x - 4, y + 19, { align: "center" });
  };

  // 3. Wali kelas digital signature drawer
  const drawTeacherDigitalStampInPDF = (doc: any, x: number, y: number, teacherNip: string) => {
    // Blue ink cursive signature
    doc.setDrawColor(26, 82, 118);
    doc.setLineWidth(0.4);
    doc.line(x + 8, y + 11, x + 18, y + 6);
    doc.line(x + 18, y + 6, x + 26, y + 13);
    doc.line(x + 26, y + 13, x + 34, y + 4);
    doc.ellipse(x + 21, y + 10, 5, 6, "S");
    doc.line(x + 4, y + 13, x + 36, y + 12);
    
    // Homeroom digital signature badge
    doc.setDrawColor(46, 204, 113);
    doc.setFillColor(235, 249, 239);
    doc.setLineWidth(0.25);
    doc.roundedRect(x + 2, y + 15, 36, 11, 1, 1, "FD");
    
    doc.setTextColor(39, 174, 96);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(4.5);
    doc.text("WALI KELAS", x + 20, y + 18, { align: "center" });
    doc.setFont("Helvetica", "normal");
    doc.text(`NIP. ${formatWaliNip(teacherNip)}`, x + 20, y + 21, { align: "center" });
    
    doc.setFontSize(3.5);
    doc.setFont("Helvetica", "italic");
    doc.setTextColor(127, 140, 141);
    doc.text("DOKUMEN DIGITAL SEKOLAH", x + 20, y + 24, { align: "center" });
  };

  const drawUploadedSignatureInPDF = (
    doc: any,
    dataUrl: string,
    x: number,
    y: number,
    w: number,
    h: number
  ): boolean => {
    if (!dataUrl || !dataUrl.startsWith("data:image")) return false;
    try {
      const format = dataUrl.includes("image/jpeg") || dataUrl.includes("image/jpg") ? "JPEG" : "PNG";
      doc.addImage(dataUrl, format, x, y, w, h);
      return true;
    } catch (e) {
      console.error("Failed to render uploaded signature image in PDF", e);
      return false;
    }
  };

  // 3. Kop Surat Drawer
  const drawKopSuratInPDF = (doc: any, startY: number) => {
    const leftX = marginMm.left;
    const rightX = pageW - marginMm.right;
    const centerX = leftX + (rightX - leftX + 22) / 2;

    drawSchoolLogoInPDF(doc, leftX, startY, 22);
    
    doc.setTextColor(0, 0, 0);
    doc.setFont("Helvetica", "bold");
    
    const kab = (sekolah.kabupatenKota || "").trim().toUpperCase();
    const pemdaLine = (
      sekolah.pemerintahDaerah ||
      (kab
        ? /^(KAB|KABUPATEN|KOTA)\b/.test(kab)
          ? `PEMERINTAH ${kab}`
          : `PEMERINTAH KABUPATEN ${kab}`
        : "PEMERINTAH DAERAH")
    ).toUpperCase();
    const dinasLine = (sekolah.namaDinas || "DINAS PENDIDIKAN").toUpperCase();
    
    doc.setFontSize(9);
    doc.text(pemdaLine, centerX, startY + 2, { align: "center" });
    doc.text(dinasLine, centerX, startY + 6, { align: "center" });
    
    doc.setFontSize(13);
    doc.setFont("Helvetica", "bold");
    doc.text((sekolah.namaSekolah || "SEKOLAH DASAR").toUpperCase(), centerX, startY + 11, { align: "center" });
    
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(`Alamat: ${sekolah.alamatSekolah || "-"} | Kode Pos: ${sekolah.kodePos || "-"}`, centerX, startY + 15, { align: "center" });
    doc.text(`Website: ${sekolah.website || "-"} | Email: ${sekolah.email || "-"}`, centerX, startY + 19, { align: "center" });
    
    // Official double lines
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.8);
    doc.line(leftX, startY + 22, rightX, startY + 22);
    doc.setLineWidth(0.2);
    doc.line(leftX, startY + 23.2, rightX, startY + 23.2);
  };

  // 4. Draw Table Header
  const drawTableHeaderInPDF = (doc: any, startY: number) => {
    const leftX = marginMm.left;
    const contentW = Math.max(120, pageW - marginMm.left - marginMm.right);
    const colNoW = 8;
    const colMapelW = Math.round(contentW * 0.289);
    const colNilaiW = 20;
    const x1 = leftX + colNoW;
    const x2 = x1 + colMapelW;
    const x3 = x2 + colNilaiW;

    doc.setFillColor(242, 244, 245);
    doc.rect(leftX, startY, contentW, 8, "F");
    doc.setLineWidth(0.35);
    doc.setDrawColor(0, 0, 0);
    doc.rect(leftX, startY, contentW, 8, "S");
    
    doc.line(x1, startY, x1, startY + 8);
    doc.line(x2, startY, x2, startY + 8);
    doc.line(x3, startY, x3, startY + 8);
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text("No", leftX + colNoW / 2, startY + 5.5, { align: "center" });
    doc.text("Mata Pelajaran", x1 + colMapelW / 2, startY + 5.5, { align: "center" });
    doc.text("Nilai Akhir", x2 + colNilaiW / 2, startY + 5.5, { align: "center" });
    doc.text("Capaian Kompetensi", x3 + (leftX + contentW - x3) / 2, startY + 5.5, { align: "center" });
  };

  // 5. Build Rapor page for single student
  const buildRaporPageForStudent = (doc: any, siswa: Siswa, hasKop: boolean) => {
    const leftX = marginMm.left;
    const rightX = pageW - marginMm.right;
    const contentW = Math.max(120, rightX - leftX);
    const centerX = pageW / 2;
    const topY = marginMm.top;
    const maxY = pageH - marginMm.bottom - 14;
    const colNoW = 8;
    const colMapelW = Math.round(contentW * 0.289);
    const colNilaiW = 20;
    const x1 = leftX + colNoW;
    const x2 = x1 + colMapelW;
    const x3 = x2 + colNilaiW;
    const colCapW = Math.max(50, leftX + contentW - x3 - 4);
    const rightMetaLabelX = leftX + Math.round(contentW * 0.583);
    const rightMetaColonX = rightMetaLabelX + 22;
    const rightMetaValX = rightMetaLabelX + 24;

    let y = topY;
    
    if (hasKop) {
      drawKopSuratInPDF(doc, y);
      y += 28;
    }
    
    // Student Metadata
    doc.setFontSize(8);
    doc.setFont("Helvetica", "normal");
    doc.setTextColor(0, 0, 0);
    
    const drawMetaField = (lbl: string, val: string, xl: number, xc: number, xv: number) => {
      doc.setFont("Helvetica", "normal");
      doc.text(lbl, xl, y);
      doc.text(":", xc, y);
      doc.setFont("Helvetica", "bold");
      const shortVal = val.length > 55 ? val.substring(0, 52) + "..." : val;
      doc.text(shortVal, xv, y);
    };

    drawMetaField("Nama", siswa.nama.toUpperCase(), leftX, leftX + 23, leftX + 25);
    y += 4.5;
    drawMetaField("NISN / NIS", `${siswa.nisn || "-"} / ${siswa.nis || "-"}`, leftX, leftX + 23, leftX + 25);
    y += 4.5;
    drawMetaField("Nama Sekolah", sekolah.namaSekolah || "-", leftX, leftX + 23, leftX + 25);
    y += 4.5;
    drawMetaField("Alamat Sekolah", sekolah.alamatSekolah || "-", leftX, leftX + 23, leftX + 25);

    y -= 13.5; // return
    drawMetaField("Kelas", `${siswa.kelas} ${siswa.paralel}`, rightMetaLabelX, rightMetaColonX, rightMetaValX);
    y += 4.5;
    drawMetaField("Fase", getFaseSiswa(siswa.kelas), rightMetaLabelX, rightMetaColonX, rightMetaValX);
    y += 4.5;
    drawMetaField("Semester", formatSemester(selectedSemester), rightMetaLabelX, rightMetaColonX, rightMetaValX);
    y += 4.5;
    drawMetaField("Tahun Pelajaran", sekolah.tahunPelajaran || "-", rightMetaLabelX, rightMetaColonX, rightMetaValX);
    
    y += 8;
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(10);
    doc.text("LAPORAN HASIL BELAJAR", centerX, y, { align: "center" });
    y += 6;
    
    drawTableHeaderInPDF(doc, y);
    y += 8;
    
    const drawCategoryLine = (label: string, startY: number) => {
      doc.setFillColor(248, 249, 250);
      doc.rect(leftX, startY, contentW, 6, "F");
      doc.setLineWidth(0.35);
      doc.rect(leftX, startY, contentW, 6, "S");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      doc.text(label, leftX + 2, startY + 4.5);
    };

    const drawRowInPDF = (no: number, subjectName: string, score: string, capDesc: string) => {
      const splitSub = doc.splitTextToSize(subjectName, Math.max(30, colMapelW - 4));
      const splitCap = doc.splitTextToSize(capDesc, colCapW);
      const lines = Math.max(splitSub.length, splitCap.length);
      const rowH = Math.max(8, lines * 4.2 + 3);
      
      if (y + rowH > maxY) {
        doc.addPage();
        // small header
        doc.setFont("Helvetica", "italic");
        doc.setFontSize(7);
        doc.setTextColor(110, 110, 110);
        doc.text(`Rapor Kegiatan Belajar - ${siswa.nama.toUpperCase()} | Kelas: ${siswa.kelas}`, leftX, Math.max(9, topY - 4));
        doc.setDrawColor(210, 210, 210);
        doc.line(leftX, Math.max(10.5, topY - 2.5), rightX, Math.max(10.5, topY - 2.5));
        
        y = topY + 2;
        drawTableHeaderInPDF(doc, y);
        y += 8;
      }
      
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(leftX, y, contentW, rowH, "S");
      doc.line(x1, y, x1, y + rowH);
      doc.line(x2, y, x2, y + rowH);
      doc.line(x3, y, x3, y + rowH);
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      
      doc.text(no.toString(), leftX + colNoW / 2, y + 5, { align: "center" });
      
      for (let i = 0; i < splitSub.length; i++) {
        doc.text(splitSub[i], x1 + 2, y + 5 + i * 4.2);
      }
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.text(score, x2 + colNilaiW / 2, y + rowH / 2 + 1.5, { align: "center" });
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      for (let i = 0; i < splitCap.length; i++) {
        doc.text(splitCap[i], x3 + 2, y + 4.5 + i * 4.2);
      }
      
      y += rowH;
    };

    const sData = getSiswaMapelEvaluated(siswa);
    
    // A. Umum
    drawCategoryLine("Mata Pelajaran Umum", y);
    y += 6;
    sData.umum.forEach((item, idx) => {
      const scoreStr = item.average !== null ? String(Math.round(item.average)) : "-";
      let descStr = "-";
      if (item.average !== null) {
        const hText = item.highest ? item.highest.tp.deskripsi : "Materi utama";
        const lText = item.lowest ? item.lowest.tp.deskripsi : null;
        descStr = `Mencapai Kompetensi dengan sangat baik dalam hal ${hText}`;
        if (lText) descStr += `\nPerlu peningkatan dalam hal ${lText}`;
      }
      descStr = resolveMapelDeskripsi(siswa.id, item.mapel.id, descStr);
      const sName = item.mapel.tipe === "Agama" ? `Pendidikan Agama ${siswa.agama} dan Budi Pekerti` : item.mapel.nama;
      drawRowInPDF(idx + 1, sName, scoreStr, descStr);
    });
    
    // B. Pilihan
    if (y + 16 > maxY) {
      doc.addPage();
      y = topY;
      drawTableHeaderInPDF(doc, y);
      y += 8;
    }
    drawCategoryLine("Mata Pelajaran Pilihan", y);
    y += 6;
    if (sData.pilihan.length === 0) {
      drawRowInPDF(1, sekolah.selectedSeniBudaya || "Seni Budaya", "-", "-");
    } else {
      sData.pilihan.forEach((item, idx) => {
        const scoreStr = item.average !== null ? String(Math.round(item.average)) : "-";
        let descStr = "-";
        if (item.average !== null) {
          const hText = item.highest ? item.highest.tp.deskripsi : "Pilihan seni";
          const lText = item.lowest ? item.lowest.tp.deskripsi : null;
          descStr = `Mencapai Kompetensi dengan sangat baik dalam hal ${hText}`;
          if (lText) descStr += `\nPerlu peningkatan dalam hal ${lText}`;
        }
        descStr = resolveMapelDeskripsi(siswa.id, item.mapel.id, descStr);
        drawRowInPDF(idx + 1, item.mapel.nama, scoreStr, descStr);
      });
    }

    // C. Mulok
    if (y + 16 > maxY) {
      doc.addPage();
      y = topY;
      drawTableHeaderInPDF(doc, y);
      y += 8;
    }
    drawCategoryLine("Muatan Lokal", y);
    y += 6;
    if (sData.mulok.length === 0) {
      drawRowInPDF(1, "Bahasa Jawa", "-", "-");
    } else {
      sData.mulok.forEach((item, idx) => {
        const scoreStr = item.average !== null ? String(Math.round(item.average)) : "-";
        let descStr = "-";
        if (item.average !== null) {
          const hText = item.highest ? item.highest.tp.deskripsi : "Muatan lokal daerah";
          const lText = item.lowest ? item.lowest.tp.deskripsi : null;
          descStr = `Mencapai Kompetensi dengan sangat baik dalam hal ${hText}`;
          if (lText) descStr += `\nPerlu peningkatan dalam hal ${lText}`;
        }
        descStr = resolveMapelDeskripsi(siswa.id, item.mapel.id, descStr);
        drawRowInPDF(idx + 1, item.mapel.nama, scoreStr, descStr);
      });
    }

    // Kokurikuler (bila terisi)
    const rawP5Desc = siswaEkstra[`${siswa.id}_P5_DESC`] || "";
    const overrideP5Desc = kokurikulerOverrides[siswa.id];
    const activeKokurikulerVal = overrideP5Desc !== undefined ? overrideP5Desc : rawP5Desc;
    if (activeKokurikulerVal && activeKokurikulerVal.trim() !== "") {
      const splitKokurikuler = doc.splitTextToSize(activeKokurikulerVal, Math.max(100, contentW - 6));
      const kH = Math.max(12, splitKokurikuler.length * 4 + 10);
      if (y + kH + 8 > maxY) {
        doc.addPage();
        y = topY;
      }
      y += 4;
      doc.setFillColor(242, 244, 245);
      doc.rect(leftX, y, contentW, 7, "F");
      doc.setDrawColor(0, 0, 0);
      doc.rect(leftX, y, contentW, 7, "S");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text("KOKURIKULER", leftX + 3, y + 4.8);
      y += 7;

      const bodyH = Math.max(10, splitKokurikuler.length * 4 + 4);
      doc.rect(leftX, y, contentW, bodyH, "S");
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      for (let i = 0; i < splitKokurikuler.length; i++) {
        doc.text(splitKokurikuler[i], leftX + 3, y + 4.5 + i * 4);
      }
      y += bodyH + 2;
    }

    // Ekstrakurikuler
    if (y + 25 > maxY) {
      doc.addPage();
      y = topY;
    }
    y += 4;
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.text("B. EKSTRAKURIKULER", leftX, y);
    y += 4;

    const exX1 = leftX + 8;
    const exX2 = leftX + Math.round(contentW * 0.305);
    const exX3 = exX2 + 26;

    const drawEkstraHeader = () => {
      doc.setFillColor(242, 244, 245);
      doc.rect(leftX, y, contentW, 7, "F");
      doc.setDrawColor(0, 0, 0);
      doc.rect(leftX, y, contentW, 7, "S");
      doc.line(exX1, y, exX1, y + 7);
      doc.line(exX2, y, exX2, y + 7);
      doc.line(exX3, y, exX3, y + 7);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text("No", leftX + 4, y + 4.5, { align: "center" });
      doc.text("Kegiatan Ekstrakurikuler", exX1 + (exX2 - exX1) / 2, y + 4.5, { align: "center" });
      doc.text("Predikat", exX2 + 13, y + 4.5, { align: "center" });
      doc.text("Keterangan", exX3 + (leftX + contentW - exX3) / 2, y + 4.5, { align: "center" });
      y += 7;
    };
    drawEkstraHeader();

    const activeEkstrasForStudent = ekstra.filter(ek => {
      const val = siswaEkstra[`${siswa.id}_${ek.id}`];
      return val !== undefined && val.trim() !== "" && val !== "- Tidak Ikut -";
    });

    if (activeEkstrasForStudent.length === 0) {
      doc.rect(leftX, y, contentW, 7, "S");
      doc.line(exX1, y, exX1, y + 7);
      doc.line(exX2, y, exX2, y + 7);
      doc.line(exX3, y, exX3, y + 7);
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text("-", leftX + 4, y + 4.5, { align: "center" });
      doc.text("- Tidak Mengikuti Kegiatan Ekstrakurikuler -", exX2 + 2, y + 4.5);
      y += 7;
    } else {
      activeEkstrasForStudent.forEach((ek, idx) => {
        const val = siswaEkstra[`${siswa.id}_${ek.id}`] || "Baik";
        let displayPredikat = val;
        let extraKeterangan = "";
        const match = val.match(/(.*?)\s*\((.*?)\)/);
        if (match) {
          displayPredikat = match[1].trim();
          extraKeterangan = match[2].trim();
        }
        let customKet = "Mengikuti pembimbingan ekskul secara disiplin, mampu mengemban tugas kelompok dengan baik.";
        const normalizedPred = displayPredikat.toLowerCase();
        if (normalizedPred.includes("sangat baik") || displayPredikat === "A") {
          customKet = "Berperan sangat aktif, giat berdiskusi kelompok, menunjukkan kedisiplinan dan tanggung jawab tinggi.";
        } else if (normalizedPred.includes("baik") || displayPredikat === "B") {
          customKet = "Mengikuti pembimbingan ekskul secara disiplin, mampu mengemban tugas kelompok dengan baik.";
        } else if (normalizedPred.includes("cukup") || displayPredikat === "C") {
          customKet = "Mengikuti kegiatan ekstra kurikuler secara cukup aktif, perlu peningkatan fokus.";
        } else if (normalizedPred.includes("kurang") || displayPredikat === "D") {
          customKet = "Kehadiran dan partisipasi dalam kegiatan ekskul masih kurang, perlu motivasi tambahan.";
        }
        const finalKeterangan = extraKeterangan || customKet;
        const sEkNama = doc.splitTextToSize(ek.nama, Math.max(25, exX2 - exX1 - 4));
        const sDesc = doc.splitTextToSize(finalKeterangan, Math.max(40, leftX + contentW - exX3 - 4));
        const rowH = Math.max(7, Math.max(sEkNama.length, sDesc.length) * 4 + 2);

        if (y + rowH > maxY) {
          doc.addPage();
          y = topY;
          drawEkstraHeader();
        }

        doc.rect(leftX, y, contentW, rowH, "S");
        doc.line(exX1, y, exX1, y + rowH);
        doc.line(exX2, y, exX2, y + rowH);
        doc.line(exX3, y, exX3, y + rowH);

        doc.setFont("Helvetica", "normal");
        doc.setFontSize(7.5);
        doc.text((idx + 1).toString(), leftX + 4, y + 4.5, { align: "center" });
        for (let i = 0; i < sEkNama.length; i++) {
          doc.text(sEkNama[i], exX1 + 2, y + 4.5 + i * 4);
        }
        doc.setFont("Helvetica", "bold");
        doc.text(displayPredikat, exX2 + 13, y + 4.5, { align: "center" });
        doc.setFont("Helvetica", "normal");
        for (let i = 0; i < sDesc.length; i++) {
          doc.text(sDesc[i], exX3 + 2, y + 4 + i * 4);
        }
        y += rowH;
      });
    }

    // Absen
    if (y + 35 > maxY) {
      doc.addPage();
      y = topY;
    }
    
    y += 5;
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.text("C. KETIDAKHADIRAN", leftX, y);
    y += 4;
    
    doc.rect(leftX, y, 80, 20, "S");
    doc.line(leftX + 40, y, leftX + 40, y + 20);
    doc.line(leftX, y + 6.6, leftX + 80, y + 6.6);
    doc.line(leftX, y + 13.3, leftX + 80, y + 13.3);
    
    const cAbsen = absen[siswa.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text("Sakit", leftX + 2, y + 4.5);
    doc.text("Izin", leftX + 2, y + 11.2);
    doc.text("Tanpa Keterangan", leftX + 2, y + 17.8);
    
    doc.setFont("Helvetica", "bold");
    doc.text(`${cAbsen.sakit || 0} hari`, leftX + 43, y + 4.5);
    doc.text(`${cAbsen.izin || 0} hari`, leftX + 43, y + 11.2);
    doc.text(`${cAbsen.alfa || 0} hari`, leftX + 43, y + 17.8);
    y += 24;

    // Catatan homeroom
    if (y + 30 > maxY) {
      doc.addPage();
      y = topY;
    }
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.text("D. CATATAN WALI KELAS", leftX, y);
    y += 4;
    
    let cText = cAbsen.catatan || "";
    if (catatanOverrides[siswa.id]) {
      cText = catatanOverrides[siswa.id];
    } else if (aiSuggestions[siswa.id]?.saranWaliKelas) {
      cText = aiSuggestions[siswa.id].saranWaliKelas;
    }
    const splitCat = doc.splitTextToSize(cText || "Pertahankan prestasi belajarmu, tingkatkan disiplin dan rajin beribadah.", Math.max(100, contentW - 6));
    const catH = Math.max(15, splitCat.length * 4.2 + 5);
    doc.rect(leftX, y, contentW, catH, "S");
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7.5);
    for (let i = 0; i < splitCat.length; i++) {
      doc.text(splitCat[i], leftX + 3, y + 4.5 + i * 4.2);
    }
    y += catH + 5;

    // Decision
    const isSmt2 = selectedSemester.includes("2") || selectedSemester.toLowerCase().includes("genap") || selectedSemester.toUpperCase().includes("II");
    if (isSmt2) {
      if (y + 18 > maxY) {
        doc.addPage();
        y = topY;
      }
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.text("E. KEPUTUSAN", leftX, y);
      y += 4;
      
      const dfDecision = getDefaultDecision(siswa.kelas);
      const curDecision = raporSettings?.keputusanBySiswa?.[siswa.id] || dfDecision;
      
      doc.rect(leftX, y, contentW, 11, "S");
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text("Berdasarkan hasil pencapaian kompetensi pada semester ini, peserta didik ditetapkan :", leftX + 3, y + 4);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(curDecision, leftX + 3, y + 8.5);
      y += 15;
    }

    // Signatures + Optional QR Verification
    const qrDataUrl = showQrVerification ? qrCodeBySiswaId[siswa.id] : undefined;
    const neededSignHeight = qrDataUrl ? 62 : 44;
    if (y + neededSignHeight > pageH - marginMm.bottom) {
      doc.addPage();
      y = topY;
    }

    const colWaliX = leftX + Math.round(contentW * 0.415);
    const colKepsekX = leftX + Math.round(contentW * 0.74);

    y += 4;
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    const placeStr = `${tempatCetak}, ${formatTanggalIndo(tanggalCetak)}`;
    doc.text(placeStr, colKepsekX, y);
    y += 6;
    
    doc.text("Mengetahui,", leftX, y);
    doc.text("Orang Tua/Wali,", leftX, y + 4.5);
    doc.text("Wali Kelas,", colWaliX, y + 4.5);
    doc.text("Kepala Sekolah,", colKepsekX, y + 4.5);
    
    y += 5; // sign areas
    const currWali = guruList.find(g => {
      const gKls = (g.kelas || "").trim().toUpperCase();
      const sKls = (siswa.kelas || "").trim().toUpperCase();
      const gPar = (g.paralel || "").trim().toUpperCase();
      const sPar = (siswa.paralel || "").trim().toUpperCase();
      return gKls === sKls && (gPar === sPar || gPar === "SEMUA" || gPar === "-" || gPar === "" || sPar === "-" || sPar === "");
    }) || { nama: "-", nip: "-" };

    const waliSignImg = getWaliSignatureUrl(siswa.kelas, siswa.paralel);
    if (!drawUploadedSignatureInPDF(doc, waliSignImg, colWaliX, y + 1, 36, 18)) {
      drawTeacherDigitalStampInPDF(doc, colWaliX - 4, y, currWali.nip);
    }
    if (!drawUploadedSignatureInPDF(doc, ttdKepsekUrl, colKepsekX, y + 1, 36, 18)) {
      drawPrincipalDigitalStampInPDF(doc, colKepsekX - 4, y);
    }
    
    y += 24;
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.text("( ......................................... )", leftX, y);
    
    doc.text(currWali.nama, colWaliX, y);
    doc.setFont("Helvetica", "normal");
    doc.text(`NIP. ${formatWaliNip(currWali.nip)}`, colWaliX, y + 4);
    
    doc.setFont("Helvetica", "bold");
    doc.text(sekolah.namaKepalaSekolah || "-", colKepsekX, y);
    doc.setFont("Helvetica", "normal");
    doc.text(`NIP. ${sekolah.nipKepalaSekolah || "-"}`, colKepsekX, y + 4);

    if (qrDataUrl) {
      const qrY = Math.max(y + 7, pageH - marginMm.bottom - 20);
      try {
        doc.addImage(qrDataUrl, "PNG", leftX, qrY, 16, 16);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(60, 70, 85);
        doc.text("QR VERIFIKASI RAPOR DIGITAL", leftX + 18.5, qrY + 5);
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(6);
        doc.text(`${sekolah.namaSekolah || "Sekolah"} (NPSN: ${sekolah.npsn || "-"})`, leftX + 18.5, qrY + 9);
        doc.text(`${siswa.nama.toUpperCase()} • NISN ${siswa.nisn || "-"} • ${formatSemester(selectedSemester)}`, leftX + 18.5, qrY + 13);
        doc.setTextColor(0, 0, 0);
      } catch (e) {
        console.error("Failed to embed QR code in PDF", e);
      }
    }
  };

  // 6. Generate Sampul Page inside PDF
  const generateSampulPageInPDF = (doc: any, siswa: Siswa, pageNum: number) => {
    // Standard margin, centered titles
    doc.setTextColor(0, 0, 0);
    
    if (pageNum === 1) {
      // Cover Depan
      let cy = 35;
      drawSchoolLogoInPDF(doc, 85, cy, 40);
      cy += 50;
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(16);
      doc.text("RAPOR PESERTA DIDIK", 105, cy, { align: "center" });
      cy += 8;
      doc.setFontSize(14);
      doc.text("SEKOLAH DASAR (SD)", 105, cy, { align: "center" });
      cy += 25;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Nama Peserta Didik:", 105, cy, { align: "center" });
      cy += 5;
      
      doc.setLineWidth(0.5);
      doc.rect(40, cy, 130, 14, "S");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.text(siswa.nama.toUpperCase(), 105, cy + 9, { align: "center" });
      cy += 22;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text("NISN / NIS:", 105, cy, { align: "center" });
      cy += 5;
      
      doc.rect(40, cy, 130, 11, "S");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.text(`${siswa.nisn} / ${siswa.nis}`, 105, cy + 7, { align: "center" });
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.text("KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH", 105, 265, { align: "center" });
      doc.text("REPUBLIK INDONESIA", 105, 271, { align: "center" });
    }
    else if (pageNum === 2) {
      // Profil Sekolah
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(13);
      doc.text("SEKOLAH DASAR (SD)", 105, 25, { align: "center" });
      doc.setFontSize(15);
      doc.text("IDENTITAS SEKOLAH", 105, 33, { align: "center" });
      
      let cy = 50;
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9.5);
      
      const drawRowTable = (label: string, value: string) => {
        doc.text(label, 20, cy);
        doc.text(":", 75, cy);
        doc.setFont("Helvetica", "bold");
        doc.text(value, 80, cy);
        doc.setFont("Helvetica", "normal");
        cy += 9.5;
      };

      drawRowTable("1. Nama Sekolah", (sekolah.namaSekolah || "-").toUpperCase());
      drawRowTable("2. NPSN", sekolah.npsn || "-");
      drawRowTable("3. NIS / NSS / NDS", sekolah.nss || "-");
      drawRowTable("4. Alamat Sekolah", (sekolah.alamatSekolah || "-").toUpperCase());
      drawRowTable("5. Kode Pos", sekolah.kodePos || "-");
      drawRowTable("6. Desa / Kelurahan", sekolah.desaKelurahan || "-");
      drawRowTable("7. Kecamatan", sekolah.kecamatan || "-");
      drawRowTable("8. Kota / Kabupaten", sekolah.kabupatenKota || "-");
      drawRowTable("9. Provinsi", sekolah.provinsi || "-");
      drawRowTable("10. Website", sekolah.website || "-");
      drawRowTable("11. Email", sekolah.email || "-");
    }
    else if (pageNum === 3) {
      // Identitas Diri Murid
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(12);
      doc.text("IDENTITAS PESERTA DIDIK", 105, 25, { align: "center" });
      
      let cy = 40;
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      
      const drawRowIdentitas = (num: string, label: string, value: string, pl = 0) => {
        const xl = pl > 0 ? 20 + pl : 20;
        if (num) {
          doc.text(num, 20, cy);
        }
        doc.text(label, xl, cy);
        doc.text(":", 75, cy);
        doc.setFont("Helvetica", "bold");
        doc.text(value, 80, cy);
        doc.setFont("Helvetica", "normal");
        cy += 7.5;
      };

      drawRowIdentitas("1.", "Nama Lengkap Peserta Didik", siswa.nama.toUpperCase());
      drawRowIdentitas("2.", "Nomor Induk / NISN", `${siswa.nis || "-"} / ${siswa.nisn || "-"}`);
      drawRowIdentitas("3.", "Tempat, Tanggal Lahir", `${siswa.tempatLahir || "-"}, ${formatTanggalIndo(siswa.tanggalLahir || "").toUpperCase()}`);
      drawRowIdentitas("4.", "Jenis Kelamin", (siswa.jenisKelamin || "Laki-laki").toUpperCase());
      drawRowIdentitas("5.", "Agama", siswa.agama || "Islam");
      drawRowIdentitas("6.", "Status Dalam Keluarga", siswa.statusKeluarga || biodataForm.statusKeluarga);
      drawRowIdentitas("7.", "Anak Ke", siswa.anakKe || biodataForm.anakKe);
      drawRowIdentitas("8.", "Alamat Peserta Didik", (siswa.alamatRumah || "-").toUpperCase());
      drawRowIdentitas("9.", "Nomor Telepon Rumah", siswa.noHp || "-");
      drawRowIdentitas("10.", "Sekolah Asal", (siswa.sekolahAsal || "-").toUpperCase());
      
      doc.text("11.", 20, cy);
      doc.text("Diterima di sekolah ini", 25, cy);
      cy += 7.5;
      drawRowIdentitas("", "a. Di Kelas", siswa.kelas, 6);
      drawRowIdentitas("", "b. Pada Tanggal", formatTanggalIndo(biodataForm.tanggalDiterima), 6);
      
      doc.text("12.", 20, cy);
      doc.text("Nama Orang Tua", 25, cy);
      cy += 7.5;
      drawRowIdentitas("", "a. Ayah", (siswa.namaAyah || "-").toUpperCase(), 6);
      drawRowIdentitas("", "b. Ibu", (siswa.namaIbu || "-").toUpperCase(), 6);
      
      drawRowIdentitas("13.", "Alamat Orang Tua", (siswa.alamatRumah || "-").toUpperCase());
      drawRowIdentitas("", "Nomor Telepon Rumah", biodataForm.noTelpRumahOrtu, 5);
      
      doc.text("14.", 20, cy);
      doc.text("Pekerjaan Orang Tua", 25, cy);
      cy += 7.5;
      drawRowIdentitas("", "a. Ayah", (siswa.pekerjaanAyah || "-").toUpperCase(), 6);
      drawRowIdentitas("", "b. Ibu", (siswa.pekerjaanIbu || "-").toUpperCase(), 6);
      
      drawRowIdentitas("15.", "Nama Wali Siswa", biodataForm.namaWali.toUpperCase());
      drawRowIdentitas("16.", "Alamat Wali Peserta Didik", biodataForm.alamatWali.toUpperCase());
      drawRowIdentitas("", "Nomor Telepon Rumah", biodataForm.noHpWali, 5);
      drawRowIdentitas("17.", "Pekerjaan Wali Peserta Didik", biodataForm.pekerjaanWali.toUpperCase());
      
      // Signature and picture
      cy += 5;
      doc.rect(30, cy, 25, 33, "S");
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text("Pas Foto", 42.5, cy + 14, { align: "center" });
      doc.text("3 x 4", 42.5, cy + 19, { align: "center" });
      
      // Sign right
      const signX = 140;
      doc.setFontSize(8.5);
      doc.text(`${tempatCetak}, ${formatTanggalIndo(tanggalCetak)}`, signX, cy);
      doc.text("Kepala Sekolah,", signX, cy + 5.5);
      
      if (!drawUploadedSignatureInPDF(doc, ttdKepsekUrl, signX, cy + 8, 38, 20)) {
        drawPrincipalDigitalStampInPDF(doc, signX, cy + 8);
      }
      
      cy += 34;
      doc.setFont("Helvetica", "bold");
      doc.text(sekolah.namaKepalaSekolah || "-", signX, cy);
      doc.setFont("Helvetica", "normal");
      doc.text(`NIP. ${sekolah.nipKepalaSekolah || "-"}`, signX, cy + 4.5);
    }
    else if (pageNum === 4) {
      // Keterangan Pindah Masuk (Dummy authentic table structure)
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.text("KETERANGAN PINDAH SEKOLAH", 105, 25, { align: "center" });
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text(`Nama Murid : ${siswa.nama.toUpperCase()}`, 20, 35);
      
      // Grid Header
      doc.setFillColor(242, 244, 245);
      doc.rect(20, 42, 170, 8, "F");
      doc.setLineWidth(0.35);
      doc.rect(20, 42, 170, 8, "S");
      doc.setFont("Helvetica", "bold");
      doc.text("NO", 25, 47.5);
      doc.text("MASUK", 105, 47.5, { align: "center" });
      
      // Loop tables lines
      let curY = 50;
      doc.setFont("Helvetica", "normal");
      for (let block = 1; block <= 3; block++) {
        let blockH = 45;
        doc.rect(20, curY, 170, blockH, "S");
        doc.line(32, curY, 32, curY + blockH);
        doc.line(110, curY, 110, curY + blockH);
        
        doc.setFont("Helvetica", "bold");
        doc.text(block.toString(), 25, curY + 6);
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8);
        doc.text("1. Nama Siswa", 35, curY + 6);
        doc.line(65, curY + 7, 105, curY + 7);
        doc.text("2. Nomor Induk", 35, curY + 12);
        doc.line(65, curY + 13, 105, curY + 13);
        doc.text("3. Nama Sekolah", 35, curY + 18);
        doc.line(65, curY + 19, 105, curY + 19);
        doc.text("4. Masuk Tanggal", 35, curY + 24);
        doc.line(65, curY + 25, 105, curY + 25);
        doc.text("5. Di Kelas", 35, curY + 30);
        doc.line(65, curY + 31, 105, curY + 31);
        doc.text("6. Tahun Ajaran", 35, curY + 36);
        doc.line(65, curY + 37, 105, curY + 37);
        
        // Sign right block
        doc.text(".........., ....................", 115, curY + 6);
        doc.text("Kepala Sekolah,", 115, curY + 12);
        doc.line(115, curY + 35, 165, curY + 35);
        doc.text("NIP.", 115, curY + 39);
        
        curY += blockH + 6;
      }
    }
    else if (pageNum === 5) {
      // Keterangan Pindah Keluar
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.text("KETERANGAN PINDAH SEKOLAH (KELUAR)", 105, 25, { align: "center" });
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text(`Nama Murid : ${siswa.nama.toUpperCase()}`, 20, 35);
      
      // Grid Header
      doc.setFillColor(242, 244, 245);
      doc.rect(20, 42, 170, 8, "F");
      doc.rect(20, 42, 170, 8, "S");
      doc.setFont("Helvetica", "bold");
      doc.text("KELUAR", 105, 47.5, { align: "center" });
      
      doc.line(45, 50, 45, 244);
      doc.line(75, 50, 75, 244);
      doc.line(115, 50, 115, 244);
      
      let curY = 50;
      doc.setFontSize(8);
      
      // Headers info
      doc.rect(20, curY, 170, 14, "S");
      doc.text("Tanggal", 22, curY + 9);
      doc.text("Kelas yang\nditinggalkan", 47, curY + 6);
      doc.text("Sebab-Sebab Keluar", 77, curY + 9);
      doc.text("Tanda Tangan dan Stempel", 117, curY + 9);
      curY += 14;
      
      for (let i = 1; i <= 3; i++) {
        doc.rect(20, curY, 170, 60, "S");
        doc.line(20, curY + 60, 190, curY + 60);
        
        doc.text(".........., ....................", 120, curY + 8);
        doc.text("Kepala Sekolah,", 120, curY + 14);
        doc.line(120, curY + 40, 175, curY + 40);
        doc.text("NIP.", 120, curY + 44);
        doc.text("Orang Tua/Wali,", 120, curY + 50);
        doc.line(120, curY + 58, 175, curY + 58);
        
        curY += 60;
      }
    }

    // Footer Kelengkapan Sampul (Kelas | Nama | NISN tanpa Halaman)
    const sampulFooterY = pageH - Math.max(14, marginMm.bottom + 1);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.line(marginMm.left, sampulFooterY, pageW - marginMm.right, sampulFooterY);
    doc.setFont("Courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(`${siswa.kelas} ${siswa.paralel} | ${siswa.nama} | ${siswa.nisn}`.toUpperCase(), marginMm.left, sampulFooterY + 4.5);
  };

  const formatStudentPdfFilename = (student: Siswa, docKind: "rapor" | "sampul" = "rapor"): string => {
    const cleanNama = (student.nama || "SISWA")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "SISWA";
    const cleanNisn = (student.nisn || student.nis || "0")
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, "") || "0";
    return docKind === "sampul"
      ? `${cleanNama}_${cleanNisn}_SAMPUL.pdf`
      : `${cleanNama}_${cleanNisn}.pdf`;
  };

  // Export individual PDF per student (NAMA_NISN.pdf) bundled cleanly inside 1 ZIP archive
  const handleDownloadPDFPerStudentAll = async () => {
    if (isMuridMode) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada rombel ini untuk dicetak.", "warning");
      return;
    }
    if (pdfBatchProgress) return;

    const sampulPages = [1, 2, 3, 4, 5];
    const zip = new JSZip();
    const usedNames = new Map<string, number>();

    try {
      for (let i = 0; i < filteredStudents.length; i++) {
        const student = filteredStudents[i];
        setPdfBatchProgress({
          current: i + 1,
          total: filteredStudents.length,
          currentName: student.nama
        });

        const doc = new jsPDF({
          orientation: "portrait",
          unit: "mm",
          format: paperSize === "f4" ? [215, 330] : "a4"
        });

        if (activeDoc === "rapor") {
          buildRaporPageForStudent(doc, student, true);
        } else {
          sampulPages.forEach((pageNum, pIdx) => {
            if (pIdx > 0) doc.addPage();
            generateSampulPageInPDF(doc, student, pageNum);
          });
        }

        const rawName = formatStudentPdfFilename(student, activeDoc);
        const dupCount = usedNames.get(rawName) || 0;
        usedNames.set(rawName, dupCount + 1);
        const finalEntryName =
          dupCount === 0
            ? rawName
            : rawName.replace(/\.pdf$/i, `_${dupCount + 1}.pdf`);

        const pdfBuffer = doc.output("arraybuffer");
        zip.file(finalEntryName, pdfBuffer);

        if (i % 5 === 4) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      const cleanParalel = (activeClassAndParalel.paralel || "Semua").replace(/\s+/g, "_");
      a.href = url;
      a.download = activeDoc === "sampul"
        ? `Sampul_Per_Siswa_${activeClassAndParalel.kelas}_${cleanParalel}.zip`
        : `Raport_Per_Siswa_${activeClassAndParalel.kelas}_${cleanParalel}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showAlert(`Berhasil mengemas ${filteredStudents.length} PDF siswa ke dalam arsip ZIP.`, "success");
    } catch (err) {
      console.error("Failed generating ZIP batch PDF", err);
      showAlert("Gagal mengemas PDF batch ke dalam ZIP.", "error");
    } finally {
      setPdfBatchProgress(null);
    }
  };

  // Export ONE single merged PDF bundle containing all students in the active class
  const handleDownloadBundleClassPDF = async () => {
    if (isMuridMode) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada rombel ini untuk dicetak.", "warning");
      return;
    }
    if (pdfBatchProgress) return;
    const pdfPageFormat: "a4" | [number, number] = paperSize === "f4" ? [215, 330] : "a4";
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: pdfPageFormat });
    const sampulPages = [1, 2, 3, 4, 5];
    try {
      for (let i = 0; i < filteredStudents.length; i++) {
        const student = filteredStudents[i];
        setPdfBatchProgress({ current: i + 1, total: filteredStudents.length, currentName: student.nama });
        if (activeDoc === "rapor") {
          if (i > 0) doc.addPage();
          buildRaporPageForStudent(doc, student, true);
        } else {
          sampulPages.forEach((pageNum, pIdx) => {
            if (i > 0 || pIdx > 0) doc.addPage();
            generateSampulPageInPDF(doc, student, pageNum);
          });
        }
        if (i % 4 === 3) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
      }
      const cleanParalel = (activeClassAndParalel.paralel || "Semua").replace(/\s+/g, "_");
      const filename = activeDoc === "sampul"
        ? `Bundel_Sampul_Kelas_${activeClassAndParalel.kelas}_${cleanParalel}.pdf`
        : `Bundel_Rapor_Kelas_${activeClassAndParalel.kelas}_${cleanParalel}.pdf`;
      doc.save(filename);
      showAlert(`Bundel 1 PDF berisi ${filteredStudents.length} siswa berhasil diunduh.`, "success");
    } catch (err) {
      console.error("Failed generating class bundle PDF", err);
      showAlert("Gagal membuat bundel PDF satu kelas.", "error");
    } finally {
      setPdfBatchProgress(null);
    }
  };

  // 7. Core unified PDF trigger handler
  const handleDownloadPDF = () => {
    if (isPrintAll && !isMuridMode && filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada rombel ini untuk dicetak.", "warning");
      return;
    }
    if ((!isPrintAll || isMuridMode) && !currentSiswa) {
      showAlert("Pilih siswa terlebih dahulu sebelum mengunduh PDF.", "warning");
      return;
    }

    if (isPrintAll && !isMuridMode && pdfBatchMode === "per_student") {
      void handleDownloadPDFPerStudentAll();
      return;
    }

    const pdfPageFormat: "a4" | [number, number] = paperSize === "f4" ? [215, 330] : "a4";

    if (activeDoc === "rapor") {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: pdfPageFormat
      });
      
      if (isPrintAll && !isMuridMode) {
        filteredStudents.forEach((student, idx) => {
          if (idx > 0) doc.addPage();
          buildRaporPageForStudent(doc, student, true);
        });
        doc.save(`Rapor_Lengkap_Kelas_${activeClassAndParalel.kelas}_${activeClassAndParalel.paralel.replace(/\s+/g, "_")}.pdf`);
      } else {
        buildRaporPageForStudent(doc, currentSiswa, true);
        doc.save(formatStudentPdfFilename(currentSiswa, "rapor"));
      }
    } 
    else if (activeDoc === "sampul") {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: pdfPageFormat
      });
      const sampulPages = [1, 2, 3, 4, 5];
      
      if (isPrintAll && !isMuridMode) {
        filteredStudents.forEach((student, sIdx) => {
          sampulPages.forEach((pageNum, pIdx) => {
            if (sIdx > 0 || pIdx > 0) doc.addPage();
            generateSampulPageInPDF(doc, student, pageNum);
          });
        });
        doc.save(`Kelengkapan_Sampul_Kelas_${activeClassAndParalel.kelas}_${activeClassAndParalel.paralel.replace(/\s+/g, "_")}.pdf`);
      } else {
        sampulPages.forEach((pageNum, pIdx) => {
          if (pIdx > 0) doc.addPage();
          generateSampulPageInPDF(doc, currentSiswa, pageNum);
        });
        doc.save(formatStudentPdfFilename(currentSiswa, "sampul"));
      }
    }
  };

  const handlePrint = () => {
    if (!currentSiswa) return;
    window.print();
  };

  const handlePrintAll = () => {
    if (isMuridMode) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada siswa di rombel ini untuk dicetak.", "warning");
      return;
    }
    setIsPrintAll(true);
    const cleanup = () => setIsPrintAll(false);
    window.addEventListener("afterprint", cleanup, { once: true });
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const triggerGeminiAiDescription = async () => {
    if (!currentSiswa) return;
    setIsAiLoading(true);
    setAiFallbackNotice(null);
    const subData = getSiswaMapelEvaluated(currentSiswa);
    const validGrades = [...subData.umum, ...subData.pilihan, ...subData.mulok].filter(x => x.average !== null);
    const avgScore = validGrades.length > 0 ? validGrades.reduce((a, b) => a + (b.average || 0), 0) / validGrades.length : 78;
    const subjectsSummary = validGrades.map(x => `${x.mapel.nama}: ${Math.round(x.average || 0)}`).join(", ");

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }
      const response = await fetch("/api/gemini-saran", {
        method: "POST",
        headers,
        body: JSON.stringify({
          studentName: currentSiswa.nama,
          classInfo: `Kelas ${currentSiswa.kelas}-${currentSiswa.paralel} ${sekolah.namaSekolah || "Sekolah"}`,
          subjects: subjectsSummary,
          averageScore: avgScore.toFixed(1)
        })
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (!data?.saranWaliKelas) {
        throw new Error("Invalid AI response payload");
      }
      setAiSuggestions(prev => ({ ...prev, [currentSiswa.id]: data }));
      if (data.source === "fallback") {
        const msg = "Layanan Gemini AI belum aktif / tidak terjangkau. Saran diisi dengan templat standar sekolah.";
        setAiFallbackNotice(msg);
        showAlert(msg, "warning");
      }
    } catch {
      const msg = "Koneksi ke layanan Gemini AI gagal. Menggunakan saran templat lokal sementara (periksa teks sebelum mencetak).";
      setAiFallbackNotice(msg);
      showAlert(msg, "warning");
      setAiSuggestions(prev => ({
        ...prev,
        [currentSiswa.id]: {
          saranWaliKelas: `Tingkatkan kedisiplinan belajar di rumah dan pertahankan kerja samamu yang baik dalam berdiskusi kelompok. Sangat bagus!`,
          rekomendasiOrangTua: "Orang tua disarankan untuk terus membimbing ananda dalam melatih fokus membaca ulasan analitis di rumah.",
          analisisKekuatan: "Ananda aktif berpartisipasi dan sangat bertanggung jawab.",
          analisisHambatan: "Butuh tambahan waktu pengerjaan untuk soal-soal hitungan rumit."
        }
      }));
    } finally {
      setIsAiLoading(false);
    }
  };

  const triggerGeminiAiAll = async () => {
    if (filteredStudents.length === 0) return;
    setIsAiLoading(true);
    setAiFallbackNotice(null);
    setAiProgress({ current: 0, total: filteredStudents.length });

    let fallbackCount = 0;
    const newSuggestions = { ...aiSuggestions };
    for (let i = 0; i < filteredStudents.length; i++) {
      const siswaItem = filteredStudents[i];
      setAiProgress({ current: i + 1, total: filteredStudents.length });

      const subData = getSiswaMapelEvaluated(siswaItem);
      const validGrades = [...subData.umum, ...subData.pilihan, ...subData.mulok].filter(x => x.average !== null);
      const avgScore = validGrades.length > 0 ? validGrades.reduce((a, b) => a + (b.average || 0), 0) / validGrades.length : 78;
      const subjectsSummary = validGrades.map(x => `${x.mapel.nama}: ${Math.round(x.average || 0)}`).join(", ");

      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (authToken) {
          headers["Authorization"] = `Bearer ${authToken}`;
        }
        const response = await fetch("/api/gemini-saran", {
          method: "POST",
          headers,
          body: JSON.stringify({
            studentName: siswaItem.nama,
            classInfo: `Kelas ${siswaItem.kelas}-${siswaItem.paralel} ${sekolah.namaSekolah || "Sekolah"}`,
            subjects: subjectsSummary,
            averageScore: avgScore.toFixed(1)
          })
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        if (!data?.saranWaliKelas) {
          throw new Error("Invalid AI response payload");
        }
        if (data.source === "fallback") fallbackCount++;
        newSuggestions[siswaItem.id] = data;
      } catch {
        fallbackCount++;
        newSuggestions[siswaItem.id] = {
          saranWaliKelas: `Tingkatkan kedisiplinan belajar di rumah dan pertahankan kerja samamu yang baik dalam berdiskusi kelompok. Sangat bagus!`,
          rekomendasiOrangTua: "Orang tua disarankan untuk terus membimbing ananda dalam melatih fokus membaca ulasan analitis di rumah.",
          analisisKekuatan: "Ananda aktif berpartisipasi dan sangat bertanggung jawab.",
          analisisHambatan: "Butuh tambahan waktu pengerjaan untuk soal-soal hitungan rumit."
        };
      }
    }

    setAiSuggestions({ ...newSuggestions });
    if (fallbackCount > 0) {
      const msg = `${fallbackCount} dari ${filteredStudents.length} siswa menggunakan templat lokal karena layanan AI belum aktif atau mengalami gangguan.`;
      setAiFallbackNotice(msg);
      showAlert(msg, "warning");
    }
    setIsAiLoading(false);
    setAiProgress(null);
  };

  if (!currentSiswa) {
    return (
      <div className="p-8 text-center text-slate-400 bg-white border border-slate-200 rounded-xl">
        Belum ada data siswa terdaftar di rombel ini. Silakan tambahkan siswa di tab Data Siswa.
      </div>
    );
  }

  const subData = getSiswaMapelEvaluated(currentSiswa);

  const normalizeStr = (str: string) => (str || "").trim().toUpperCase();
  const activeWaliKelas = guruList.find(g => {
    const gKls = normalizeStr(g.kelas);
    const sKls = normalizeStr(currentSiswa.kelas);
    const gPar = normalizeStr(g.paralel);
    const sPar = normalizeStr(currentSiswa.paralel);
    
    const classMatches = gKls === sKls;
    const paralelMatches = gPar === sPar || gPar === "SEMUA" || gPar === "-" || gPar === "" || sPar === "-" || sPar === "";
    
    return classMatches && paralelMatches;
  }) || { nama: "-", nip: "-" };

  const currentAbsen = absen[currentSiswa.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
  const activeWaliSignKey = getWaliSignKey(currentSiswa.kelas, currentSiswa.paralel);
  const activeWaliSignUrl = getWaliSignatureUrl(currentSiswa.kelas, currentSiswa.paralel);
  const currentStudentMissingScore = classReadiness?.missingScoreStudents.find(
    item => item.student.id === currentSiswa.id
  );
  const currentStudentBelowKktp = classReadiness?.belowKktpDetails.filter(
    item => item.student.id === currentSiswa.id
  ) || [];
  const currentStudentMissingAbsen = classReadiness?.missingAbsenStudents.some(
    s => s.id === currentSiswa.id
  ) || false;
  const currentStudentMissingKokurikuler = classReadiness?.missingKokurikulerStudents.some(
    s => s.id === currentSiswa.id
  ) || false;

  return (
    <div className="space-y-6">
      <style>{`
        @media print {
          @page {
            size: ${pageW}mm ${pageH}mm;
            margin: ${marginMm.top}mm ${marginMm.right}mm ${marginMm.bottom}mm ${marginMm.left}mm;
          }
          div.print-area {
            padding: 0 !important;
            max-width: none !important;
            min-height: 0 !important;
          }
        }
      `}</style>
      
      {/* Configuration Header & Selection Panel */}
      <div id="print-settings" className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs no-print flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-indigo-50 text-indigo-600 block">
              <Printer className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-800">Cetak Rapor Merdeka Professional</h2>
              <p className="text-[10px] text-slate-400">
                Kustomisasi kertas ({paperSize.toUpperCase()}), margin cetak, QR verifikasi, tanda tangan & validasi kesiapan sebelum mencetak
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setActiveDoc("rapor")}
              className={`px-3 py-1.5 rounded-md font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeDoc === "rapor" ? "bg-white text-slate-800 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Raport (Hasil Belajar)
            </button>
            <button
              onClick={() => setActiveDoc("sampul")}
              className={`px-3 py-1.5 rounded-md font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeDoc === "sampul" ? "bg-white text-slate-800 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Building className="w-3.5 h-3.5" />
              Kelengkapan Sampul (Cover dsb)
            </button>
          </div>
        </div>

        {isViewingArchive && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Mode Baca Arsip:</strong> Anda dapat melihat, mencetak, mengunduh PDF/ZIP, dan mengirim pesan WhatsApp, sedangkan pengaturan cetak dan logo sekolah bersifat baca-saja.
            </span>
          </div>
        )}

        {isSchoolProfileIncomplete && !isMuridMode && (
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Profil Sekolah Belum Lengkap:</strong> Nama Sekolah atau NPSN masih kosong. Lengkapi via Profil Sekolah atau Sinkronisasi Dapodik agar kop dan identitas sekolah pada rapor terisi penuh.
            </span>
          </div>
        )}

        {!isMuridMode && classReadiness && (
          <div className={`p-3.5 rounded-xl border ${classReadiness.isFullyReady ? "bg-emerald-50/60 border-emerald-200" : "bg-amber-50/60 border-amber-200"} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {classReadiness.isFullyReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <div>
                  <div className="text-xs font-extrabold text-slate-800">
                    Checklist Kesiapan Rapor — Kelas {classReadiness.kelas} ({classReadiness.readyStudentCount}/{classReadiness.studentCount} Murid Siap)
                  </div>
                  <div className="text-[10px] text-slate-600">
                    Validasi otomatis kelengkapan TP, Nilai Sumatif/SAS, Absensi, Kokurikuler & batas KKTP sebelum cetak.
                  </div>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tabular-nums ${
                classReadiness.isFullyReady
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                  : "bg-amber-100 text-amber-800 border border-amber-300"
              }`}>
                Kesiapan {classReadiness.readinessPercent}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.mapelsWithoutTp.length === 0 ? "border-emerald-200" : "border-rose-200"}`}>
                <span className="font-semibold text-slate-700">
                  {classReadiness.mapelsWithoutTp.length === 0
                    ? "TP Semua Mapel Lengkap"
                    : `${classReadiness.mapelsWithoutTp.length} Mapel Belum Ada TP`}
                </span>
                {classReadiness.mapelsWithoutTp.length > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("mapel_tp")}
                    className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Lengkapi <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.missingScoreCount === 0 ? "border-emerald-200" : "border-amber-200"}`}>
                <span className="font-semibold text-slate-700 tabular-nums">
                  {classReadiness.missingScoreCount === 0
                    ? "Nilai Sumatif & SAS Lengkap"
                    : `${classReadiness.missingScoreStudents.length} Murid Nilai Kosong`}
                </span>
                {classReadiness.missingScoreCount > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("nilai")}
                    className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Input Nilai <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.missingAbsenCount === 0 ? "border-emerald-200" : "border-amber-200"}`}>
                <span className="font-semibold text-slate-700 tabular-nums">
                  {classReadiness.missingAbsenCount === 0
                    ? "Absen & Catatan Wali Terisi"
                    : `${classReadiness.missingAbsenCount} Murid Belum Absen`}
                </span>
                {classReadiness.missingAbsenCount > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("ekstra_absen")}
                    className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Isi Absen <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.missingKokurikulerCount === 0 ? "border-emerald-200" : "border-amber-200"}`}>
                <span className="font-semibold text-slate-700 tabular-nums">
                  {classReadiness.missingKokurikulerCount === 0
                    ? "Kokurikuler Kelas Siap"
                    : `${classReadiness.missingKokurikulerCount} Murid Belum Kokurikuler`}
                </span>
                {classReadiness.missingKokurikulerCount > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("kokurikuler")}
                    className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Kokurikuler <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.belowKktpCount === 0 ? "border-emerald-200" : "border-indigo-200"}`}>
                <span className="font-semibold text-slate-700 tabular-nums">
                  {classReadiness.belowKktpCount === 0
                    ? "Semua Nilai ≥ KKTP"
                    : `${classReadiness.belowKktpCount} Nilai di Bawah KKTP`}
                </span>
                {classReadiness.belowKktpCount > 0 && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("katrol_nilai")}
                    className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Katrol <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className={`p-2 rounded-lg border bg-white flex items-center justify-between gap-2 ${classReadiness.hasPrintMetadata && sekolah.namaKepalaSekolah?.trim() ? "border-emerald-200" : "border-amber-200"}`}>
                <span className="font-semibold text-slate-700">
                  {classReadiness.hasPrintMetadata && sekolah.namaKepalaSekolah?.trim()
                    ? "Metadata Cetak & Kepsek OK"
                    : "Tempat/Tgl Cetak / Kepsek"}
                </span>
                {(!classReadiness.hasPrintMetadata || !sekolah.namaKepalaSekolah?.trim()) && isAdmin && onNavigateMenu && (
                  <button
                    type="button"
                    onClick={() => onNavigateMenu("sekolah")}
                    className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    Profil <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {!isPrintAll && (currentStudentMissingScore || currentStudentMissingAbsen || currentStudentMissingKokurikuler || currentStudentBelowKktp.length > 0) && (
              <div className="bg-white/90 border border-slate-200 rounded-lg px-3 py-2 text-[10.5px] text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-extrabold text-slate-800">Status {currentSiswa.nama}:</span>
                {currentStudentMissingScore && (
                  <span className="text-rose-700 font-semibold">
                    Nilai kosong: {currentStudentMissingScore.missingMapelNames.join(", ")}
                  </span>
                )}
                {currentStudentMissingAbsen && (
                  <span className="text-amber-700 font-semibold">Absensi/Catatan belum diisi</span>
                )}
                {currentStudentMissingKokurikuler && (
                  <span className="text-amber-700 font-semibold">Kokurikuler belum diisi</span>
                )}
                {currentStudentBelowKktp.length > 0 && (
                  <span className="text-indigo-700 font-semibold">
                    &lt; KKTP: {currentStudentBelowKktp.map(b => `${b.mapel.kode || b.mapel.nama} (${b.score}/${b.kktp})`).join(", ")}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase">
              {isMuridMode ? "Identitas Murid:" : "Pilih Siswa:"}
            </label>
            {isMuridMode ? (
              <div className="w-full rounded border border-indigo-200 px-3 py-1.5 font-bold text-xs text-indigo-900 bg-indigo-50/70">
                {currentSiswa.nama} ({currentSiswa.nisn})
              </div>
            ) : (
              <>
                <select
                  className="w-full rounded border border-slate-200 px-3 py-1.5 font-bold text-xs text-slate-800 bg-slate-50 cursor-pointer outline-none"
                  value={currentSiswa ? currentSiswa.id : ""}
                  onChange={e => setSelectedSiswaId(e.target.value)}
                  disabled={isPrintAll}
                >
                  {filteredStudents.map(s => (
                    <option key={s.id} value={s.id}>{s.nama} ({s.nisn})</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 mt-2">
                  <input
                    type="checkbox"
                    id="print-all-checkbox"
                    checked={isPrintAll}
                    onChange={e => setIsPrintAll(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="print-all-checkbox" className="text-[10px] font-black text-slate-600 uppercase cursor-pointer select-none">
                    Cetak Semua / Print All ({filteredStudents.length} siswa)
                  </label>
                </div>
                {isPrintAll && (
                  <div className="mt-2 p-2 bg-indigo-50/70 border border-indigo-200 rounded-lg space-y-1">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-indigo-800">
                      Format Unduh PDF Cetak Semua:
                    </div>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="pdf-batch-mode"
                        checked={pdfBatchMode === "per_student"}
                        onChange={() => setPdfBatchMode("per_student")}
                        className="text-indigo-600 cursor-pointer"
                      />
                      <span>PDF Per Murid (Dikemas ZIP: <span className="font-mono text-indigo-700">NAMA_NISN.pdf</span>)</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="pdf-batch-mode"
                        checked={pdfBatchMode === "combined"}
                        onChange={() => setPdfBatchMode("combined")}
                        className="text-indigo-600 cursor-pointer"
                      />
                      <span>PDF Gabungan (1 File)</span>
                    </label>
                  </div>
                )}
              </>
            )}
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase">Kurikulum & Semester:</label>
            <select
              className="w-full rounded border border-slate-200 px-3 py-1.5 font-bold text-xs text-slate-800 bg-slate-50 cursor-pointer outline-none"
              value={selectedSemester}
              onChange={e => setSelectedSemester(e.target.value)}
            >
              <option value="1 (Ganjil)">Semester 1 (Ganjil)</option>
              <option value="2 (Genap)">Semester 2 (Genap)</option>
            </select>
          </div>

          {!isMuridMode && (
            <>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase">
                  Tanda Tangan Tempat {!isAdmin && <span className="text-[9px] text-amber-600">(Admin)</span>}:
                </label>
                <input
                  type="text"
                  disabled={!isAdmin || isViewingArchive}
                  title={isViewingArchive ? "Mode Baca Arsip aktif" : !isAdmin ? "Hanya Administrator yang dapat mengubah tempat tanda tangan sekolah" : undefined}
                  className="w-full rounded border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-50 disabled:opacity-65 outline-none"
                  value={tempatCetak}
                  onChange={e => {
                    if (isViewingArchive) return;
                    setTempatCetak(e.target.value);
                    onUpdateRaporSettings?.({ tempatCetak: e.target.value });
                  }}
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase">
                  Tanda Tangan Tanggal {!isAdmin && <span className="text-[9px] text-amber-600">(Admin)</span>}:
                </label>
                <input
                  type="date"
                  disabled={!isAdmin || isViewingArchive}
                  title={isViewingArchive ? "Mode Baca Arsip aktif" : !isAdmin ? "Hanya Administrator yang dapat mengubah tanggal cetak rapor" : undefined}
                  className="w-full rounded border border-slate-200 px-3 py-1.5 text-xs font-mono font-bold text-slate-800 bg-slate-50 disabled:opacity-65 outline-none"
                  value={tanggalCetak}
                  onChange={e => {
                    if (isViewingArchive) return;
                    setTanggalCetak(e.target.value);
                    onUpdateRaporSettings?.({ tanggalCetak: e.target.value });
                  }}
                />
              </div>
            </>
          )}
        </div>

        {!isMuridMode && (activeDoc === "sampul" ? (
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
            {/* Logo Manager Panel */}
            <div className="bg-white p-3.5 rounded border border-slate-200 shadow-inner flex flex-col md:flex-row items-center gap-4">
              <div className="flex-1 space-y-1">
                <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Logo Sekolah (Sampul Rapor)</span>
                <p className="text-[10px] text-slate-500 leading-normal">
                  Kustomisasi Rapor: Unggah gambar JPG/PNG (maks. 2 MB) untuk menggantikan logo Tut Wuri Handayani default pada Cover Depan.
                </p>
                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  {isViewingArchive ? (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded">
                      Pengubahan logo dinonaktifkan pada Mode Baca Arsip.
                    </span>
                  ) : isAdmin ? (
                    <>
                      <label className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded font-bold text-[10px] cursor-pointer shadow-xs transition-colors">
                        Unggah File Logo
                        <input
                          type="file"
                          id="upload-cover-logo"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {customLogoUrl && (
                        <button
                          type="button"
                          onClick={handleResetLogo}
                          className="px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded font-bold text-[10px] cursor-pointer transition-colors"
                        >
                          Reset Default (Tut Wuri)
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded">
                      Logo sekolah dikelola oleh Administrator.
                    </span>
                  )}
                </div>
              </div>
              <div className="w-16 h-16 border border-slate-200 rounded flex items-center justify-center bg-slate-50 overflow-hidden relative shadow-sm">
                {customLogoUrl ? (
                  <img src={customLogoUrl} alt="Logo" className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <span className="text-[8px] font-bold text-slate-400 text-center uppercase tracking-wider px-1">Tut Wuri (Default)</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3 rounded border border-slate-200 pt-2 shadow-inner">
              <div className="col-span-1 sm:col-span-3 text-[11px] font-bold text-indigo-700 border-b pb-1">Kustomisasi Tempat & Tanggal Raport (Hlmn 3):</div>
              <div>
                <label className="block text-[9px] font-bold text-slate-500 uppercase">Tempat Tanda Tangan:</label>
                <input
                  type="text"
                  disabled={!isAdmin || isViewingArchive}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 font-semibold disabled:opacity-65"
                  value={tempatCetak}
                  onChange={e => {
                    if (isViewingArchive) return;
                    setTempatCetak(e.target.value);
                    onUpdateRaporSettings?.({ tempatCetak: e.target.value });
                  }}
                />
              </div>
              <div>
                <label className="block text-[9px] font-bold text-slate-500 uppercase">Tanggal Tanda Tangan:</label>
                <input
                  type="date"
                  disabled={!isAdmin || isViewingArchive}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 font-semibold font-mono disabled:opacity-65"
                  value={tanggalCetak}
                  onChange={e => {
                    if (isViewingArchive) return;
                    setTanggalCetak(e.target.value);
                    onUpdateRaporSettings?.({ tanggalCetak: e.target.value });
                  }}
                />
              </div>
              <div>
                <label className="block text-[9px] font-bold text-slate-500 uppercase">Tanggal Diterima di Sekolah:</label>
                <input
                  type="date"
                  disabled={isViewingArchive}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 font-semibold font-mono disabled:opacity-65"
                  value={biodataForm.tanggalDiterima}
                  onChange={e => {
                    if (isViewingArchive) return;
                    setBiodataForm({ ...biodataForm, tanggalDiterima: e.target.value });
                  }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-slate-100/50 p-4 rounded-xl border border-slate-200">
            {/* Semester 2 Genap ONLY: Keputusan */}
            {(selectedSemester.includes("2") || selectedSemester.toLowerCase().includes("genap") || selectedSemester.toUpperCase().includes("II")) ? (
              <div className="max-w-md bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                <label className="block text-[10px] font-black text-slate-500 mb-1.5 uppercase tracking-wider">
                  Keputusan Semester Akhir ({currentSiswa?.nama || "Siswa"}):
                </label>
                <select
                  className="w-full rounded border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-50 cursor-pointer outline-none focus:border-indigo-500 disabled:opacity-65"
                  value={(currentSiswa && raporSettings?.keputusanBySiswa?.[currentSiswa.id]) || getDefaultDecision(currentSiswa?.kelas || activeClassAndParalel.kelas)}
                  disabled={!currentSiswa || isPrintAll || isViewingArchive}
                  onChange={e => {
                    if (isViewingArchive) return;
                    const nextVal = e.target.value;
                    setRaporForm(prev => ({ ...prev, keputusanNaikKelas: nextVal }));
                    if (currentSiswa) {
                      onUpdateRaporSettings?.({ keputusanBySiswa: { [currentSiswa.id]: nextVal } });
                    }
                  }}
                >
                  {getKeputusanOptions(currentSiswa?.kelas || activeClassAndParalel.kelas).map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {isPrintAll && (
                  <p className="text-[10px] text-slate-400 mt-1">Mode Cetak Semua menggunakan keputusan yang tersimpan untuk masing-masing siswa.</p>
                )}
              </div>
            ) : (
              <p className="text-slate-500 text-xs font-semibold py-1">
                Informasi Keputusan Kenaikan/Kelulusan kelas tidak ditampilkan pada Semester 1 (Ganjil).
              </p>
            )}
          </div>
        ))}

        {!isMuridMode && (
          <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                Pengaturan Kertas, Margin, QR Verifikasi & Tanda Tangan
              </div>
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showQrVerification}
                  disabled={isViewingArchive}
                  onChange={e => {
                    if (isViewingArchive) return;
                    onUpdateRaporSettings?.({ showQrVerification: e.target.checked });
                  }}
                  className="w-4 h-4 text-indigo-600 border-slate-300 rounded cursor-pointer"
                />
                <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                <span>Tampilkan QR Verifikasi Data Rapor</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {/* Ukuran Kertas */}
              <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Ukuran Kertas Cetak</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isViewingArchive}
                    onClick={() => onUpdateRaporSettings?.({ paperSize: "a4" })}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                      paperSize === "a4"
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    A4 (210×297)
                  </button>
                  <button
                    type="button"
                    disabled={isViewingArchive}
                    onClick={() => onUpdateRaporSettings?.({ paperSize: "f4" })}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                      paperSize === "f4"
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    F4 (215×330)
                  </button>
                </div>
              </div>

              {/* Margin Cetak (mm) */}
              <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Margin Cetak (mm, 5–40)</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { key: "top", label: "Atas" },
                      { key: "right", label: "Kanan" },
                      { key: "bottom", label: "Bawah" },
                      { key: "left", label: "Kiri" }
                    ] as const
                  ).map(side => (
                    <div key={side.key}>
                      <label className="block text-[9px] font-bold text-slate-400 mb-0.5">{side.label}</label>
                      <input
                        type="number"
                        min={5}
                        max={40}
                        disabled={isViewingArchive}
                        value={marginMm[side.key]}
                        onChange={e => {
                          if (isViewingArchive) return;
                          const nextVal = clampMargin(e.target.value, marginMm[side.key]);
                          onUpdateRaporSettings?.({
                            marginMm: { ...marginMm, [side.key]: nextVal }
                          });
                        }}
                        className="w-full rounded border border-slate-200 px-1.5 py-1 text-xs font-mono font-bold text-slate-800 bg-slate-50 text-center disabled:opacity-60"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Upload TTD Kepala Sekolah */}
              <div className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2.5">
                <div className="space-y-1 min-w-0">
                  <span className="flex items-center gap-1 text-[10px] font-bold text-slate-600 uppercase">
                    <PenTool className="w-3 h-3 text-indigo-600" />
                    TTD Kepala Sekolah
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isAdmin && !isViewingArchive ? (
                      <>
                        <label className="px-2.5 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded font-bold text-[10px] cursor-pointer">
                          Unggah TTD
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={e => handleSignatureUpload("kepsek", e)}
                            className="hidden"
                          />
                        </label>
                        {ttdKepsekUrl && (
                          <button
                            type="button"
                            onClick={() => handleResetSignature("kepsek")}
                            className="p-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded cursor-pointer"
                            title="Hapus TTD Kepala Sekolah"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        {isViewingArchive ? "Mode Arsip" : "Dikelola Admin"}
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-16 h-11 border border-slate-200 rounded bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {ttdKepsekUrl ? (
                    <img src={ttdKepsekUrl} alt="TTD Kepsek" className="max-w-full max-h-full object-contain" />
                  ) : (
                    <span className="text-[8px] font-bold text-slate-400 text-center px-1">Default</span>
                  )}
                </div>
              </div>

              {/* Upload TTD Wali Kelas */}
              <div className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2.5">
                <div className="space-y-1 min-w-0">
                  <span className="flex items-center gap-1 text-[10px] font-bold text-slate-600 uppercase truncate">
                    <PenTool className="w-3 h-3 text-emerald-600 shrink-0" />
                    TTD Wali ({activeWaliSignKey})
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!isViewingArchive ? (
                      <>
                        <label className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded font-bold text-[10px] cursor-pointer">
                          Unggah TTD
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={e => handleSignatureUpload("wali", e, activeWaliSignKey)}
                            className="hidden"
                          />
                        </label>
                        {activeWaliSignUrl && (
                          <button
                            type="button"
                            onClick={() => handleResetSignature("wali", activeWaliSignKey)}
                            className="p-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded cursor-pointer"
                            title="Hapus TTD Wali Kelas"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] text-slate-400">Mode Arsip</span>
                    )}
                  </div>
                </div>
                <div className="w-16 h-11 border border-slate-200 rounded bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {activeWaliSignUrl ? (
                    <img src={activeWaliSignUrl} alt="TTD Wali" className="max-w-full max-h-full object-contain" />
                  ) : (
                    <span className="text-[8px] font-bold text-slate-400 text-center px-1">Default</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {aiFallbackNotice && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{aiFallbackNotice}</span>
          </div>
        )}

        {pdfBatchProgress && (
          <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-900 text-xs font-bold flex items-center justify-between">
            <span>
              Mengemas PDF Per Murid ({pdfBatchProgress.current}/{pdfBatchProgress.total}): {pdfBatchProgress.currentName}
            </span>
            <span className="font-mono text-[10px] text-indigo-700">
              {Math.round((pdfBatchProgress.current / pdfBatchProgress.total) * 100)}%
            </span>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {!isMuridMode && (
            <>
              <button
                onClick={triggerGeminiAiDescription}
                disabled={isAiLoading}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                {isAiLoading && !aiProgress ? "Menganalisis..." : "Saran AI (Siswa Aktif)"}
              </button>

              <button
                onClick={triggerGeminiAiAll}
                disabled={isAiLoading}
                className="px-3 py-2 bg-indigo-900 hover:bg-indigo-800 border border-indigo-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                {aiProgress ? `Memproses AI (${aiProgress.current}/${aiProgress.total})` : "Saran AI (Semua Siswa)"}
              </button>
            </>
          )}
          
          <button
            onClick={handleDownloadPDF}
            disabled={Boolean(pdfBatchProgress)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
            title={isPrintAll && !isMuridMode && pdfBatchMode === "per_student"
              ? "Unduh paket ZIP berisi PDF NAMA_NISN.pdf untuk setiap siswa"
              : "Unduh dokumen PDF langsung menggunakan mesin render jsPDF client-side"}
          >
            <Download className="w-3.5 h-3.5" />
            {pdfBatchProgress
              ? `Mengemas ZIP (${pdfBatchProgress.current}/${pdfBatchProgress.total})...`
              : isPrintAll && !isMuridMode
              ? (pdfBatchMode === "per_student" ? `Unduh ZIP PDF (${filteredStudents.length} Murid)` : "Unduh PDF Gabungan")
              : "Unduh PDF (jsPDF)"}
          </button>

          {!isMuridMode && isPrintAll && (
            <button
              id="download-all-per-student-pdf-btn"
              type="button"
              onClick={() => void handleDownloadPDFPerStudentAll()}
              disabled={Boolean(pdfBatchProgress) || filteredStudents.length === 0}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              title="Unduh arsip ZIP berisi PDF masing-masing murid dengan format NAMA_NISN.pdf"
            >
              <Download className="w-3.5 h-3.5" />
              ZIP PDF Per Siswa (NAMA_NISN.pdf)
            </button>
          )}

          <button
            onClick={handlePrint}
            className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak File PDF / Kertas
          </button>

          {!isMuridMode && (
            <button
              type="button"
              onClick={() => void handleDownloadBundleClassPDF()}
              disabled={Boolean(pdfBatchProgress) || filteredStudents.length === 0}
              className="px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              title="Gabungkan rapor seluruh siswa kelas ini menjadi 1 file PDF siap cetak"
            >
              <Download className="w-3.5 h-3.5" />
              {pdfBatchProgress
                ? `Bundel (${pdfBatchProgress.current}/${pdfBatchProgress.total})...`
                : `Bundel 1 PDF Kelas (${filteredStudents.length})`}
            </button>
          )}

          {!isMuridMode && (
            <button
              id="print-all-btn"
              onClick={handlePrintAll}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              title="Cetak Raport seluruh siswa di rombel ini dengan page break otomatis"
            >
              <Printer className="w-3.5 h-3.5 text-white" />
              Cetak Semua / Print All ({filteredStudents.length} Siswa)
            </button>
          )}

          {!isMuridMode && onTriggerWhatsApp && currentSiswa && (
            <button
              id="send-rapor-wa-btn"
              onClick={() => onTriggerWhatsApp(currentSiswa.id)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              title="Kirim Laporan Nilai / Catatan via WhatsApp Wali Murid"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Kirim Rapor via WA
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        
        {/* On-Screen Preview Canvas imitating selected paper size & margin */}
        <div className="col-span-1 xl:col-span-3 space-y-4">
          {!isMuridMode && !isViewingArchive && activeDoc === "rapor" && currentSiswa && (
            <div className="no-print bg-white border border-emerald-200 rounded-xl shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDeskripsiEditor(prev => !prev)}
                className="w-full px-4 py-3 bg-emerald-50/70 hover:bg-emerald-50 flex items-center justify-between text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-emerald-950">
                      Deskripsi Capaian per Mapel (AI & Edit Manual) — {currentSiswa.nama}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      Susun kalimat positif sesuai PPA 2025 & CP 046/2025 per mata pelajaran, lalu edit manual bila perlu.
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-800 px-2.5 py-1 rounded bg-white border border-emerald-200">
                  {showDeskripsiEditor ? "Tutup" : "Buka Editor"}
                </span>
              </button>

              {showDeskripsiEditor && (() => {
                const evalData = getSiswaMapelEvaluated(currentSiswa);
                const allRows = [...evalData.umum, ...evalData.pilihan, ...evalData.mulok];
                return (
                  <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                    {allRows.map(item => {
                      const dKey = getDeskripsiOverrideKey(currentSiswa.id, item.mapel.id);
                      const fallbackDesc = item.average !== null
                        ? `Mencapai Kompetensi dengan sangat baik dalam hal ${item.highest ? item.highest.tp.deskripsi : "Materi utama"}${item.lowest ? `\nPerlu peningkatan dalam hal ${item.lowest.tp.deskripsi}` : ""}`
                        : "";
                      const savedVal = deskripsiOverrides[dKey];
                      const displayVal = savedVal !== undefined && savedVal.trim().length > 0 ? savedVal : fallbackDesc;
                      const isBusy = aiDeskLoadingKey === dKey;
                      const hasCustom = savedVal !== undefined && savedVal.trim().length > 0;
                      return (
                        <div key={dKey} className="pt-3 first:pt-0 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800">
                                {item.mapel.tipe === "Agama" ? `Pendidikan Agama ${currentSiswa.agama} dan Budi Pekerti` : item.mapel.nama}
                              </span>
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                Nilai: {item.average !== null ? Math.round(item.average) : "-"}
                              </span>
                              {hasCustom && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                  Diedit / AI
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {hasCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleSaveDeskripsiOverride(currentSiswa.id, item.mapel.id, "")}
                                  className="text-[10px] font-bold text-slate-500 hover:text-rose-600 px-2 py-1 rounded border border-slate-200 bg-white cursor-pointer"
                                >
                                  Reset Otomatis
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleGenerateMapelDeskripsi(currentSiswa, item.mapel, item.average)}
                                className="text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                {isBusy ? "Menyusun..." : "Buat dgn AI"}
                              </button>
                            </div>
                          </div>
                          <textarea
                            rows={2}
                            value={displayVal}
                            onChange={e => handleSaveDeskripsiOverride(currentSiswa.id, item.mapel.id, e.target.value)}
                            placeholder="Belum ada nilai TP. Klik Buat dgn AI atau tulis deskripsi manual..."
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-800 leading-snug focus:ring-2 focus:ring-emerald-500/30 outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          <div
            className="print-area font-sans bg-white border border-slate-300 shadow-md mx-auto text-slate-900 rounded-lg overflow-x-auto"
            style={{
              maxWidth: `${pageW}mm`,
              minHeight: `${pageH}mm`,
              padding: `${marginMm.top}mm ${marginMm.right}mm ${marginMm.bottom}mm ${marginMm.left}mm`
            }}
          >
            
            {activeDoc === "rapor" ? (
              <div className="space-y-6">
                {(isPrintAll ? filteredStudents : [currentSiswa]).map((siswaItem, sIdx) => {
                  const currentSiswa = siswaItem;
                  const subData = getSiswaMapelEvaluated(siswaItem);
                  const currentAbsen = absen[siswaItem.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
                  const activeWaliKelas = guruList.find(g => {
                    const gKls = normalizeStr(g.kelas);
                    const sKls = normalizeStr(siswaItem.kelas);
                    const gPar = normalizeStr(g.paralel);
                    const sPar = normalizeStr(siswaItem.paralel);
                    const classMatches = gKls === sKls;
                    const paralelMatches = gPar === sPar || gPar === "SEMUA" || gPar === "-" || gPar === "" || sPar === "-" || sPar === "";
                    return classMatches && paralelMatches;
                  }) || { nama: "-", nip: "-" };

                  const defaultSiswaDecision = getDefaultDecision(siswaItem.kelas);
                  const siswaDecision = raporSettings?.keputusanBySiswa?.[siswaItem.id] || defaultSiswaDecision;

                  return (
                    <div key={siswaItem.id} className={sIdx > 0 ? "page-break pt-8" : ""}>
                      
                      {/* ----------------- Rapor Page 1 (Hasil Belajar) ----------------- */}
                <div className="space-y-4 min-h-[26cm] flex flex-col justify-between">
                  <div>
                    {/* Header alignment based exactly on the PDF with strict aligned colons */}
                    <table className="w-full border-collapse text-[11px] leading-tight font-medium table-fixed">
                      <colgroup>
                        <col className="w-[14%]" />
                        <col className="w-[2%]" />
                        <col className="w-[44%]" />
                        <col className="w-[14%]" />
                        <col className="w-[2%]" />
                        <col className="w-[24%]" />
                      </colgroup>
                      <tbody>
                        <tr>
                          <td className="py-0.5">Nama</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-extrabold text-[12px] uppercase py-0.5 truncate">{currentSiswa.nama}</td>
                          <td className="py-0.5">Kelas</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-bold py-0.5">{currentSiswa.kelas} {currentSiswa.paralel}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">NISN / NIS</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-mono py-0.5">{currentSiswa.nisn} / {currentSiswa.nis}</td>
                          <td className="py-0.5">Fase</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{getFaseSiswa(currentSiswa.kelas)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Nama Sekolah</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-bold py-0.5 uppercase truncate">{sekolah.namaSekolah || "-"}</td>
                          <td className="py-0.5">Semester</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{formatSemester(selectedSemester)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Alamat</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="text-slate-700 py-0.5 truncate">{sekolah.alamatSekolah || "-"}</td>
                          <td className="py-0.5">Tahun Pelajaran</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{sekolah.tahunPelajaran || "-"}</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="border-b border-black mt-2 mb-4" />

                    <h3 className="text-center font-black text-sm uppercase tracking-wide mb-6">LAPORAN HASIL BELAJAR</h3>

                    {/* Report Table */}
                    <table className="w-full border border-black text-left border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-black text-center font-bold">
                          <th className="border border-black px-2 py-1.5 w-[5%]">No</th>
                          <th className="border border-black px-2 py-1.5 w-[35%]">Mata Pelajaran</th>
                          <th className="border border-black px-2 py-1.5 w-[10%]">Nilai Akhir</th>
                          <th className="border border-black px-2 py-1.5 w-[50%]">Capaian Kompetensi</th>
                        </tr>
                      </thead>
                      <tbody>
                        
                        {/* 1. Mata Pelajaran Umum */}
                        <tr className="bg-slate-100/70 font-bold border-b border-black">
                          <td colSpan={4} className="border border-black px-2.5 py-1 text-slate-800">Mata Pelajaran Umum</td>
                        </tr>
                        {subData.umum.map((item, idx) => {
                          const val = item.average;
                          let desc = "-";
                          if (val !== null) {
                            const highText = item.highest ? item.highest.tp.deskripsi : "Materi inti pelajaran";
                            const lowText = item.lowest ? item.lowest.tp.deskripsi : null;
                            desc = `Mencapai Kompetensi dengan sangat baik dalam hal ${highText}`;
                            if (lowText) {
                              desc += ` \nPerlu peningkatan dalam hal ${lowText}`;
                            }
                          }
                          desc = resolveMapelDeskripsi(currentSiswa.id, item.mapel.id, desc);
                          return (
                            <tr key={item.mapel.id} className="border-b border-black">
                              <td className="border border-black px-2 py-1.5 text-center">{idx + 1}</td>
                              <td className="border border-black px-2 py-1.5 font-semibold text-slate-800">
                                {item.mapel.tipe === "Agama" ? `Pendidikan Agama ${currentSiswa.agama} dan Budi Pekerti` : item.mapel.nama}
                              </td>
                              <td className="border border-black px-2 py-1.5 text-center font-bold text-[12px]">
                                {val !== null ? Math.round(val) : "-"}
                              </td>
                              <td className="border border-black px-2.5 py-1.5 text-slate-800 leading-normal text-[9.5px] whitespace-pre-wrap">
                                {desc}
                              </td>
                            </tr>
                          );
                        })}

                        {/* 2. Mata Pelajaran Pilihan */}
                        <tr className="bg-slate-100/70 font-bold border-b border-black">
                          <td colSpan={4} className="border border-black px-2.5 py-1 text-slate-800">Mata Pelajaran Pilihan</td>
                        </tr>
                        {subData.pilihan.length === 0 ? (
                          <tr className="border-b border-black">
                            <td className="border border-black px-2 py-1.5 text-center">1</td>
                            <td className="border border-black px-2 py-1.5 font-semibold">{sekolah.selectedSeniBudaya || "Seni Budaya"}</td>
                            <td className="border border-black px-2 py-1.5 text-center">-</td>
                            <td className="border border-black px-2 py-1.5 text-slate-400">-</td>
                          </tr>
                        ) : (
                          subData.pilihan.map((item, idx) => {
                            const val = item.average;
                            let desc = "-";
                            if (val !== null) {
                              const highText = item.highest ? item.highest.tp.deskripsi : "Materi pilihan";
                              const lowText = item.lowest ? item.lowest.tp.deskripsi : null;
                              desc = `Mencapai Kompetensi dengan sangat baik dalam hal ${highText}`;
                              if (lowText) {
                                desc += ` \nPerlu peningkatan dalam hal ${lowText}`;
                              }
                            }
                            desc = resolveMapelDeskripsi(currentSiswa.id, item.mapel.id, desc);
                            return (
                              <tr key={item.mapel.id} className="border-b border-black">
                                <td className="border border-black px-2 py-1.5 text-center">{idx + 1}</td>
                                <td className="border border-black px-2 py-1.5 font-semibold text-slate-800">
                                  {item.mapel.nama}
                                </td>
                                <td className="border border-black px-2 py-1.5 text-center font-bold text-[12px]">
                                  {val !== null ? Math.round(val) : "-"}
                                </td>
                                <td className="border border-black px-2.5 py-1.5 text-slate-800 leading-normal text-[9.5px] whitespace-pre-wrap">
                                  {desc}
                                </td>
                              </tr>
                            );
                          })
                        )}

                        {/* 3. Muatan Lokal */}
                        <tr className="bg-slate-100/70 font-bold border-b border-black">
                          <td colSpan={4} className="border border-black px-2.5 py-1 text-slate-800">Muatan Lokal</td>
                        </tr>
                        {subData.mulok.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="border border-black px-3 py-4 text-center text-slate-400">Tidak ada muatan lokal terdaftar.</td>
                          </tr>
                        ) : (
                          subData.mulok.map((item, idx) => {
                            const val = item.average;
                            let desc = "-";
                            if (val !== null) {
                              const highText = item.highest ? item.highest.tp.deskripsi : "Bahasa dan budaya lokal";
                              const lowText = item.lowest ? item.lowest.tp.deskripsi : null;
                              desc = `Mencapai Kompetensi dengan sangat baik dalam hal ${highText}`;
                              if (lowText) {
                                desc += ` \nPerlu peningkatan dalam hal ${lowText}`;
                              }
                            }
                            desc = resolveMapelDeskripsi(currentSiswa.id, item.mapel.id, desc);
                            return (
                              <tr key={item.mapel.id} className="border-b border-black">
                                <td className="border border-black px-2 py-1.5 text-center">{idx + 1}</td>
                                <td className="border border-black px-2 py-1.5 font-semibold text-slate-800">{item.mapel.nama}</td>
                                <td className="border border-black px-2 py-1.5 text-center font-bold text-[12px]">
                                  {val !== null ? Math.round(val) : "-"}
                                </td>
                                <td className="border border-black px-2.5 py-1.5 text-slate-800 leading-normal text-[9.5px] whitespace-pre-wrap">
                                  {desc}
                                </td>
                              </tr>
                            );
                          })
                        )}

                      </tbody>
                    </table>
                  </div>

                  {/* page-break footer */}
                  <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide">
                    <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                    <span>Halaman 1</span>
                  </div>
                </div>

                {/* FORCE EXPLICIT PRINT PAGE BREAK */}
                <div className="page-break" />

                {/* ----------------- Rapor Page 2 (Extra & Remarks) ----------------- */}
                <div className="space-y-4 pt-10 min-h-[26cm] flex flex-col justify-between">
                  <div className="space-y-5">
                    
                    {/* Re-print Header for Page 2 */}
                    <table className="w-full border-collapse text-[11px] leading-tight font-medium table-fixed">
                      <colgroup>
                        <col className="w-[14%]" />
                        <col className="w-[2%]" />
                        <col className="w-[44%]" />
                        <col className="w-[14%]" />
                        <col className="w-[2%]" />
                        <col className="w-[24%]" />
                      </colgroup>
                      <tbody>
                        <tr>
                          <td className="py-0.5">Nama</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-extrabold text-[12px] uppercase py-0.5 truncate">{currentSiswa.nama}</td>
                          <td className="py-0.5">Kelas</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-bold py-0.5">{currentSiswa.kelas} {currentSiswa.paralel}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">NISN / NIS</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-mono py-0.5">{currentSiswa.nisn} / {currentSiswa.nis}</td>
                          <td className="py-0.5">Fase</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{getFaseSiswa(currentSiswa.kelas)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Nama Sekolah</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="font-bold py-0.5 uppercase truncate">{sekolah.namaSekolah || "-"}</td>
                          <td className="py-0.5">Semester</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{formatSemester(selectedSemester)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Alamat</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="text-slate-700 py-0.5 truncate">{sekolah.alamatSekolah || "-"}</td>
                          <td className="py-0.5">Tahun Pelajaran</td>
                          <td className="py-0.5 text-center">:</td>
                          <td className="py-0.5 font-bold">{sekolah.tahunPelajaran || "-"}</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="border-b border-black mt-2 mb-4" />

                    {/* Kokurikuler Section (Harus tetap ada di atas Ekstrakurikuler) */}
                    {(() => {
                      const actP5Desc = siswaEkstra[`${currentSiswa.id}_P5_DESC`] || "";
                      const overrideP5Desc = kokurikulerOverrides[currentSiswa.id];
                      const activeKokurikulerVal = overrideP5Desc !== undefined ? overrideP5Desc : actP5Desc;

                      if (!activeKokurikulerVal || activeKokurikulerVal.trim() === "") {
                        return null; // Don't show the block if empty
                      }

                      return (
                        <div className="border border-black rounded-xs overflow-hidden mb-4 text-left">
                          <div className="bg-slate-50 border-b border-black px-3 py-1.5 font-bold uppercase text-[9.5px]">
                            Kokurikuler
                          </div>
                          <div className="p-3 text-[10.5px] text-slate-900 leading-relaxed font-sans whitespace-pre-wrap font-medium">
                            {activeKokurikulerVal}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Ekstrakurikuler Table */}
                    <div className="border border-black rounded-xs overflow-hidden mb-4">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-black font-bold text-center">
                            <th className="border-r border-black px-2 py-1 w-[6%]">NO</th>
                            <th className="border-r border-black px-2 py-1 w-[26%]">Ekstrakurikuler</th>
                            <th className="border-r border-black px-2 py-1 w-[13%]">Predikat</th>
                            <th className="px-2 py-1 w-[55%]">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const studentActiveEkstras = ekstra.filter(ek => {
                              const val = siswaEkstra[`${currentSiswa.id}_${ek.id}`];
                              return val !== undefined && val !== "" && val !== "- Tidak Ikut -";
                            });

                            if (studentActiveEkstras.length === 0) {
                              return (
                                <tr>
                                  <td className="border-r border-black px-2 py-3 text-center font-mono text-slate-400 font-bold" colSpan={4}>
                                    - Tidak Mengikuti Kegiatan Ekstrakurikuler -
                                  </td>
                                </tr>
                              );
                            }

                            return studentActiveEkstras.map((ek, idx) => {
                              const val = siswaEkstra[`${currentSiswa.id}_${ek.id}`] || "Baik";
                              
                              let displayPredikat = val;
                              let extraKeterangan = "";
                              const match = val.match(/(.*?)\s*\((.*?)\)/);
                              if (match) {
                                displayPredikat = match[1].trim();
                                extraKeterangan = match[2].trim();
                              }

                              let customKet = "Mengikuti pembimbingan ekskul secara disiplin, mampu mengemban tugas kelompok dengan baik.";
                              const normalizedPred = displayPredikat.toLowerCase();
                              if (normalizedPred.includes("sangat baik") || displayPredikat === "A" || displayPredikat === "Sangat Baik") {
                                customKet = "Berperan sangat aktif, giat berdiskusi kelompok, menunjukkan kedisiplinan dan tanggung jawab tinggi.";
                              } else if (normalizedPred.includes("baik") || displayPredikat === "B" || displayPredikat === "Baik") {
                                customKet = "Mengikuti pembimbingan ekskul secara disiplin, mampu mengemban tugas kelompok dengan baik.";
                              } else if (normalizedPred.includes("cukup") || displayPredikat === "C" || displayPredikat === "Cukup") {
                                customKet = "Mengikuti kegiatan ekstra kurikuler secara cukup aktif, perlu peningkatan fokus.";
                              } else if (normalizedPred.includes("kurang") || displayPredikat === "D" || displayPredikat === "Kurang") {
                                customKet = "Kehadiran dan partisipasi dalam kegiatan ekskul masih kurang, perlu motivasi tambahan.";
                              }

                              const finalKeterangan = extraKeterangan || customKet;
                              return (
                                <tr key={ek.id} className="border-b border-black last:border-0 text-left">
                                  <td className="border-r border-black px-2 py-1 text-center font-mono">{idx + 1}</td>
                                  <td className="border-r border-black px-2 py-1 font-semibold">{ek.nama}</td>
                                  <td className="border-r border-black px-2 py-1 text-center font-bold">{displayPredikat}</td>
                                  <td className="px-2 py-1 text-[10px] text-slate-800 leading-tight">{finalKeterangan}</td>
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>

                    {/* Ketidakhadiran/Absensi Box + Catatan Wali Kelas (Side-by-Side) */}
                    <div className="grid grid-cols-12 gap-4 items-stretch mb-4">
                      
                      {/* Left: Ketidakhadiran */}
                      <div className="col-span-4 border border-black rounded-xs overflow-hidden flex flex-col">
                        <div className="bg-slate-50 border-b border-black px-3 py-1.5 text-left font-bold uppercase text-[9.5px]">
                          Ketidakhadiran
                        </div>
                        <div className="text-[10.5px] flex-1 flex flex-col justify-around py-1 text-left">
                          <div className="flex justify-between px-3 py-1 border-b border-slate-100 last:border-none">
                            <span className="text-slate-700">Sakit</span>
                            <span className="font-bold font-mono text-slate-900">: {currentAbsen.sakit} hari</span>
                          </div>
                          <div className="flex justify-between px-3 py-1 border-b border-slate-100 last:border-none">
                            <span className="text-slate-700">Izin</span>
                            <span className="font-bold font-mono text-slate-900">: {currentAbsen.izin} hari</span>
                          </div>
                          <div className="flex justify-between px-3 py-1">
                            <span className="text-slate-700">Tanpa Keterangan</span>
                            <span className="font-bold text-red-700 font-mono">: {currentAbsen.alfa} hari</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Catatan Wali Kelas */}
                      <div className="col-span-8 border border-black rounded-xs overflow-hidden flex flex-col text-left">
                        <div className="bg-slate-50 border-b border-black px-3 py-1.5 font-bold uppercase text-[9.5px]">
                          Catatan Wali Kelas
                        </div>
                        <div className="p-3 text-[10.5px] text-slate-900 font-sans leading-relaxed whitespace-pre-wrap flex-1 flex items-center">
                          {catatanOverrides[currentSiswa.id] !== undefined
                            ? catatanOverrides[currentSiswa.id]
                            : currentAbsen.catatan || (aiSuggestions[currentSiswa.id]?.saranWaliKelas) || "Tingkatkan motivasi belajar dan raih cita-citamu."}
                        </div>
                      </div>

                    </div>

                    {/* Tanggapan Orang Tua & Keputusan (Conditional Grid based on Semester) */}
                    {(() => {
                      const showKeputusan = selectedSemester.includes("2") || selectedSemester.toLowerCase().includes("genap") || selectedSemester.toUpperCase().includes("II");
                      
                      if (showKeputusan) {
                        return (
                          <div className="grid grid-cols-2 gap-4 items-stretch mb-4">
                            {/* Left side: Tanggapan Orang Tua/Wali Murid */}
                            <div className="border border-black rounded-xs overflow-hidden flex flex-col text-left">
                              <div className="bg-slate-50 border-b border-black px-3 py-1 text-[11px] font-bold">Tanggapan Orang Tua/Wali Murid</div>
                              <div className="p-3 flex-1 flex items-center justify-center">
                                <div className="border border-dashed border-slate-300 w-full h-12 rounded-sm" />
                              </div>
                            </div>

                            {/* Right side: Keputusan Box */}
                            <div className="border border-black rounded-xs overflow-hidden flex flex-col text-left bg-slate-50/30">
                              <div className="bg-slate-50 border-b border-black px-3 py-1.5 font-bold uppercase text-[9.5px]">
                                Keputusan :
                              </div>
                              <div className="p-3 text-[10.5px] text-slate-900 font-sans flex-1 flex flex-col justify-center leading-normal">
                                <p className="font-medium text-[10px]">
                                  Berdasarkan hasil pembelajaran yang dicapai, Peserta Didik ditetapkan:
                                  <span className="block mt-1 font-extrabold text-indigo-950 underline underline-offset-2 uppercase tracking-wide text-[10.5px]">
                                    {siswaDecision || "Naik Kelas"}
                                  </span>
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      } else {
                        // Semester 1: No Keputusan Box, Tanggapan Orang Tua is full width
                        return (
                          <div className="border border-black rounded-xs overflow-hidden flex flex-col text-left mb-4">
                            <div className="bg-slate-50 border-b border-black px-3 py-1 text-[11px] font-bold">Tanggapan Orang Tua/Wali Murid</div>
                            <div className="p-3 flex-1 flex items-center justify-center">
                              <div className="border border-dashed border-slate-300 w-full h-12 rounded-sm" />
                            </div>
                          </div>
                        );
                      }
                    })()}

                    {/* AI Advisor Panel (rendered inline too) */}
                    {aiSuggestions[currentSiswa.id] && (
                      <div className="border border-indigo-200 bg-indigo-50/30 rounded p-3 text-[10px] space-y-1.5 leading-snug no-print shadow-xs text-left mb-4">
                        <div className="font-extrabold text-indigo-900 flex items-center gap-1 uppercase text-[8.5px]">
                          <Sparkles className="w-3 h-3 text-indigo-600" /> Advokasi Bimbingan Guru (Gemini AI Support):
                        </div>
                        <div><strong className="text-indigo-800">Analisis Kekuatan: </strong>{aiSuggestions[currentSiswa.id].analisisKekuatan}</div>
                        <div><strong className="text-indigo-800">Rekomendasi Bimbingan Ortu: </strong>{aiSuggestions[currentSiswa.id].rekomendasiOrangTua}</div>
                      </div>
                    )}

                  </div>

                  {/* Signatures block and Footer */}
                  <div className="space-y-6 pt-4">
                    <div className="grid grid-cols-3 text-center text-[10.5px] leading-normal max-w-2xl mx-auto font-sans text-slate-900 font-normal">
                      
                      {/* Column 1: Orang Tua */}
                      <div className="flex flex-col min-h-[145px]">
                        <div>
                          <span className="block h-4"></span> {/* Spacer to align with Date in Col 3 */}
                          <span className="block font-semibold">Orang Tua/Wali Murid</span>
                        </div>
                        <div className="mt-auto">
                          <span className="block h-5"></span> {/* Spacer to match name baseline */}
                          <span className="block tracking-tighter text-slate-900 font-semibold font-mono">......................</span>
                          <span className="block h-4"></span> {/* Spacer to align with NIP in Col 2 & 3 */}
                        </div>
                      </div>

                      {/* Column 2: Kepala Sekolah */}
                      <div className="flex flex-col min-h-[145px]">
                        <div>
                          <span className="block h-4"></span> {/* Spacer to align with Date in Col 3 */}
                          <span className="block font-semibold">Kepala Sekolah</span>
                        </div>
                        <div className="my-auto flex items-center justify-center py-1">
                          {ttdKepsekUrl ? (
                            <img src={ttdKepsekUrl} alt="TTD Kepala Sekolah" className="h-14 max-w-[140px] object-contain mx-auto" />
                          ) : (
                            <span className="block h-14"></span>
                          )}
                        </div>
                        <div>
                          <span className="block font-bold underline decoration-1 text-slate-950 text-[11.5px]">{sekolah.namaKepalaSekolah || "-"}</span>
                          <span className="block text-slate-950 text-[10px]">NIP. {sekolah.nipKepalaSekolah || "-"}</span>
                        </div>
                      </div>

                      {/* Column 3: Wali Kelas and Date */}
                      <div className="flex flex-col min-h-[145px]">
                        <div>
                          <span className="block font-semibold text-slate-900">{tempatCetak}, {formatTanggalIndo(tanggalCetak)}</span>
                          <span className="block font-semibold">Wali Kelas</span>
                        </div>
                        <div className="my-auto flex items-center justify-center py-1">
                          {getWaliSignatureUrl(currentSiswa.kelas, currentSiswa.paralel) ? (
                            <img
                              src={getWaliSignatureUrl(currentSiswa.kelas, currentSiswa.paralel)}
                              alt="TTD Wali Kelas"
                              className="h-14 max-w-[140px] object-contain mx-auto"
                            />
                          ) : (
                            <span className="block h-14"></span>
                          )}
                        </div>
                        <div>
                          <span className="block font-bold underline decoration-1 text-slate-950 text-[11.5px]">{activeWaliKelas.nama}</span>
                          <span className="block text-slate-950 text-[10px]">NIP. {formatWaliNip(activeWaliKelas.nip)}</span>
                        </div>
                      </div>

                    </div>

                    {showQrVerification && qrCodeBySiswaId[currentSiswa.id] && (
                      <div className="flex items-center gap-3 pt-2 text-left">
                        <img
                          src={qrCodeBySiswaId[currentSiswa.id]}
                          alt="QR Verifikasi Rapor"
                          className="w-14 h-14 border border-slate-300 p-0.5 bg-white shrink-0"
                        />
                        <div className="text-[9px] leading-snug text-slate-700 font-sans">
                          <div className="font-extrabold uppercase tracking-wide text-slate-900">QR Verifikasi Data Rapor Digital</div>
                          <div>{sekolah.namaSekolah || "Sekolah"} (NPSN: {sekolah.npsn || "-"})</div>
                          <div className="font-mono">{currentSiswa.nama} • NISN {currentSiswa.nisn || "-"} • {formatSemester(selectedSemester)}</div>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide">
                      <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                      <span>Halaman 2</span>
                    </div>
                  </div>
                </div>

                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-6">
                {(isPrintAll ? filteredStudents : [currentSiswa]).map((siswaItem, sIdx) => {
                  const currentSiswa = siswaItem;
                  const subData = getSiswaMapelEvaluated(siswaItem);
                  const currentAbsen = absen[siswaItem.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
                  const activeWaliKelas = guruList.find(g => {
                    const gKls = normalizeStr(g.kelas);
                    const sKls = normalizeStr(siswaItem.kelas);
                    const gPar = normalizeStr(g.paralel);
                    const sPar = normalizeStr(siswaItem.paralel);
                    const classMatches = gKls === sKls;
                    const paralelMatches = gPar === sPar || gPar === "SEMUA" || gPar === "-" || gPar === "" || sPar === "-" || sPar === "";
                    return classMatches && paralelMatches;
                  }) || { nama: "-", nip: "-" };

                  return (
                    <div key={siswaItem.id} className={sIdx > 0 ? "page-break pt-8 space-y-6" : "space-y-6"}>
                      
                      {/* ----------------- SAMPUL RAPOR (HLMN 1 - 5 TERPADU) ----------------- */}
                      {/* Halaman 1: Cover Depan */}
                      <div className="min-h-[26cm] flex flex-col justify-between pt-12 pb-6 text-center text-slate-950 px-8 max-w-2xl mx-auto font-sans leading-relaxed">
                        
                        {/* Official Tut Wuri Handayani logo representing the school (supports custom uploaded logo too) */}
                        <div className="space-y-6">
                          <div className="w-36 h-36 mx-auto flex items-center justify-center bg-white p-2 border border-slate-100 rounded-lg shadow-xs overflow-hidden">
                            <img 
                              src={customLogoUrl || "/tutwuri.png"} 
                              alt="Logo Sekolah" 
                              className="max-w-full max-h-full object-contain filter drop-shadow-sm" 
                              referrerPolicy="no-referrer" 
                            />
                          </div>

                          <div className="space-y-1.5 mt-8">
                            <h1 className="text-xl font-extrabold tracking-wider uppercase">SEKOLAH DASAR</h1>
                            <h1 className="text-xl font-extrabold tracking-wider uppercase">( SD )</h1>
                          </div>
                        </div>

                        <div className="space-y-10 my-10">
                          <div className="space-y-2.5">
                            <span className="block text-xs uppercase font-semibold text-slate-600 tracking-wider">Nama Peserta Didik</span>
                            <div className="border border-black py-3 px-8 inline-block font-extrabold text-slate-950 tracking-wide uppercase bg-white min-w-[360px] max-w-[480px] text-[15px] shadow-sm text-center">
                              {currentSiswa.nama}
                            </div>
                          </div>

                          <div className="space-y-2.5">
                            <span className="block text-xs uppercase font-semibold text-slate-600 tracking-wider">NISN / NIS</span>
                            <div className="border border-black py-2.5 px-8 inline-block font-mono font-bold text-slate-900 bg-white min-w-[360px] max-w-[480px] text-sm shadow-sm text-center">
                              {currentSiswa.nisn} / {currentSiswa.nis}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-6 mt-auto">
                          <div className="space-y-1 text-xs font-bold text-slate-900 uppercase tracking-widest leading-relaxed">
                            <p>KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH</p>
                            <p>REPUBLIK INDONESIA</p>
                          </div>

                          <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide text-left">
                            <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                          </div>
                        </div>
                      </div>

                      <div className="page-break" />

                      {/* Halaman 2: Profil Sekolah */}
                      <div className="min-h-[26cm] flex flex-col justify-between pt-12 pb-6 px-8 max-w-2xl mx-auto font-sans text-slate-950 leading-relaxed">
                        <div>
                          <div className="text-center font-bold space-y-1.5 pb-12">
                            <h2 className="text-lg font-extrabold uppercase tracking-wider">SEKOLAH DASAR</h2>
                            <h3 className="text-lg font-extrabold uppercase tracking-wider">( SD )</h3>
                          </div>

                          <div className="text-[12px] font-medium leading-relaxed max-w-xl mx-auto">
                            <table className="w-full border-collapse table-fixed">
                              <colgroup>
                                <col className="w-[30%]" />
                                <col className="w-[4%]" />
                                <col className="w-[66%]" />
                              </colgroup>
                              <tbody>
                                <tr>
                                  <td className="py-2.5">Nama Sekolah</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-extrabold uppercase">{sekolah.namaSekolah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">NPSN</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-mono font-bold">{sekolah.npsn || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">NIS/NSS/NDS</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-mono font-bold">{sekolah.nss || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Alamat Sekolah</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-bold uppercase">{sekolah.alamatSekolah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Kode Pos</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-mono">{sekolah.kodePos || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Desa/Kelurahan</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 uppercase font-medium">{sekolah.desaKelurahan || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Kecamatan</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 uppercase font-medium">{sekolah.kecamatan || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Kota/Kabupaten</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 uppercase font-medium">{sekolah.kabupatenKota || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Provinsi</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 uppercase font-medium">{sekolah.provinsi || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Website</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-mono text-slate-700">{sekolah.website || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-2.5">Email</td>
                                  <td className="py-2.5 text-center">:</td>
                                  <td className="py-2.5 font-mono text-slate-700">{sekolah.email || "-"}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide mt-6">
                          <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                        </div>
                      </div>

                      <div className="page-break" />

                      {/* Halaman 3: Identitas Peserta Didik */}
                      <div className="min-h-[26cm] flex flex-col justify-between pt-8 pb-6 px-8 max-w-2xl mx-auto font-sans text-slate-950 leading-relaxed">
                        <div>
                          <h3 className="text-center font-bold text-base uppercase mb-8 tracking-wider text-slate-950">IDENTITAS PESERTA DIDIK</h3>
                          
                          <div className="text-[11.5px] font-normal leading-relaxed max-w-xl mx-auto">
                            <table className="w-full border-collapse table-fixed">
                              <colgroup>
                                <col className="w-[42%]" />
                                <col className="w-[4%]" />
                                <col className="w-[54%]" />
                              </colgroup>
                              <tbody>
                                <tr>
                                  <td className="py-1">1. Nama Lengkap Peserta Didik</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 font-bold uppercase text-[12.5px] text-slate-950">{currentSiswa.nama}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">2. Nomor Induk/NISN</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 font-mono text-slate-950">{currentSiswa.nis || "-"} / {currentSiswa.nisn || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">3. Tempat, Tanggal Lahir</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.tempatLahir || "-"}, {formatTanggalIndo(currentSiswa.tanggalLahir || "").toUpperCase()}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">4. Jenis Kelamin</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.jenisKelamin || "Laki-laki"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">5. Agama</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{currentSiswa.agama || "Islam"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">6. Status Dalam Keluarga</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{currentSiswa.statusKeluarga || "Anak Kandung"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">7. Anak Ke</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{currentSiswa.anakKe || "1"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">8. Alamat Peserta Didik</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950 uppercase">{currentSiswa.alamatRumah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">9. Nomor Telepon Rumah</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 font-mono text-slate-950">{currentSiswa.noHp || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">10. Sekolah Asal</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.sekolahAsal || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pt-2.5 text-slate-950 font-normal" colSpan={3}>11. Diterima di sekolah ini</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">a. Di Kelas</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950 font-normal">{currentSiswa.kelas}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">b. Pada Tanggal</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950 font-normal">{formatTanggalIndo(biodataForm.tanggalDiterima)}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pt-2.5 text-slate-950 font-normal" colSpan={3}>12. Nama Orang Tua</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">a. Ayah</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.namaAyah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">b. Ibu</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.namaIbu || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">13. Alamat Orang Tua</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950 uppercase">{currentSiswa.alamatRumah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">Nomor Telepon Rumah</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 font-mono text-slate-950">{biodataForm.noTelpRumahOrtu}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pt-2.5 text-slate-950 font-normal" colSpan={3}>14. Pekerjaan Orang Tua</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">a. Ayah</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.pekerjaanAyah || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">b. Ibu</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 uppercase text-slate-950">{currentSiswa.pekerjaanIbu || "-"}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">15. Nama Wali Siswa</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{biodataForm.namaWali}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">16. Alamat Wali Peserta Didik</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{biodataForm.alamatWali}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 pl-6">Nomor Telepon Rumah</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 font-mono text-slate-950">{biodataForm.noHpWali}</td>
                                </tr>
                                <tr>
                                  <td className="py-1">17. Pekerjaan Wali Peserta Didik</td>
                                  <td className="py-1 text-center">:</td>
                                  <td className="py-1 text-slate-950">{biodataForm.pekerjaanWali}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="space-y-6 pt-6">
                          <div className="grid grid-cols-2 text-xs items-center">
                            <div>
                              <div className="border border-black w-24 h-32 mx-auto flex items-center justify-center font-bold text-slate-400 bg-white">
                                Foto Murid<br/>3x4
                              </div>
                            </div>
                            <div className="flex justify-end pr-4">
                              <div className="w-[240px] text-left text-slate-950 leading-normal">
                                <div className="font-normal">{tempatCetak}, {formatTanggalIndo(tanggalCetak)}</div>
                                <div className="font-normal">Kepala Sekolah,</div>
                                <div className="h-20 flex items-center">
                                  {ttdKepsekUrl && (
                                    <img src={ttdKepsekUrl} alt="TTD Kepala Sekolah" className="max-h-16 max-w-[160px] object-contain" />
                                  )}
                                </div>
                                <div className="space-y-0.5">
                                  <span className="block font-bold uppercase underline decoration-1 text-slate-950">{sekolah.namaKepalaSekolah || "-"}</span>
                                  <span className="block font-normal text-slate-950">NIP. {sekolah.nipKepalaSekolah || "-"}</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide">
                            <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                          </div>
                        </div>
                      </div>

                      <div className="page-break" />

                      {/* Halaman 4: Keterangan Pindah Sekolah (Masuk) */}
                      <div className="min-h-[26cm] flex flex-col justify-between pt-8 pb-6 px-8 max-w-2xl mx-auto font-sans text-slate-900 leading-relaxed">
                        <div>
                          <h3 className="text-center font-extrabold text-[13px] uppercase tracking-wider mb-6">KETERANGAN PINDAH SEKOLAH</h3>
                          <div className="text-left text-xs mb-4">
                            Nama Murid : <span className="font-bold underline uppercase tracking-wide px-2">{currentSiswa.nama}</span>
                          </div>

                          <div className="border border-black overflow-hidden text-xs">
                            <table className="w-full border-collapse table-fixed">
                              <colgroup>
                                <col className="w-[6%]" />
                                <col className="w-[28%]" />
                                <col className="w-[26%]" />
                                <col className="w-[40%]" />
                              </colgroup>
                              <thead>
                                <tr className="bg-slate-50 border-b border-black font-bold text-center text-[10.5px]">
                                  <td className="border-r border-black p-3">NO</td>
                                  <td colSpan={3} className="p-3 uppercase">MASUK</td>
                                </tr>
                              </thead>
                              <tbody>
                                {[1, 2, 3].map(rowIdx => (
                                  <React.Fragment key={rowIdx}>
                                    {/* Sub-row 1: Nama Siswa */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5">1.</td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">Nama Siswa</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                      <td rowSpan={7} className="p-3 text-slate-900 align-top text-[10.5px] leading-relaxed pl-4 border-b border-black">
                                        <div className="space-y-0.5">
                                          <div className="text-left font-normal">..........................., ...........................</div>
                                          <div className="text-left font-normal">Kepala Sekolah,</div>
                                        </div>
                                        
                                        <div className="h-[75px]"></div>
                                        
                                        <div className="space-y-1">
                                          <div className="border-b border-black w-10/12"></div>
                                          <div className="text-left font-normal">NIP.</div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Sub-row 2: Nomor Induk */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5">2.</td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">Nomor Induk</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                    </tr>

                                    {/* Sub-row 3: Nama Sekolah */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5">3.</td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">Nama Sekolah</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                    </tr>

                                    {/* Sub-row 4: Masuk di Sekolah ini */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5">4.</td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">Masuk di Sekolah ini:</td>
                                      <td className="border-r border-black px-4 py-2.5"></td>
                                    </tr>

                                    {/* Sub-row 5: Tanggal */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5"></td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">a. Tanggal</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                    </tr>

                                    {/* Sub-row 6: Di Kelas */}
                                    <tr className="text-[11px]">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5"></td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">b. Di Kelas</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                    </tr>

                                    {/* Sub-row 7: Tahun Pelajaran */}
                                    <tr className="text-[11px] border-b border-black last:border-0">
                                      <td className="border-r border-black text-center text-slate-900 font-normal py-2.5">5.</td>
                                      <td className="border-r border-black pl-4 py-2.5 text-slate-900 text-left font-normal">Tahun Pelajaran</td>
                                      <td className="border-r border-black px-4 py-2.5">
                                        <div className="border-b border-black w-full h-4"></div>
                                      </td>
                                    </tr>
                                  </React.Fragment>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide mt-6">
                          <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                        </div>
                      </div>

                      <div className="page-break" />

                      {/* Halaman 5: Keterangan Pindah Sekolah (Keluar) */}
                      <div className="min-h-[26cm] flex flex-col justify-between pt-8 pb-6 px-8 max-w-2xl mx-auto font-sans text-slate-900 leading-relaxed">
                        <div>
                          <h3 className="text-center font-extrabold text-[13px] uppercase tracking-wider mb-6">KETERANGAN PINDAH SEKOLAH</h3>
                          <div className="text-left text-xs mb-4">
                            Nama Murid : <span className="font-bold underline uppercase tracking-wide px-2">{currentSiswa.nama}</span>
                          </div>

                          <div className="border border-black overflow-hidden text-xs">
                            <table className="w-full border-collapse">
                              <thead>
                                <tr className="bg-slate-50 border-b border-black font-bold text-center">
                                  <td colSpan={4} className="p-3 uppercase">KELUAR</td>
                                </tr>
                                <tr className="bg-slate-50 border-b border-black font-bold text-center text-[10.5px]">
                                  <td className="border-r border-black p-2.5 w-[15%]">Tanggal</td>
                                  <td className="border-r border-black p-2.5 w-[18%]">Kelas yang ditinggalkan</td>
                                  <td className="border-r border-black p-2.5 w-[32%]">Sebab-sebab Keluar atau Atas Permintaan (Tertulis)</td>
                                  <td className="p-2.5 w-[35%]">Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali</td>
                                </tr>
                              </thead>
                              <tbody>
                                {[1, 2, 3].map(row => (
                                  <tr key={row} className="border-b border-black last:border-0 h-[200px]">
                                    <td className="border-r border-black p-2"></td>
                                    <td className="border-r border-black p-2"></td>
                                    <td className="border-r border-black p-2"></td>
                                    <td className="p-2 text-[10.5px] text-slate-900 align-top pr-0">
                                      <div className="space-y-1.5 pl-2">
                                        <div className="text-left font-normal">..........................., ...........................</div>
                                        <div className="text-left font-normal">Kepala Sekolah,</div>
                                      </div>
                                      
                                      <div className="h-12"></div>
                                      
                                      <div className="border-b border-black w-full"></div>
                                      
                                      <div className="space-y-1 pl-2 pt-1">
                                        <div className="text-left font-normal">NIP.</div>
                                        <div className="text-left font-normal pt-1">Orang Tua/Wali,</div>
                                      </div>
                                      
                                      <div className="h-12"></div>
                                      
                                      <div className="border-b border-black w-full"></div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="flex justify-between items-center text-[10px] font-bold border-t border-black pt-2 font-mono uppercase tracking-wide mt-6">
                          <span>{currentSiswa.kelas} {currentSiswa.paralel} | {currentSiswa.nama} | {currentSiswa.nisn}</span>
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>
            )}

          </div>
        </div>

        {/* Quick Help & Feature Highlights to prove UI polish */}
        <div className="col-span-1 space-y-4 no-print">
          
          <div className="bg-slate-900 text-white rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-black uppercase text-indigo-400 tracking-wider flex items-center gap-1">
              <Sparkles className="w-4 h-4 text-indigo-400" /> Tips Cetak Sempurna
            </h4>
            <p className="text-[10px] text-slate-300 leading-relaxed">
              Agar kualitas cetakan setara dengan file pdf asli dari Kemendikbud:
            </p>
            <ul className="text-[10px] text-slate-300 space-y-1 pl-4 list-disc font-medium leading-relaxed">
              <li>Pilih ukuran kertas <strong>{paperSize === "f4" ? "F4 / Folio (215 × 330 mm)" : "A4 (210 × 297 mm)"}</strong> di setelan pencetakan browser sesuai konfigurasi di atas.</li>
              <li>Pilih opsi margin <strong>Default</strong> atau <strong>Minimum</strong> agar ukuran margin ({marginMm.top}/{marginMm.right}/{marginMm.bottom}/{marginMm.left} mm) akurat.</li>
              <li>Pastikan centang <strong>Cetak Gambar Latar (Background graphics)</strong> agar baris abu-abu terlihat jelas.</li>
              <li>Gunakan tombol <strong>Cetak File PDF</strong> di atas untuk membuka dialog cetak langsung.</li>
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">Fokus Seni Berjalan</h4>
            <div className="bg-indigo-50/50 rounded-lg p-2.5 border border-indigo-100 text-[10px] leading-relaxed text-slate-700">
              <strong className="text-indigo-900">Kurikulum Merdeka (PBM):</strong><br/>
              Fokus Seni yang berjalan adalah <span className="font-extrabold text-indigo-700 underline">{sekolah.selectedSeniBudaya || "Seni Rupa"}</span>. 
              Subjek Seni di halaman rapor secara otomatis berganti sesuai pilihan ini demi akurasi cetak nasional.
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
