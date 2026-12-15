import React, { useEffect, useMemo, useState } from "react";
import { Siswa, Mapel, TP, NilaiMap, Sekolah, Guru, BobotNilaiRapor, sortSiswaByName } from "../types";
import { Sparkles, CheckCircle, Award, AlertTriangle, Download, Upload, X, Printer, Sliders, RotateCcw } from "lucide-react";
import * as XLSX from "xlsx";
import { calculateSubjectBreakdown, DEFAULT_BOBOT_RAPOR, normalizeBobotRapor } from "../utils/gradeCalculator";
import { showAlert, showConfirm } from "../utils/uiFeedback";

interface InputNilaiProps {
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  onUpdateNilai: (studentId: string, mapelId: string, tpId: string, val?: number) => void;
  onBulkUpdateNilai?: (entries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }>) => void;
  selectedClassAndParalel: { kelas: string; paralel: string };
  sekolah?: Sekolah;
  guruList?: Guru[];
  bobotRapor?: BobotNilaiRapor;
  onUpdateBobotRapor?: (next: BobotNilaiRapor) => void;
  isAdmin?: boolean;
  isViewingArchive?: boolean;
}

export default function InputNilai({
  siswaList,
  mapelList,
  tpList,
  nilai,
  onUpdateNilai,
  onBulkUpdateNilai,
  selectedClassAndParalel,
  sekolah,
  guruList,
  bobotRapor,
  onUpdateBobotRapor,
  isAdmin = false,
  isViewingArchive = false
}: InputNilaiProps) {
  const [selectedMapelId, setSelectedMapelId] = useState<string>(mapelList[0]?.id || "");
  const [tempFeedback, setTempFeedback] = useState<string | null>(null);
  const [localBobot, setLocalBobot] = useState<BobotNilaiRapor>(() => normalizeBobotRapor(bobotRapor));

  useEffect(() => {
    if (bobotRapor) {
      setLocalBobot(normalizeBobotRapor(bobotRapor));
    }
  }, [bobotRapor?.bobotSumatif, bobotRapor?.bobotSas]);

  const effectiveBobot = onUpdateBobotRapor ? normalizeBobotRapor(bobotRapor) : localBobot;

  const commitBobotChange = (next: BobotNilaiRapor) => {
    if (!isAdmin || isViewingArchive) return;
    const normalized = normalizeBobotRapor(next);
    setLocalBobot(normalized);
    onUpdateBobotRapor?.(normalized);
    setTempFeedback(`Pengaturan Bobot Nilai Rapor diperbarui: ${normalized.bobotSumatif}% NA SUMATIF + ${normalized.bobotSas}% NILAI SAS.`);
    setTimeout(() => setTempFeedback(null), 3000);
  };

  const handleWeightInputChange = (field: "sumatif" | "sas", rawVal: string) => {
    if (!isAdmin || isViewingArchive) return;
    const parsed = rawVal.trim() === "" ? 0 : parseInt(rawVal, 10);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(0, Math.min(100, parsed));
    if (field === "sumatif") {
      commitBobotChange({ bobotSumatif: clamped, bobotSas: 100 - clamped });
    } else {
      commitBobotChange({ bobotSumatif: 100 - clamped, bobotSas: clamped });
    }
  };

  useEffect(() => {
    if (mapelList.length > 0 && !mapelList.some(m => m.id === selectedMapelId)) {
      setSelectedMapelId(mapelList[0].id);
    } else if (mapelList.length === 0 && selectedMapelId !== "") {
      setSelectedMapelId("");
    }
  }, [mapelList, selectedMapelId]);

  const [roundingMode, setRoundingMode] = useState<"round" | "1" | "2">(() => {
    try {
      return (localStorage.getItem("nilai_rounding_mode") as "round" | "1" | "2") || "1";
    } catch {
      return "1";
    }
  });

  const handleRoundingModeChange = (mode: "round" | "1" | "2") => {
    setRoundingMode(mode);
    try {
      localStorage.setItem("nilai_rounding_mode", mode);
    } catch (err) {
      console.warn("Gagal menyimpan preferensi pembulatan:", err);
    }
  };

  const parseCleanScore = (raw: unknown): number | null => {
    const normalized = String(raw ?? "").trim().replace(",", ".");
    if (!normalized) return null;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return null;
    return Math.max(0, Math.min(100, Math.round(parsed)));
  };

  const formatNilai = (val: number): string => {
    if (roundingMode === "round") {
      return Math.round(val).toString();
    } else if (roundingMode === "2") {
      return val.toFixed(2);
    } else {
      return val.toFixed(1);
    }
  };

  const getPredikat = (score: number): string => {
    if (score >= 90) return "A";
    if (score >= 80) return "B";
    if (score >= 70) return "C";
    return "D";
  };

  const handlePrintGrades = () => {
    window.print();
  };

  interface KKTPToast {
    id: string;
    namaSiswa: string;
    nilai: number;
    ambang: number;
    mapelNama: string;
    tipeNilai: string;
  }
  const [kktpToasts, setKktpToasts] = useState<KKTPToast[]>([]);

  // Filter and sort students alphabetically (A-Z) based on active selected class and parallel room
  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        siswaList.filter(
          s => s.kelas === selectedClassAndParalel.kelas && (selectedClassAndParalel.paralel === "Semua" || s.paralel === selectedClassAndParalel.paralel)
        )
      ),
    [siswaList, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel]
  );

  // Filter Tujuan Pembelajaran based on active selected class and mapel
  const activeTPs = tpList.filter(
    t => t.kelas === selectedClassAndParalel.kelas && t.mapelId === selectedMapelId
  );

  const selectedMapel = mapelList.find(m => m.id === selectedMapelId);
  const currentKktp = selectedMapel?.kktp !== undefined ? selectedMapel.kktp : 75;

  const handleCellChange = (studentId: string, keySuffix: string, rawVal: string) => {
    if (isViewingArchive) return;
    const trimmed = rawVal.trim();
    if (trimmed === "") {
      onUpdateNilai(studentId, selectedMapelId, keySuffix, undefined);
      setTempFeedback(`Nilai dikosongkan & disinkronisasikan.`);
      setTimeout(() => setTempFeedback(null), 2500);
      return;
    }

    const cleanVal = parseCleanScore(trimmed);
    if (cleanVal === null) return;

    onUpdateNilai(studentId, selectedMapelId, keySuffix, cleanVal);

    // Dynamic KKTP warning check
    const targetKktp = selectedMapel?.kktp !== undefined ? selectedMapel.kktp : 75;
    if (cleanVal < targetKktp) {
      const siswa = siswaList.find(s => s.id === studentId);
      const namaSiswa = siswa ? siswa.nama : "Siswa";
      let tipeNilai = keySuffix;
      if (keySuffix === "NONTES") {
        tipeNilai = "SAS (Non-Tes)";
      } else if (keySuffix === "TES") {
        tipeNilai = "SAS (Tes)";
      } else {
        const foundTp = activeTPs.find(tp => tp.id === keySuffix);
        tipeNilai = foundTp ? foundTp.kode : "Sumatif Tujuan Pembelajaran";
      }

      const toastId = Date.now().toString() + Math.random().toString(36).substring(2, 9);
      const newToast: KKTPToast = {
        id: toastId,
        namaSiswa,
        nilai: cleanVal,
        ambang: targetKktp,
        mapelNama: selectedMapel?.nama || "Mata Pelajaran",
        tipeNilai
      };

      setKktpToasts(prev => [newToast, ...prev].slice(0, 5));

      // Dismiss after 8 seconds
      setTimeout(() => {
        setKktpToasts(prev => prev.filter(t => t.id !== toastId));
      }, 8000);
    }

    setTempFeedback(`Nilai berhasil diperbarui & disinkronisasikan.`);
    setTimeout(() => setTempFeedback(null), 2500);
  };

  const fillAverageAll = async () => {
    if (isViewingArchive) return;
    const ok = await showConfirm(
      "Simulasikan pengisian lengkap nilai TP, NON TES, dan TES secara acak (75-95) untuk seluruh kelas aktif?",
      {
        title: "Isi Otomatis Nilai Simulasi",
        confirmLabel: "Isi Otomatis"
      }
    );
    if (ok) {
      const entries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
      filteredStudents.forEach(siswa => {
        activeTPs.forEach(tp => {
          const randomScore = Math.floor(Math.random() * 21) + 75; // 75 to 95
          entries.push({ studentId: siswa.id, mapelId: selectedMapelId, tpId: tp.id, val: randomScore });
        });
        const randomNonTes = Math.floor(Math.random() * 21) + 75;
        const randomTes = Math.floor(Math.random() * 21) + 75;
        entries.push({ studentId: siswa.id, mapelId: selectedMapelId, tpId: "NONTES", val: randomNonTes });
        entries.push({ studentId: siswa.id, mapelId: selectedMapelId, tpId: "TES", val: randomTes });
      });
      if (onBulkUpdateNilai) {
        onBulkUpdateNilai(entries);
      } else {
        entries.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
      }
      setTempFeedback("Demonstrasi pengisian nilai sumatif & SAS tuntas.");
      setTimeout(() => setTempFeedback(null), 3000);
    }
  };

  const handleDownloadNilaiTemplate = () => {
    if (activeTPs.length === 0 || filteredStudents.length === 0) {
      showAlert("Tidak ada siswa atau TP yang terdaftar untuk membuat template.", "warning");
      return;
    }

    const headers = ["NISN", "Nama Siswa", ...activeTPs.map(tp => tp.kode), "NONTES", "TES"];

    const rows = filteredStudents.map(siswa => {
      const rowData: Record<string, string | number> = {
        "NISN": siswa.nisn,
        "Nama Siswa": siswa.nama,
      };

      activeTPs.forEach(tp => {
        const scoreKey = `${siswa.id}_${selectedMapelId}_${tp.id}`;
        rowData[tp.kode] = nilai[scoreKey] !== undefined ? nilai[scoreKey] : "";
      });

      const nonTesKey = `${siswa.id}_${selectedMapelId}_NONTES`;
      const tesKey = `${siswa.id}_${selectedMapelId}_TES`;
      rowData["NONTES"] = nilai[nonTesKey] !== undefined ? nilai[nonTesKey] : "";
      rowData["TES"] = nilai[tesKey] !== undefined ? nilai[tesKey] : "";

      return rowData;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
    const workbook = XLSX.utils.book_new();
    const sheetName = `${selectedMapel?.kode || "NILAI"}_Kelas_${selectedClassAndParalel.kelas}`;
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

    worksheet["!cols"] = [
      { wch: 15 },
      { wch: 25 },
      ...activeTPs.map(() => ({ wch: 10 })),
      { wch: 12 },
      { wch: 12 }
    ];

    const excelBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const blob = new Blob([excelBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Template_Nilai_Sumatif_${selectedMapel?.kode || "Mapel"}_Kelas_${selectedClassAndParalel.kelas}_${selectedClassAndParalel.paralel}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportReportExcel = () => {
    if (activeTPs.length === 0 || filteredStudents.length === 0) {
      showAlert("Tidak ada siswa atau TP yang terdaftar untuk export.", "warning");
      return;
    }

    const headers = [
      "NO",
      "NISN",
      "Nama Siswa",
      ...activeTPs.map(tp => `${tp.kode} - ${tp.deskripsi}`),
      "NA SUMATIF (A)",
      "NON TES",
      "TES",
      "NA SAS (B)",
      "NA SMT (C)",
      "PREDIKAT"
    ];

    const rows = filteredStudents.map((siswa, idx) => {
      const rowData: Record<string, string | number> = {
        "NO": idx + 1,
        "NISN": siswa.nisn,
        "Nama Siswa": siswa.nama.toUpperCase(),
      };

      activeTPs.forEach(tp => {
        const scoreKey = `${siswa.id}_${selectedMapelId}_${tp.id}`;
        const score = nilai[scoreKey];
        rowData[`${tp.kode} - ${tp.deskripsi}`] = score !== undefined ? score : "";
      });

      const breakdown = calculateSubjectBreakdown(
        siswa.id,
        selectedMapelId,
        selectedClassAndParalel.kelas,
        tpList,
        nilai,
        effectiveBobot
      );

      rowData["NA SUMATIF (A)"] = breakdown.naSumatif !== null ? Number(formatNilai(breakdown.naSumatif)) : "-";
      rowData["NON TES"] = breakdown.nonTes !== undefined ? breakdown.nonTes : "";
      rowData["TES"] = breakdown.tes !== undefined ? breakdown.tes : "";
      rowData["NA SAS (B)"] = breakdown.naSas !== null ? Number(formatNilai(breakdown.naSas)) : "-";
      rowData["NA SMT (C)"] = breakdown.naSmt !== null ? Number(formatNilai(breakdown.naSmt)) : "-";
      rowData["PREDIKAT"] = breakdown.naSmt !== null ? getPredikat(breakdown.naSmt) : "-";

      return rowData;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
    const workbook = XLSX.utils.book_new();
    const sheetName = `LAPORAN_${selectedMapel?.kode || "NILAI"}_KLS_${selectedClassAndParalel.kelas}`;
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

    worksheet["!cols"] = [
      { wch: 5 },
      { wch: 15 },
      { wch: 25 },
      ...activeTPs.map(() => ({ wch: 15 })),
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 10 }
    ];

    const excelBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const blob = new Blob([excelBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Hasil_Pengolahan_Nilai_${selectedMapel?.kode || "Mapel"}_Kelas_${selectedClassAndParalel.kelas}_${selectedClassAndParalel.paralel}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUploadNilaiExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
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

        const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
        if (rawRows.length === 0) {
          showAlert("File Excel kosong atau format kolom tidak sesuai.", "warning");
          return;
        }

        const batchEntries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
        let skippedEntries = 0;
        let invalidCellCount = 0;

        rawRows.forEach((row) => {
          const nisnRaw = String(row["NISN"] ?? row["nisn"] ?? row["Nisn"] ?? "").trim();
          const nisRaw = String(row["NIS"] ?? row["nis"] ?? row["NIPD"] ?? row["nipd"] ?? "").trim();
          const namaRaw = String(row["Nama Siswa"] ?? row["NAMA SISWA"] ?? row["Nama"] ?? row["nama"] ?? "").trim().toLowerCase();

          let matchedStudent = (nisnRaw && nisnRaw !== "-")
            ? filteredStudents.find(s => String(s.nisn || "").trim() === nisnRaw)
            : undefined;
          if (!matchedStudent && nisRaw && nisRaw !== "-") {
            matchedStudent = filteredStudents.find(s => String(s.nis || "").trim() === nisRaw);
          }
          if (!matchedStudent && namaRaw) {
            matchedStudent = filteredStudents.find(s => String(s.nama || "").trim().toLowerCase() === namaRaw);
          }

          if (!matchedStudent) {
            skippedEntries++;
            return;
          }

          activeTPs.forEach(tp => {
            const rowVal = row[tp.kode];
            if (rowVal !== undefined && String(rowVal).trim() !== "") {
              const score = parseCleanScore(rowVal);
              if (score !== null) {
                batchEntries.push({ studentId: matchedStudent.id, mapelId: selectedMapelId, tpId: tp.id, val: score });
              } else {
                invalidCellCount++;
              }
            }
          });

          const nonTesVal = row["NONTES"] ?? row["nontes"] ?? row["NON TES"] ?? row["Non-Tes"] ?? row["Non_Tes"] ?? "";
          if (nonTesVal !== undefined && String(nonTesVal).trim() !== "") {
            const score = parseCleanScore(nonTesVal);
            if (score !== null) {
              batchEntries.push({ studentId: matchedStudent.id, mapelId: selectedMapelId, tpId: "NONTES", val: score });
            } else {
              invalidCellCount++;
            }
          }

          const tesVal = row["TES"] ?? row["tes"] ?? row["Tes"] ?? "";
          if (tesVal !== undefined && String(tesVal).trim() !== "") {
            const score = parseCleanScore(tesVal);
            if (score !== null) {
              batchEntries.push({ studentId: matchedStudent.id, mapelId: selectedMapelId, tpId: "TES", val: score });
            } else {
              invalidCellCount++;
            }
          }
        });

        if (batchEntries.length > 0) {
          if (onBulkUpdateNilai) {
            onBulkUpdateNilai(batchEntries);
          } else {
            batchEntries.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
          }
        }

        const updatedEntries = batchEntries.length;
        const skipNotes = [
          skippedEntries > 0 ? `${skippedEntries} baris siswa tidak cocok` : "",
          invalidCellCount > 0 ? `${invalidCellCount} sel non-angka dilewati` : ""
        ].filter(Boolean).join(", ");

        setTempFeedback(`Import Berhasil! Memperbarui ${updatedEntries} sel nilai siswa.${skipNotes ? ` (${skipNotes})` : ""}`);
        setTimeout(() => setTempFeedback(null), 3500);
        showAlert(
          `Sukses menyelaraskan ${updatedEntries} entri nilai.${skipNotes ? ` Catatan: ${skipNotes}.` : ""}`,
          updatedEntries > 0 ? "success" : "warning"
        );
      } catch (err) {
        console.error(err);
        showAlert("Gagal memproses file Excel nilai sumatif.", "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      e.target.value = "";
      showAlert("Gagal membaca file Excel nilai sumatif.", "error");
    };
    reader.readAsArrayBuffer(file);
  };

  const isDefaultBobot =
    effectiveBobot.bobotSumatif === DEFAULT_BOBOT_RAPOR.bobotSumatif &&
    effectiveBobot.bobotSas === DEFAULT_BOBOT_RAPOR.bobotSas;

  return (
    <>
      {/* Screen Interface - Hidden during printing */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden text-xs no-print">
      <div className="p-4 border-b border-slate-100 flex flex-wrap gap-4 items-center justify-between bg-slate-50/50">
        <div>
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2 font-display">
            <Award className="w-4 h-4 text-emerald-600" />
            Pengolahan Nilai Sumatif & Formatif Akhir Semester
          </h2>
          <p className="text-[10px] text-slate-500">
            <b>NA SUMATIF (A)</b> = Rata-rata TP1, TP2, TP3, dst &bull; <b>NA SAS (B)</b> = Rata-rata NON TES &amp; TES &bull; <b>NA SMT (C)</b> mengikuti Pengaturan Bobot Nilai Rapor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[9px] font-bold text-slate-400 uppercase">Mata Pelajaran:</label>
            <select
              className="mt-1 rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-bold text-slate-700 min-w-44 cursor-pointer"
              value={selectedMapelId}
              onChange={e => setSelectedMapelId(e.target.value)}
            >
              <option value="" disabled>Pilih Mapel...</option>
              {mapelList.map(m => (
                <option key={m.id} value={m.id}>
                  {m.nama} ({m.kode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-bold text-slate-400 uppercase">Opsi Desimal Nilai:</label>
            <div className="flex items-center gap-1 mt-1 bg-white border border-slate-200 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => handleRoundingModeChange("round")}
                className={`px-2 py-1 rounded text-[9.5px] font-extrabold pb-1.5 pt-1 uppercase transition-all cursor-pointer ${
                  roundingMode === "round"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
                title="Membulatkan nilai desimal ke bilangan terdekat (#)"
              >
                Dibulatkan (#)
              </button>
              <button
                type="button"
                onClick={() => handleRoundingModeChange("1")}
                className={`px-2 py-1 rounded text-[9.5px] font-extrabold pb-1.5 pt-1 uppercase transition-all cursor-pointer ${
                  roundingMode === "1"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
                title="Satu digit di belakang koma (#,#)"
              >
                1 Desimal (#,#)
              </button>
              <button
                type="button"
                onClick={() => handleRoundingModeChange("2")}
                className={`px-2 py-1 rounded text-[9.5px] font-extrabold pb-1.5 pt-1 uppercase transition-all cursor-pointer ${
                  roundingMode === "2"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
                title="Dua digit di belakang koma (#,##)"
              >
                2 Desimal (#,##)
              </button>
            </div>
          </div>

          {!isViewingArchive && (
            <button
              onClick={fillAverageAll}
              disabled={activeTPs.length === 0 || filteredStudents.length === 0}
              className="mt-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black px-3 py-1.5 rounded text-[10px] uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" /> Isi Otomatis Nilai
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {isViewingArchive && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Sedang melihat arsip periode lalu (Mode Baca). Perubahan nilai, bobot rapor, dan impor Excel dinonaktifkan. Ekspor dan cetak tetap tersedia.</span>
          </div>
        )}
        {tempFeedback && (
          <div className="p-2 py-1.5 bg-sky-50 text-sky-800 rounded text-[10px] font-medium border border-sky-100 flex items-center gap-1.5">
            <CheckCircle className="w-3.5 h-3.5 text-sky-600" />
            {tempFeedback}
          </div>
        )}

        {/* PENGATURAN BOBOT NILAI RAPOR */}
        <div id="pengaturan-bobot-rapor-panel" className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
              <span>Pengaturan Bobot Nilai Rapor (Menentukan NA SMT)</span>
            </div>
            <p className="text-[10px] text-slate-500 leading-tight">
              Rumus aktif: <span className="font-mono font-bold text-slate-700">NA SMT (C) = ({effectiveBobot.bobotSumatif}% &times; NA SUMATIF) + ({effectiveBobot.bobotSas}% &times; NILAI SAS)</span>
              {(!isAdmin || isViewingArchive) && (
                <span className="ml-2 text-amber-700 font-semibold">
                  {isViewingArchive ? "(Terkunci pada Mode Baca Arsip)" : "(Hanya Administrator yang dapat mengubah bobot nilai)"}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
              <label htmlFor="bobot-sumatif-input" className="text-[10px] font-bold text-slate-600 uppercase whitespace-nowrap">
                NA SUMATIF (A):
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="bobot-sumatif-input"
                  type="number"
                  min={0}
                  max={100}
                  disabled={!isAdmin || isViewingArchive}
                  value={effectiveBobot.bobotSumatif}
                  onChange={e => handleWeightInputChange("sumatif", e.target.value)}
                  className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono tabular-nums font-extrabold text-xs text-slate-800 outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                />
                <span className="text-[10px] font-bold text-slate-500">%</span>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
              <label htmlFor="bobot-sas-input" className="text-[10px] font-bold text-slate-600 uppercase whitespace-nowrap">
                NILAI SAS (B):
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="bobot-sas-input"
                  type="number"
                  min={0}
                  max={100}
                  disabled={!isAdmin || isViewingArchive}
                  value={effectiveBobot.bobotSas}
                  onChange={e => handleWeightInputChange("sas", e.target.value)}
                  className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono tabular-nums font-extrabold text-xs text-slate-800 outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                />
                <span className="text-[10px] font-bold text-slate-500">%</span>
              </div>
            </div>

            <button
              type="button"
              disabled={!isAdmin || isViewingArchive || isDefaultBobot}
              onClick={() => commitBobotChange(DEFAULT_BOBOT_RAPOR)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed text-[10px] font-bold text-slate-700 uppercase flex items-center gap-1 cursor-pointer transition-colors"
              title="Kembalikan ke bobot standar 50% NA SUMATIF dan 50% NILAI SAS"
            >
              <RotateCcw className="w-3 h-3" /> Default 50/50
            </button>
          </div>
        </div>

        {/* Excel Importer & Cetak/Ekspor Panel */}
        {filteredStudents.length > 0 && activeTPs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-1">
            {/* Importer Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 flex justify-between items-center gap-3">
              <div className="space-y-0.5">
                <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-emerald-800 flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5 text-emerald-600" /> Import & Template Excel
                </span>
                <p className="text-[9px] text-slate-500 leading-tight">
                  Unduh template lembar nilai, edit lokal, lalu import kembali.
                </p>
              </div>
              <div className="flex flex-row gap-1.5 items-center">
                <button
                  type="button"
                  onClick={handleDownloadNilaiTemplate}
                  className="bg-white hover:bg-slate-50 text-slate-700 font-bold px-2.5 py-1.5 border border-slate-300 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" /> Ekspor Template
                </button>

                {!isViewingArchive && (
                  <label className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center select-none">
                    <Upload className="w-3.5 h-3.5 inline-block" /> Import XLSX
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      onChange={handleUploadNilaiExcel}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Print & Export Calculated Laporan */}
            <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex justify-between items-center gap-3">
              <div className="space-y-0.5">
                <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-indigo-900 flex items-center gap-1">
                  <Printer className="w-3.5 h-3.5 text-indigo-600" /> Cetak & Ekspor Laporan
                </span>
                <p className="text-[9px] text-slate-500 leading-tight">
                  Unduh hasil akhir siswa terhitung ke excel atau cetak PDF langsung.
                </p>
              </div>
              <div className="flex flex-row gap-1.5 items-center">
                <button
                  type="button"
                  onClick={handleExportReportExcel}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center"
                >
                  <Download className="w-3.5 h-3.5" /> Ekspor Hasil
                </button>

                <button
                  type="button"
                  onClick={handlePrintGrades}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak / PDF
                </button>
              </div>
            </div>
          </div>
        )}

        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-sans border border-slate-100 rounded-lg">
            Tidak ada siswa terdaftar pada <b>Kelas {selectedClassAndParalel.kelas} (Room: {selectedClassAndParalel.paralel})</b>.
          </div>
        ) : activeTPs.length === 0 ? (
          <div className="p-10 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 flex flex-col items-center justify-center gap-2">
            <AlertTriangle className="w-8 h-8 text-amber-500" />
            <div className="text-center">
              <span className="font-bold text-slate-700 block">Tujuan Pembelajaran (TP) Belum Diinput</span>
              <span className="text-slate-400 max-w-sm block text-[11px] mt-0.5">
                Tambahkan kompetensi TP pelajaran <b>{selectedMapel?.nama}</b> untuk Kelas {selectedClassAndParalel.kelas} terlebih dahulu dalam menu <b>Mata Pelajaran &amp; TP</b>.
              </span>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse table-fixed min-w-[1000px]">
              <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-48">Nama Peserta Didik</th>
                  {activeTPs.map(tp => (
                    <th key={tp.id} className="px-1.5 py-3 text-center w-20 text-[9px] font-semibold border-l border-slate-200" title={tp.deskripsi}>
                      <div className="font-bold text-slate-800">{tp.kode}</div>
                      <div className="text-slate-400 font-medium truncate w-full">{tp.deskripsi}</div>
                    </th>
                  ))}
                  <th className="px-2 py-3 w-24 text-center font-bold text-slate-700 bg-slate-100/50 border-l border-slate-200">NA SUMATIF (A)</th>
                  <th className="px-2 py-3 w-20 text-center font-bold text-rose-800 bg-rose-50/20 border-l border-slate-200">NON TES</th>
                  <th className="px-2 py-3 w-20 text-center font-bold text-rose-800 bg-rose-50/30 border-l border-slate-200">TES</th>
                  <th className="px-2 py-3 w-24 text-center font-bold text-pink-700 bg-pink-50/20 border-l border-slate-200">NA SAS (B)</th>
                  <th className="px-2 py-3 w-24 text-center font-extrabold text-slate-900 bg-slate-100 border-l border-slate-200">NA SMT (C)</th>
                  <th className="px-2 py-3 w-20 text-center font-extrabold text-slate-900 bg-slate-100 border-l border-slate-200">PREDIKAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredStudents.map(siswa => {
                  const { naSumatif, nonTes: nonTesVal, tes: tesVal, naSas, naSmt } = calculateSubjectBreakdown(
                    siswa.id,
                    selectedMapelId,
                    selectedClassAndParalel.kelas,
                    tpList,
                    nilai,
                    effectiveBobot
                  );
                  const nonTes = nonTesVal !== undefined ? nonTesVal : "";
                  const tes = tesVal !== undefined ? tesVal : "";

                  return (
                    <tr key={siswa.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-800 uppercase">
                        {siswa.nama}
                        <div className="text-[9px] text-slate-400 font-mono font-medium">NISN: {siswa.nisn}</div>
                      </td>

                      {/* TPs Inputs */}
                      {activeTPs.map(tp => {
                        const scoreKey = `${siswa.id}_${selectedMapelId}_${tp.id}`;
                        const score = nilai[scoreKey] !== undefined ? nilai[scoreKey] : "";

                        return (
                          <td key={tp.id} className="px-1.5 py-1.5 text-center border-l border-slate-200">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              disabled={isViewingArchive}
                              placeholder="-"
                              className={`w-14 mx-auto rounded border py-1 text-center font-mono tabular-nums font-bold text-xs outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-75 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                                typeof score === "number" && score < currentKktp
                                  ? "bg-red-50 border-red-200 text-red-600"
                                  : "border-slate-200 text-slate-800"
                              }`}
                              value={score}
                              onChange={e => handleCellChange(siswa.id, tp.id, e.target.value)}
                            />
                          </td>
                        );
                      })}

                      {/* NA SUMATIF (A) */}
                      <td className="px-2 py-3 text-center font-mono tabular-nums font-bold text-slate-700 bg-slate-50/80 border-l border-slate-200">
                        {naSumatif !== null ? formatNilai(naSumatif) : "-"}
                      </td>

                      {/* NON TES */}
                      <td className="px-1.5 py-1.5 text-center border-l border-slate-200 bg-rose-50/5">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          disabled={isViewingArchive}
                          placeholder="-"
                          className={`w-14 mx-auto rounded border py-1 text-center font-mono tabular-nums font-bold text-xs outline-none focus:ring-1 focus:ring-rose-500 disabled:opacity-75 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                            typeof nonTes === "number" && nonTes < currentKktp
                              ? "bg-red-50 border-red-200 text-red-600"
                              : "border-slate-200 text-slate-800"
                          }`}
                          value={nonTes}
                          onChange={e => handleCellChange(siswa.id, "NONTES", e.target.value)}
                        />
                      </td>

                      {/* TES */}
                      <td className="px-1.5 py-1.5 text-center border-l border-slate-200 bg-rose-50/10">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          disabled={isViewingArchive}
                          placeholder="-"
                          className={`w-14 mx-auto rounded border py-1 text-center font-mono tabular-nums font-bold text-xs outline-none focus:ring-1 focus:ring-rose-500 disabled:opacity-75 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                            typeof tes === "number" && tes < currentKktp
                              ? "bg-red-50 border-red-200 text-red-600"
                              : "border-slate-200 text-slate-800"
                          }`}
                          value={tes}
                          onChange={e => handleCellChange(siswa.id, "TES", e.target.value)}
                        />
                      </td>

                      {/* NA SAS (B) */}
                      <td className="px-2 py-3 text-center font-mono tabular-nums font-bold text-pink-700 bg-pink-50/10 border-l border-slate-200">
                        {naSas !== null ? formatNilai(naSas) : "-"}
                      </td>

                      {/* NA SMT (C) */}
                      <td className="px-2 py-3 text-center font-mono tabular-nums font-extrabold text-slate-900 bg-slate-50/50 border-l border-slate-200 text-sm">
                        {naSmt !== null ? formatNilai(naSmt) : "-"}
                      </td>

                      {/* PREDIKAT */}
                      <td className="px-2 py-3 text-center border-l border-slate-200 bg-slate-50/30 font-bold">
                        <span className={`px-2 py-0.5 rounded font-extrabold text-[11px] ${
                          naSmt === null
                            ? "text-slate-400 bg-slate-100"
                            : naSmt >= 90
                            ? "text-emerald-700 bg-emerald-50"
                            : naSmt >= 80
                            ? "text-blue-700 bg-blue-50"
                            : naSmt >= 70
                            ? "text-amber-700 bg-amber-50"
                            : "text-rose-700 bg-rose-50"
                        }`}>
                          {naSmt !== null ? getPredikat(naSmt) : "-"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 justify-between items-start sm:items-center text-[10px] text-slate-400 uppercase tracking-wider bg-slate-50 p-2.5 rounded-lg border border-slate-100 font-bold">
          <div className="flex flex-wrap gap-4 leading-relaxed">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-red-50 border border-red-200 inline-block" /> Di bawah KKTP (&lt; {currentKktp})
            </span>
            <span>NA SUMATIF (A) = Rata-rata TP1, TP2, TP3, dst</span>
            <span>NA SAS (B) = Rata-rata (NON TES, TES)</span>
            <span className="text-emerald-700">NA SMT (C) = ({effectiveBobot.bobotSumatif}% &times; A) + ({effectiveBobot.bobotSas}% &times; B)</span>
          </div>
          <div>Ambang KKTP Mapel: {currentKktp}</div>
        </div>

        {/* Floating KKTP Remedial Warning Toasts */}
        <div id="kktp-toast-container" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full font-sans">
          {kktpToasts.map(toast => (
            <div
              key={toast.id}
              className="bg-white text-slate-800 p-3.5 rounded-lg shadow-xl border border-amber-300 ring-1 ring-amber-200 flex gap-3 relative overflow-hidden transform hover:-translate-y-0.5 transition-all"
            >
              <div className="text-amber-500 mt-0.5 flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
              </div>
              <div className="flex-1 min-w-0 pr-4">
                <div className="flex justify-between items-start">
                  <span className="font-bold text-[10px] text-amber-700 uppercase tracking-wider">Perlu Remedial</span>
                  <span className="font-mono text-[9px] font-bold text-slate-400">KKTP MIN: {toast.ambang}</span>
                </div>
                <p className="text-[11px] font-black text-slate-900 mt-1 truncate">
                  {toast.namaSiswa}
                </p>
                <p className="text-[10px] text-slate-500 font-medium leading-tight mt-0.5">
                  Mendapatkan nilai <span className="font-black text-rose-600 bg-rose-50 px-1 py-0.5 rounded font-mono text-xs">{toast.nilai}</span> pada <span className="font-bold text-slate-700">{toast.tipeNilai}</span> untuk {toast.mapelNama}.
                </p>
                <div className="mt-1.5 flex items-center gap-1 text-[9px] text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-xs font-semibold">
                  <Sparkles className="w-3 h-3 inline text-amber-600 flex-shrink-0" /> Berikan bimbingan remedial khusus.
                </div>
              </div>
              <button
                onClick={() => setKktpToasts(prev => prev.filter(t => t.id !== toast.id))}
                className="absolute top-2 right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Sembunyikan Pengingat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>

      {/* ================= PRINT ONLY LAPORAN PENILAIAN ================= */}
      {filteredStudents.length > 0 && activeTPs.length > 0 && (
        <div className="print-only text-slate-900 leading-tight space-y-4 p-8 bg-white font-sans">
          {/* KOP / HEADER INSTANSI */}
          <div className="text-center space-y-1 pb-2 border-b-2 border-black">
            <h1 className="font-extrabold text-[15px] tracking-wide uppercase">
              {(sekolah?.pemerintahDaerah || (sekolah?.kabupatenKota ? `PEMERINTAH ${sekolah.kabupatenKota}` : "PEMERINTAH DAERAH")).toUpperCase()}
            </h1>
            <h2 className="font-extrabold text-[13px] uppercase">
              {(sekolah?.namaDinas || "DINAS PENDIDIKAN").toUpperCase()}
            </h2>
            <h2 className="font-black text-lg uppercase tracking-wider">{sekolah?.namaSekolah || "SEKOLAH DASAR"}</h2>
            <p className="text-[10px] font-medium text-slate-600">
              Alamat: {sekolah?.alamatSekolah || "-"}{sekolah?.kabupatenKota ? `, ${sekolah.kabupatenKota}` : ""}
            </p>
          </div>

          {/* JUDUL LAPORAN */}
          <div className="text-center pt-2 pb-4 space-y-1">
            <h3 className="font-black text-sm uppercase tracking-wide">LAPORAN REKAPITULASI NILAI SUMATIF &amp; RAPOR SEMESTER</h3>
            <p className="text-[11px] font-bold text-slate-700">Mata Pelajaran: {selectedMapel?.nama} ({selectedMapel?.kode})</p>
            <p className="text-[9.5px] font-semibold text-slate-500">
              Bobot NA SMT (C): {effectiveBobot.bobotSumatif}% NA SUMATIF (A) + {effectiveBobot.bobotSas}% NA SAS (B)
            </p>
          </div>

          {/* METADATA INFORMASI */}
          <div className="grid grid-cols-2 text-[10.5px] border border-slate-300 p-2.5 rounded bg-slate-50/50">
            <div className="space-y-1">
              <div><span className="font-semibold text-slate-500">Satuan Pendidikan:</span> <span className="font-bold">{sekolah?.namaSekolah || "SEKOLAH DASAR"}</span></div>
              <div><span className="font-semibold text-slate-500">Kelas / Rombel:</span> <span className="font-bold">Kelas {selectedClassAndParalel.kelas} - {selectedClassAndParalel.paralel}</span></div>
            </div>
            <div className="space-y-1 text-right">
              <div><span className="font-semibold text-slate-500">Tahun Pelajaran:</span> <span className="font-bold">{sekolah?.tahunPelajaran || "2025/2026"}</span></div>
              <div><span className="font-semibold text-slate-500">Semester:</span> <span className="font-bold">{sekolah?.semester || "1 (Ganjil)"}</span></div>
            </div>
          </div>

          {/* TABEL DATA PRINT */}
          <table className="w-full text-center text-[10px] border-collapse border border-black mt-2">
            <thead>
              <tr className="bg-slate-100 uppercase font-bold text-black border border-black">
                <th className="px-1 py-1.5 border border-black w-8">NO</th>
                <th className="px-1.5 py-1.5 border border-black w-14">NISN</th>
                <th className="px-3 py-1.5 border border-black text-left">NAMA PESERTA DIDIK</th>
                {activeTPs.map(tp => (
                  <th key={tp.id} className="px-0.5 py-1.5 border border-black w-16 text-[8.5px]">
                    {tp.kode}
                  </th>
                ))}
                <th className="px-1 py-1.5 border border-black w-24">NA SUMATIF (A)</th>
                <th className="px-1 py-1.5 border border-black w-14">NON TES</th>
                <th className="px-1 py-1.5 border border-black w-14">TES</th>
                <th className="px-1 py-1.5 border border-black w-24">NA SAS (B)</th>
                <th className="px-1 py-1.5 border border-black w-24 font-black">NA SMT (C)</th>
                <th className="px-1 py-1.5 border border-black w-16 font-black font-sans">PREDIKAT</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((siswa, idx) => {
                const { naSumatif, nonTes, tes, naSas, naSmt } = calculateSubjectBreakdown(
                  siswa.id,
                  selectedMapelId,
                  selectedClassAndParalel.kelas,
                  tpList,
                  nilai,
                  effectiveBobot
                );

                return (
                  <tr key={siswa.id} className="border border-black font-semibold text-black">
                    <td className="px-1 py-1 border border-black font-mono tabular-nums">{idx + 1}</td>
                    <td className="px-1.5 py-1 border border-black font-mono tabular-nums">{siswa.nisn}</td>
                    <td className="px-3 py-1 border border-black text-left font-bold uppercase truncate">{siswa.nama}</td>
                    {activeTPs.map(tp => {
                      const scoreKey = `${siswa.id}_${selectedMapelId}_${tp.id}`;
                      const score = nilai[scoreKey];
                      return (
                        <td key={tp.id} className="px-0.5 py-1 border border-black font-mono tabular-nums">
                          {score !== undefined ? score : "-"}
                        </td>
                      );
                    })}
                    <td className="px-1 py-1 border border-black font-mono tabular-nums bg-slate-50/50">
                      {naSumatif !== null ? formatNilai(naSumatif) : "-"}
                    </td>
                    <td className="px-1 py-1 border border-black font-mono tabular-nums">
                      {typeof nonTes === "number" ? nonTes : "-"}
                    </td>
                    <td className="px-1 py-1 border border-black font-mono tabular-nums">
                      {typeof tes === "number" ? tes : "-"}
                    </td>
                    <td className="px-1 py-1 border border-black font-mono tabular-nums bg-slate-50/50">
                      {naSas !== null ? formatNilai(naSas) : "-"}
                    </td>
                    <td className="px-1 py-1 border border-black font-mono tabular-nums font-bold bg-slate-100/50 text-[10.5px]">
                      {naSmt !== null ? formatNilai(naSmt) : "-"}
                    </td>
                    <td className="px-1 py-1 border border-black font-extrabold bg-slate-100/30 text-[11px] font-sans">
                      {naSmt !== null ? getPredikat(naSmt) : "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* SIGNATURE BLOCK */}
          <div className="pt-8 space-y-6 break-inside-avoid">
            <div className="grid grid-cols-2 text-center text-[10px] leading-normal font-sans text-black">
              <div className="flex flex-col min-h-[90px]">
                <span className="block font-semibold">Mengetahui,</span>
                <span className="block font-semibold">Kepala Sekolah {sekolah?.namaSekolah || "Sekolah Dasar"}</span>
                <div className="mt-auto pt-8">
                  <span className="block font-bold underline font-mono">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                  <span className="block text-[9px]">NIP. {sekolah?.nipKepalaSekolah || "................................................"}</span>
                </div>
              </div>
              <div className="flex flex-col min-h-[90px]">
                <span className="block font-semibold">
                  {sekolah?.kabupatenKota?.replace(/^(Kab\.|Kabupaten|Kota)\s+/i, "") || "Tempat"}, ............................... {new Date().getFullYear()}
                </span>
                <span className="block font-semibold">Guru Rombel / Wali Kelas</span>
                <div className="mt-auto pt-8">
                  {(() => {
                    const wali = guruList?.find(
                      g => g.kelas === selectedClassAndParalel.kelas &&
                      (selectedClassAndParalel.paralel === "Semua" || g.paralel === selectedClassAndParalel.paralel)
                    );
                    return (
                      <>
                        <span className="block font-bold underline font-mono">{wali?.nama || "................................................"}</span>
                        <span className="block text-[9px]">NIP. {wali?.nip || "................................................"}</span>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
