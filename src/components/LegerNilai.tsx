import React, { useState, useMemo } from "react";
import { DatabaseState, Mapel, getMapelForKelas, sortSiswaByName } from "../types";
import { Award, Download, Printer, Search, TrendingUp, Users, Star, RefreshCw } from "lucide-react";
import * as XLSX from "xlsx";
import { calculateStudentLegerSummary } from "../utils/gradeCalculator";

interface LegerNilaiProps {
  db: DatabaseState;
  selectedClass: string;
  selectedParalel: string;
  readOnlyStudentId?: string;
}

export const LegerNilai: React.FC<LegerNilaiProps> = ({
  db,
  selectedClass,
  selectedParalel,
  readOnlyStudentId
}) => {
  const isMuridMode = Boolean(readOnlyStudentId);
  const [searchTerm, setSearchTerm] = useState("");
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [successFeedback, setSuccessFeedback] = useState(false);
  const [calcCounter, setCalcCounter] = useState(0);

  const { siswa: allSiswa, mapel: allMapel, tp: tpList, nilai, sekolah } = db;

  // Filter and sort students alphabetically (A-Z) based on active class and paralel
  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        allSiswa.filter(
          s =>
            s.kelas === selectedClass &&
            (selectedParalel === "Semua" || s.paralel === selectedParalel)
        )
      ),
    [allSiswa, selectedClass, selectedParalel]
  );

  // Get subjects relevant for this class
  const classMapels = useMemo(
    () => getMapelForKelas(allMapel, selectedClass, sekolah?.jenjang),
    [allMapel, selectedClass, sekolah?.jenjang]
  );

  const getLegerHeaderLabel = (m: Mapel) => {
    const code = m.kode.toUpperCase();
    if (code === "PAIBP" || code === "PAI") return "PAIBP";
    if (code === "PP" || code === "PANCASILA" || code === "PKN") return "PEND. PANCASILA";
    if (code === "BINDO" || code === "INDONESIA") return "BHS. INDONESIA";
    if (code === "SBD" || code === "SENI" || code === "SENI RUPA") return "SENI RUPA";
    if (code === "BING" || code === "INGGRIS") return "BHS. INGGRIS";
    if (code === "MTK" || code === "MATEMATIKA") return "MATEMATIKA";
    if (code === "JAWA") return "BHS. JAWA";
    return m.nama.toUpperCase();
  };

  // Compile Leger Data for all filtered students (memoized)
  const studentLegerList = useMemo(
    () =>
      filteredStudents.map(student => ({
        student,
        ...calculateStudentLegerSummary(student, classMapels, allMapel, tpList, nilai, db.bobotRapor)
      })),
    [filteredStudents, classMapels, allMapel, tpList, nilai, db.bobotRapor]
  );

  // Sort by Average Score Descending to Assign Universal Class Ranking
  const { rankedLegerList, rankMap, sortedLegerByName, hasStats, classAvg, classHighest, classLowest, toppers } = useMemo(() => {
    const ranked = [...studentLegerList].sort((a, b) => {
      const scoreA = a.average ?? -1;
      const scoreB = b.average ?? -1;
      return scoreB - scoreA;
    });

    const ranks: { [studentId: string]: number } = {};
    let currentRank = 1;
    let previousScore = -1;

    ranked.forEach((item, index) => {
      if (item.average === null) {
        ranks[item.student.id] = 0;
        return;
      }
      const currentScore = item.average;
      if (index > 0 && currentScore < previousScore) {
        currentRank = index + 1;
      }
      ranks[item.student.id] = currentRank;
      previousScore = currentScore;
    });

    const sortedByName = [...studentLegerList].sort((a, b) => {
      const cmp = String(a.student.nama || "").trim().localeCompare(String(b.student.nama || "").trim(), "id", { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return String(a.student.nisn || "").trim().localeCompare(String(b.student.nisn || "").trim(), "id", { numeric: true });
    });

    const averages = ranked.map(x => x.average).filter((x): x is number => x !== null);
    const statsPresent = averages.length > 0;
    const avg = statsPresent ? averages.reduce((a, b) => a + b, 0) / averages.length : 0;
    const highest = statsPresent ? Math.max(...averages) : 0;
    const lowest = statsPresent ? Math.min(...averages) : 0;
    const top3 = ranked.filter(x => x.average !== null).slice(0, 3);

    return {
      rankedLegerList: ranked,
      rankMap: ranks,
      sortedLegerByName: sortedByName,
      hasStats: statsPresent,
      classAvg: avg,
      classHighest: highest,
      classLowest: lowest,
      toppers: top3
    };
  }, [studentLegerList]);

  // Search filter applied to the alphabetical list
  const displayedLeger = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return sortedLegerByName;
    return sortedLegerByName.filter(item =>
      item.student.nama.toLowerCase().includes(q) ||
      item.student.nisn.includes(q)
    );
  }, [sortedLegerByName, searchTerm]);

  const handleRecalculateRankings = () => {
    setIsRecalculating(true);
    setTimeout(() => {
      // Save rankMap to localStorage
      try {
        localStorage.setItem("leger_rank_mapping", JSON.stringify(rankMap));
      } catch (err) {
        console.warn("Gagal menyimpan pemetaan ranking leger:", err);
      }
      setIsRecalculating(false);
      setSuccessFeedback(true);
      setCalcCounter(prev => prev + 1);
      setTimeout(() => setSuccessFeedback(false), 3500);
    }, 850);
  };

  const handlePrintLeger = () => {
    window.print();
  };

  const handleExportExcel = () => {
    const titleRows = [
      ["REKAPITULASI LEGER NILAI AKHIR & PERINGKAT"],
      [sekolah.namaSekolah || "SEKOLAH DASAR"],
      [`KELAS: ${selectedClass} (${selectedParalel}) | TAHUN AJARAN: ${sekolah.tahunPelajaran || "-"} | SEMESTER: ${sekolah.semester || "-"}`],
      []
    ];
    const tableHeaders = [
      "NO",
      "NAMA SISWA",
      "NISN",
      ...classMapels.map((m) => getLegerHeaderLabel(m)),
      "JUMLAH",
      "RATA-RATA",
      "PERINGKAT"
    ];

    const dataRows = sortedLegerByName.map((row, idx) => {
      const rRank = rankMap[row.student.id] || 0;
      const isSelfRow = Boolean(readOnlyStudentId && row.student.id === readOnlyStudentId);
      const mapelCells = classMapels.map((m) => {
        const val = row.grades[m.id];
        return val !== null ? Math.round(val) : "-";
      });
      return [
        idx + 1,
        row.student.nama,
        isMuridMode && !isSelfRow ? "***" : row.student.nisn || "-",
        ...mapelCells,
        row.subjectCount > 0 ? Number(row.total.toFixed(0)) : "-",
        row.average !== null ? Number(row.average.toFixed(0)) : "-",
        rRank > 0 ? rRank : "-"
      ];
    });

    const aoa = [...titleRows, tableHeaders, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 15 },
      ...classMapels.map(() => ({ wch: 14 })),
      { wch: 10 },
      { wch: 12 },
      { wch: 12 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Leger_Kls_${selectedClass}`);
    XLSX.writeFile(
      wb,
      `Leger_Nilai_Kelas_${selectedClass}_${selectedParalel.replace(/\s+/g, "_")}.xlsx`
    );
  };

  return (
    <div className="flex-grow flex flex-col h-full overflow-hidden bg-slate-50 font-sans text-slate-900 leading-normal text-xs dark:bg-slate-950 dark:text-slate-100">
      
      {/* Configuration Header Card */}
      <div className="p-3 sm:p-4 bg-white border-b border-slate-200 no-print flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 flex-shrink-0 shadow-sm dark:bg-slate-900 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded bg-indigo-500 text-white shadow"><TrendingUp className="w-4 h-4" /></span>
            <span className="font-extrabold text-sm text-slate-800 uppercase dark:text-slate-100">Leger Nilai Akhir & Ranking Kelas</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Rekapitulasi seluruh nilai mata pelajaran, jumlah, rata-rata, dan peringkat siswa kelas aktif <b>{selectedClass} paralel {selectedParalel}</b>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {!isMuridMode && (
            <button
              onClick={handleRecalculateRankings}
              disabled={isRecalculating}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-50 text-[11px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRecalculating ? 'animate-spin' : ''}`} />
              {isRecalculating ? "Menghitung..." : "Hitung Ulang Peringkat"}
            </button>
          )}

          <button
            id="export-leger-excel-btn"
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all text-[11px]"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor Excel (.xlsx)
          </button>
          
          <button
            onClick={handlePrintLeger}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all text-[11px]"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Leger / PDF
          </button>
        </div>
      </div>

      {successFeedback && (
        <div className="no-print mx-3 sm:mx-6 mt-4 p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200 flex items-center gap-2 text-[11px] font-bold">
          <Award className="w-4 h-4 text-emerald-600" />
          <span>Sistem berhasil mengurutkan siswa berdasarkan nilai rata-rata, memperbarui pemetaan peringkat di local storage, dan menyegarkan tampilan dashboard kelas!</span>
        </div>
      )}

      {/* Main Stats Summary Row - No Print */}
      <div className="p-3 sm:p-5 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 no-print flex-shrink-0 bg-slate-50 border-b border-slate-200 dark:bg-slate-950 dark:border-slate-900">
        {/* Card 1: Total Stud */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex items-center gap-3.5 shadow-xs dark:bg-slate-900 dark:border-slate-800">
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">Total Siswa Terdaftar</span>
            <span className="block text-lg font-black text-slate-800 font-mono dark:text-slate-100">{filteredStudents.length} Anak</span>
          </div>
        </div>

        {/* Card 2: Avg Score */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex items-center gap-3.5 shadow-xs dark:bg-slate-900 dark:border-slate-800">
          <div className="p-2.5 rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950/40 dark:text-teal-400">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">Rata-rata Kelas</span>
            <span className="block text-lg font-black text-slate-800 font-mono dark:text-slate-100">
              {hasStats ? classAvg.toFixed(2) : "-"}
            </span>
          </div>
        </div>

        {/* Card 3: Best Topper */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex items-center gap-3.5 shadow-xs dark:bg-slate-900 dark:border-slate-800">
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-500 dark:bg-amber-950/40 dark:text-amber-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">Nilai Tertinggi</span>
            <span className="block text-lg font-black text-slate-800 font-mono dark:text-slate-100">
              {hasStats ? classHighest.toFixed(2) : "-"}
            </span>
          </div>
        </div>

        {/* Card 4: Lowest Score */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex items-center gap-3.5 shadow-xs dark:bg-slate-900 dark:border-slate-800">
          <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
            <Star className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">Nilai Terendah</span>
            <span className="block text-lg font-black text-slate-800 font-mono dark:text-slate-100">
              {hasStats ? classLowest.toFixed(2) : "-"}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-hidden flex flex-col p-3 sm:p-6 space-y-4 sm:space-y-6">
        
        {/* Dynamic Search & Top Rankers Ribbon - No Print */}
        <div className="no-print flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 flex-shrink-0">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari siswa berdasarkan nama / NISN..."
              className="w-full rounded-lg border border-slate-200 pl-10 pr-4 py-2 text-xs bg-white focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all font-semibold text-slate-800 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Golden Ribbon Showcase */}
          {toppers.length > 0 && (
            <div className="flex items-center gap-3 bg-indigo-50/50 dark:bg-indigo-950/20 px-3 py-1.5 rounded-lg border border-indigo-100/30 overflow-x-auto text-[10px]">
              <span className="font-extrabold text-indigo-900 uppercase tracking-wider flex items-center gap-1 dark:text-indigo-400">
                <Award className="w-3.5 h-3.5 text-amber-500" /> Top 3 Kelas:
              </span>
              {toppers.map((item, id) => (
                <div key={item.student.id} className="flex items-center gap-1 bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 shadow-xs">
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center font-bold text-[9px] ${
                    id === 0 ? "bg-amber-400 text-white" : id === 1 ? "bg-slate-300 text-slate-800" : "bg-amber-700 text-white"
                  }`}>
                    {id + 1}
                  </span>
                  <span className="font-bold text-slate-800 uppercase dark:text-slate-100 max-w-[120px] truncate">{item.student.nama}</span>
                  <span className="font-mono text-slate-500">({item.average !== null ? item.average.toFixed(1) : "-"})</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* PRINT ONLY HEADER */}
        <div className="print-only text-center text-slate-950 space-y-1 pb-4 leading-tight">
          <h2 className="font-black text-md uppercase">REKAPITULASI LEGER NILAI AKHIR & PERINGKAT</h2>
          <h3 className="font-black text-sm uppercase">{sekolah.namaSekolah}</h3>
          <div className="text-[10px] font-medium font-mono">
            KELAS: {selectedClass} - {selectedParalel} | TAHUN AJARAN: {sekolah.tahunPelajaran} | SEMESTER: {sekolah.semester}
          </div>
          <div className="border-b-2 border-black w-full pt-1" />
        </div>

        {/* Scalable Sheet / Table Container */}
        <div className="flex-grow overflow-auto bg-white rounded-lg border border-slate-300 shadow-xs print:border-0 print:shadow-none dark:bg-slate-900 dark:border-slate-800">
          <table className="w-full text-[10.5px] border-collapse table-auto border border-slate-400">
            <thead>
              <tr className="bg-[#C6D9F1] text-slate-800 font-extrabold text-center uppercase border border-slate-400 dark:bg-indigo-950/40 dark:text-indigo-200">
                <th className="px-1.5 py-2.5 border border-slate-400 w-11 text-center font-bold">NO</th>
                <th className="px-3 py-2.5 border border-slate-400 text-left min-w-[190px] font-bold">NAMA SISWA</th>
                <th className="px-2 py-2.5 border border-slate-400 w-20 text-center font-mono font-bold">NISN</th>
                
                {/* Dynamically Map Course Columns with getLegerHeaderLabel */}
                {classMapels.map(m => (
                  <th key={m.id} className="px-1 py-2.5 border border-slate-400 text-center text-[9px] font-semibold tracking-tight min-w-[65px] leading-snug" title={m.nama}>
                    {getLegerHeaderLabel(m)}
                  </th>
                ))}

                <th className="px-2 py-2.5 border border-[#9bc2e6] w-18 text-center font-black bg-[#BDD7EE] text-slate-900 dark:bg-indigo-950/60 dark:text-indigo-200">JUMLAH</th>
                <th className="px-2 py-2.5 border border-[#9bc2e6] w-18 text-center font-black bg-[#BDD7EE] text-slate-900 dark:bg-indigo-950/60 dark:text-indigo-200">RATA 2</th>
                <th className="px-2 py-2.5 border border-[#c6e0b4] w-18 text-center font-black bg-[#E2EFDA] text-slate-900 dark:bg-emerald-950/40 dark:text-emerald-300">PERINGKAT</th>
              </tr>
            </thead>
            <tbody className="font-medium text-slate-700 dark:text-slate-200">
              {displayedLeger.length === 0 ? (
                <tr>
                  <td colSpan={3 + classMapels.length + 3} className="px-4 py-8 text-center text-slate-400 border border-slate-400 dark:text-slate-500">
                    Tidak ada data leger siswa ditemukan pada konfigurasi filter saat ini.
                  </td>
                </tr>
              ) : (
                displayedLeger.map((row, idx) => {
                  const rRank = rankMap[row.student.id] || 0;
                  const isTop3 = rRank > 0 && rRank <= 3;
                  const isSelfRow = Boolean(readOnlyStudentId && row.student.id === readOnlyStudentId);
                  return (
                    <tr
                      key={row.student.id}
                      className={`hover:bg-slate-50 transition-colors border border-slate-400 text-slate-900 dark:text-slate-100 ${
                        isSelfRow
                          ? "bg-indigo-50/70 ring-1 ring-inset ring-indigo-400 dark:bg-indigo-950/30"
                          : isTop3
                          ? "bg-amber-50/15 dark:bg-amber-950/5"
                          : ""
                      }`}
                    >
                      {/* NO Column */}
                      <td className="px-1.5 py-2 border border-slate-400 text-center font-bold text-slate-800 dark:text-slate-300 font-mono">
                        {idx + 1}
                      </td>

                      {/* Name Column */}
                      <td className="px-3 py-2 border border-slate-400 text-left font-bold uppercase text-slate-800 dark:text-slate-100">
                        <span>{row.student.nama}</span>
                        {isSelfRow && (
                          <span className="ml-2 px-1.5 py-0.5 text-[9px] rounded bg-indigo-600 text-white font-extrabold uppercase tracking-wider">
                            Akun Saya
                          </span>
                        )}
                      </td>

                      {/* NISN Column */}
                      <td className="px-2 py-2 border border-slate-400 font-mono text-slate-500 text-center">
                        {isMuridMode && !isSelfRow ? "***" : (row.student.nisn || "-")}
                      </td>

                      {/* Dynamically Fill Course Grades */}
                      {classMapels.map(m => {
                        const scoreVal = row.grades[m.id];
                        const roundedScore = scoreVal !== null ? Math.round(scoreVal) : null;
                        const kktpVal = m.kktp !== undefined ? m.kktp : 75;
                        const isUnderBoundary = roundedScore !== null && roundedScore < kktpVal;
                        
                        return (
                          <td
                            key={m.id}
                            className={`px-1 py-2 border border-slate-400 font-mono text-center font-bold text-[11.5px] ${
                              isUnderBoundary ? "text-rose-600 bg-rose-50/20 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"
                            }`}
                          >
                            {roundedScore !== null ? roundedScore : <span className="text-slate-400 dark:text-slate-600">-</span>}
                          </td>
                        );
                      })}

                      {/* Total Score Column */}
                      <td className="px-2 py-2 border border-slate-400 font-mono font-black text-slate-900 dark:text-white text-center bg-[#F2F6FA] dark:bg-slate-800/40">
                        {row.subjectCount > 0 ? row.total.toFixed(0) : "-"}
                      </td>

                      {/* Average Score Column (Rounded Integer to match reference Excel) */}
                      <td className="px-2 py-2 border border-slate-400 font-mono font-black text-slate-900 dark:text-white text-center bg-[#F2F6FA] dark:bg-slate-800/40">
                        {row.average !== null ? row.average.toFixed(0) : "-"}
                      </td>

                      {/* Rank Peringkat Column */}
                      <td className={`px-2 py-2 border border-slate-400 font-mono font-extrabold text-center text-[12px] bg-[#F7FBEF] dark:bg-emerald-950/10 ${
                        isTop3 ? "text-emerald-700 font-black" : "text-slate-800 dark:text-slate-300"
                      }`}>
                        {rRank > 0 ? rRank : "-"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PRINT ONLY SIGNATURE BLOCK */}
        <div className="print-only pt-12 space-y-6">
          <div className="grid grid-cols-2 text-center text-[10px] leading-normal font-sans text-black">
            <div className="flex flex-col min-h-[100px]">
              <span className="block font-semibold">Kepala Sekolah,</span>
              <div className="mt-auto">
                <span className="block font-bold underline font-mono">{sekolah.namaKepalaSekolah}</span>
                <span className="block text-[9px]">NIP. {sekolah.nipKepalaSekolah}</span>
              </div>
            </div>
            <div className="flex flex-col min-h-[100px]">
              <span className="block font-semibold">Wali Kelas,</span>
              <div className="mt-auto">
                <span className="block font-bold underline font-mono">..........................................</span>
                <span className="block text-[9px]">NIP. ........................................</span>
              </div>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
