import React, { useEffect, useMemo, useState } from "react";
import {
  AbsenSiswa,
  AbsenMap,
  BobotNilaiRapor,
  Guru,
  Mapel,
  NilaiMap,
  Sekolah,
  Siswa,
  SiswaEkstraMap,
  TP,
  sortSiswaByName
} from "../types";
import {
  Sparkles,
  CheckCircle,
  Award,
  AlertTriangle,
  Download,
  Upload,
  X,
  Printer,
  Sliders,
  RotateCcw,
  Smartphone,
  Table2,
  Search,
  Layers
} from "lucide-react";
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
  absen?: AbsenMap;
  siswaEkstra?: SiswaEkstraMap;
  onBulkUpdateAbsen?: (entries: Record<string, Partial<AbsenSiswa>>) => void;
  onUpdateSiswaEkstra?: (keyOrObject: string | Record<string, string>, value?: string) => void;
  kokurikulerConfig?: {
    dimsByKelas?: Record<string, string[]>;
    kaihByKelas?: Record<string, string[]>;
  };
  onUpdateKokurikulerConfig?: (
    kelasKey: string,
    type: "dimsByKelas" | "kaihByKelas",
    values: string[]
  ) => void;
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
  isViewingArchive = false,
  absen,
  siswaEkstra,
  onBulkUpdateAbsen,
  onUpdateSiswaEkstra
}: InputNilaiProps) {
  const [selectedMapelId, setSelectedMapelId] = useState<string>(mapelList[0]?.id || "");
  const [tempFeedback, setTempFeedback] = useState<string | null>(null);
  const [localBobot, setLocalBobot] = useState<BobotNilaiRapor>(() => normalizeBobotRapor(bobotRapor));
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [isMobileCardMode, setIsMobileCardMode] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );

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

  const visibleStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return filteredStudents;
    return filteredStudents.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        String(s.nisn || "").toLowerCase().includes(q)
    );
  }, [filteredStudents, studentSearch]);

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

  const adjustCellScore = (studentId: string, keySuffix: string, delta: number) => {
    if (isViewingArchive || !selectedMapelId) return;
    const scoreKey = `${studentId}_${selectedMapelId}_${keySuffix}`;
    const existing = nilai[scoreKey];
    const base = typeof existing === "number" && Number.isFinite(existing) ? existing : currentKktp;
    const nextVal = Math.max(0, Math.min(100, Math.round(base + delta)));
    handleCellChange(studentId, keySuffix, String(nextVal));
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

  const handleDownloadUnifiedTemplate = () => {
    if (filteredStudents.length === 0) {
      showAlert("Tidak ada siswa aktif pada kelas terpilih untuk membuat template terpadu.", "warning");
      return;
    }

    const wb = XLSX.utils.book_new();
    const usedSheetNames = new Set<string>();
    const makeSafeSheetName = (raw: string) => {
      const cleaned = raw.replace(/[\[\]\*\?\/\\:]/g, "_").trim() || "Sheet";
      let candidate = cleaned.slice(0, 31);
      let idx = 2;
      while (usedSheetNames.has(candidate.toUpperCase())) {
        const suffix = `_${idx++}`;
        candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
      }
      usedSheetNames.add(candidate.toUpperCase());
      return candidate;
    };

    mapelList.forEach((m) => {
      const mapelTps = tpList.filter(
        (t) => t.kelas === selectedClassAndParalel.kelas && t.mapelId === m.id
      );
      const headers = ["NISN", "Nama Siswa", ...mapelTps.map((tp) => tp.kode), "NONTES", "TES"];
      const rows = filteredStudents.map((siswa) => {
        const rowData: Record<string, string | number> = {
          NISN: siswa.nisn,
          "Nama Siswa": siswa.nama
        };
        mapelTps.forEach((tp) => {
          const val = nilai[`${siswa.id}_${m.id}_${tp.id}`];
          rowData[tp.kode] = val !== undefined ? val : "";
        });
        const nt = nilai[`${siswa.id}_${m.id}_NONTES`];
        const ts = nilai[`${siswa.id}_${m.id}_TES`];
        rowData["NONTES"] = nt !== undefined ? nt : "";
        rowData["TES"] = ts !== undefined ? ts : "";
        return rowData;
      });
      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
      ws["!cols"] = [
        { wch: 15 },
        { wch: 26 },
        ...mapelTps.map(() => ({ wch: 10 })),
        { wch: 10 },
        { wch: 10 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, makeSafeSheetName(`Nilai_${m.kode}`));
    });

    const absenHeaders = ["NISN", "Nama Siswa", "Sakit", "Izin", "Alfa", "Catatan Wali Kelas"];
    const absenRows = filteredStudents.map((siswa) => {
      const a = absen?.[siswa.id];
      return {
        NISN: siswa.nisn,
        "Nama Siswa": siswa.nama,
        Sakit: a?.sakit ?? 0,
        Izin: a?.izin ?? 0,
        Alfa: a?.alfa ?? 0,
        "Catatan Wali Kelas": a?.catatan ?? ""
      };
    });
    const absenWs = XLSX.utils.json_to_sheet(absenRows, { header: absenHeaders });
    absenWs["!cols"] = [{ wch: 15 }, { wch: 26 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 45 }];
    XLSX.utils.book_append_sheet(wb, absenWs, makeSafeSheetName("Absensi_Catatan"));

    const kokuHeaders = ["NISN", "Nama Siswa", "Deskripsi Kokurikuler"];
    const kokuRows = filteredStudents.map((siswa) => ({
      NISN: siswa.nisn,
      "Nama Siswa": siswa.nama,
      "Deskripsi Kokurikuler": siswaEkstra?.[`${siswa.id}_P5_DESC`] ?? ""
    }));
    const kokuWs = XLSX.utils.json_to_sheet(kokuRows, { header: kokuHeaders });
    kokuWs["!cols"] = [{ wch: 15 }, { wch: 26 }, { wch: 55 }];
    XLSX.utils.book_append_sheet(wb, kokuWs, makeSafeSheetName("Kokurikuler"));

    XLSX.writeFile(
      wb,
      `Template_Terpadu_Kelas_${selectedClassAndParalel.kelas}_${selectedClassAndParalel.paralel}.xlsx`
    );
  };

  const handleUploadUnifiedExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewingArchive) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });

        const findStudentFromRow = (row: Record<string, unknown>) => {
          const nisnRaw = String(row["NISN"] ?? row["nisn"] ?? row["Nisn"] ?? "").trim();
          const nisRaw = String(row["NIS"] ?? row["nis"] ?? row["NIPD"] ?? "").trim();
          const namaRaw = String(row["Nama Siswa"] ?? row["NAMA SISWA"] ?? row["Nama"] ?? row["nama"] ?? "").trim().toLowerCase();

          let matched = nisnRaw && nisnRaw !== "-"
            ? filteredStudents.find((s) => String(s.nisn || "").trim() === nisnRaw)
            : undefined;
          if (!matched && nisRaw && nisRaw !== "-") {
            matched = filteredStudents.find((s) => String(s.nis || "").trim() === nisRaw);
          }
          if (!matched && namaRaw) {
            matched = filteredStudents.find((s) => String(s.nama || "").trim().toLowerCase() === namaRaw);
          }
          return matched;
        };

        const batchNilai: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
        const absenUpdates: Record<string, Partial<AbsenSiswa>> = {};
        const kokuUpdates: Record<string, string> = {};

        workbook.SheetNames.forEach((sheetName) => {
          const ws = workbook.Sheets[sheetName];
          if (!ws) return;
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
          if (rows.length === 0) return;

          const upperName = sheetName.trim().toUpperCase();
          if (upperName.startsWith("NILAI_")) {
            const codeToken = upperName.slice(6).trim();
            const targetMapel = mapelList.find(
              (m) =>
                m.kode.toUpperCase() === codeToken ||
                m.nama.toUpperCase().replace(/[^A-Z0-9]/g, "") === codeToken.replace(/[^A-Z0-9]/g, "")
            );
            if (!targetMapel) return;
            const targetTps = tpList.filter(
              (t) => t.kelas === selectedClassAndParalel.kelas && t.mapelId === targetMapel.id
            );

            rows.forEach((row) => {
              const student = findStudentFromRow(row);
              if (!student) return;

              targetTps.forEach((tp) => {
                const rawVal = row[tp.kode];
                if (rawVal !== undefined && String(rawVal).trim() !== "") {
                  const score = parseCleanScore(rawVal);
                  if (score !== null) {
                    batchNilai.push({ studentId: student.id, mapelId: targetMapel.id, tpId: tp.id, val: score });
                  }
                }
              });

              const ntVal = row["NONTES"] ?? row["NON TES"] ?? row["nontes"];
              if (ntVal !== undefined && String(ntVal).trim() !== "") {
                const score = parseCleanScore(ntVal);
                if (score !== null) {
                  batchNilai.push({ studentId: student.id, mapelId: targetMapel.id, tpId: "NONTES", val: score });
                }
              }

              const tVal = row["TES"] ?? row["tes"];
              if (tVal !== undefined && String(tVal).trim() !== "") {
                const score = parseCleanScore(tVal);
                if (score !== null) {
                  batchNilai.push({ studentId: student.id, mapelId: targetMapel.id, tpId: "TES", val: score });
                }
              }
            });
          } else if (upperName.includes("ABSEN")) {
            rows.forEach((row) => {
              const student = findStudentFromRow(row);
              if (!student) return;
              const patch: Partial<AbsenSiswa> = {};
              const parseIntNonNeg = (v: unknown) => {
                const n = Number(String(v ?? "").trim());
                return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
              };
              const sVal = parseIntNonNeg(row["Sakit"] ?? row["sakit"] ?? row["SAKIT"]);
              const iVal = parseIntNonNeg(row["Izin"] ?? row["izin"] ?? row["IZIN"]);
              const aVal = parseIntNonNeg(row["Alfa"] ?? row["Alpa"] ?? row["alfa"] ?? row["ALFA"]);
              const catRaw = row["Catatan Wali Kelas"] ?? row["Catatan"] ?? row["catatan"];
              if (sVal !== undefined) patch.sakit = sVal;
              if (iVal !== undefined) patch.izin = iVal;
              if (aVal !== undefined) patch.alfa = aVal;
              if (catRaw !== undefined && String(catRaw).trim() !== "") {
                patch.catatan = String(catRaw).trim();
              }
              if (Object.keys(patch).length > 0) {
                absenUpdates[student.id] = patch;
              }
            });
          } else if (upperName.includes("KOKURIKULER")) {
            rows.forEach((row) => {
              const student = findStudentFromRow(row);
              if (!student) return;
              const descRaw = row["Deskripsi Kokurikuler"] ?? row["Kokurikuler"] ?? row["Deskripsi"] ?? "";
              const desc = String(descRaw).trim();
              if (desc) {
                kokuUpdates[`${student.id}_P5_DESC`] = desc;
              }
            });
          }
        });

        if (batchNilai.length > 0) {
          if (onBulkUpdateNilai) {
            onBulkUpdateNilai(batchNilai);
          } else {
            batchNilai.forEach((item) => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
          }
        }
        const absenCount = Object.keys(absenUpdates).length;
        if (absenCount > 0 && onBulkUpdateAbsen) {
          onBulkUpdateAbsen(absenUpdates);
        }
        const kokuCount = Object.keys(kokuUpdates).length;
        if (kokuCount > 0 && onUpdateSiswaEkstra) {
          onUpdateSiswaEkstra(kokuUpdates);
        }

        if (batchNilai.length === 0 && absenCount === 0 && kokuCount === 0) {
          showAlert("Tidak ada data yang cocok pada file Excel terpadu. Pastikan menggunakan Template Terpadu.", "warning");
        } else {
          const msg = `Impor Terpadu sukses: ${batchNilai.length} nilai mapel, ${absenCount} absensi/catatan, dan ${kokuCount} deskripsi kokurikuler disinkronkan.`;
          setTempFeedback(msg);
          setTimeout(() => setTempFeedback(null), 5000);
          showAlert(msg, "success");
        }
      } catch (err) {
        console.error(err);
        showAlert("Gagal memproses file Excel Terpadu.", "error");
      } finally {
        e.target.value = "";
      }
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

          <div>
            <label className="block text-[9px] font-bold text-slate-400 uppercase">Tampilan Input:</label>
            <div className="flex items-center gap-1 mt-1 bg-white border border-slate-200 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setIsMobileCardMode(false)}
                className={`px-2 py-1 rounded text-[9.5px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors ${
                  !isMobileCardMode ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Table2 className="w-3 h-3" /> Tabel
              </button>
              <button
                id="toggle-mobile-card-mode-btn"
                type="button"
                onClick={() => setIsMobileCardMode(true)}
                className={`px-2 py-1 rounded text-[9.5px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors ${
                  isMobileCardMode ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Smartphone className="w-3 h-3" /> Kartu HP
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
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

        {/* Excel Importer & Cetak/Ekspor Panel + Unified Multi-Sheet Importer */}
        {filteredStudents.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pb-1">
            {activeTPs.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap justify-between items-center gap-2">
                <div className="space-y-0.5">
                  <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-emerald-800 flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5 text-emerald-600" /> Import Nilai Mapel Ini
                  </span>
                  <p className="text-[9px] text-slate-500 leading-tight">
                    Template &amp; impor khusus {selectedMapel?.kode || "mapel"}.
                  </p>
                </div>
                <div className="flex flex-row gap-1.5 items-center">
                  <button
                    type="button"
                    onClick={handleDownloadNilaiTemplate}
                    className="bg-white hover:bg-slate-50 text-slate-700 font-bold px-2.5 py-1.5 border border-slate-300 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" /> Template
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
            )}

            {/* Impor Masal Terpadu (Semua Mapel + Absensi + Kokurikuler) */}
            <div className="bg-indigo-50/50 rounded-xl border border-indigo-200 p-3 flex flex-wrap justify-between items-center gap-2">
              <div className="space-y-0.5">
                <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-indigo-900 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" /> Impor Terpadu (Nilai+Absen+Kokurikuler)
                </span>
                <p className="text-[9px] text-indigo-700/80 leading-tight">
                  1 file Excel multi-sheet untuk seluruh mapel, absensi, dan kokurikuler.
                </p>
              </div>
              <div className="flex flex-row gap-1.5 items-center">
                <button
                  id="download-unified-template-btn"
                  type="button"
                  onClick={handleDownloadUnifiedTemplate}
                  className="bg-white hover:bg-indigo-50 text-indigo-700 font-bold px-2.5 py-1.5 border border-indigo-300 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Template Terpadu
                </button>
                {!isViewingArchive && (
                  <label className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center select-none">
                    <Upload className="w-3.5 h-3.5" /> Impor Terpadu
                    <input
                      id="upload-unified-excel-input"
                      type="file"
                      accept=".xlsx, .xls"
                      onChange={handleUploadUnifiedExcel}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {activeTPs.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex flex-wrap justify-between items-center gap-2">
                <div className="space-y-0.5">
                  <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-slate-800 flex items-center gap-1">
                    <Printer className="w-3.5 h-3.5 text-slate-600" /> Cetak &amp; Ekspor Laporan
                  </span>
                  <p className="text-[9px] text-slate-500 leading-tight">
                    Unduh hasil nilai terhitung ke Excel atau cetak PDF.
                  </p>
                </div>
                <div className="flex flex-row gap-1.5 items-center">
                  <button
                    type="button"
                    onClick={handleExportReportExcel}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center"
                  >
                    <Download className="w-3.5 h-3.5" /> Ekspor
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintGrades}
                    className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold px-2.5 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs text-center"
                  >
                    <Printer className="w-3.5 h-3.5" /> Cetak
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {filteredStudents.length > 0 && activeTPs.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative max-w-xs w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari siswa berdasarkan nama / NISN..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="text-[10px] font-bold text-slate-500">
              Menampilkan {visibleStudents.length} dari {filteredStudents.length} siswa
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
        ) : isMobileCardMode ? (
          /* ================= MOBILE CARD QUICK-ENTRY MODE ================= */
          <div id="mobile-card-input-list" className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleStudents.map((siswa, sIdx) => {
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
              const belowKktp = naSmt !== null && naSmt < currentKktp;

              return (
                <div
                  key={siswa.id}
                  className={`rounded-xl border p-3.5 space-y-3 bg-white shadow-xs ${
                    belowKktp ? "border-rose-300 bg-rose-50/20" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 uppercase truncate">
                        {sIdx + 1}. {siswa.nama}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        NISN {siswa.nisn} · Kls {siswa.kelas}-{siswa.paralel}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                      <div className={`px-2 py-1 rounded-lg text-xs font-black ${
                        naSmt === null
                          ? "bg-slate-100 text-slate-500"
                          : belowKktp
                          ? "bg-rose-100 text-rose-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}>
                        NA: {naSmt !== null ? formatNilai(naSmt) : "-"}
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-extrabold">
                        {naSmt !== null ? getPredikat(naSmt) : "-"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {activeTPs.map((tp) => {
                      const scoreKey = `${siswa.id}_${selectedMapelId}_${tp.id}`;
                      const score = nilai[scoreKey] !== undefined ? nilai[scoreKey] : "";
                      const isLow = typeof score === "number" && score < currentKktp;
                      return (
                        <div key={tp.id} className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="text-[11px] font-bold text-slate-800 block">{tp.kode}</span>
                            <span className="text-[10px] text-slate-500 block truncate">{tp.deskripsi}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isViewingArchive}
                              onClick={() => adjustCellScore(siswa.id, tp.id, -1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 active:bg-slate-200 font-bold text-sm text-slate-700 disabled:opacity-50 cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              max="100"
                              disabled={isViewingArchive}
                              placeholder="-"
                              value={score}
                              onChange={(e) => handleCellChange(siswa.id, tp.id, e.target.value)}
                              className={`w-14 h-8 rounded-lg border text-center font-mono tabular-nums font-bold text-xs outline-none focus:ring-1 focus:ring-indigo-500 ${
                                isLow ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-300 text-slate-900"
                              }`}
                            />
                            <button
                              type="button"
                              disabled={isViewingArchive}
                              onClick={() => adjustCellScore(siswa.id, tp.id, 1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 active:bg-slate-200 font-bold text-sm text-slate-700 disabled:opacity-50 cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <div className="bg-rose-50/40 border border-rose-100 rounded-lg p-2 space-y-1">
                        <span className="text-[10px] font-bold text-rose-800 block uppercase">SAS Non-Tes</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isViewingArchive}
                            onClick={() => adjustCellScore(siswa.id, "NONTES", -1)}
                            className="w-7 h-7 rounded border border-rose-200 bg-white font-bold text-xs cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            max="100"
                            disabled={isViewingArchive}
                            placeholder="-"
                            value={nonTes}
                            onChange={(e) => handleCellChange(siswa.id, "NONTES", e.target.value)}
                            className="w-full h-7 rounded border border-rose-200 bg-white text-center font-mono tabular-nums font-bold text-xs"
                          />
                          <button
                            type="button"
                            disabled={isViewingArchive}
                            onClick={() => adjustCellScore(siswa.id, "NONTES", 1)}
                            className="w-7 h-7 rounded border border-rose-200 bg-white font-bold text-xs cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="bg-rose-50/40 border border-rose-100 rounded-lg p-2 space-y-1">
                        <span className="text-[10px] font-bold text-rose-800 block uppercase">SAS Tes</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isViewingArchive}
                            onClick={() => adjustCellScore(siswa.id, "TES", -1)}
                            className="w-7 h-7 rounded border border-rose-200 bg-white font-bold text-xs cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            max="100"
                            disabled={isViewingArchive}
                            placeholder="-"
                            value={tes}
                            onChange={(e) => handleCellChange(siswa.id, "TES", e.target.value)}
                            className="w-full h-7 rounded border border-rose-200 bg-white text-center font-mono tabular-nums font-bold text-xs"
                          />
                          <button
                            type="button"
                            disabled={isViewingArchive}
                            onClick={() => adjustCellScore(siswa.id, "TES", 1)}
                            className="w-7 h-7 rounded border border-rose-200 bg-white font-bold text-xs cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-100">
                    <span>NA Sumatif (A): <b className="text-slate-800">{naSumatif !== null ? formatNilai(naSumatif) : "-"}</b></span>
                    <span>NA SAS (B): <b className="text-slate-800">{naSas !== null ? formatNilai(naSas) : "-"}</b></span>
                    <span>KKTP: <b>{currentKktp}</b></span>
                  </div>
                </div>
              );
            })}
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
                {visibleStudents.map(siswa => {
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
