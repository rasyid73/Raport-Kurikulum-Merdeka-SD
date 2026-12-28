import React, { useState, useEffect, useMemo } from "react";
import { Siswa, Sekolah, Mapel, TP, NilaiMap, AbsenMap, BobotNilaiRapor, Guru, getMapelForKelas, sortSiswaByName } from "../types";
import { X, Send, MessageSquare, AlertCircle, Sparkles, Check, Phone, Eye, Copy, User, Users, Play, Square, ArrowLeft, Edit, Save, Clock, Loader2, CheckCircle2, XCircle, FileText, ExternalLink } from "lucide-react";
import { calculateSubjectFinalScore, isMapelActiveForStudent } from "../utils/gradeCalculator";
import { showAlert } from "../utils/uiFeedback";

interface WhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  siswaList: Siswa[];
  sekolah: Sekolah;
  guruList?: Guru[];
  senderName?: string;
  mapelList: Mapel[];
  tpList: TP[];
  nilaiMap: NilaiMap;
  absenMap: AbsenMap;
  preselectedSiswaId: string | null;
  onUpdateSiswaNoHp?: (siswaId: string, noHp: string) => void;
  bobotRapor?: BobotNilaiRapor;
}

type TemplateId = "full_report" | "attendance" | "notes" | "custom";

