import React, { useEffect, useMemo, useState } from "react";
import { Siswa, SiswaEkstraMap, sortSiswaByName } from "../types";
import {
  Award,
  CheckCircle,
  Scale,
  Sparkles,
  HelpCircle,
  FileSpreadsheet,
  AlertTriangle,
  Flame,
  CheckCircle2,
  BookmarkCheck,
  Save,
  Users
} from "lucide-react";
import { showAlert } from "../utils/uiFeedback";

interface KokurikulerProps {
  siswaList: Siswa[];
  siswaEkstra: SiswaEkstraMap;
  kokurikulerConfig?: {
    dimsByKelas?: Record<string, string[]>;
    kaihByKelas?: Record<string, string[]>;
  };
  onUpdateKokurikulerConfig?: (kelasKey: string, type: "dimsByKelas" | "kaihByKelas", values: string[]) => void;
  onUpdateSiswaEkstra: (keyOrObject: any, value?: string) => void;
  selectedClassAndParalel: { kelas: string; paralel: string };
  isViewingArchive?: boolean;
}

// 8 Dimensi Profil Lulusan
export const DIMENSI_ITEMS = [
  { id: "dim_0", label: "Keimanan/Ketakwaan", short: "Keimanan" },
  { id: "dim_1", label: "Kewargaan", short: "Kewargaan" },
  { id: "dim_2", label: "Penalaran Kritis", short: "Penalaran Kritis" },
  { id: "dim_3", label: "Kreativitas", short: "Kreativitas" },
  { id: "dim_4", label: "Kolaborasi", short: "Kolaborasi" },
  { id: "dim_5", label: "Kemandirian", short: "Kemandirian" },
  { id: "dim_6", label: "Kesehatan", short: "Kesehatan" },
  { id: "dim_7", label: "Komunikasi", short: "Komunikasi" },
];

// 7KAIH (7 Kebiasaan Anak Indonesia Hebat)
export const KAIH_ITEMS = [
  { id: "kaih_0", label: "Bangun Pagi", short: "Bangun Pagi" },
  { id: "kaih_1", label: "Beribadah", short: "Beribadah" },
  { id: "kaih_2", label: "Berolahraga", short: "Berolahraga" },
  { id: "kaih_3", label: "Makan Sehat dan Bergizi", short: "Makan Sehat" },
  { id: "kaih_4", label: "Gemar Belajar", short: "Gemar Belajar" },
  { id: "kaih_5", label: "Bermasyarakat", short: "Bermasyarakat" },
  { id: "kaih_6", label: "Tidur Cepat", short: "Tidur Cepat" },
];

