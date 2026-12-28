import React, { useEffect, useState } from "react";
import { Mapel, TP, Sekolah, formatKelasLabel, getKelasListForJenjang, getMapelForKelas, isMapelLocked, getFaseFromKelas, normalizeJenjang, normalizeKelasCode, normalizeSemesterNumber } from "../types";
import { BookOpen, Layers, Plus, Edit2, Trash2, Check, X, Bookmark, Lock, Upload, Download, AlertCircle, Sparkles, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import { showAlert, showConfirm } from "../utils/uiFeedback";

interface MapelDanTPProps {
  sekolah: Sekolah;
  onUpdateSekolah: (sekolah: Sekolah) => void;
  mapelList: Mapel[];
  tpList: TP[];
  onAddMapel: (mapel: Omit<Mapel, "id">, targetKelas?: string) => void;
  onEditMapel: (mapel: Mapel) => void;
  onDeleteMapel: (id: string, targetKelas?: string) => void;
  onAddTP: (tp: Omit<TP, "id">) => void;
  onBulkAddTP?: (tps: Omit<TP, "id">[]) => void;
  onEditTP: (tp: TP) => void;
  onDeleteTP: (id: string) => void;
  activeKelas: string;
  isViewingArchive?: boolean;
  authToken?: string;
}

export default function MapelDanTP({
  sekolah,
  onUpdateSekolah,
  mapelList,
  tpList,
  onAddMapel,
  onEditMapel,
  onDeleteMapel,
  onAddTP,
  onBulkAddTP,
  onEditTP,
  onDeleteTP,
  activeKelas,
  isViewingArchive = false,
  authToken
}: MapelDanTPProps) {
  const [activeTab, setActiveTab] = useState<"mapel" | "tp">("mapel");
  const effectiveJenjang = normalizeJenjang(sekolah.jenjang);
  const validGrades = getKelasListForJenjang(effectiveJenjang);
  const defaultGrade = validGrades.includes(activeKelas) ? activeKelas : (validGrades[0] || "I");
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(defaultGrade);

  // Mapel Local state
  const [isAddingMapel, setIsAddingMapel] = useState(false);
  const [editingMapelId, setEditingMapelId] = useState<string | null>(null);
  const [mapelForm, setMapelForm] = useState<Omit<Mapel, "id">>({
    kode: "",
    nama: "",
    tipe: "Umum",
    kktp: 75
  });
  const [editMapelForm, setEditMapelForm] = useState<Mapel>({
    id: "",
    kode: "",
    nama: "",
    tipe: "Umum",
    kktp: 75
  });

  // TP Local state
  const [isAddingTP, setIsAddingTP] = useState(false);
  const [editingTPId, setEditingTPId] = useState<string | null>(null);
  const [tpForm, setTpForm] = useState<Omit<TP, "id">>({
    kelas: "V",
    mapelId: "",
    kode: "TP1",
    deskripsi: ""
  });
  const [editTpForm, setEditTpForm] = useState<TP>({
    id: "",
    kelas: "V",
    mapelId: "",
    kode: "",
    deskripsi: ""
  });

  // Generator TP (CP 046/2025) modal state
  const [isGenModalOpen, setIsGenModalOpen] = useState(false);
  const [genKelas, setGenKelas] = useState<string>(defaultGrade);
  const [genMapelId, setGenMapelId] = useState<string>("");
  const [genSemester, setGenSemester] = useState<"1" | "2">(normalizeSemesterNumber(sekolah.semester));
  const [genJumlahTp, setGenJumlahTp] = useState<number>(4);
  const [genFokusMateri, setGenFokusMateri] = useState<string>("");
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState<string>("");
  const [genCpNote, setGenCpNote] = useState<string>("");
  const [genDrafts, setGenDrafts] = useState<Array<{ id: string; selected: boolean; kode: string; deskripsi: string; elemen?: string }>>([]);

  useEffect(() => {
    if (validGrades.includes(activeKelas)) {
      setSelectedClassFilter(activeKelas);
      if (!isAddingTP) {
        setTpForm(prev => ({ ...prev, kelas: activeKelas }));
      }
    } else if (validGrades[0] && !validGrades.includes(selectedClassFilter)) {
      setSelectedClassFilter(validGrades[0]);
    }
  }, [activeKelas, effectiveJenjang]);

  const openGeneratorModal = () => {
    const kls = validGrades.includes(selectedClassFilter) ? selectedClassFilter : (validGrades[0] || "I");
    const available = getMapelForKelas(mapelList, kls, effectiveJenjang);
    setGenKelas(kls);
    setGenMapelId(available[0]?.id || "");
    setGenSemester(normalizeSemesterNumber(sekolah.semester));
    setGenJumlahTp(4);
    setGenFokusMateri("");
    setGenError("");
    setGenCpNote("");
    setGenDrafts([]);
    setIsGenModalOpen(true);
  };

  const handleGenerateTpDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMapel = mapelList.find(m => m.id === genMapelId);
    if (!targetMapel) {
      setGenError("Silakan pilih mata pelajaran terlebih dahulu.");
      return;
    }
    setGenLoading(true);
    setGenError("");
    setGenCpNote("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch("/api/gemini-generate-tp", {
        method: "POST",
        headers,
        body: JSON.stringify({
          mapelNama: targetMapel.nama,
          mapelKode: targetMapel.kode,
          kelas: genKelas,
          jenjang: effectiveJenjang,
          semester: genSemester,
          jumlahTp: genJumlahTp,
          fokusMateri: genFokusMateri.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status === "error") {
        setGenError(data.message || "Gagal menyusun draft TP dari CP 046/2025.");
        return;
      }
      const existingCount = tpList.filter(
        t => t.kelas === genKelas && t.mapelId === genMapelId && normalizeSemesterNumber(t.semester || "1") === genSemester
      ).length;
      const drafts = Array.isArray(data.tps)
        ? data.tps.map((item: any, idx: number) => ({
            id: `draft_${Date.now()}_${idx}`,
            selected: true,
            kode: `TP${existingCount + idx + 1}`,
            deskripsi: String(item?.deskripsi || "").trim(),
            elemen: String(item?.elemen || "").trim()
          }))
        : [];
      setGenCpNote(String(data.cpNote || ""));
      setGenDrafts(drafts);
      if (drafts.length === 0) {
        setGenError("Belum ada draft TP yang dihasilkan. Coba ubah fokus materi atau ulangi.");
      }
    } catch {
      setGenError("Tidak dapat terhubung ke server untuk menyusun TP.");
    } finally {
      setGenLoading(false);
    }
  };

  const handleSaveGeneratedTps = () => {
    const selected = genDrafts.filter(d => d.selected && d.deskripsi.trim().length > 0);
    if (selected.length === 0) {
      setGenError("Pilih minimal satu draft TP dengan deskripsi yang tidak kosong.");
      return;
    }
    const payload: Omit<TP, "id">[] = selected.map((d, idx) => ({
      kelas: genKelas,
      mapelId: genMapelId,
      kode: (d.kode.trim() || `TP${idx + 1}`).toUpperCase(),
      deskripsi: d.deskripsi.trim(),
      semester: genSemester
    }));
    if (onBulkAddTP) {
      onBulkAddTP(payload);
    } else {
      payload.forEach(item => onAddTP(item));
    }
    setSelectedClassFilter(genKelas);
    setIsGenModalOpen(false);
    showAlert(`${payload.length} Tujuan Pembelajaran berhasil disimpan ke Kelas ${genKelas} (Semester ${genSemester === "2" ? "2 Genap" : "1 Ganjil"}).`, "success");
  };

  const clampKktp = (val: unknown): number => {
    const parsed = Number(val);
    if (!Number.isFinite(parsed)) return 75;
    return Math.max(0, Math.min(100, Math.round(parsed)));
  };

  // Submit Handlers
  const handleMapelAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanKode = mapelForm.kode.trim().toUpperCase();
    const cleanNama = mapelForm.nama.trim();
    if (!cleanKode || !cleanNama) {
      showAlert("Kode dan Nama Mata Pelajaran wajib diisi.", "warning");
      return;
    }
    const visibleClassMapels = getMapelForKelas(mapelList, activeKelas, effectiveJenjang);
    if (visibleClassMapels.some(m => m.kode.trim().toUpperCase() === cleanKode)) {
      showAlert(`Kode Mata Pelajaran "${cleanKode}" sudah terdaftar.`, "warning");
      return;
    }
    onAddMapel(
      {
        ...mapelForm,
        kode: cleanKode,
        nama: cleanNama,
        kktp: clampKktp(mapelForm.kktp)
      },
      activeKelas
    );
    setMapelForm({ kode: "", nama: "", tipe: "Umum", kktp: 75 });
    setIsAddingMapel(false);
  };

  const handleMapelEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const existing = mapelList.find(m => m.id === editMapelForm.id);
    const origKode = existing ? existing.kode : editMapelForm.kode;
    const locked = isMapelLocked(origKode, effectiveJenjang);
    const cleanKode = locked ? origKode.trim().toUpperCase() : editMapelForm.kode.trim().toUpperCase();
    const cleanNama = editMapelForm.nama.trim();
    if (!cleanKode || !cleanNama) {
      showAlert("Kode dan Nama Mata Pelajaran tidak boleh kosong.", "warning");
      return;
    }
    if (mapelList.some(m => m.id !== editMapelForm.id && m.kode.trim().toUpperCase() === cleanKode)) {
      showAlert(`Kode Mata Pelajaran "${cleanKode}" sudah digunakan oleh mapel lain.`, "warning");
      return;
    }
    onEditMapel({
      ...editMapelForm,
      kode: cleanKode,
      nama: cleanNama,
      kktp: clampKktp(editMapelForm.kktp)
    });
    setEditingMapelId(null);
  };

  const handleTPAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const classMapels = getMapelForKelas(mapelList, tpForm.kelas, effectiveJenjang);
    const resolvedMapelId = classMapels.some(m => m.id === tpForm.mapelId)
      ? tpForm.mapelId
      : (classMapels[0]?.id || "");
    const cleanKode = tpForm.kode.trim().toUpperCase();
    const cleanDesc = tpForm.deskripsi.trim();

    if (!resolvedMapelId) {
      showAlert(`Tidak ada mata pelajaran yang tersedia untuk Kelas ${tpForm.kelas}.`, "warning");
      return;
    }
    if (!cleanKode || !cleanDesc) {
      showAlert("Kode TP dan Deskripsi TP wajib diisi.", "warning");
      return;
    }

    onAddTP({
      kelas: tpForm.kelas,
      mapelId: resolvedMapelId,
      kode: cleanKode,
      deskripsi: cleanDesc
    });
    setTpForm({
      kelas: tpForm.kelas,
      mapelId: resolvedMapelId,
      kode: `TP${tpList.filter(t => t.kelas === tpForm.kelas && t.mapelId === resolvedMapelId).length + 2}`,
      deskripsi: ""
    });
    setIsAddingTP(false);
  };

  const handleTPEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanKode = editTpForm.kode.trim().toUpperCase();
    const cleanDesc = editTpForm.deskripsi.trim();
    if (!cleanKode || !cleanDesc) {
      showAlert("Kode TP dan Deskripsi TP tidak boleh kosong.", "warning");
      return;
    }
    onEditTP({
      ...editTpForm,
      kode: cleanKode,
      deskripsi: cleanDesc
    });
    setEditingTPId(null);
  };

  // Excel & Clean State
  const [isImportingTP, setIsImportingTP] = useState(false);
  const [tpFeedback, setTpFeedback] = useState<string | null>(null);

  // Download Sample TP Template
  const handleDownloadTPTemplate = () => {
    const sampleData = [
      {
        "Kelas": "V",
        "Kode Mapel": "PP",
        "Kode TP": "TP1",
        "Deskripsi TP": "Menganalisis penerapan nilai-nilai Pancasila dalam kehidupan sehari-hari."
      },
      {
        "Kelas": "V",
        "Kode Mapel": "MTK",
        "Kode TP": "TP1",
        "Deskripsi TP": "Menjelaskan dan melakukan penjumlahan pecahan penyebut berbeda."
      },
      {
        "Kelas": "V",
        "Kode Mapel": "IPAS",
        "Kode TP": "TP1",
        "Deskripsi TP": "Menyusun peta konsep siklus air dan dampaknya bagi lingkungan hidup."
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Template_TP");
    
    worksheet["!cols"] = [
      { wch: 10 }, // Kelas
      { wch: 15 }, // Kode Mapel
      { wch: 15 }, // Kode TP
      { wch: 70 }  // Deskripsi TP
    ];

    const excelBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const blob = new Blob([excelBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Template_Import_TP.xlsx";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Upload and parse Excel
  const handleUploadTPExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewingArchive) {
      e.target.value = "";
      return;
    }
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        
        const rawRows = XLSX.utils.sheet_to_json<any>(worksheet);
        if (rawRows.length === 0) {
          showAlert("File Excel kosong atau format kolom tidak sesuai.", "warning");
          return;
        }

        const batchTPs: Omit<TP, "id">[] = [];
        const existingKeys = new Set(tpList.map(t => `${t.kelas}::${t.mapelId}::${t.kode.trim().toUpperCase()}`));
        let skippedCount = 0;
        const invalidMapels: string[] = [];

        const normalizeImportKelas = (raw: unknown): string | null => {
          const cleaned = String(raw ?? "")
            .trim()
            .toUpperCase()
            .replace(/^KELAS\s+/i, "")
            .replace(/[^A-Z0-9]/g, "");
          const arabicToRoman: Record<string, string> = {
            "1": "I",
            "2": "II",
            "3": "III",
            "4": "IV",
            "5": "V",
            "6": "VI"
          };
          const normalized = normalizeKelasCode(cleaned);
          return validGrades.includes(normalized) ? normalized : null;
        };

        rawRows.forEach((row: any) => {
          const rawKelas = row["Kelas"] || row["kelas"] || row["JENJANG"] || "";
          const rawKodeMapel = row["Kode Mapel"] || row["kode mapel"] || row["Kode_Mapel"] || row["KODE MAPEL"] || "";
          const rawKodeTP = row["Kode TP"] || row["kode tp"] || row["Kode_TP"] || row["KODE TP"] || "";
          const rawDesc = row["Deskripsi TP"] || row["deskripsi tp"] || row["Deskripsi"] || row["DESKRIPSI"] || "";

          const kelasStr = normalizeImportKelas(rawKelas);
          const kodeMapelStr = String(rawKodeMapel).trim().toUpperCase();
          const kodeTpStr = String(rawKodeTP).trim().toUpperCase();
          const descStr = String(rawDesc).trim();

          if (!kelasStr || !kodeMapelStr || !kodeTpStr || !descStr) {
            skippedCount++;
            return;
          }

          const validClassMapels = getMapelForKelas(mapelList, kelasStr, effectiveJenjang);
          const foundMapel = validClassMapels.find(m => m.kode.toUpperCase() === kodeMapelStr);
          if (!foundMapel) {
            skippedCount++;
            const label = `${kodeMapelStr} (Kls ${kelasStr})`;
            if (!invalidMapels.includes(label)) {
              invalidMapels.push(label);
            }
            return;
          }

          const dupKey = `${kelasStr}::${foundMapel.id}::${kodeTpStr}`;
          if (existingKeys.has(dupKey)) {
            skippedCount++;
            return;
          }
          existingKeys.add(dupKey);

          batchTPs.push({
            kelas: kelasStr,
            mapelId: foundMapel.id,
            kode: kodeTpStr,
            deskripsi: descStr
          });
        });

        if (batchTPs.length > 0) {
          if (onBulkAddTP) {
            onBulkAddTP(batchTPs);
          } else {
            batchTPs.forEach(t => onAddTP(t));
          }
        }

        const addedCount = batchTPs.length;
        let feedbackMsg = `Berhasil mengimport ${addedCount} Tujuan Pembelajaran (TP) baru!`;
        if (skippedCount > 0) {
          feedbackMsg += ` Dilewati: ${skippedCount} baris data (duplikat atau kolom kelas/mapel/TP belum valid).`;
        }
        if (invalidMapels.length > 0) {
          feedbackMsg += ` Kode mapel tidak berlaku/tidak dikenal: ${invalidMapels.join(", ")}`;
        }

        setTpFeedback(feedbackMsg);
        setTimeout(() => setTpFeedback(null), 8000);
        showAlert(
          `Sukses mengimport ${addedCount} TP baru!${skippedCount > 0 ? ` (${skippedCount} baris dilewati)` : ""}`,
          addedCount > 0 ? "success" : "warning"
        );
      } catch (err) {
        console.error(err);
        showAlert("Gagal membaca file Excel. Pastikan file valid.", "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      e.target.value = "";
      showAlert("Gagal membaca file Excel TP.", "error");
    };
    reader.readAsArrayBuffer(file);
  };

  const getOrphanedTPs = () => {
    return tpList.filter(tp => {
      const associatedMapel = mapelList.find(m => m.id === tp.mapelId);
      if (!associatedMapel) return true; 
      
      if (effectiveJenjang === "SD" && associatedMapel.kode.toUpperCase() === "IPS") return true;

      const validMapelsOfClass = getMapelForKelas(mapelList, tp.kelas, effectiveJenjang);
      const isValid = validMapelsOfClass.some(m => m.id === tp.mapelId);
      return !isValid;
    });
  };

  const orphanedTPs = getOrphanedTPs();

  const handleCleanOrphanedTPs = async () => {
    if (isViewingArchive) return;
    if (orphanedTPs.length === 0) {
      showAlert("Tidak ditemukan Tujuan Pembelajaran (TP) yang yatim atau tidak terpakai.", "info");
      return;
    }
    const ok = await showConfirm(
      `Hapus massal ${orphanedTPs.length} TP yang tidak terpakai (seperti TP IPS atau TP yang mata pelajarannya sudah dihapus)?`,
      {
        title: "Bersihkan TP Tidak Terpakai",
        confirmLabel: "Bersihkan",
        danger: true
      }
    );
    if (ok) {
      orphanedTPs.forEach(tp => {
        onDeleteTP(tp.id);
      });
      showAlert(`Berhasil menghapus seluruh ${orphanedTPs.length} TP tidak terpakai!`, "success");
    }
  };

  const filteredTPs = tpList.filter(t => t.kelas === selectedClassFilter);

  return (
    <div className="space-y-6 text-xs">
      {/* Sub tabs selector */}
      <div className="flex gap-2 border-b border-slate-200 pb-px">
        <button
          onClick={() => setActiveTab("mapel")}
          className={`px-4 py-2 font-bold cursor-pointer transition-all border-b-2 text-xs uppercase tracking-wider ${
            activeTab === "mapel"
              ? "border-sky-600 text-sky-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          1. Daftar Mata Pelajaran
        </button>
        <button
          onClick={() => setActiveTab("tp")}
          className={`px-4 py-2 font-bold cursor-pointer transition-all border-b-2 text-xs uppercase tracking-wider ${
            activeTab === "tp"
              ? "border-sky-600 text-sky-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          2. Tujuan Pembelajaran (TP)
        </button>
      </div>

      {isViewingArchive && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Sedang melihat arsip periode lalu (Mode Baca). Penambahan, pengeditan, impor, dan penghapusan Mapel atau Tujuan Pembelajaran dinonaktifkan.</span>
        </div>
      )}

      {activeTab === "mapel" ? (
        <div className="space-y-4">
          {/* Panel Pilihan Seni Budaya (PBM) */}
          <div id="seni-budaya-select-panel" className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
            <div className="space-y-0.5">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" />
                Pilihan Seni Budaya (PBM)
              </h4>
              <p className="text-[10px] text-slate-400 leading-tight">
                Pilih fokus seni budaya yang diajarkan pada tahun pelajaran aktif untuk dicantumkan di rapor Merdeka.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Fokus Seni Berjalan:</span>
              <select
                id="seni-budaya-select"
                disabled={isViewingArchive}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-indigo-700 bg-white cursor-pointer hover:border-indigo-500 outline-none text-xs min-w-[160px] disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                value={sekolah.selectedSeniBudaya || "Seni Rupa"}
                onChange={e => {
                  if (isViewingArchive) return;
                  onUpdateSekolah({
                    ...sekolah,
                    selectedSeniBudaya: e.target.value
                  });
                }}
              >
                <option value="Seni Musik">Seni Musik</option>
                <option value="Seni Rupa">Seni Rupa</option>
                <option value="Seni Tari">Seni Tari</option>
                <option value="Seni Teater">Seni Teater</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <div>
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 font-display">
                <BookOpen className="w-4 h-4 text-sky-600" />
                Matriks Mata Pelajaran Sekolah Dasar
              </h3>
              <p className="text-[10px] text-slate-500">Mendukung muatan umum, muatan lokal, dan penyesuaian multi-religi agama otomatis.</p>
            </div>
            {!isViewingArchive && !isAddingMapel && (
              <button
                onClick={() => setIsAddingMapel(true)}
                className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer transition-all uppercase tracking-wider text-[10px]"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Mapel
              </button>
            )}
          </div>

          <div className="p-4 space-y-4">
            {isAddingMapel && (
              <form onSubmit={handleMapelAdd} className="bg-sky-50/40 p-4 rounded-xl border border-sky-100 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-sky-900 text-[11px] uppercase tracking-wider">Tambah Mata Pelajaran</span>
                  <button type="button" onClick={() => setIsAddingMapel(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kode Mapel</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. PP"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-sky-500 font-mono uppercase"
                      value={mapelForm.kode}
                      onChange={e => setMapelForm({ ...mapelForm, kode: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Mata Pelajaran</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Pendidikan Pancasila"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-sky-500 font-semibold"
                      value={mapelForm.nama}
                      onChange={e => setMapelForm({ ...mapelForm, nama: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tipe Kelompok Mapel</label>
                    <select
                      className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-sky-500"
                      value={mapelForm.tipe}
                      onChange={e => setMapelForm({ ...mapelForm, tipe: e.target.value as any })}
                    >
                      <option value="Umum">Muatan Umum (Wajib)</option>
                      <option value="Agama">Muatan Agama (Multi-Religi)</option>
                      <option value="Muatan Lokal">Muatan Lokal (Kedaerahan)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Ambang KKTP</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      placeholder="e.g. 75"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-sky-500 font-semibold font-mono"
                      value={mapelForm.kktp}
                      onChange={e => setMapelForm({ ...mapelForm, kktp: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="flex justify-end pr-1">
                  <button type="submit" className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-4 py-1.5 rounded cursor-pointer">
                    Simpan Mapel
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-mono">Kode Mapel</th>
                    <th className="px-4 py-2.5">Nama Mata Pelajaran</th>
                    <th className="px-4 py-2.5 text-center">Tipe / Kelompok</th>
                    <th className="px-4 py-2.5 text-center">Ambang KKTP</th>
                    <th className="px-4 py-2.5 text-right pr-6">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {getMapelForKelas(mapelList, activeKelas, effectiveJenjang).map(mapel => (
                    <tr key={mapel.id} className="hover:bg-slate-50/50 transition-all">
                      {editingMapelId === mapel.id ? (
                        <td colSpan={5} className="p-3 bg-amber-50/40">
                          <form onSubmit={handleMapelEdit} className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div>
                              <input
                                type="text"
                                required
                                disabled={isMapelLocked(mapel.kode, effectiveJenjang)}
                                title={isMapelLocked(mapel.kode, effectiveJenjang) ? "Kode mapel wajib tidak dapat diubah" : undefined}
                                className={`w-full rounded border border-slate-300 px-2 py-1 font-mono uppercase text-xs ${
                                  isMapelLocked(mapel.kode, effectiveJenjang) ? "bg-slate-100 text-slate-500 cursor-not-allowed" : "bg-white"
                                }`}
                                value={editMapelForm.kode}
                                onChange={e => setEditMapelForm({ ...editMapelForm, kode: e.target.value })}
                              />
                            </div>
                            <div>
                              <input
                                type="text"
                                required
                                className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-semibold text-xs"
                                value={editMapelForm.nama}
                                onChange={e => setEditMapelForm({ ...editMapelForm, nama: e.target.value })}
                              />
                            </div>
                            <div>
                              <select
                                className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                                value={editMapelForm.tipe}
                                onChange={e => setEditMapelForm({ ...editMapelForm, tipe: e.target.value as any })}
                              >
                                <option value="Umum">Umum</option>
                                <option value="Agama">Agama</option>
                                <option value="Muatan Lokal">Muatan Lokal</option>
                              </select>
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                required
                                className="w-full min-w-[65px] rounded border border-slate-300 px-2 py-1 bg-white text-xs font-semibold font-mono"
                                value={editMapelForm.kktp !== undefined ? editMapelForm.kktp : 75}
                                onChange={e => setEditMapelForm({ ...editMapelForm, kktp: Number(e.target.value) })}
                              />
                              <button type="submit" className="bg-emerald-600 text-white p-1.5 rounded hover:bg-emerald-700 cursor-pointer flex-shrink-0">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => setEditingMapelId(null)} className="bg-slate-500 text-white p-1.5 rounded hover:bg-slate-600 cursor-pointer flex-shrink-0">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </form>
                        </td>
                      ) : (
                        <>
                          <td className="px-4 py-3 font-mono font-bold text-slate-700 uppercase">{mapel.kode}</td>
                          <td className="px-4 py-3 text-slate-800 font-semibold">{mapel.nama}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2.5 py-0.5 rounded text-[9px] font-bold ${
                              mapel.tipe === "Umum" ? "bg-slate-100 text-slate-700" :
                              mapel.tipe === "Agama" ? "bg-emerald-100 text-emerald-800" :
                              "bg-indigo-100 text-indigo-800"
                            }`}>
                              {mapel.tipe}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-slate-700 font-mono text-xs">
                            <span className="bg-slate-100 py-0.5 px-2 rounded-md border border-slate-200">
                              {mapel.kktp !== undefined ? mapel.kktp : 75}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right pr-6">
                            {isViewingArchive ? (
                              <span className="inline-flex px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                Mode Baca
                              </span>
                            ) : (
                              <>
                                <button
                                  onClick={() => {
                                    setEditMapelForm({
                                      ...mapel,
                                      kktp: mapel.kktp !== undefined ? mapel.kktp : 75
                                    });
                                    setEditingMapelId(mapel.id);
                                  }}
                                  className="text-indigo-600 hover:text-indigo-800 font-bold mr-3 inline-flex items-center"
                                >
                                  <Edit2 className="w-3 h-3 inline mr-0.5" /> Edit
                                </button>
                                {isMapelLocked(mapel.kode, effectiveJenjang) ? (
                                  <button
                                    disabled
                                    type="button"
                                    className="text-slate-400 bg-transparent font-medium text-xs cursor-not-allowed inline-flex items-center opacity-70 select-none"
                                    title="Mata pelajaran wajib Kurikulum Merdeka tidak dapat dihapus demi kestabilan data rapor"
                                  >
                                    <Lock className="w-2.5 h-2.5 inline mr-0.5" /> Terkunci
                                  </button>
                                ) : (
                                  <button
                                    onClick={async () => {
                                      const isKoding =
                                        mapel.kode.trim().toUpperCase() === "KODING" ||
                                        mapel.nama.toLowerCase().includes("koding");
                                      const confirmMsg = isKoding
                                        ? `Hapus mata pelajaran ${mapel.nama} untuk Kelas ${activeKelas}? Ini akan menghapus TP dan nilai Kelas ${activeKelas} yang bersangkutan.`
                                        : `Hapus mata pelajaran ${mapel.nama}? Ini akan menghapus TP yang bersangkutan.`;
                                      if (await showConfirm(confirmMsg, { title: "Hapus Mata Pelajaran", confirmLabel: "Hapus", danger: true })) {
                                        onDeleteMapel(mapel.id, activeKelas);
                                      }
                                    }}
                                    className="text-red-600 hover:text-red-800 font-bold"
                                  >
                                    <Trash2 className="w-3 h-3 inline mr-0.5" /> Hapus
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-emerald-50 rounded-lg p-3 text-emerald-950/80 leading-normal text-[10px] border border-emerald-100 flex items-start gap-2">
              <span className="font-bold">Info Multi-Religi:</span>
              <span>
                <b>Mapel Agama</b> di Kurikulum Merdeka diisikan sebagai 1 kode mapel "PAIBP". Di laporan nilai raport, mata pelajaran ini otomatis dicetak sesuai dengan Pilihan Agama dari tiap peserta didik (contoh: "Pendidikan Agama Katolik & BP" untuk siswa beragama Katolik) untuk fleksibilitas administrasi.
              </span>
            </div>
          </div>
        </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-4 items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-3">
              <div className="flex self-center bg-indigo-50 border border-indigo-200 rounded px-1.5 py-0.5 text-indigo-700 text-[10px] font-bold">
                Tujuan Pembelajaran · Smt {sekolah.semester || "1 (Ganjil)"}
              </div>
              <div>
                <span className="text-slate-500 font-semibold block">Saring berdasarkan Jenjang Kelas:</span>
                <div className="flex gap-1 mt-1">
                  {validGrades.map(kls => (
                    <button
                      key={kls}
                      onClick={() => setSelectedClassFilter(kls)}
                      className={`px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-all border ${
                        selectedClassFilter === kls
                          ? "bg-slate-800 border-slate-800 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {formatKelasLabel(kls, effectiveJenjang)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {!isViewingArchive && !isAddingTP && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openGeneratorModal}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all uppercase tracking-wider text-[10px] shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Generator TP (CP 046/2025)
                </button>
                <button
                  onClick={() => {
                    const filteredMapels = getMapelForKelas(mapelList, selectedClassFilter, effectiveJenjang);
                    const firstMapelId = filteredMapels[0]?.id || "";
                    setTpForm({
                      ...tpForm,
                      kelas: selectedClassFilter,
                      mapelId: firstMapelId,
                      kode: `TP${tpList.filter(t => t.kelas === selectedClassFilter && t.mapelId === firstMapelId).length + 1}`
                    });
                    setIsAddingTP(true);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer transition-all uppercase tracking-wider text-[10px]"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah TP Kelas {selectedClassFilter}
                </button>
              </div>
            )}
          </div>

          <div className="p-4 space-y-4">
            {/* TP Excel Import & Bulks Tool Panel */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left Unit: Import Excel Card */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <Upload className="w-3.5 h-3.5 text-indigo-600" />
                    Import TP via File Excel
                  </h4>
                  <p className="text-[10px] text-slate-500 leading-relaxed mt-1">
                    Unggah berkas kustom Tujuan Pembelajaran (TP) secara masal. Kolom lembar kerja harus mencakup: <b>Kelas</b> (I-VI), <b>Kode Mapel</b> (e.g. PP, MTK), <b>Kode TP</b> (e.g. TP1), dan <b>Deskripsi TP</b>.
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={handleDownloadTPTemplate}
                    className="bg-white hover:bg-slate-100 text-slate-700 font-bold border border-slate-300 px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer text-[10px] uppercase transition-all"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-600" /> Unduh Template Excel
                  </button>

                  {!isViewingArchive && (
                    <label className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer text-[10px] uppercase transition-all">
                      <Upload className="w-3.5 h-3.5" /> Pilih & Upload Excel
                      <input
                        type="file"
                        accept=".xlsx, .xls"
                        onChange={handleUploadTPExcel}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Right Unit: Orphans & Stats Clean Card */}
              <div className="bg-amber-50/20 border border-amber-200/60 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-amber-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                    Pembersihan TP Yatim / Tidak Terpakai
                  </h4>
                  <p className="text-[10px] text-slate-500 leading-relaxed mt-1">
                    Sistem mendeteksi Tujuan Pembelajaran (TP) yang masih tersimpan walaupun mata pelajaran asalnya sudah dihapus (seperti IPS) atau tidak sesuai dengan kurikulum jenjang kelas berjalan.
                  </p>
                  <div className="mt-2 text-[10.5px] font-semibold text-amber-900">
                    Jumlah TP bermasalah dideteksi: <span className="underline font-black">{orphanedTPs.length} entri</span>
                  </div>
                </div>
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={handleCleanOrphanedTPs}
                    disabled={isViewingArchive || orphanedTPs.length === 0}
                    className="bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer text-[10px] uppercase transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Bersihkan {orphanedTPs.length} TP Tidak Terpakai
                  </button>
                </div>
              </div>
            </div>

            {/* Success Import Feedback Line */}
            {tpFeedback && (
              <div id="tp-import-feedback" className="p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200 text-[10.5px] leading-relaxed font-semibold">
                {tpFeedback}
              </div>
            )}

            {isAddingTP && (
              <form onSubmit={handleTPAdd} className="bg-indigo-50/40 p-4 rounded-xl border border-indigo-100 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-indigo-900 text-[11px] uppercase tracking-wider">Tambah TP Baru - Kelas {tpForm.kelas}</span>
                  <button type="button" onClick={() => setIsAddingTP(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-col md:flex-row gap-3 md:items-end">
                  <div className="flex gap-2.5 md:contents">
                    <div className="flex-1 md:w-56 md:flex-none shrink-0">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mata Pelajaran</label>
                      <select
                        className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-indigo-500 font-semibold"
                        value={tpForm.mapelId}
                        onChange={e => {
                          const mId = e.target.value;
                          const defaultKode = `TP${tpList.filter(t => t.kelas === tpForm.kelas && t.mapelId === mId).length + 1}`;
                          setTpForm({ ...tpForm, mapelId: mId, kode: defaultKode });
                        }}
                      >
                        {getMapelForKelas(mapelList, tpForm.kelas, effectiveJenjang).map(m => (
                          <option key={m.id} value={m.id}>{m.nama} ({m.kode})</option>
                        ))}
                      </select>
                    </div>
                    <div className="w-24 shrink-0">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kode TP</label>
                      <input
                        type="text"
                        required
                        className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-indigo-500 font-mono uppercase text-center"
                        value={tpForm.kode}
                        onChange={e => setTpForm({ ...tpForm, kode: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Deskripsi Kompetensi Dasar / Tujuan Pembelajaran (TP)</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Menerapkan pengamalan sila Pancasila dalam keseharian dengan santun."
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                      value={tpForm.deskripsi}
                      onChange={e => setTpForm({ ...tpForm, deskripsi: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex justify-end pr-1">
                  <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-1.5 rounded cursor-pointer">
                    Simpan TP Kelas {tpForm.kelas}
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-20 whitespace-nowrap">Jenjang</th>
                    <th className="px-3 py-2.5 w-48">Mata Pelajaran</th>
                    <th className="px-2.5 py-2.5 font-mono text-center w-20 whitespace-nowrap">Kode TP</th>
                    <th className="px-4 py-2.5">Deskripsi Tujuan Pembelajaran (Cetak Raport Merdeka)</th>
                    <th className="px-4 py-2.5 text-right pr-6 w-32 whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredTPs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400 bg-slate-50/50">
                        Tidak ada Tujuan Pembelajaran (TP) yang terdaftar untuk Kelas {selectedClassFilter} pada Semester {sekolah.semester || "1 (Ganjil)"}. Tambahkan TP untuk mulai mengolah nilai semester ini.
                      </td>
                    </tr>
                  ) : (
                    filteredTPs.map(tp => {
                      const associatedMapel = mapelList.find(m => m.id === tp.mapelId);
                      return (
                        <tr key={tp.id} className="hover:bg-slate-50/50 transition-all">
                          {editingTPId === tp.id ? (
                            <td colSpan={5} className="p-3 bg-amber-50/40">
                              <form onSubmit={handleTPEdit} className="flex flex-col md:flex-row gap-2.5 md:items-start">
                                <div className="flex gap-2 md:contents">
                                  <div className="flex-1 md:w-48 lg:w-52 md:flex-none shrink-0">
                                    <label className="block text-[9px] uppercase font-bold text-slate-600 mb-1">Mapel</label>
                                    <select
                                      className="w-full rounded border border-slate-300 px-2 py-1.5 bg-white text-xs font-semibold outline-none focus:border-indigo-500"
                                      value={editTpForm.mapelId}
                                      onChange={e => setEditTpForm({ ...editTpForm, mapelId: e.target.value })}
                                    >
                                      {getMapelForKelas(mapelList, editTpForm.kelas, effectiveJenjang).map(m => (
                                        <option key={m.id} value={m.id}>{m.nama}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="w-20 sm:w-24 shrink-0">
                                    <label className="block text-[9px] uppercase font-bold text-slate-600 mb-1 text-center">Kode TP</label>
                                    <input
                                      type="text"
                                      required
                                      className="w-full rounded border border-slate-300 px-1.5 py-1.5 bg-white font-mono text-xs font-bold uppercase text-center outline-none focus:border-indigo-500"
                                      value={editTpForm.kode}
                                      onChange={e => setEditTpForm({ ...editTpForm, kode: e.target.value })}
                                    />
                                  </div>
                                </div>
                                <div className="flex-1 min-w-0 flex gap-2 items-end">
                                  <div className="flex-1 min-w-0">
                                    <label className="block text-[9px] uppercase font-bold text-slate-600 mb-1">Deskripsi</label>
                                    <textarea
                                      rows={2}
                                      required
                                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 bg-white text-xs leading-relaxed outline-none focus:border-indigo-500 resize-y"
                                      value={editTpForm.deskripsi}
                                      onChange={e => setEditTpForm({ ...editTpForm, deskripsi: e.target.value })}
                                      onKeyDown={e => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          e.currentTarget.form?.requestSubmit();
                                        }
                                      }}
                                    />
                                  </div>
                                  <div className="flex gap-1.5 shrink-0 pb-0.5">
                                    <button
                                      type="submit"
                                      title="Simpan Perubahan TP"
                                      className="bg-emerald-600 text-white p-2 rounded hover:bg-emerald-700 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Batal Edit"
                                      onClick={() => setEditingTPId(null)}
                                      className="bg-slate-500 text-white p-2 rounded hover:bg-slate-600 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </form>
                            </td>
                          ) : (
                            <>
                              <td className="px-3 py-3 text-center whitespace-nowrap">
                                <span className="bg-slate-100 text-slate-700 font-bold px-1.5 py-0.5 rounded text-[10px]">Kelas {tp.kelas}</span>
                              </td>
                              <td className="px-3 py-3 text-slate-700 font-medium">
                                {associatedMapel ? `${associatedMapel.nama} (${associatedMapel.kode})` : "-"}
                              </td>
                              <td className="px-2.5 py-3 font-mono text-indigo-700 font-bold text-center whitespace-nowrap">{tp.kode}</td>
                              <td className="px-4 py-3 text-slate-800 font-semibold">{tp.deskripsi}</td>
                              <td className="px-4 py-3 text-right pr-6 whitespace-nowrap">
                                {isViewingArchive ? (
                                  <span className="inline-flex px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                    Mode Baca
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => {
                                        setEditTpForm(tp);
                                        setEditingTPId(tp.id);
                                      }}
                                      className="text-indigo-600 hover:text-indigo-800 font-bold mr-3"
                                    >
                                      <Bookmark className="w-3 h-3 inline mr-0.5" /> Edit
                                    </button>
                                    <button
                                      onClick={async () => {
                                        if (await showConfirm(`Hapus TP ${tp.kode}? Ini akan menghapus seluruh data nilai terikat.`, { title: "Hapus Tujuan Pembelajaran", confirmLabel: "Hapus", danger: true })) {
                                          onDeleteTP(tp.id);
                                        }
                                      }}
                                      className="text-red-600 hover:text-red-800 font-bold"
                                    >
                                      <Trash2 className="w-3 h-3 inline mr-0.5" /> Hapus
                                    </button>
                                  </>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Generator TP Otomatis dari CP Kepka BSKAP 046/2025 */}
      {isGenModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-700 to-teal-700 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Sparkles className="w-4 h-4" /> Generator TP Otomatis (CP Kepka BSKAP 046/2025)
                </h3>
                <p className="text-[11px] text-emerald-100 mt-0.5">
                  Pilih mapel, kelas/fase, dan jumlah TP. Edit hasil draft sebelum disimpan ke daftar TP.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGenModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <form onSubmit={handleGenerateTpDraft} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Kelas / Fase</label>
                    <select
                      value={genKelas}
                      onChange={e => {
                        const nextKelas = e.target.value;
                        setGenKelas(nextKelas);
                        const avail = getMapelForKelas(mapelList, nextKelas, effectiveJenjang);
                        if (!avail.some(m => m.id === genMapelId)) {
                          setGenMapelId(avail[0]?.id || "");
                        }
                      }}
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                    >
                      {validGrades.map(k => (
                        <option key={k} value={k}>{formatKelasLabel(k, effectiveJenjang)} (Fase {getFaseFromKelas(k, effectiveJenjang)})</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Mata Pelajaran</label>
                    <select
                      value={genMapelId}
                      onChange={e => setGenMapelId(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                    >
                      {getMapelForKelas(mapelList, genKelas, effectiveJenjang).map(m => (
                        <option key={m.id} value={m.id}>{m.kode} - {m.nama}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Semester</label>
                    <select
                      value={genSemester}
                      onChange={e => setGenSemester(e.target.value === "2" ? "2" : "1")}
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                    >
                      <option value="1">1 (Ganjil)</option>
                      <option value="2">2 (Genap)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Jumlah TP</label>
                    <select
                      value={genJumlahTp}
                      onChange={e => setGenJumlahTp(Number(e.target.value))}
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                    >
                      {[2, 3, 4, 5, 6, 7, 8].map(n => (
                        <option key={n} value={n}>{n} TP</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Fokus / Lingkup Materi (Opsional)</label>
                    <input
                      type="text"
                      value={genFokusMateri}
                      onChange={e => setGenFokusMateri(e.target.value)}
                      placeholder="Contoh: Pecahan, pengukuran luas, dan bangun datar"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={genLoading || !genMapelId}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold px-4 py-2 rounded-lg text-xs flex items-center gap-2 cursor-pointer transition-all"
                  >
                    {genLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {genLoading ? "Menyusun Draft TP..." : "Susun Draft TP"}
                  </button>
                </div>
              </form>

              {genError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{genError}</span>
                </div>
              )}

              {genCpNote && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 text-[11px] leading-relaxed">
                  <span className="font-bold uppercase tracking-wide text-[10px] text-emerald-700 block mb-0.5">
                    Rujukan CP Kepka BSKAP 046/2025 · Fase {getFaseFromKelas(genKelas, effectiveJenjang)}
                  </span>
                  {genCpNote}
                </div>
              )}

              {genDrafts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                      Draft TP ({genDrafts.filter(d => d.selected).length}/{genDrafts.length} Dipilih) — Edit Sebelum Simpan
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setGenDrafts(prev => [
                          ...prev,
                          {
                            id: `draft_${Date.now()}`,
                            selected: true,
                            kode: `TP${prev.length + 1}`,
                            deskripsi: ""
                          }
                        ])
                      }
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Baris
                    </button>
                  </div>

                  <div className="space-y-2">
                    {genDrafts.map(draft => (
                      <div key={draft.id} className={`border rounded-xl p-3 flex items-start gap-2.5 transition-colors ${draft.selected ? "bg-white border-emerald-200" : "bg-slate-50 border-slate-200 opacity-65"}`}>
                        <input
                          type="checkbox"
                          checked={draft.selected}
                          onChange={e =>
                            setGenDrafts(prev => prev.map(item => (item.id === draft.id ? { ...item, selected: e.target.checked } : item)))
                          }
                          className="mt-2 h-4 w-4 accent-emerald-600 cursor-pointer shrink-0"
                        />
                        <div className="flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={draft.kode}
                              onChange={e =>
                                setGenDrafts(prev => prev.map(item => (item.id === draft.id ? { ...item, kode: e.target.value } : item)))
                              }
                              className="w-20 border border-slate-300 rounded px-2 py-1 text-[11px] font-mono font-bold text-indigo-700"
                            />
                            {draft.elemen && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                Elemen: {draft.elemen}
                              </span>
                            )}
                          </div>
                          <textarea
                            rows={2}
                            value={draft.deskripsi}
                            onChange={e =>
                              setGenDrafts(prev => prev.map(item => (item.id === draft.id ? { ...item, deskripsi: e.target.value } : item)))
                            }
                            placeholder="Deskripsi Tujuan Pembelajaran..."
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500/30 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setGenDrafts(prev => prev.filter(item => item.id !== draft.id))}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Hapus baris"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsGenModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveGeneratedTps}
                disabled={genDrafts.filter(d => d.selected && d.deskripsi.trim()).length === 0}
                className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Simpan TP Terpilih ({genDrafts.filter(d => d.selected && d.deskripsi.trim()).length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