export default function WhatsAppModal({
  isOpen,
  onClose,
  siswaList,
  sekolah,
  guruList = [],
  senderName,
  mapelList,
  tpList,
  nilaiMap,
  absenMap,
  preselectedSiswaId,
  onUpdateSiswaNoHp,
  bobotRapor,
}: WhatsAppModalProps) {
  const [selectedSiswaId, setSelectedSiswaId] = useState<string>("");
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>("full_report");
  const [noHpInput, setNoHpInput] = useState<string>("");
  const [messageText, setMessageText] = useState<string>("");
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [hasUnsavedHp, setHasUnsavedHp] = useState<boolean>(false);
  const [fallbackWaLink, setFallbackWaLink] = useState<{ url: string; studentName: string; message: string } | null>(null);

  // Batch Send States
  const [activeTab, setActiveTab] = useState<"single" | "batch">("single");
  const [batchClass, setBatchClass] = useState<string>("");
  const [batchParalel, setBatchParalel] = useState<string>("");

  // Active students (excluding LULUS alumni), sorted A-Z
  const activeSiswaList = useMemo(() => sortSiswaByName(siswaList.filter(s => s.kelas !== "LULUS")), [siswaList]);

  // Unique Classes and Parallels computed from student list
  const uniqueKelas = useMemo(
    () => Array.from(new Set(activeSiswaList.map(s => s.kelas))).filter(Boolean).sort(),
    [activeSiswaList]
  );
  const uniqueParalel = useMemo(
    () => ["Semua", ...Array.from(new Set(activeSiswaList.map(s => s.paralel))).filter(Boolean).sort()],
    [activeSiswaList]
  );
  
  // Batch Queue States
  const [queueIndex, setQueueIndex] = useState<number>(-1); // -1 means queue is not started
  const [queueStatus, setQueueStatus] = useState<{ [siswaId: string]: "pending" | "sending" | "success" | "failed" | "skipped" }>({});
  const [showBatchPreview, setShowBatchPreview] = useState<boolean>(false);

  // In-modal phone edits to make correction effortless
  const [editingPhoneSiswaId, setEditingPhoneSiswaId] = useState<string | null>(null);
  const [editedPhoneValue, setEditedPhoneValue] = useState<string>("");

  const handleEditPhone = (siswaId: string, currentVal: string) => {
    setEditingPhoneSiswaId(siswaId);
    setEditedPhoneValue(currentVal);
  };

  const handleSaveEditedPhone = (siswaId: string) => {
    if (onUpdateSiswaNoHp) {
      onUpdateSiswaNoHp(siswaId, editedPhoneValue);
    }
    setEditingPhoneSiswaId(null);
  };

  // Synchronize on open and preselect
  useEffect(() => {
    if (isOpen) {
      setFallbackWaLink(null);
      if (preselectedSiswaId) {
        setSelectedSiswaId(preselectedSiswaId);
      } else if (activeSiswaList.length > 0) {
        setSelectedSiswaId(activeSiswaList[0].id);
      }
    }
  }, [isOpen, preselectedSiswaId, activeSiswaList]);

  const selectedSiswa = activeSiswaList.find(s => s.id === selectedSiswaId) || siswaList.find(s => s.id === selectedSiswaId);

  // Set local phone number state when student changes
  useEffect(() => {
    if (selectedSiswa) {
      setNoHpInput(selectedSiswa.noHp || "");
      setHasUnsavedHp(false);
    }
  }, [selectedSiswa]);

  // Clean and parse phone number to international format
  const cleanPhone = (phone: string): string => {
    let cleaned = phone.replace(/\D/g, "");
    if (cleaned.startsWith("0")) {
      cleaned = "62" + cleaned.substring(1);
    }
    if (!cleaned.startsWith("62") && cleaned.length > 5) {
      cleaned = "62" + cleaned;
    }
    return cleaned;
  };

  const isValidPhone = (phone: string): boolean => cleanPhone(phone).length >= 10;

  // Compile subject averages for a student
  const getDaftarNilaiText = (siswa: Siswa): string => {
    const activeMapels = getMapelForKelas(mapelList, siswa.kelas, sekolah?.jenjang).filter(m =>
      isMapelActiveForStudent(m, mapelList, siswa)
    );
    return activeMapels
      .map(m => {
        const finalScore = calculateSubjectFinalScore(siswa.id, m.id, siswa.kelas, tpList, nilaiMap, bobotRapor);
        if (finalScore === null) {
          return `• ${m.nama}: Belum dinilai`;
        }
        const rounded = Math.round(finalScore);
        const kktp = m.kktp ?? 75;
        return `• ${m.nama}: ${rounded} (${rounded >= kktp ? "Sangat Baik" : "Perlu Bimbingan"})`;
      })
      .join("\n");
  };

  // Generate dynamic message body based on template & student details
  const getRenderedTemplate = (tempId: TemplateId, siswa: Siswa): string => {
    const sAbsen = absenMap[siswa.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
    const sakit = sAbsen.sakit || 0;
    const izin = sAbsen.izin || 0;
    const alfa = sAbsen.alfa || 0;
    const catatan = sAbsen.catatan || "Ananda menunjukkan sikap kerja keras dan semangat belajar yang terpuji.";
    const nAyah = siswa.namaAyah || "-";
    const nIbu = siswa.namaIbu || "-";
    const waliName = nAyah !== "-" ? nAyah : (nIbu !== "-" ? nIbu : "Orang Tua/Wali");

    const matchedWali =
      guruList.find(g => g.kelas === siswa.kelas && (g.paralel === siswa.paralel || !siswa.paralel)) ||
      guruList.find(g => g.kelas === siswa.kelas);
    const resolvedWaliName = matchedWali?.nama || senderName || "Wali Kelas";

    const schoolDisplayName = sekolah.namaSekolah?.trim() || "Sekolah";

    switch (tempId) {
      case "full_report":
        return `Yth. Bapak/Ibu ${waliName} (Wali dari ${siswa.nama}),

Berikut rincian perkembangan belajar & kehadiran Ananda di *${schoolDisplayName}* pada Semester ${sekolah.semester || "Genap"} Tahun Ajaran ${sekolah.tahunPelajaran || "2025/2026"}:

*RATA-RATA NILAI PER MATA PELAJARAN:*
${getDaftarNilaiText(siswa)}

*REKAP KEHADIRAN:*
- Sakit: ${sakit} hari
- Izin: ${izin} hari
- Alfa: ${alfa} hari

*CATATAN WALI KELAS:*
"${catatan}"

Terima kasih atas bimbingan dan motivasi yang terus Bapak/Ibu berikan kepada putra/putri di rumah.

Wali Kelas,
${resolvedWaliName}
Kepala Sekolah: ${sekolah.namaKepalaSekolah || "-"}`;

      case "attendance":
        return `Yth. Bapak/Ibu ${waliName},
Menginformasikan mengenai absensi murid atas nama *${siswa.nama}* (Kelas ${siswa.kelas}-${siswa.paralel}) di *${schoolDisplayName}*:

Ananda tercatat tidak hadir tanpa keterangan (*Alfa*) sebanyak *${alfa}* hari pada semester ini. 

Presensi yang teratur sangat memengaruhi pemahaman materi pelajaran di kelas. Mohon Bapak/Ibu dapat membantu memantau dan memberikan nasihat bimbingan agar tingkat kehadiran belajar Ananda kembali optimal. Terima kasih.`;

      case "notes":
        return `Yth. Bapak/Ibu ${waliName} (Orang Tua Ananda ${siswa.nama}),
Salam sejahtera. Kami ingin membagikan catatan perkembangan karakter putra/putri Bapak/Ibu di kelas ${siswa.kelas}-${siswa.paralel} *${schoolDisplayName}*:

*Catatan Wali Kelas:*
"${catatan}"

Mari kita bersama-sama mendukung Ananda untuk terus mengasah potensinya secara positif. Terima kasih atas kerja sama Bapak/Ibu.`;

      default:
        return `Yth. Bapak/Ibu Wali Murid dari ${siswa.nama},
[Harap edit dan tulis pesan kustom Anda di sini]`;
    }
  };

  // Re-generate message whenever student or template changes
  useEffect(() => {
    if (selectedSiswa) {
      const text = getRenderedTemplate(selectedTemplate, selectedSiswa);
      setMessageText(text);
    }
  }, [selectedSiswaId, selectedTemplate, isOpen]);

  // Save changes to phone number locally and fire callback
  const handleSavePhone = () => {
    if (selectedSiswa && onUpdateSiswaNoHp) {
      onUpdateSiswaNoHp(selectedSiswa.id, noHpInput);
      setHasUnsavedHp(false);
      showAlert(`Berhasil menyimpan No. WhatsApp baru untuk siswa: ${selectedSiswa.nama}`, "success");
    }
  };

  const handleCopyText = () => {
    if (!navigator.clipboard?.writeText) {
      showAlert("Fitur salin otomatis diblokir oleh browser. Silakan pilih dan salin teks pesan secara manual.", "warning");
      return;
    }
    navigator.clipboard
      .writeText(messageText)
      .then(() => {
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
      })
      .catch(() => {
        showAlert("Gagal menyalin teks ke clipboard. Silakan salin teks pesan secara manual.", "warning");
      });
  };

  const openExternalWaLink = (url: string, textToCopy: string, studentName: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(textToCopy).catch(() => {});
    }
    setFallbackWaLink({ url, studentName, message: textToCopy });
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Open WhatsApp Web Link
  const handleSendWA = (mode: "web" | "app") => {
    if (!selectedSiswa) return;

    if (!isValidPhone(noHpInput)) {
      showAlert("Harap isi nomor handphone/WhatsApp orang tua yang valid (minimal 10 digit)!", "warning");
      return;
    }
    const finalPhone = cleanPhone(noHpInput);

    const encodedText = encodeURIComponent(messageText);
    const url = mode === "web"
      ? `https://web.whatsapp.com/send?phone=${finalPhone}&text=${encodedText}`
      : `https://api.whatsapp.com/send?phone=${finalPhone}&text=${encodedText}`;

    openExternalWaLink(url, messageText, selectedSiswa.nama);
  };

  // Synchronize batch selected class & paralel when base student selector triggers
  useEffect(() => {
    if (isOpen) {
      const activeSiswa = activeSiswaList.find(s => s.id === (preselectedSiswaId || selectedSiswaId)) || activeSiswaList[0];
      if (activeSiswa) {
        setBatchClass(activeSiswa.kelas || "");
        setBatchParalel(activeSiswa.paralel || "");
      }
    }
  }, [isOpen, preselectedSiswaId, selectedSiswaId, activeSiswaList]);

  const batchSiswaList = useMemo(
    () =>
      activeSiswaList.filter(
        s => s.kelas === batchClass && (batchParalel === "" || batchParalel === "Semua" || s.paralel === batchParalel)
      ),
    [activeSiswaList, batchClass, batchParalel]
  );

  const getSiswaReadyStatus = (siswa: Siswa) => {
    const hasPhone = isValidPhone(siswa.noHp || "");
    if (!hasPhone) {
      return {
        isReady: false,
        statusLabel: "Belum Siap",
        detailLabel: "No HP Kosong / Tidak Valid",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200"
      };
    }

    // Check if they have grades across active subjects (including TP, NONTES, TES)
    const activeMapels = getMapelForKelas(mapelList, siswa.kelas, sekolah?.jenjang).filter(m =>
      isMapelActiveForStudent(m, mapelList, siswa)
    );
    const gradedCount = activeMapels.filter(
      m => calculateSubjectFinalScore(siswa.id, m.id, siswa.kelas, tpList, nilaiMap, bobotRapor) !== null
    ).length;

    if (gradedCount === 0) {
      return {
        isReady: true,
        statusLabel: "Siap (Peringatan)",
        detailLabel: "Nilai Kosong",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200"
      };
    }

    return {
      isReady: true,
      statusLabel: "Siap Kirim",
      detailLabel: "Data Lengkap",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200"
    };
  };

  const currentQueueSiswa = queueIndex >= 0 && queueIndex < batchSiswaList.length ? batchSiswaList[queueIndex] : null;

  const [queueMessageText, setQueueMessageText] = useState<string>("");

  useEffect(() => {
    if (currentQueueSiswa) {
      const txt = getRenderedTemplate(selectedTemplate, currentQueueSiswa);
      setQueueMessageText(txt);
      
      // Update status to sending when a student becomes the active focus in the queue
      setQueueStatus(prev => {
        if (prev[currentQueueSiswa.id] === "pending") {
          return { ...prev, [currentQueueSiswa.id]: "sending" };
        }
        return prev;
      });
    } else {
      setQueueMessageText("");
    }
  }, [currentQueueSiswa, selectedTemplate, isOpen]);

  const startBatchQueue = () => {
    if (batchSiswaList.length === 0) {
      showAlert("Tidak ada siswa dalam rombel ini yang dapat diantrekan!", "warning");
      return;
    }
    const initialStatus: { [siswaId: string]: "pending" | "sending" | "success" | "failed" | "skipped" } = {};
    batchSiswaList.forEach(s => {
      initialStatus[s.id] = "pending";
    });
    setQueueStatus(initialStatus);
    setQueueIndex(0);
  };

  const resetBatchQueue = () => {
    setQueueIndex(-1);
    setQueueStatus({});
  };

  const sendActiveQueueSiswa = (mode: "web" | "app") => {
    if (!currentQueueSiswa) return;
    if (!isValidPhone(currentQueueSiswa.noHp || "")) {
      setQueueStatus(prev => ({ ...prev, [currentQueueSiswa.id]: "failed" }));
      if (queueIndex < batchSiswaList.length - 1) {
        setQueueIndex(prev => prev + 1);
      } else {
        showAlert("Antrean selesai dengan kendala beberapa siswa yang belum memiliki nomor valid.", "warning");
        setQueueIndex(-1);
      }
      return;
    }

    const finalPhone = cleanPhone(currentQueueSiswa.noHp || "");
    const encodedText = encodeURIComponent(queueMessageText);
    const url = mode === "web"
      ? `https://web.whatsapp.com/send?phone=${finalPhone}&text=${encodedText}`
      : `https://api.whatsapp.com/send?phone=${finalPhone}&text=${encodedText}`;
    openExternalWaLink(url, queueMessageText, currentQueueSiswa.nama);
    setQueueStatus(prev => ({ ...prev, [currentQueueSiswa.id]: "success" }));

    if (queueIndex < batchSiswaList.length - 1) {
      setQueueIndex(prev => prev + 1);
    } else {
      setTimeout(() => showAlert("Pengiriman massal berhasil diselesaikan!", "success"), 250);
      setQueueIndex(-1);
    }
  };

  const skipActiveQueueSiswa = () => {
    if (!currentQueueSiswa) return;
    setQueueStatus(prev => ({ ...prev, [currentQueueSiswa.id]: "skipped" }));
    if (queueIndex < batchSiswaList.length - 1) {
      setQueueIndex(prev => prev + 1);
    } else {
      setQueueIndex(-1);
    }
  };

  const prevActiveQueueSiswa = () => {
    if (queueIndex > 0) {
      setQueueIndex(prev => prev - 1);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 no-print transition-all">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="p-4 bg-slate-950 text-white flex justify-between items-center border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-emerald-500 rounded-lg text-white">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold font-display">Kirim Notifikasi Laporan Murid (WhatsApp)</h2>
              <p className="text-[10px] text-slate-400">Hubungkan wali murid secara instan melalui integrasi nomor HP dan template pesan</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white rounded-lg p-1.5 hover:bg-slate-800/50 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs & Batch Mode Toggle */}
        <div className="flex flex-col sm:flex-row items-center justify-between border-b border-slate-200 no-print bg-slate-50 p-2.5 px-4 gap-3">
          {/* Tabs */}
          <div className="flex gap-1 bg-slate-200/60 p-1 rounded-lg w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab("single")}
              className={`flex-1 sm:flex-initial px-4 py-1.5 text-xs font-bold transition-all rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === "single"
                  ? "bg-white text-slate-800 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <User className="w-3.5 h-3.5 text-emerald-600" />
              Kirim Per Siswa (Individu)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("batch")}
              className={`flex-1 sm:flex-initial px-4 py-1.5 text-xs font-bold transition-all rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === "batch"
                  ? "bg-white text-slate-800 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              id="batch-send-tab"
            >
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              Batch Send (Kirim Massal)
            </button>
          </div>

          {/* Dedicated Toggle Switch */}
          <div className="flex items-center gap-2 bg-white px-3.5 py-1.5 border border-slate-200 rounded-lg shadow-xs w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Batch Mode Toggle:</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetMode = activeTab === "batch" ? "single" : "batch";
                  setActiveTab(targetMode);
                }}
                id="wa-batch-mode-toggle"
                className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  activeTab === "batch" ? "bg-emerald-600" : "bg-slate-200"
                }`}
                role="switch"
                aria-checked={activeTab === "batch"}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                    activeTab === "batch" ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
              <span className={`text-[10px] font-black w-14 text-center ${activeTab === "batch" ? "text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded" : "text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded"}`}>
                {activeTab === "batch" ? "AKTIF" : "OFF"}
              </span>
            </div>
          </div>
        </div>

        {fallbackWaLink && (
          <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="truncate">
                Jika tab WhatsApp untuk <strong>{fallbackWaLink.studentName}</strong> tidak terbuka otomatis di browser/frame, klik tautan langsung atau salin pesan:
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={fallbackWaLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka WhatsApp ({fallbackWaLink.studentName})
              </a>
              <button
                type="button"
                onClick={() => {
                  if (!navigator.clipboard?.writeText) {
                    showAlert("Browser memblokir salin otomatis. Silakan salin isi pesan secara manual.", "warning");
                    return;
                  }
                  navigator.clipboard
                    .writeText(fallbackWaLink.message)
                    .then(() => showAlert("Isi pesan disalin ke clipboard.", "success"))
                    .catch(() => showAlert("Gagal menyalin isi pesan.", "warning"));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-bold text-[11px] cursor-pointer transition-colors"
              >
                <Copy className="w-3 h-3" />
                Salin Pesan
              </button>
              <button
                type="button"
                onClick={() => setFallbackWaLink(null)}
                className="p-1 text-emerald-700 hover:text-emerald-950 rounded cursor-pointer"
                title="Tutup info tautan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {activeTab === "single" ? (
          /* Modal Content - SINGLE */
          <div className="p-5 flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs text-slate-700 bg-slate-50/50">
          {/* Left Column - Configurations (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            
            {/* Siswa Selector */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <h3 className="font-extrabold uppercase tracking-wide text-slate-400 text-[10px]">Langkah 1: Pilih Siswa Penerima</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1 font-semibold">Cari/Pilih Nama Siswa</label>
                  <select
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-indigo-500 outline-none font-bold"
                    value={selectedSiswaId}
                    onChange={(e) => setSelectedSiswaId(e.target.value)}
                  >
                    {activeSiswaList.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.kelas}-{s.paralel})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-500 mb-1 font-semibold">No. WhatsApp Orang Tua</label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <span className="absolute left-2.5 top-2 text-slate-400"><Phone className="w-3.5 h-3.5" /></span>
                      <input
                        type="text"
                        placeholder="Contoh: 081234567..."
                        className="w-full pl-8 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-indigo-500"
                        value={noHpInput}
                        onChange={(e) => {
                          setNoHpInput(e.target.value);
                          setHasUnsavedHp(true);
                        }}
                      />
                    </div>
                    {hasUnsavedHp && (
                      <button
                        onClick={handleSavePhone}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-2.5 rounded-lg transition-all shadow-xs cursor-pointer"
                        title="Simpan perbaikan nomor HP ke database"
                      >
                        Simpan
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {selectedSiswa && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
                  <div>Wali: <strong className="text-slate-800">{selectedSiswa.namaAyah || selectedSiswa.namaIbu || selectedSiswa.namaWali || "-"}</strong></div>
                  <div>NISN/NIS: <strong className="font-mono text-slate-800">{selectedSiswa.nisn || "-"}/{selectedSiswa.nis || "-"}</strong></div>
                  <div>Status Kelas: <strong className="text-indigo-600">Kelas {selectedSiswa.kelas}-{selectedSiswa.paralel}</strong></div>
                </div>
              )}
            </div>

            {/* Template Selector */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold uppercase tracking-wide text-slate-400 text-[10px]">Langkah 2: Pilih Template Notifikasi</h3>
                <span className="text-[10px] font-bold text-teal-600 bg-teal-50 px-2 py-0.5 rounded flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Auto-Fill
                </span>
              </div>
              
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTemplate("full_report")}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                    selectedTemplate === "full_report"
                      ? "border-indigo-500 bg-indigo-50/20 text-indigo-950 font-bold"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <div className="text-[11px]">📝 Laporan Nilai Lengkap</div>
                  <div className="text-[9px] text-slate-400 font-normal mt-0.5">Nilai mapel, absensi, dan catatan lengkap</div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTemplate("attendance")}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                    selectedTemplate === "attendance"
                      ? "border-indigo-500 bg-indigo-50/20 text-indigo-950 font-bold"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <div className="text-[11px]">🚨 Peringatan Kehadiran</div>
                  <div className="text-[9px] text-slate-400 font-normal mt-0.5 font-sans">Ketidakhadiran (alfa) dengan imbauan</div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTemplate("notes")}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                    selectedTemplate === "notes"
                      ? "border-indigo-500 bg-indigo-50/20 text-indigo-950 font-bold"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <div className="text-[11px]">💬 Catatan Wali Kelas</div>
                  <div className="text-[9px] text-slate-400 font-normal mt-0.5 font-sans">Karakter murid dan saran bimbingan</div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTemplate("custom")}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                    selectedTemplate === "custom"
                      ? "border-indigo-500 bg-indigo-50/20 text-indigo-950 font-bold"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <div className="text-[11px]">✏️ Pesan Kustom Bebas</div>
                  <div className="text-[9px] text-slate-400 font-normal mt-0.5">Mulai dengan draf kosong untuk mengetik manual</div>
                </button>
              </div>
            </div>

            {/* Explanations & Quick Tips */}
            <div className="bg-amber-50/45 border border-dashed border-amber-200 text-amber-900 rounded-xl p-4 flex gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-[11px] block text-amber-950">Petunjuk Penggunaan:</span>
                <p className="text-[10px] leading-relaxed text-amber-800">
                  Sistem akan mengompilasi rata-rata nilai akademik, absensi (*Sakit/Izin/Alfa*), dan *Catatan Wali Kelas* yang sudah Anda isi di menu utama. Pastikan data tersebut sudah lengkap agar pesan terlihat profesional. Anda juga dapat mengedit teks pesan di panel draf sebelah kanan sebelum mengirim.
                </p>
              </div>
            </div>
          </div>

          {/* Right Column - Preview Box (5 Cols) */}
          <div className="lg:col-span-5 flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold uppercase tracking-wide text-slate-400 text-[10px] flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-indigo-600" /> Draf Hasil Pengganti Variabel
              </h3>
              <button
                onClick={handleCopyText}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer border border-slate-200"
              >
                {isCopied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" /> Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Salin Pesan
                  </>
                )}
              </button>
            </div>

            {/* Smart Phone Chat View Mockup */}
            <div className="flex-1 bg-slate-900 rounded-2xl p-3 shadow-md border border-slate-950 flex flex-col min-h-[300px]">
              <div className="bg-slate-950 p-2 rounded-t-xl mb-2 flex items-center gap-2 border-b border-slate-800 text-slate-400 text-[10px]">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="font-bold text-slate-300">Preview WA:</span>
                <span className="font-mono text-slate-400 font-bold">{selectedSiswa ? cleanPhone(noHpInput) : ""}</span>
              </div>

              {/* Chat Bubble Scrollable Input Area */}
              <div className="flex-1 bg-slate-950/20 rounded-xl p-2.5 flex flex-col space-y-2">
                <div className="flex justify-end p-0.5">
                  <div className="bg-emerald-900 border border-emerald-800 text-slate-100 rounded-2xl rounded-tr-none px-3 py-2.5 shadow-sm max-w-[95%] text-[11px] leading-relaxed relative">
                    <textarea
                      className="w-full bg-transparent text-slate-100 min-h-[220px] outline-none border-none resize-none overflow-y-auto placeholder-slate-400"
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                    />
                    <div className="text-[8px] text-emerald-400 text-right font-semibold font-mono mt-1">✓✓ Terkirim</div>
                  </div>
                </div>
              </div>

              {/* Action Buttons to trigger WhatsApp */}
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSendWA("web")}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-black py-2 rounded-lg text-[10px] flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-slate-700 shadow"
                >
                  <Send className="w-3 h-3 text-emerald-400" /> Buka WA Web Browser
                </button>
                <button
                  type="button"
                  onClick={() => handleSendWA("app")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-lg text-[10px] flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow shadow-emerald-700/10"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> Buka WA HP / Desktop
                </button>
              </div>
            </div>
          </div>
        </div>
        ) : (
          /* Modal Content - BATCH */
          <div className="p-5 flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs text-slate-700 bg-slate-50/50">
            {/* Left Box - Student List (7 Cols) */}
            <div className="lg:col-span-7 flex flex-col space-y-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3.5">
                <div className="flex justify-between items-center flex-wrap gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-extrabold uppercase tracking-wider text-slate-900 text-[11px] flex items-center gap-1.5" id="batch-status-tracker-title">
                        <Users className="w-4 h-4 text-emerald-600" /> Batch Status Tracker (Kelas {batchClass}-{batchParalel})
                      </h3>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">Total {batchSiswaList.length} siswa dalam pendaftaran antrean massal ini</p>
                  </div>
                  {queueIndex === -1 && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        id="batch-preview-btn"
                        onClick={() => setShowBatchPreview(true)}
                        className="px-3 py-1.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-indigo-600" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={startBatchQueue}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow shadow-emerald-500/10"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Mulai Antrean Kirim Massal ({batchSiswaList.length} Siswa)
                      </button>
                    </div>
                  )}
                </div>

                {/* Filters */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1">Pilih Kelas</label>
                    <select
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 transition-all cursor-pointer"
                      value={batchClass}
                      onChange={(e) => {
                        setBatchClass(e.target.value);
                        resetBatchQueue();
                      }}
                      disabled={queueIndex !== -1}
                    >
                      {uniqueKelas.map(k => (
                        <option key={k} value={k}>Kelas {k}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1">Pilih Paralel / Rombel</label>
                    <select
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 transition-all cursor-pointer"
                      value={batchParalel}
                      onChange={(e) => {
                        setBatchParalel(e.target.value);
                        resetBatchQueue();
                      }}
                      disabled={queueIndex !== -1}
                    >
                      {uniqueParalel.map(p => (
                        <option key={p} value={p}>{p === "Semua" ? "Semua Paralel" : `Paralel ${p}`}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white max-h-[380px] overflow-y-auto">
                  <table className="w-full border-collapse text-left" id="batch-status-tracker-table">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 px-3 w-12 text-center">No</th>
                        <th className="py-2.5 px-3">Nama Siswa</th>
                        <th className="py-2.5 px-3">WhatsApp Orang Tua</th>
                        <th className="py-2.5 px-3 text-center">Kesiapan Pesan</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {batchSiswaList.map((siswa, idx) => {
                        const isCurrent = queueIndex === idx;
                        const status = queueStatus[siswa.id] || "pending";
                        const hasPhone = isValidPhone(siswa.noHp || "");
                        const readyStatus = getSiswaReadyStatus(siswa);
                        
                        return (
                          <tr key={siswa.id} className={`transition-all text-[11px] ${isCurrent ? "bg-emerald-50/70 border-l-2 border-l-emerald-500 font-bold" : "hover:bg-slate-50/50"}`}>
                            <td className="py-3 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-3 px-3">
                              <div className="font-bold text-slate-900">{siswa.nama}</div>
                              <div className="text-[9px] text-slate-400 font-normal">NISN: {siswa.nisn || "-"}</div>
                            </td>
                            <td className="py-2 px-3">
                              {editingPhoneSiswaId === siswa.id ? (
                                <div className="flex gap-1 items-center">
                                  <input
                                    type="text"
                                    className="border border-slate-300 rounded px-2 py-1 text-[10px] font-mono w-32 focus:border-indigo-500 outline-none"
                                    value={editedPhoneValue}
                                    onChange={(e) => setEditedPhoneValue(e.target.value)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditedPhone(siswa.id)}
                                    className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                                    title="Simpan"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 group">
                                  <span className={`font-mono ${hasPhone ? "text-slate-700" : "text-amber-600 font-bold italic"}`}>
                                    {siswa.noHp || "Belum ditentukan"}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleEditPhone(siswa.id, siswa.noHp || "")}
                                    className="p-1 text-slate-400 hover:text-indigo-600 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                                    title="Ubah nomor"
                                  >
                                    <Edit className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${readyStatus.badgeClass}`}>
                                {readyStatus.isReady ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <X className="w-3 h-3 text-rose-500" />
                                )}
                                {readyStatus.statusLabel}
                              </span>
                              <span className="block text-[8px] text-slate-400 font-medium tracking-wide mt-0.5">{readyStatus.detailLabel}</span>
                            </td>
                            <td className="py-3 px-3 text-center font-sans">
                              {status === "pending" && (
                                <span className="inline-flex items-center justify-center gap-1 bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-slate-200">
                                  <Clock className="w-3.5 h-3.5 text-slate-500" /> Pending
                                </span>
                              )}
                              {status === "sending" && (
                                <span className="inline-flex items-center justify-center gap-1 bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-indigo-200">
                                  <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" /> Sending
                                </span>
                              )}
                              {status === "success" && (
                                <span className="inline-flex items-center justify-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-emerald-200">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Sent
                                </span>
                              )}
                              {status === "failed" && (
                                <span className="inline-flex items-center justify-center gap-1 bg-rose-100 text-rose-800 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-rose-200">
                                  <XCircle className="w-3.5 h-3.5 text-rose-600" /> Failed
                                </span>
                              )}
                              {status === "skipped" && (
                                <span className="inline-flex items-center justify-center gap-1 bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-amber-200">
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" /> Skipped
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right Box - Batch Controller & Progress (5 Cols) */}
            <div className="lg:col-span-5 flex flex-col space-y-4">
              {/* Progress & Stat Cards */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3.5">
                <h3 className="font-extrabold uppercase tracking-wide text-slate-400 text-[10px]">Indikator Progress Pengiriman</h3>
                
                {/* Stats row */}
                <div className="grid grid-cols-4 gap-2 text-center text-[10px] font-bold">
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                    <div className="text-slate-400 text-[9px] uppercase tracking-wide">Total</div>
                    <div className="text-zinc-800 text-sm font-black font-mono">{batchSiswaList.length}</div>
                  </div>
                  <div className="bg-emerald-50 text-emerald-950 p-2 rounded-lg border border-emerald-100">
                    <div className="text-emerald-600 text-[9px] uppercase tracking-wide">Kirim</div>
                    <div className="text-emerald-800 text-sm font-black font-mono">
                      {Object.values(queueStatus).filter(s => s === "success").length}
                    </div>
                  </div>
                  <div className="bg-amber-50 text-amber-950 p-2 rounded-lg border border-amber-100">
                    <div className="text-amber-600 text-[9px] uppercase tracking-wide">Lewat</div>
                    <div className="text-amber-800 text-sm font-black font-mono">
                      {Object.values(queueStatus).filter(s => s === "skipped").length}
                    </div>
                  </div>
                  <div className="bg-rose-50 text-rose-950 p-2 rounded-lg border border-rose-100">
                    <div className="text-rose-600 text-[9px] uppercase tracking-wide">Gagal</div>
                    <div className="text-rose-800 text-sm font-black font-mono">
                      {Object.values(queueStatus).filter(s => s === "failed").length}
                    </div>
                  </div>
                </div>

                {/* Progress bar */}
                {queueIndex >= 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between items-center text-[10px] font-bold text-slate-500">
                      <span>Perkembangan Pengiriman</span>
                      <span className="font-mono text-indigo-600">
                        {batchSiswaList.length > 0 ? Math.round((Object.values(queueStatus).filter(s => s !== "pending").length / batchSiswaList.length) * 100) : 0}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-300"
                        style={{
                          width: `${batchSiswaList.length > 0 ? (Object.values(queueStatus).filter(s => s !== "pending").length / batchSiswaList.length) * 100 : 0}%`
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Live Queue Controller Card */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex-1 flex flex-col justify-between min-h-[350px]">
                {queueIndex === -1 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4">
                    <div className="p-3 bg-emerald-50 text-emerald-600 rounded-full">
                      <MessageSquare className="w-8 h-8" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-slate-800 text-[12px] uppercase tracking-wide">Antrean Belum Dimulai</h4>
                      <p className="text-[10px] text-slate-400 mt-1 max-w-xs leading-relaxed">
                        Klik tombol di sebelah kiri untuk menyiapkan antrean penyiapan notifikasi massal per kelas menggunakan template aktif saat ini ({selectedTemplate === "full_report" ? "Laporan Nilai Lengkap" : selectedTemplate === "attendance" ? "Peringatan Kehadiran" : selectedTemplate === "notes" ? "Catatan Wali Kelas" : "Custom"}).
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col justify-between space-y-4">
                    {/* Candidate identity & metadata */}
                    <div className="bg-emerald-950/5 border border-emerald-200 rounded-xl p-3.5 space-y-2">
                      <div className="flex justify-between items-start">
                        <span className="bg-indigo-600 text-white text-[9px] font-black px-2 py-0.5 rounded">
                          Siswa {queueIndex + 1} dari {batchSiswaList.length}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-400">ID: {currentQueueSiswa?.id.slice(0, 5)}</span>
                      </div>
                      
                      {currentQueueSiswa && (
                        <div>
                          <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">{currentQueueSiswa.nama}</h4>
                          <span className="text-[10px] text-slate-500 block mt-0.5">
                            Wali Murid: <strong>{currentQueueSiswa.namaAyah || currentQueueSiswa.namaIbu || "Orang Tua/Wali"}</strong>
                          </span>
                          <span className="text-[10px] text-indigo-700 block mt-0.5 font-mono">
                            No. WhatsApp: <strong>{currentQueueSiswa.noHp || "-"}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Draf Message Preview */}
                    <div className="flex-1 flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide">Teks draf pesan aktif ({currentQueueSiswa?.nama}):</label>
                      <textarea
                        className="w-full flex-1 min-h-[140px] bg-slate-950 text-slate-100 p-3 rounded-xl border border-slate-800 font-mono text-[10px] leading-relaxed resize-none outline-none focus:border-emerald-500"
                        value={queueMessageText}
                        onChange={(e) => setQueueMessageText(e.target.value)}
                      />
                    </div>

                    {/* Queue Actions */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => sendActiveQueueSiswa("web")}
                          className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-emerald-500/10 text-[10.5px]"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Kirim & Lanjut (WA Web)
                        </button>
                        <button
                          type="button"
                          onClick={() => sendActiveQueueSiswa("app")}
                          className="py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer text-[10.5px]"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                          Kirim & Lanjut (WA App)
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
                        <button
                          type="button"
                          onClick={prevActiveQueueSiswa}
                          disabled={queueIndex === 0}
                          className="py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-600 font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer border border-slate-200"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={3} /> Sebelum
                        </button>
                        <button
                          type="button"
                          onClick={skipActiveQueueSiswa}
                          className="py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer border border-slate-200"
                        >
                          Lewati Siswa
                        </button>
                        <button
                          type="button"
                          onClick={resetBatchQueue}
                          className="py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-black rounded-lg transition-all border border-rose-100 flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Square className="w-3 h-3 text-rose-600" /> Selesai / Reset
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500 leading-relaxed">
                      Klik tombol <b>Kirim &amp; Lanjut</b> di atas satu per satu agar tab WhatsApp terbuka langsung dari aksi pengguna tanpa terblokir oleh browser.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Scrollable Message Previews Dialog Overlay */}
        {showBatchPreview && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-[55] p-4 animate-fade-in">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden flex flex-col animate-scale-up">
              {/* Header */}
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2 uppercase tracking-wide">
                    <FileText className="w-4 h-4 text-emerald-600" /> Pratinjau Draf Pesan Massal ({batchSiswaList.length} Siswa)
                  </h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">Draf pesan lengkap yang dihasilkan per siswa berdasarkan template: <strong>{selectedTemplate === "full_report" ? "Lapor Nilai Lengkap" : selectedTemplate === "attendance" ? "Peringatan Kehadiran" : selectedTemplate === "notes" ? "Catatan Wali Kelas" : "Kustom"}</strong></p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBatchPreview(false)}
                  className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="p-5 flex-1 overflow-y-auto space-y-4 bg-slate-50/50">
                {batchSiswaList.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 font-bold">
                    Tidak ada siswa dalam kelas ini yang dapat dipratinjau.
                  </div>
                ) : (
                  batchSiswaList.map((siswa, sIndex) => {
                    const messageDraft = getRenderedTemplate(selectedTemplate, siswa);
                    const whatsappNumber = siswa.noHp || "-";
                    const isPhoneValid = isValidPhone(whatsappNumber);
                    
                    return (
                      <div key={siswa.id} className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-100">
                        {/* Kid Metadata Left Panel */}
                        <div className="p-4 md:w-1/3 bg-slate-50/40 space-y-2 flex flex-col justify-between">
                          <div>
                            <span className="font-mono text-[9px] bg-indigo-50 text-indigo-700 px-2 py-0.5 font-black uppercase tracking-wider rounded">
                              No. {sIndex + 1} / {batchSiswaList.length}
                            </span>
                            <h4 className="font-black text-slate-900 uppercase tracking-wide text-xs mt-1.5">{siswa.nama}</h4>
                            <div className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                              <div>NISN: <span className="font-mono font-bold">{siswa.nisn || "-"}</span></div>
                              <div>Wali: <span className="font-semibold">{siswa.namaAyah || siswa.namaIbu || "Orang Tua/Wali"}</span></div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100">
                            <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">WhatsApp Tujuan</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className={`font-mono text-xs font-bold ${isPhoneValid ? "text-slate-800" : "text-rose-600"}`}>
                                {whatsappNumber}
                              </span>
                              {!isPhoneValid && (
                                <span className="bg-rose-100 text-rose-800 text-[8px] font-black px-1.5 py-0.5 rounded uppercase">Invalid</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Content Right Panel */}
                        <div className="p-4 md:w-2/3 flex flex-col">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Isi Pesan</span>
                          <div className="bg-slate-950 text-slate-100 p-3 rounded-lg font-mono text-[10px] leading-relaxed whitespace-pre-wrap flex-1 max-h-[180px] overflow-y-auto">
                            {messageDraft}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBatchPreview(false)}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg cursor-pointer shadow-sm transition-all flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" /> Selesai Review
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 border border-slate-200 hover:bg-slate-100/50 rounded-lg transition-all cursor-pointer"
          >
            Tutup Jendela
          </button>
        </div>
      </div>
    </div>
  );
}