const joinWithDan = (items: string[]) => {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, serta ${items[items.length - 1]}`;
};

const safeReadStoredArray = (key: string, fallback: string[]): string[] => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

export default function Kokurikuler({
  siswaList,
  siswaEkstra,
  kokurikulerConfig,
  onUpdateKokurikulerConfig,
  onUpdateSiswaEkstra,
  selectedClassAndParalel,
  isViewingArchive = false
}: KokurikulerProps) {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const kelasKey = selectedClassAndParalel.kelas;

  // Parse if it's Lower Class (Kelas I, II, III) or Upper Class (Kelas IV, V, VI)
  const isLowerClass = ["I", "II", "III", "1", "2", "3"].includes(kelasKey);

  const [selectedDims, setSelectedDims] = useState<string[]>(() => {
    const serverDims = kokurikulerConfig?.dimsByKelas?.[kelasKey];
    if (Array.isArray(serverDims)) return serverDims;
    return safeReadStoredArray(`kokur_selected_dims_${kelasKey}`, ["dim_0", "dim_2", "dim_5"]);
  });

  const [selectedKaih, setSelectedKaih] = useState<string[]>(() => {
    const serverKaih = kokurikulerConfig?.kaihByKelas?.[kelasKey];
    if (Array.isArray(serverKaih)) return serverKaih;
    return safeReadStoredArray(`kokur_selected_kaih_${kelasKey}`, []);
  });

  // Sync cleanly when switching active class or receiving remote updates without overwriting target class
  useEffect(() => {
    const serverDims = kokurikulerConfig?.dimsByKelas?.[kelasKey];
    const targetDims = Array.isArray(serverDims)
      ? serverDims
      : safeReadStoredArray(`kokur_selected_dims_${kelasKey}`, ["dim_0", "dim_2", "dim_5"]);
    setSelectedDims(prev => (
      prev.length === targetDims.length && prev.every((v, i) => v === targetDims[i]) ? prev : targetDims
    ));

    const serverKaih = kokurikulerConfig?.kaihByKelas?.[kelasKey];
    const targetKaih = Array.isArray(serverKaih)
      ? serverKaih
      : safeReadStoredArray(`kokur_selected_kaih_${kelasKey}`, []);
    setSelectedKaih(prev => (
      prev.length === targetKaih.length && prev.every((v, i) => v === targetKaih[i]) ? prev : targetKaih
    ));
  }, [kelasKey, kokurikulerConfig]);

  // Combined selected list
  const activeItems = [
    ...DIMENSI_ITEMS.filter(d => selectedDims.includes(d.id)).map(d => ({ ...d, isKaih: false })),
    ...KAIH_ITEMS.filter(k => selectedKaih.includes(k.id)).map(k => ({ ...k, isKaih: true }))
  ];

  // Helper to fetch score with fallback to old structure for backward compatibility
  const getSiswaScore = (siswaId: string, itemId: string) => {
    const newKey = `${siswaId}_KOKUR_VAL_${itemId}`;
    if (siswaEkstra[newKey] !== undefined) {
      return siswaEkstra[newKey];
    }
    // Fallback: If it's a dimension, e.g. "dim_3", look up old P5 key `${siswaId}_P5_D3`
    if (itemId.startsWith("dim_")) {
      const idx = itemId.replace("dim_", "");
      const oldKey = `${siswaId}_P5_D${idx}`;
      if (siswaEkstra[oldKey] !== undefined) {
        return siswaEkstra[oldKey];
      }
    }
    return "";
  };

  // Build natural auto description based on grades
  const buildAutoDescription = (nama: string, scores: Record<string, string>) => {
    const itemByGrade: Record<string, string[]> = {
      SAB: [], BSH: [], SB: [], MB: [], // Lower class groups
      B: [], C: [], PB: [] // Upper class additional groups (SB is shared)
    };

    activeItems.forEach(item => {
      const val = scores[item.id] || "";
      if (val && itemByGrade[val]) {
        const itemText = item.isKaih ? `kebiasaan ${item.label.toLowerCase()}` : `dimensi ${item.short.toLowerCase()}`;
        itemByGrade[val].push(itemText);
      }
    });

    const parts: string[] = [];

    if (isLowerClass) {
      if (itemByGrade["SAB"].length > 0) {
        parts.push(`sangat berkembang dalam ${joinWithDan(itemByGrade["SAB"])}`);
      }
      if (itemByGrade["BSH"].length > 0) {
        parts.push(`berkembang sesuai harapan dalam ${joinWithDan(itemByGrade["BSH"])}`);
      }
      if (itemByGrade["SB"].length > 0) {
        parts.push(`sedang berkembang dalam ${joinWithDan(itemByGrade["SB"])}`);
      }
      if (itemByGrade["MB"].length > 0) {
        parts.push(`mulai berkembang dalam ${joinWithDan(itemByGrade["MB"])}`);
      }
    } else {
      // Upper Class keys: SB, B, C, PB
      if (itemByGrade["SB"].length > 0) {
        parts.push(`menunjukkan perkembangan yang sangat baik dalam ${joinWithDan(itemByGrade["SB"])}`);
      }
      if (itemByGrade["B"].length > 0) {
        parts.push(`berkembang sesuai harapan dalam ${joinWithDan(itemByGrade["B"])}`);
      }
      if (itemByGrade["C"].length > 0) {
        parts.push(`cukup dalam ${joinWithDan(itemByGrade["C"])}`);
      }
      if (itemByGrade["PB"].length > 0) {
        parts.push(`perlu bimbingan dalam ${joinWithDan(itemByGrade["PB"])}`);
      }
    }

    if (parts.length === 0) {
      return `Menunjukkan partisipasi aktif dalam kegiatan kokurikuler semester ini.`;
    }

    // Capitalize & output
    const joined = parts.join(". ");
    const sentence = `${joined}.`;
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  };

  const handleScoreChange = (studentId: string, itemId: string, val: string) => {
    if (isViewingArchive) return;
    // Collect present scores of active indicators for the student to compile next description state
    const studentScores: Record<string, string> = {};
    activeItems.forEach(item => {
      studentScores[item.id] = item.id === itemId ? val : getSiswaScore(studentId, item.id);
    });

    const updates: Record<string, string> = {
      [`${studentId}_KOKUR_VAL_${itemId}`]: val
    };

    // Auto update description
    const student = siswaList.find(s => s.id === studentId);
    if (student) {
      const descText = buildAutoDescription(student.nama, studentScores);
      updates[`${studentId}_P5_DESC`] = descText;
    }

    onUpdateSiswaEkstra(updates);
    triggerSuccessLog("Nilai & Deskripsi Otomatis ter-update secara real-time.");
  };

  const handleManualDescChange = (studentId: string, text: string) => {
    if (isViewingArchive) return;
    onUpdateSiswaEkstra(`${studentId}_P5_DESC`, text);
  };

  const triggerSuccessLog = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  // Toggle handlers for checkboxes (syncs to both localStorage & cloud delta)
  const toggleDimensi = (id: string) => {
    if (isViewingArchive) return;
    const next = selectedDims.includes(id)
      ? selectedDims.filter(x => x !== id)
      : [...selectedDims, id];
    setSelectedDims(next);
    try {
      localStorage.setItem(`kokur_selected_dims_${kelasKey}`, JSON.stringify(next));
    } catch {}
    onUpdateKokurikulerConfig?.(kelasKey, "dimsByKelas", next);
  };

  const toggleKaih = (id: string) => {
    if (isViewingArchive) return;
    const next = selectedKaih.includes(id)
      ? selectedKaih.filter(x => x !== id)
      : [...selectedKaih, id];
    setSelectedKaih(next);
    try {
      localStorage.setItem(`kokur_selected_kaih_${kelasKey}`, JSON.stringify(next));
    } catch {}
    onUpdateKokurikulerConfig?.(kelasKey, "kaihByKelas", next);
  };

  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        siswaList.filter(
          s => s.kelas === selectedClassAndParalel.kelas && (selectedClassAndParalel.paralel === "Semua" || s.paralel === selectedClassAndParalel.paralel)
        )
      ),
    [siswaList, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel]
  );

  // Save confirmation notification
  const handleSaveAll = () => {
    if (isViewingArchive) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada kelas/rombel aktif untuk disimpan.", "warning");
      return;
    }
    if (activeItems.length < 2) {
      showAlert("Harap memilih minimal 2 indikator / dimensi per semester agar raport sah!", "warning");
      return;
    }
    
    // Explicit bulk recalculation of all descriptions in the table to make sure everything is completely aligned
    const bulkUpdates: Record<string, string> = {};
    filteredStudents.forEach(siswa => {
      const studentScores: Record<string, string> = {};
      activeItems.forEach(item => {
        studentScores[item.id] = getSiswaScore(siswa.id, item.id);
      });
      bulkUpdates[`${siswa.id}_P5_DESC`] = buildAutoDescription(siswa.nama, studentScores);
    });

    onUpdateSiswaEkstra(bulkUpdates);
    showAlert("Seluruh nilai kokurikuler, predikat penyesuaian kelas " + selectedClassAndParalel.kelas + ", dan deskripsi capaian siswa berhasil disimpan ke sistem.", "success");
    triggerSuccessLog("Seluruh data nilai Kokurikuler & 7KAIH tersimpan permanen.");
  };

  // Bulk Autofill to accelerate demo
  const handleAutofillDefault = () => {
    if (isViewingArchive) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada kelas/rombel aktif untuk diisi otomatis.", "warning");
      return;
    }
    if (activeItems.length === 0) {
      showAlert("Harap pilih minimal 1-2 dimensi/kebiasaan terlebih dahulu!", "warning");
      return;
    }
    const defaultGrade = isLowerClass ? "BSH" : "B";

    const bulkUpdates: Record<string, string> = {};
    filteredStudents.forEach(siswa => {
      const studentScores: Record<string, string> = {};
      activeItems.forEach(item => {
        bulkUpdates[`${siswa.id}_KOKUR_VAL_${item.id}`] = defaultGrade;
        studentScores[item.id] = defaultGrade;
      });
      bulkUpdates[`${siswa.id}_P5_DESC`] = buildAutoDescription(siswa.nama, studentScores);
    });

    onUpdateSiswaEkstra(bulkUpdates);
    triggerSuccessLog("Bulk Autofill Predikat Default Berhasil Diterapkan & Tersimpan Otomatis.");
    showAlert(`Predikat default '${defaultGrade}' berhasil diisi dan disimpan otomatis untuk seluruh ${filteredStudents.length} siswa.`, "success");
  };

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="bg-emerald-900 text-white rounded-2xl border border-emerald-800 shadow-xl overflow-hidden p-6 relative">
        <div className="absolute right-0 top-0 opacity-10 p-5 select-none pointer-events-none">
          <Award className="w-56 h-56" />
        </div>
        
        <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[9px] uppercase font-bold tracking-widest bg-emerald-950 px-2.5 py-1 rounded text-emerald-400 font-mono border border-emerald-800">
                P5 & Perkembangan Karakter
              </span>
              <span className="text-[9px] uppercase font-bold tracking-widest bg-amber-950 px-2.5 py-1 rounded text-amber-400 font-mono border border-amber-900">
                Kelas {selectedClassAndParalel.kelas}
              </span>
            </div>
            <h1 className="text-xl font-bold font-display text-white">Input Nilai Kokurikuler (Dimensi Profil Lulusan & 7KAIH)</h1>
            <p className="text-xs text-emerald-100 max-w-2xl leading-relaxed">
              Tentukan beberapa dimensi atau kebiasaan 7KAIH (minimal 2 per semester) yang dinilai. Predikat otomatis disesuaikan berdasarkan rentang kelas siswa.
            </p>
          </div>

          {!isViewingArchive && (
            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              <span className="inline-flex items-center gap-1.5 bg-emerald-950/80 text-emerald-300 border border-emerald-700/70 px-2.5 py-1.5 rounded-xl text-[10px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Auto-Save Cloud Aktif
              </span>
              <button
                onClick={handleAutofillDefault}
                className="bg-emerald-800 hover:bg-emerald-700 text-white border border-emerald-700 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Isi masal semua nilai kosong dengan nilai Baik"
              >
                <Flame className="w-4 h-4 text-amber-400" /> Autofill Default ({isLowerClass ? "BSH" : "B"})
              </button>
              <button
                onClick={handleSaveAll}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer border border-emerald-400"
                title="Seluruh input sudah tersimpan otomatis. Klik jika ingin menghitung ulang deskripsi capaian semua siswa."
              >
                <Sparkles className="w-4 h-4 text-slate-950" /> Segarkan Deskripsi
              </button>
            </div>
          )}
        </div>
      </div>

      {isViewingArchive && (
        <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Sedang melihat arsip periode lalu (Mode Baca). Pemilihan indikator dan input nilai kokurikuler dinonaktifkan.</span>
        </div>
      )}

      {/* Checklist Config Selector Panel */}
      <div className="bg-white rounded-xl border border-emerald-200 p-5 shadow-xs space-y-4">
        {/* Dimensions Profile Select */}
        <div className="space-y-2">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5 font-display">
            <span className="bg-emerald-100 text-emerald-800 rounded-full w-5 h-5 flex items-center justify-center text-xs">1</span>
            Pilih Dimensi Profil Lulusan yang dinilai Semester ini:
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            {DIMENSI_ITEMS.map(item => {
              const isActive = selectedDims.includes(item.id);
              return (
                <button
                  key={item.id}
                  disabled={isViewingArchive}
                  onClick={() => toggleDimensi(item.id)}
                  type="button"
                  className={`p-2.5 rounded-lg text-left text-xs font-semibold border transition-all flex items-center gap-2 disabled:opacity-65 disabled:cursor-not-allowed ${
                    isActive
                      ? "bg-emerald-50/70 border-emerald-500 text-emerald-900 shadow-xs"
                      : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center border transition-all ${
                    isActive ? "bg-emerald-500 border-emerald-600 text-white" : "border-slate-300 bg-white"
                  }`}>
                    {isActive && <CheckCircle2 className="w-3.5 h-3.5 text-white stroke-[3.5]" />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 7KAIH Select */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5 font-display">
            <span className="bg-amber-100 text-amber-800 rounded-full w-5 h-5 flex items-center justify-center text-xs">2</span>
            Pilih 7KAIH (7 Kebiasaan Anak Indonesia Hebat) yang dinilai Semester ini:
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            {KAIH_ITEMS.map(item => {
              const isActive = selectedKaih.includes(item.id);
              return (
                <button
                  key={item.id}
                  disabled={isViewingArchive}
                  onClick={() => toggleKaih(item.id)}
                  type="button"
                  className={`p-2.5 rounded-lg text-left text-xs font-semibold border transition-all flex items-center gap-2 disabled:opacity-65 disabled:cursor-not-allowed ${
                    isActive
                      ? "bg-amber-50/70 border-amber-500 text-amber-900 shadow-xs"
                      : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center border transition-all ${
                    isActive ? "bg-amber-500 border-amber-600 text-white" : "border-slate-300 bg-white"
                  }`}>
                    {isActive && <CheckCircle2 className="w-3.5 h-3.5 text-white stroke-[3.5]" />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Requirements status notice */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="w-4 h-4 text-emerald-600" />
            <span className="font-semibold text-slate-700">
              Terpilih: <strong className="text-emerald-700 font-extrabold text-sm">{activeItems.length}</strong> indikator aktif
            </span>
            {activeItems.length < 2 ? (
              <span className="text-rose-600 bg-rose-50 rounded px-2.5 py-0.5 font-bold inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-rose-600" /> Minimal pilih 2 indikator untuk memvalidasi raport!
              </span>
            ) : (
              <span className="text-emerald-700 bg-emerald-50 rounded px-2.5 py-0.5 font-bold inline-flex items-center gap-1 border border-emerald-100">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Syarat Minimal Terpenuhi
              </span>
            )}
          </div>
          <div className="text-[10px] text-zinc-500 leading-relaxed font-medium">
            💡 Pilih dimensi yang sesuai rencana kerja semesteran sekolah agar daftar kolom di bawah ringkas.
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden text-xs">
        {successMessage && (
          <div className="m-4 mb-0 p-3 bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-xl font-bold flex items-center gap-2 animate-fade-in">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            {successMessage}
          </div>
        )}

        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-sans">
            Tidak ada siswa terdaftar pada <b>Kelas {selectedClassAndParalel.kelas} ({selectedClassAndParalel.paralel})</b>.
          </div>
        ) : activeItems.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-sans border-2 border-dashed border-slate-200 rounded-xl m-4 flex flex-col justify-center items-center gap-2">
            <AlertTriangle className="w-10 h-10 text-amber-500" />
            <p className="font-bold text-slate-700">Tidak ada dimensi atau kebiasaan terpilih</p>
            <p className="text-xs text-slate-400">Silakan centang beberapa dimensi lulusan atau 7KAIH di atas untuk memulai penilaian.</p>
          </div>
        ) : (
          <div className="p-4">
            <div className="overflow-x-auto border border-slate-200 rounded-lg bg-zinc-50/20">
              <table className="w-full text-left border-collapse min-w-[800px]">
                <thead className="bg-[#f0f5fa] text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  {/* Master header row */}
                  <tr>
                    <th rowSpan={2} className="px-4 py-3 w-10 text-center border-r border-slate-200 font-bold">No</th>
                    <th rowSpan={2} className="px-4 py-3 w-56 border-r border-slate-200 font-bold">Nama Siswa</th>
                    <th colSpan={activeItems.length} className="px-4 py-1.5 text-center bg-slate-100 border-r border-slate-200 border-b border-slate-200 font-extrabold text-indigo-900 text-xs tracking-wide">
                      Predikat ({isLowerClass ? "MB/SB/BSH/SAB" : "SB/B/C/PB"})
                    </th>
                    <th rowSpan={2} className="px-4 py-3 w-96 font-extrabold text-slate-800">Deskripsi Capaian Otomatis (Dapat Diedit Manual)</th>
                  </tr>
                  {/* Active items subheaders */}
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-zinc-600">
                    {activeItems.map((item, idx) => (
                      <th
                        key={item.id}
                        className={`px-2.5 py-2 text-center w-36 border-r border-slate-200 font-bold truncate`}
                        title={item.label}
                      >
                        {item.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white font-semibold text-xs text-slate-700">
                  {filteredStudents.map((siswa, idx) => {
                    const descKey = `${siswa.id}_P5_DESC`;
                    const descVal = siswaEkstra[descKey] || "";

                    return (
                      <tr key={siswa.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3 text-center border-r border-slate-200 font-mono text-zinc-400">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-200 font-bold text-slate-800 uppercase">
                          <div>{siswa.nama}</div>
                          <div className="text-[9px] font-bold text-slate-400 uppercase">NIS: {siswa.nis || "-"}</div>
                        </td>

                        {/* Direct Select Inputs for selected dimensions / KAIH items */}
                        {activeItems.map(item => {
                          const scoreVal = getSiswaScore(siswa.id, item.id);

                          return (
                            <td key={item.id} className="px-2 py-2.5 border-r border-slate-200 text-center">
                              {isLowerClass ? (
                                <select
                                  disabled={isViewingArchive}
                                  className={`w-full text-[11px] font-bold rounded-md border py-1.5 px-1 outline-none text-center transition-colors disabled:opacity-75 disabled:cursor-not-allowed ${
                                    scoreVal === "MB" ? "bg-red-50 border-red-200 text-red-700 font-extrabold" :
                                    scoreVal === "SB" ? "bg-amber-50 border-amber-200 text-amber-700 font-extrabold" :
                                    scoreVal === "BSH" ? "bg-sky-50 border-sky-200 text-sky-700 font-extrabold" :
                                    scoreVal === "SAB" ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-extrabold" :
                                    "bg-white border-slate-200 text-slate-500"
                                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                                  value={scoreVal}
                                  onChange={e => handleScoreChange(siswa.id, item.id, e.target.value)}
                                >
                                  <option value="">-</option>
                                  <option value="MB">MB (Mulai Berkembang)</option>
                                  <option value="SB">SB (Sedang Berkembang)</option>
                                  <option value="BSH">BSH (Berkembang Sesuai Harapan)</option>
                                  <option value="SAB">SAB (Sangat Berkembang)</option>
                                </select>
                              ) : (
                                <select
                                  disabled={isViewingArchive}
                                  className={`w-full text-[11px] font-bold rounded-md border py-1.5 px-1 outline-none text-center transition-colors disabled:opacity-75 disabled:cursor-not-allowed ${
                                    scoreVal === "SB" ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-extrabold" :
                                    scoreVal === "B" ? "bg-sky-50 border-sky-200 text-sky-700 font-extrabold" :
                                    scoreVal === "C" ? "bg-amber-50 border-amber-200 text-amber-700 font-extrabold" :
                                    scoreVal === "PB" ? "bg-red-50 border-red-200 text-red-700 font-extrabold" :
                                    "bg-white border-slate-200 text-slate-500"
                                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                                  value={scoreVal}
                                  onChange={e => handleScoreChange(siswa.id, item.id, e.target.value)}
                                >
                                  <option value="">-</option>
                                  <option value="SB">SB (Sangat Baik)</option>
                                  <option value="B">B (Baik)</option>
                                  <option value="C">C (Cukup)</option>
                                  <option value="PB">PB (Perlu Bimbingan)</option>
                                </select>
                              )}
                            </td>
                          );
                        })}

                        {/* Interactive automatic description editable field */}
                        <td className="px-3 py-2">
                          <textarea
                            rows={2}
                            disabled={isViewingArchive}
                            className="w-full rounded-md border border-slate-200 p-2 text-xs font-sans font-medium outline-none bg-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 transition-colors resize-y leading-relaxed disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            placeholder="Deskripsi kokurikuler akan ter-generate otomatis saat predikat diisi..."
                            value={descVal}
                            onChange={e => handleManualDescChange(siswa.id, e.target.value)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Manual Legend & Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-5 text-slate-600 uppercase tracking-wider text-[9px]">
        <div className="space-y-1.5">
          <span className="font-bold text-slate-700 text-[10px] block mb-1">Standardisasi Predikat Kokurikuler:</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5 leading-relaxed">
            <div className="space-y-1 bg-white p-2.5 rounded-lg border border-slate-100">
              <span className="font-extrabold text-emerald-800 text-[10px] block border-b border-slate-100 pb-0.5">KELAS I–III (LUMEN)</span>
              <div><strong className="text-red-700">MB</strong> = Mulai Berkembang</div>
              <div><strong className="text-amber-700">SB</strong> = Sedang Berkembang</div>
              <div><strong className="text-sky-700">BSH</strong> = Berkembang Sesuai Harapan</div>
              <div><strong className="text-emerald-700">SAB</strong> = Sangat Berkembang</div>
            </div>
            <div className="space-y-1 bg-white p-2.5 rounded-lg border border-slate-100">
              <span className="font-extrabold text-indigo-800 text-[10px] block border-b border-slate-100 pb-0.5">KELAS IV–VI (UPPER)</span>
              <div><strong className="text-emerald-700">SB</strong> = Sangat Baik</div>
              <div><strong className="text-sky-700">B</strong> = Baik</div>
              <div><strong className="text-amber-700">C</strong> = Cukup</div>
              <div><strong className="text-red-700">PB</strong> = Perlu Bimbingan</div>
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <span className="font-bold text-slate-700 text-[10px] block mb-1">Panduan Operator Guru Kelas:</span>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            1. <strong>Tinggal Memilih:</strong> Centang/matikan kotak cek pilihan Dimensi Profil Lulusan atau poin kegiatan 7KAIH untuk menyembunyikan atau menyisipkan kolom penilaian di tabel secara dinamis.
          </p>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            2. <strong>Minimal 2 Indikator:</strong> Setiap semester direkomendasikan mengukur minimal 2 aspek secara konsisten agar deskripsi capaian rapor memiliki bobot komparatif yang memadai.
          </p>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            3. <strong>Keluwesan Deskripsi:</strong> Text deskripsi capaian di-generate secara asri dan otomatis mengikuti pilihan nilai yang diinput. Jika diperlukan, ketik langsung pada kotak deskripsi untuk menambahkan detail catatan personal Anda.
          </p>
        </div>
      </div>
    </div>
  );
}
