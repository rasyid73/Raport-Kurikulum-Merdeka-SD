import React, { useEffect, useMemo, useState } from "react";
import { DatabaseState, GradDocMetadataEntry, GradSettings, JENJANG_META, RaporSettings, Siswa, Mapel, getGraduationKelas, getMapelForKelas, isGraduationKelas, Sekolah, Guru, NilaiMap, normalizeJenjang, normalizeKelasCode, normalizeSemesterNumber, sortSiswaByName } from "../types";
import { calculateSubjectFinalScore } from "../utils/gradeCalculator";
import { showAlert } from "../utils/uiFeedback";
import { 
  Award, 
  Printer, 
  Settings, 
  CheckCircle, 
  Download, 
  FileText, 
  ShieldCheck, 
  Clipboard, 
  UserCheck, 
  Search, 
  Wrench, 
  Check, 
  X, 
  Sliders, 
  Calendar,
  Layers,
  Sparkles
} from "lucide-react";
import * as XLSX from "xlsx";

interface KelulusanIjazahProps {
  db: DatabaseState;
  onUpdateNilai: (studentId: string, mapelId: string, tpId: string, val?: number) => void;
  onBulkUpdateNilai?: (entries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }>) => void;
  onUpdateGradSettings?: (settings: GradSettings) => void;
  onUpdateGradMetadata?: (studentId: string, entry: GradDocMetadataEntry) => void;
  onUpdateRaporSettings?: (patch: Partial<RaporSettings>) => void;
  sekolah: Sekolah;
  guruList: Guru[];
  selectedClass?: string;
  selectedParalel?: string;
  readOnlyStudentId?: string;
  isAdmin?: boolean;
  isViewingArchive?: boolean;
}

export default function KelulusanIjazah({
  db,
  onUpdateNilai,
  onBulkUpdateNilai,
  onUpdateGradSettings,
  onUpdateGradMetadata,
  onUpdateRaporSettings,
  sekolah,
  guruList,
  selectedClass = "VI",
  selectedParalel = "Semua",
  readOnlyStudentId,
  isAdmin = true,
  isViewingArchive = false
}: KelulusanIjazahProps) {
  const isMuridMode = Boolean(readOnlyStudentId);
  const isReadOnlyEdit = isMuridMode || Boolean(isViewingArchive);
  // Navigation Menu (Sub-Menus)
  // 1. Olah Nilai
  // 2. Nilai Ijazah
  // 3. Kelulusan
  const [activeTab, setActiveTab] = useState<"olah_nilai" | "nilai_ijazah" | "kelulusan">(
    readOnlyStudentId ? "kelulusan" : "olah_nilai"
  );

  // Secondary sub-tabs for Olah Nilai
  // - V S1 (Smt 9), V S2 (Smt 10), VI S1 (Smt 11), VI S2 (Smt 12), ASAJ, Karakter
  const [olahNilaiTab, setOlahNilaiTab] = useState<"v_s1" | "v_s2" | "vi_s1" | "vi_s2" | "asaj" | "karakter">("vi_s1");

  // Secondary sub-tabs for Nilai Ijazah
  // - Nilai Ijazah
  const [nilaiIjazahTab, setNilaiIjazahTab] = useState<"rekap">("rekap");

  // Secondary sub-tabs for Kelulusan Documents
  // - Pengumuman, SKL, Sertifikat Karakter, Transkrip, Simudik
  const [docTab, setDocTab] = useState<"pengumuman" | "skl" | "karakter" | "transkrip" | "simudik">("pengumuman");

  // Filter & Search student
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");

  // Cetak Massal (Bulk Print) state
  const [isBulkPrint, setIsBulkPrint] = useState(false);
  const [bulkPrintDoc, setBulkPrintDoc] = useState<"skl" | "transkrip">("skl");

  const defaultGradSettings: GradSettings = {
    bobotRapor: 70,
    bobotAsaj: 30,
    tglSertifikatKarakter: "12 Juni 2026",
    tglKelulusan: "15 Juni 2026",
    tglIjazah: "16 Juni 2026"
  };

  // Settings for Graduation (Synced with Server DB, with local fallback)
  const [settings, setSettings] = useState<GradSettings>(() => {
    if (db.gradSettings) return { ...defaultGradSettings, ...db.gradSettings };
    const cached = localStorage.getItem("grad_settings_cfg");
    if (cached) {
      try { return { ...defaultGradSettings, ...JSON.parse(cached) }; } catch(_) {}
    }
    return defaultGradSettings;
  });

  useEffect(() => {
    if (db.gradSettings) {
      setSettings(prev =>
        JSON.stringify(prev) === JSON.stringify(db.gradSettings)
          ? prev
          : { ...defaultGradSettings, ...db.gradSettings }
      );
    }
  }, [db.gradSettings]);

  const updateGradSettings = (updater: (prev: GradSettings) => GradSettings) => {
    if (isReadOnlyEdit) return;
    const next = updater(settings);
    setSettings(next);
    onUpdateGradSettings?.(next);
    try {
      localStorage.setItem("grad_settings_cfg", JSON.stringify(next));
    } catch {}
  };

  const [feedback, setFeedback] = useState<string | null>(null);

  // Persistent student document administrative metadata (Synced via server DB)
  const [docMetadata, setDocMetadata] = useState<Record<string, GradDocMetadataEntry>>(() => {
    if (db.gradMetadata && Object.keys(db.gradMetadata).length > 0) {
      return db.gradMetadata;
    }
    const cached = localStorage.getItem("raport_siswa_grad_metadata");
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        return {};
      }
    }
    return {};
  });

  useEffect(() => {
    if (db.gradMetadata) {
      setDocMetadata(prev =>
        JSON.stringify(prev) === JSON.stringify(db.gradMetadata)
          ? prev
          : { ...db.gradMetadata }
      );
    }
  }, [db.gradMetadata]);

  useEffect(() => {
    try {
      localStorage.setItem("raport_siswa_grad_metadata", JSON.stringify(docMetadata));
    } catch (err) {
      console.warn("Gagal menyimpan metadata dokumen kelulusan:", err);
    }
  }, [docMetadata]);

  // Logo state and handlers (Synced with server raporSettings)
  const [customLogoUrl, setCustomLogoUrl] = useState<string>(() => {
    if (db.raporSettings?.customLogoUrl) return db.raporSettings.customLogoUrl;
    try {
      return localStorage.getItem("kelulusan_custom_logo") || localStorage.getItem("rapor_custom_logo") || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (db.raporSettings?.customLogoUrl !== undefined) {
      setCustomLogoUrl(db.raporSettings.customLogoUrl);
    }
  }, [db.raporSettings?.customLogoUrl]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnlyEdit) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showAlert("File logo harus berupa gambar (PNG, JPG, WEBP, atau SVG).", "warning");
      e.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showAlert("Ukuran file logo maksimal 2 MB. Gunakan gambar PNG/JPG yang lebih ringkas.", "warning");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64data = reader.result as string;
      try {
        localStorage.setItem("kelulusan_custom_logo", base64data);
        setCustomLogoUrl(base64data);
        if (isAdmin) {
          onUpdateRaporSettings?.({ customLogoUrl: base64data });
        }
        setFeedback("Sukses mengganti/memperbarui logo KOP Surat!");
      } catch (err) {
        console.error("Gagal menyimpan logo:", err);
        showAlert("Ukuran gambar logo terlalu besar untuk penyimpanan browser. Gunakan gambar di bawah 300 KB.", "warning");
      } finally {
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      e.target.value = "";
      showAlert("Gagal membaca file gambar logo.", "error");
    };
    reader.readAsDataURL(file);
  };

  const handleResetLogo = () => {
    if (isReadOnlyEdit) return;
    setCustomLogoUrl("");
    localStorage.removeItem("kelulusan_custom_logo");
    if (isAdmin) {
      onUpdateRaporSettings?.({ customLogoUrl: "" });
    }
    setFeedback("Logo KOP Surat direset ke default.");
  };

  // Filter students to active Class (default VI) and active Paralel
  const targetKelas = (selectedClass || "VI").trim().toUpperCase();
  const normalizedParalel = (selectedParalel || "Semua").trim().toUpperCase();
  const isAllParalel = !normalizedParalel || normalizedParalel === "SEMUA";
  const paralelSuffix = isAllParalel ? "" : `_${normalizedParalel}`;

  const allStudentsClassVI = useMemo(
    () =>
      sortSiswaByName(
        db.siswa.filter(s => {
          const matchKelas = (s.kelas || "").trim().toUpperCase() === targetKelas;
          if (!matchKelas) return false;
          if (isAllParalel) return true;
          return (s.paralel || "").trim().toUpperCase() === normalizedParalel;
        })
      ),
    [db.siswa, targetKelas, isAllParalel, normalizedParalel]
  );

  const studentsClassVI = useMemo(
    () => (isMuridMode ? allStudentsClassVI.filter(s => s.id === readOnlyStudentId) : allStudentsClassVI),
    [allStudentsClassVI, isMuridMode, readOnlyStudentId]
  );

  useEffect(() => {
    if (isMuridMode && readOnlyStudentId) {
      if (activeTab === "olah_nilai") {
        setActiveTab("kelulusan");
      }
      if (isBulkPrint) {
        setIsBulkPrint(false);
      }
      if (selectedStudentId !== readOnlyStudentId) {
        setSelectedStudentId(readOnlyStudentId);
      }
    }
  }, [isMuridMode, readOnlyStudentId, activeTab, isBulkPrint, selectedStudentId]);

  // Select first student by default and reset selection when active class/paralel filter changes
  useEffect(() => {
    if (studentsClassVI.length === 0) {
      if (selectedStudentId !== "") setSelectedStudentId("");
      return;
    }
    const stillExists = studentsClassVI.some(s => s.id === selectedStudentId);
    if (!selectedStudentId || !stillExists) {
      setSelectedStudentId(studentsClassVI[0].id);
    }
  }, [studentsClassVI, selectedStudentId]);

  const kabKotaHeader = (sekolah?.kabupatenKota || "").trim();
  const kecamatanHeader = (sekolah?.kecamatan || "-").trim();
  const tempatLokasiTtd = kabKotaHeader.replace(/^Kabupaten\s+/i, "").replace(/^Kota\s+/i, "").trim() || "Tempat";
  const pemerintahDaerahHeader = (
    sekolah?.pemerintahDaerah ||
    (kabKotaHeader ? `PEMERINTAH ${kabKotaHeader}` : "PEMERINTAH DAERAH")
  ).toUpperCase();
  const effectiveJenjang = normalizeJenjang(sekolah?.jenjang || db.sekolah?.jenjang);
  const gradKelas = selectedClass && isGraduationKelas(selectedClass, effectiveJenjang)
    ? normalizeKelasCode(selectedClass)
    : getGraduationKelas(effectiveJenjang);
  const kopNamaSekolah = sekolah?.namaSekolah || JENJANG_META[effectiveJenjang].label.toUpperCase();
  const kopAlamatSekolah = sekolah?.alamatSekolah || "-";
  const kopEmailSekolah = sekolah?.email || "-";

  // Active Mapels for graduation class
  const mapelListVI = getMapelForKelas(db.mapel, gradKelas, effectiveJenjang);

  // Autocalculate/Autofill standard report card grades for Class VI or Class V from existing database
  const getCalculatedStandardGrade = (studentId: string, mapelId: string, targetClass: string): number | null => {
    // Filter TPs for targetClass & mapel
    const score = calculateSubjectFinalScore(studentId, mapelId, targetClass, db.tp, db.nilai, db.bobotRapor);
    return score !== null ? Math.round(score) : null;
  };

  // Trigger Automatic Pull Of Existing Grades (Active DB + Multi-Year Academic Archives)
  const handleAutofillAllSemesters = () => {
    if (isReadOnlyEdit) return;
    if (studentsClassVI.length === 0) {
      setFeedback(`Belum ada data siswa untuk Kelas ${targetKelas}${isAllParalel ? "" : ` Paralel ${normalizedParalel}`}.`);
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    const archivesList = Object.values(db.academicArchives || {}).sort((a, b) =>
      String(a.tahunPelajaran || "").localeCompare(String(b.tahunPelajaran || "")) ||
      normalizeSemesterNumber(a.semester).localeCompare(normalizeSemesterNumber(b.semester))
    );

    const findStudentArchiveTermScore = (
      student: Siswa,
      mapelId: string,
      expectedClass: "V" | "VI",
      expectedSemDigit: "1" | "2"
    ): number | null => {
      for (const arch of archivesList) {
        if (normalizeSemesterNumber(arch.semester) !== expectedSemDigit) continue;
        const archSiswa = (arch.siswa || []).find(
          as =>
            as.id === student.id ||
            (student.nisn && student.nisn !== "-" && as.nisn === student.nisn)
        );
        if (!archSiswa || normalizeKelasCode(archSiswa.kelas) !== expectedClass) continue;
        const score = calculateSubjectFinalScore(
          archSiswa.id,
          mapelId,
          expectedClass,
          arch.tp || [],
          arch.nilai || {},
          arch.bobotRapor || db.bobotRapor
        );
        if (score !== null) return Math.round(score);
      }
      return null;
    };

    const batch: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
    const activeSemDigit = normalizeSemesterNumber(db.sekolah.semester);
    studentsClassVI.forEach(siswa => {
      mapelListVI.forEach(mapel => {
        const targets: Array<{ termKey: string; cls: "V" | "VI"; sem: "1" | "2" }> = [
          { termKey: "GRAD_V_1", cls: "V", sem: "1" },
          { termKey: "GRAD_V_2", cls: "V", sem: "2" },
          { termKey: "GRAD_VI_1", cls: "VI", sem: "1" },
          { termKey: "GRAD_VI_2", cls: "VI", sem: "2" }
        ];

        for (const t of targets) {
          const existingVal = db.nilai[`${siswa.id}_${t.termKey}_${mapel.id}`];
          if (existingVal !== undefined) continue;

          // Prefer archived term score matching class V/VI + semester 1/2
          let resolvedScore = findStudentArchiveTermScore(siswa, mapel.id, t.cls, t.sem);

          // Fall back to current active database if active term matches class/semester (or Class V TP fallback for V S1)
          if (resolvedScore === null) {
            if (t.cls === "VI" && activeSemDigit === t.sem) {
              resolvedScore = getCalculatedStandardGrade(siswa.id, mapel.id, "VI");
            } else if (t.cls === "V" && t.sem === "1") {
              resolvedScore = getCalculatedStandardGrade(siswa.id, mapel.id, "V");
            }
          }

          if (resolvedScore !== null) {
            batch.push({ studentId: siswa.id, mapelId: t.termKey, tpId: mapel.id, val: resolvedScore });
          }
        }
      });
    });

    if (batch.length > 0) {
      if (onBulkUpdateNilai) {
        onBulkUpdateNilai(batch);
      } else {
        batch.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
      }
      setFeedback(`Berhasil menyelaraskan ${batch.length} nilai rapor otomatis dari data aktif & arsip semester/tahun ajaran.`);
    } else {
      setFeedback("Semua nilai rapor yang tersedia sudah terisi atau belum ada nilai sumatif/TP pada arsip kelas V/VI.");
    }
    setTimeout(() => setFeedback(null), 4000);
  };

  // Copy Rapor values into ASAJ-US
  const handleCopyRaporToAsaj = () => {
    if (isReadOnlyEdit) return;
    if (studentsClassVI.length === 0) {
      setFeedback(`Belum ada data siswa untuk Kelas ${targetKelas}${isAllParalel ? "" : ` Paralel ${normalizedParalel}`}.`);
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    const batch: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
    studentsClassVI.forEach(siswa => {
      mapelListVI.forEach(mapel => {
        const scores: number[] = [];
        ["GRAD_V_1", "GRAD_V_2", "GRAD_VI_1", "GRAD_VI_2"].forEach(term => {
          const val = db.nilai[`${siswa.id}_${term}_${mapel.id}`];
          if (typeof val === "number" && !isNaN(val)) {
            scores.push(val);
          }
        });

        if (scores.length > 0) {
          const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
          batch.push({ studentId: siswa.id, mapelId: "GRAD_ASAJ", tpId: mapel.id, val: avg });
        }
      });
    });

    if (batch.length > 0) {
      if (onBulkUpdateNilai) {
        onBulkUpdateNilai(batch);
      } else {
        batch.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
      }
      setFeedback(`Berhasil menyalin ${batch.length} Nilai Rapor Rata-rata ke Nilai ASAJ-US.`);
    } else {
      setFeedback("Belum ada nilai rapor semester V/VI yang dapat disalin ke Nilai ASAJ-US.");
    }
    setTimeout(() => setFeedback(null), 4000);
  };

  // Set Default values for all Character grades
  const handleSetDefaultCharacters = () => {
    if (isReadOnlyEdit) return;
    if (studentsClassVI.length === 0) {
      setFeedback(`Belum ada data siswa untuk Kelas ${targetKelas}${isAllParalel ? "" : ` Paralel ${normalizedParalel}`}.`);
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    const batch: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
    studentsClassVI.forEach(siswa => {
      ["religius", "nasionalis", "integritas", "mandiri", "gotongRoyong"].forEach(field => {
        const key = `${siswa.id}_CHAR_${field}`;
        if (db.nilai[key] === undefined) {
          batch.push({ studentId: siswa.id, mapelId: "CHAR", tpId: field, val: 85 });
        }
      });
    });
    if (batch.length > 0) {
      if (onBulkUpdateNilai) {
        onBulkUpdateNilai(batch);
      } else {
        batch.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
      }
      setFeedback(`Menetapkan nilai karakter default (85) untuk ${batch.length} bidang penilaian.`);
    } else {
      setFeedback("Seluruh nilai karakter siswa sudah terisi.");
    }
    setTimeout(() => setFeedback(null), 4000);
  };

  // Get single grade value helper
  const getGradeValue = (studentId: string, term: string, mapelId: string): number | "" => {
    const key = `${studentId}_${term}_${mapelId}`;
    const value = db.nilai[key];
    return typeof value === "number" && !isNaN(value) ? value : "";
  };

  // Handle grade change
  const handleGradeChange = (studentId: string, term: string, mapelId: string, valStr: string) => {
    if (isReadOnlyEdit) return;
    if (valStr.trim() === "") {
      onUpdateNilai(studentId, term, mapelId, undefined);
      return;
    }
    let val = parseFloat(valStr);
    if (isNaN(val)) {
      onUpdateNilai(studentId, term, mapelId, undefined);
    } else {
      val = Math.max(0, Math.min(100, val));
      onUpdateNilai(studentId, term, mapelId, val);
    }
  };

  // Character grades getter/setter
  const getCharValue = (studentId: string, field: string): number | "" => {
    const key = `${studentId}_CHAR_${field}`;
    const value = db.nilai[key];
    return typeof value === "number" && !isNaN(value) ? value : "";
  };

  const handleCharChange = (studentId: string, field: string, valStr: string) => {
    if (isReadOnlyEdit) return;
    if (valStr.trim() === "") {
      onUpdateNilai(studentId, "CHAR", field, undefined);
      return;
    }
    const parsed = parseFloat(valStr);
    if (isNaN(parsed)) {
      onUpdateNilai(studentId, "CHAR", field, undefined);
    } else {
      const clampedTyping = Math.max(0, Math.min(100, parsed));
      onUpdateNilai(studentId, "CHAR", field, clampedTyping);
    }
  };

  const handleCharBlur = (studentId: string, field: string, valStr: string) => {
    if (isReadOnlyEdit) return;
    if (valStr.trim() === "") return;
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed) && parsed < 41) {
      onUpdateNilai(studentId, "CHAR", field, 41);
    }
  };

  // Get Character Predicate
  const getKarakterPredikat = (score: number | ""): string => {
    if (score === "" || isNaN(score)) return "-";
    if (score >= 80) return "A";
    if (score >= 71) return "B";
    if (score >= 61) return "C";
    if (score >= 51) return "D";
    return "E"; // 41-50
  };

  // Get Character Status text
  const getKarakterPredikatLabel = (pred: string): string => {
    switch (pred) {
      case "A": return "Sangat Baik";
      case "B": return "Baik";
      case "C": return "Cukup";
      case "D": return "Kurang";
      case "E": return "Sangat Kurang";
      default: return "-";
    }
  };

  // Map of student's final grades & rankings (ranked across all class peers)
  const calculatedIjazahTable = () => {
    const data = allStudentsClassVI.map(siswa => {
      let grandTotalScore = 0;
      let validMapelsCount = 0;
      const scoresMap: Record<string, number | null> = {};

      mapelListVI.forEach(mapel => {
        // Collect available term values
        const termScores: number[] = [];
        ["GRAD_V_1", "GRAD_V_2", "GRAD_VI_1", "GRAD_VI_2"].forEach(term => {
          const val = db.nilai[`${siswa.id}_${term}_${mapel.id}`];
          if (typeof val === "number" && !isNaN(val)) {
            termScores.push(val);
          }
        });

        // Compute average of Rapor
        const avgRapor = termScores.length > 0 ? (termScores.reduce((a, b) => a + b, 0) / termScores.length) : null;

        // Retrieve ASAJ
        const asajVal = db.nilai[`${siswa.id}_GRAD_ASAJ_${mapel.id}`];
        const isAsajValid = typeof asajVal === "number" && !isNaN(asajVal);

        let finalMapelScore: number | null = null;
        if (avgRapor !== null) {
          if (isAsajValid) {
            finalMapelScore = (avgRapor * settings.bobotRapor / 100) + (asajVal * settings.bobotAsaj / 100);
          } else {
            // "Bila Nilai ASAJ-US kosong, maka tidak dihitung"
            finalMapelScore = avgRapor;
          }
        }

        if (finalMapelScore !== null) {
          // Keep precise floating point values (unrounded) for official decimal representations
          const preciseScore = Number(finalMapelScore.toFixed(2));
          scoresMap[mapel.id] = preciseScore;
          grandTotalScore += preciseScore;
          validMapelsCount++;
        } else {
          scoresMap[mapel.id] = null;
        }
      });

      // Character traits averages
      let totalChar = 0;
      let charCount = 0;
      ["religius", "nasionalis", "integritas", "mandiri", "gotongRoyong"].forEach(field => {
        const val = db.nilai[`${siswa.id}_CHAR_${field}`];
        if (typeof val === "number" && !isNaN(val)) {
          totalChar += val;
          charCount++;
        }
      });

      const avgCharScore = charCount > 0 ? (totalChar / charCount) : null;

      // Status kelulusan / Override status
      // Default: Lulus (1) or Tidak Lulus (2)
      // Custom status can be fetched from `${siswa.id}_GRAD_STATUS`
      const gradStatusVal = db.nilai[`${siswa.id}_GRAD_STATUS`] || 1; 

      return {
        siswa,
        scoresMap,
        total: validMapelsCount > 0 ? Number(grandTotalScore.toFixed(2)) : 0,
        average: validMapelsCount > 0 ? Number((grandTotalScore / validMapelsCount).toFixed(2)) : 0,
        avgChar: avgCharScore,
        predikatChar: avgCharScore !== null ? getKarakterPredikat(Math.round(avgCharScore)) : "-",
        gradStatus: gradStatusVal
      };
    });

    // Rank students
    const sorted = [...data].sort((a, b) => b.average - a.average);
    const ranked = data.map(item => {
      const idx = sorted.findIndex(s => s.siswa.id === item.siswa.id);
      return {
        ...item,
        rank: idx + 1
      };
    });

    return ranked;
  };

  // Helper to sort mapels according to Indonesian curriculum standard
  const getSortedMapels = (mapels: Mapel[], isSklOrder = false): Mapel[] => {
    const list = isSklOrder 
      ? ["PAIBP", "PP", "BINDO", "MTK", "IPAS", "SBD", "PJOK", "BING", "JAWA", "DAWET"] // Seni first in SKL
      : ["PAIBP", "PP", "BINDO", "MTK", "IPAS", "PJOK", "SBD", "BING", "JAWA", "DAWET"]; // PJOK first in others
    
    return [...mapels].sort((a, b) => {
      const idxA = list.indexOf(a.kode.toUpperCase());
      const idxB = list.indexOf(b.kode.toUpperCase());
      const posA = idxA !== -1 ? idxA : 999;
      const posB = idxB !== -1 ? idxB : 999;
      return posA - posB;
    });
  };

  // Helper to format values with Indonesian comma separator
  const formatNilaiIndo = (num: number | null | undefined | string): string => {
    if (num === null || num === undefined || num === "") return "-";
    const n = typeof num === "string" ? parseFloat(num) : num;
    if (isNaN(n)) return "-";
    return n.toFixed(2).replace(".", ",");
  };

  // Helper to format date into Indonesian style: dd Mmmm yyyy (e.g. 04 Maret 2013)
  const formatTanggalIndo = (dateStr: string | null | undefined): string => {
    if (!dateStr) return "-";
    const parts = dateStr.trim().split("-");
    if (parts.length === 3) {
      const year = parts[0];
      const monthIndex = parseInt(parts[1], 10) - 1;
      const day = parts[2].padStart(2, "0");
      const months = [
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember"
      ];
      if (monthIndex >= 0 && monthIndex < 12) {
        return `${day} ${months[monthIndex]} ${year}`;
      }
    }
    return dateStr;
  };

  // Helper to format values with standard point separation
  const formatNilaiSKL = (num: number | null | undefined | string): string => {
    if (num === null || num === undefined || num === "") return "-";
    const n = typeof num === "string" ? parseFloat(num) : num;
    if (isNaN(n)) return "-";
    return n.toFixed(2);
  };

  const rekapData = calculatedIjazahTable();

  // Search filtered rekap
  const filteredRekap = rekapData.filter(item => {
    if (isMuridMode && item.siswa.id !== readOnlyStudentId) return false;
    return item.siswa.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.siswa.nisn.includes(searchTerm);
  });

  // Export Rapor & ASAJ & Karakter to EXCEL
  const handleExportOlahNilaiExcel = () => {
    if (studentsClassVI.length === 0) {
      showAlert(`Belum ada data siswa pada Kelas ${targetKelas}${isAllParalel ? "" : ` Paralel ${normalizedParalel}`} untuk diekspor.`, "warning");
      return;
    }

    const termKeys: Record<string, string> = {
      "v_s1": "GRAD_V_1",
      "v_s2": "GRAD_V_2",
      "vi_s1": "GRAD_VI_1",
      "vi_s2": "GRAD_VI_2",
      "asaj": "GRAD_ASAJ"
    };

    if (olahNilaiTab === "karakter") {
      const headers = ["NO", "NISN", "NAMA SISWA", "RELIGIUS", "NASIONALIS", "INTEGRITAS", "MANDIRI", "GOTONG ROYONG", "RATARATA", "PREDIKAT"];
      const rows = studentsClassVI.map((siswa, idx) => {
        const rel = getCharValue(siswa.id, "religius");
        const nas = getCharValue(siswa.id, "nasionalis");
        const intg = getCharValue(siswa.id, "integritas");
        const man = getCharValue(siswa.id, "mandiri");
        const got = getCharValue(siswa.id, "gotongRoyong");

        const numericValues = [rel, nas, intg, man, got].filter(v => typeof v === "number") as number[];
        const avg = numericValues.length > 0 ? Math.round(numericValues.reduce((a,b)=>a+b, 0) / numericValues.length) : "";

        return {
          "NO": idx + 1,
          "NISN": siswa.nisn,
          "NAMA SISWA": siswa.nama.toUpperCase(),
          "RELIGIUS": rel,
          "NASIONALIS": nas,
          "INTEGRITAS": intg,
          "MANDIRI": man,
          "GOTONG ROYONG": got,
          "RATARATA": avg,
          "PREDIKAT": getKarakterPredikat(avg)
        };
      });

      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Rekap_Nilai_Karakter");
      XLSX.writeFile(wb, `Olah_Karakter_Kelas_${targetKelas}${paralelSuffix}.xlsx`);
    } else {
      const mapelHeading = mapelListVI.map(m => m.kode);
      const headers = ["NO", "NISN", "NAMA SISWA", ...mapelHeading];
      const termKey = termKeys[olahNilaiTab];

      const rows = studentsClassVI.map((siswa, idx) => {
        const dataRow: any = {
          "NO": idx + 1,
          "NISN": siswa.nisn,
          "NAMA SISWA": siswa.nama.toUpperCase()
        };

        mapelListVI.forEach(mapel => {
          dataRow[mapel.kode] = getGradeValue(siswa.id, termKey, mapel.id);
        });

        return dataRow;
      });

      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Nilai_${olahNilaiTab.toUpperCase()}`);
      XLSX.writeFile(wb, `Olah_Nilai_${olahNilaiTab.toUpperCase()}_Kelas_${targetKelas}${paralelSuffix}.xlsx`);
    }
  };

  // Import Grades/Karakter Excel (Batched)
  const handleImportOlahNilaiExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnlyEdit) {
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
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

        const batch: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }> = [];
        const termKeys: Record<string, string> = {
          "v_s1": "GRAD_V_1",
          "v_s2": "GRAD_V_2",
          "vi_s1": "GRAD_VI_1",
          "vi_s2": "GRAD_VI_2",
          "asaj": "GRAD_ASAJ"
        };

        jsonData.forEach(row => {
          const nisn = String(row["NISN"] ?? row["nisn"] ?? "").trim();
          const nis = String(row["NIS"] ?? row["nis"] ?? row["NIPD"] ?? "").trim();
          const nama = String(row["NAMA SISWA"] ?? row["Nama Siswa"] ?? row["Nama"] ?? "").trim().toLowerCase();

          let matchedStudent = (nisn && nisn !== "-")
            ? studentsClassVI.find(s => String(s.nisn || "").trim() === nisn)
            : undefined;
          if (!matchedStudent && nis && nis !== "-") {
            matchedStudent = studentsClassVI.find(s => String(s.nis || "").trim() === nis);
          }
          if (!matchedStudent && nama) {
            matchedStudent = studentsClassVI.find(s => String(s.nama || "").trim().toLowerCase() === nama);
          }

          if (matchedStudent) {
            if (olahNilaiTab === "karakter") {
              const fields = [
                { excel: "RELIGIUS", state: "religius" },
                { excel: "NASIONALIS", state: "nasionalis" },
                { excel: "INTEGRITAS", state: "integritas" },
                { excel: "MANDIRI", state: "mandiri" },
                { excel: "GOTONG ROYONG", state: "gotongRoyong" }
              ];
              fields.forEach(f => {
                const val = parseFloat(row[f.excel]);
                if (!isNaN(val)) {
                  batch.push({ studentId: matchedStudent.id, mapelId: "CHAR", tpId: f.state, val: Math.max(41, Math.min(100, val)) });
                }
              });
            } else {
              const termKey = termKeys[olahNilaiTab];
              mapelListVI.forEach(mapel => {
                const val = parseFloat(row[mapel.kode]);
                if (!isNaN(val)) {
                  batch.push({ studentId: matchedStudent.id, mapelId: termKey, tpId: mapel.id, val: Math.max(0, Math.min(100, val)) });
                }
              });
            }
          }
        });

        if (batch.length > 0) {
          if (onBulkUpdateNilai) {
            onBulkUpdateNilai(batch);
          } else {
            batch.forEach(item => onUpdateNilai(item.studentId, item.mapelId, item.tpId, item.val));
          }
        }

        setFeedback(`Sukses mengimport ${batch.length} entri nilai dari Excel.`);
        setTimeout(() => setFeedback(null), 4000);
      } catch (err: any) {
        showAlert("Gagal membaca file Excel. Pastikan format tabel sesuai.", "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      showAlert("Gagal membaca file Excel.", "error");
      e.target.value = "";
    };
    reader.readAsArrayBuffer(file);
  };

  // Export Rekap Ijazah/Kelulusan Excel
  const handleExportIjazahExcel = () => {
    if (rekapData.length === 0) {
      showAlert(`Belum ada data rekap ijazah/kelulusan pada Kelas ${targetKelas}${isAllParalel ? "" : ` Paralel ${normalizedParalel}`} untuk diekspor.`, "warning");
      return;
    }

    const headers = [
      "NO",
      "NAMA SISWA",
      "NISN",
      ...mapelListVI.map(m => m.kode),
      "JUMLAH",
      "RATARATA",
      "PERINGKAT",
      "RATA KARAKTER",
      "PREDIKAT KARAKTER",
      "KEPUTUSAN KELULUSAN"
    ];

    const rows = rekapData.map((item, idx) => {
      const rowItem: any = {
        "NO": idx + 1,
        "NAMA SISWA": item.siswa.nama.toUpperCase(),
        "NISN": item.siswa.nisn,
      };

      mapelListVI.forEach(mapel => {
        const sVal = item.scoresMap[mapel.id];
        rowItem[mapel.kode] = sVal !== null && sVal !== undefined ? sVal : "-";
      });

      rowItem["JUMLAH"] = Math.round(item.total);
      rowItem["RATARATA"] = Number(item.average.toFixed(2));
      rowItem["PERINGKAT"] = item.rank;
      rowItem["RATA KARAKTER"] = item.avgChar !== null ? Number(item.avgChar.toFixed(2)) : "-";
      rowItem["PREDIKAT KARAKTER"] = item.predikatChar;
      rowItem["KEPUTUSAN KELULUSAN"] = item.gradStatus === 1 ? "LULUS" : "TIDAK LULUS";

      return rowItem;
    });

    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rekap_Kelulusan_Ijazah");
    XLSX.writeFile(wb, `Laporan_Rekap_Ijazah_Kelulusan_Kelas_${targetKelas}${paralelSuffix}.xlsx`);
  };

  // Switch status kelulusan
  const handleToggleGradStatus = (studentId: string, current: number) => {
    if (isReadOnlyEdit) return;
    // 1 -> 2 (Lulus -> Tidak Lulus), 2 -> 1 (Tidak Lulus -> Lulus)
    const newVal = current === 1 ? 2 : 1;
    onUpdateNilai(studentId, "GRAD", "STATUS", newVal);
  };

  // Active student for SKL document
  const activeStudent = studentsClassVI.find(s => s.id === selectedStudentId);
  const activeStudentScores = rekapData.find(r => r.siswa.id === selectedStudentId);

  // Active student wali kelas (matching active student's paralel or selected paralel)
  const targetParalelForWali = (activeStudent?.paralel || (!isAllParalel ? normalizedParalel : "")).trim().toUpperCase();
  const activeWaliKelas =
    (targetParalelForWali
      ? guruList.find(
          g =>
            (g.kelas || "").trim().toUpperCase() === targetKelas &&
            (g.paralel || "").trim().toUpperCase() === targetParalelForWali &&
            g.jabatan.toLowerCase().includes("wali")
        ) ||
        guruList.find(
          g =>
            (g.kelas || "").trim().toUpperCase() === targetKelas &&
            (g.paralel || "").trim().toUpperCase() === targetParalelForWali
        )
      : undefined) ||
    guruList.find(
      g => (g.kelas || "").trim().toUpperCase() === targetKelas && g.jabatan.toLowerCase().includes("wali")
    ) ||
    guruList.find(g => (g.kelas || "").trim().toUpperCase() === targetKelas);

  return (
    <>
      {/* Screen Interactive Panel - Hides when printing */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden text-xs no-print">
        {/* Banner/Header */}
        <div className="p-5 border-b border-slate-200 bg-slate-900 text-white flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1.5">
            <span className="bg-indigo-600 text-white font-extrabold text-[9px] uppercase tracking-wider px-2 py-0.5 rounded flex items-center gap-1 w-max">
              <Award className="w-3.5 h-3.5" /> Portal Khusus Kelas {targetKelas}
              {!isAllParalel ? ` - Paralel ${normalizedParalel}` : " (Semua Paralel)"} • {studentsClassVI.length} Siswa
            </span>
            <h2 className="text-base font-black font-display tracking-tight text-white flex items-center gap-2">
              Kelulusan & Ijazah Digital SD
            </h2>
            <p className="text-[10px] text-slate-300 leading-tight">
              Kompilasi nilai rapor 4 semester terakhir ditambah ASAJ-US, penentuan status kelulusan, input penilaian karakter, dan pencetakan SKL/Transkrip terotomatisasi.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            {!isMuridMode && (
              <button
                onClick={() => setActiveTab("olah_nilai")}
                className={`px-3 py-1.5 rounded font-black uppercase text-[10px] tracking-wider transition-all border ${
                  activeTab === "olah_nilai"
                    ? "bg-white text-slate-900 border-white shadow-xs"
                    : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
                }`}
              >
                🛠️ 1. Olah Nilai
              </button>
            )}
            <button
              onClick={() => setActiveTab("nilai_ijazah")}
              className={`px-3 py-1.5 rounded font-black uppercase text-[10px] tracking-wider transition-all border ${
                activeTab === "nilai_ijazah"
                  ? "bg-white text-slate-900 border-white shadow-xs"
                  : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
              }`}
            >
              🎓 {isMuridMode ? "1. Rekap Nilai Ijazah" : "2. Rekap Nilai Ijazah"}
            </button>
            <button
              onClick={() => setActiveTab("kelulusan")}
              className={`px-3 py-1.5 rounded font-black uppercase text-[10px] tracking-wider transition-all border ${
                activeTab === "kelulusan"
                  ? "bg-white text-slate-900 border-white shadow-xs"
                  : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
              }`}
            >
              📜 {isMuridMode ? "2. Cetak Kelulusan" : "3. Cetak Kelulusan"}
            </button>
          </div>
        </div>

        {isViewingArchive && !isMuridMode && (
          <div className="mx-4 mt-4 p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Sedang melihat arsip periode lalu (Mode Baca). Pengaturan bobot, tanggal penerbitan, olah nilai, impor Excel, dan ubah status kelulusan dinonaktifkan. Ekspor dan cetak tetap tersedia.</span>
          </div>
        )}

        {/* Configurations Box */}
        {!isMuridMode && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 bg-slate-50 border-b border-slate-200">
          {/* Bobot Nilai Card */}
          <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
            <span className="text-[9.5px] uppercase font-bold text-indigo-900 flex items-center gap-1">
              <Sliders className="w-3.5 h-3.5" /> Pengaturan Bobot Nilai Ijazah
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[9px] text-slate-500 font-semibold block">Bobot% Rapor:</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  disabled={isReadOnlyEdit}
                  value={settings.bobotRapor}
                  onChange={e => {
                    const r = Math.min(100, Math.max(0, parseInt(e.target.value) || 0));
                    updateGradSettings(prev => ({ ...prev, bobotRapor: r, bobotAsaj: 100 - r }));
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1 text-[11px] font-bold text-slate-700 font-mono disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="text-[9px] text-slate-500 font-semibold block">Bobot% ASAJ-US:</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  disabled={isReadOnlyEdit}
                  value={settings.bobotAsaj}
                  onChange={e => {
                    const a = Math.min(100, Math.max(0, parseInt(e.target.value) || 0));
                    updateGradSettings(prev => ({ ...prev, bobotAsaj: a, bobotRapor: 100 - a }));
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1 text-[11px] font-bold text-slate-700 font-mono disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            <p className="text-[8.5px] text-slate-400 italic font-medium leading-tight">
              Rumus: (Rata-rata Rapor × {settings.bobotRapor}%) + (ASAJ-US × {settings.bobotAsaj}%)
            </p>
          </div>

          {/* Tanggal Penting Documents Card */}
          <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2 lg:col-span-2">
            <span className="text-[9.5px] uppercase font-bold text-slate-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" /> Tanggal Penerbitan Administratif
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div>
                <label className="text-[9px] text-slate-500 font-semibold block">Tanggal Sertifikat Karakter:</label>
                <input
                  type="text"
                  disabled={isReadOnlyEdit}
                  value={settings.tglSertifikatKarakter}
                  onChange={e => updateGradSettings(prev => ({ ...prev, tglSertifikatKarakter: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1 text-[11px] font-bold text-slate-700 disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="text-[9px] text-slate-500 font-semibold block">Tanggal Pengumuman/SKL:</label>
                <input
                  type="text"
                  disabled={isReadOnlyEdit}
                  value={settings.tglKelulusan}
                  onChange={e => updateGradSettings(prev => ({ ...prev, tglKelulusan: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1 text-[11px] font-bold text-slate-700 disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="text-[9px] text-slate-500 font-semibold block">Tanggal Ijazah:</label>
                <input
                  type="text"
                  disabled={isReadOnlyEdit}
                  value={settings.tglIjazah}
                  onChange={e => updateGradSettings(prev => ({ ...prev, tglIjazah: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1 text-[11px] font-bold text-slate-700 disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          {/* KOP Logo Manager Card */}
          <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2 flex flex-col justify-between">
            <div>
              <span className="text-[9.5px] uppercase font-bold text-slate-700 flex items-center gap-1.5">
                🎨 Logo KOP Surat
              </span>
              <p className="text-[8.5px] text-slate-500 leading-tight mt-1">
                Ganti logo sekolah pada Surat Kelulusan, SKL, Transkrip & Sertifikat Karakter.
              </p>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-10 h-10 border border-slate-200 rounded flex items-center justify-center shrink-0 bg-slate-50/50 relative overflow-hidden">
                {customLogoUrl ? (
                  <img src={customLogoUrl} alt="Logo" className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <img src="/Logo 3D baru - med.png" alt="Logo default" className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                )}
              </div>
              {isReadOnlyEdit ? (
                <div className="flex-1 text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 text-center">
                  Mode Baca
                </div>
              ) : (
                <div className="flex-1 space-y-1">
                  <label className="text-[8.5px] font-extrabold px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded border border-indigo-200 block text-center cursor-pointer select-none">
                    Ubah Logo KOP
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {customLogoUrl && (
                    <button
                      onClick={handleResetLogo}
                      className="text-[8px] text-red-600 hover:text-red-700 font-extrabold block w-full text-center hover:underline cursor-pointer"
                    >
                      Reset ke Default
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
        )}

        {/* FEEDBACK STATUS */}
        {feedback && (
          <div className="m-4 px-4 py-2 border border-emerald-200 text-emerald-800 bg-emerald-50 rounded font-bold flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              {feedback}
            </span>
            <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold text-sm">×</button>
          </div>
        )}

        {/* ==================================== TAB 1: OLAH NILAI ==================================== */}
        {!isMuridMode && activeTab === "olah_nilai" && (
          <div className="p-4 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-100 p-2.5 rounded-lg border border-slate-200">
              {/* Secondary Sub-Tabs */}
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => setOlahNilaiTab("v_s1")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "v_s1"
                      ? "bg-slate-800 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Klas V S1 (Smt 9)
                </button>
                <button
                  onClick={() => setOlahNilaiTab("v_s2")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "v_s2"
                      ? "bg-slate-800 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Klas V S2 (Smt 10)
                </button>
                <button
                  onClick={() => setOlahNilaiTab("vi_s1")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "vi_s1"
                      ? "bg-slate-800 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Klas VI S1 (Smt 11)
                </button>
                <button
                  onClick={() => setOlahNilaiTab("vi_s2")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "vi_s2"
                      ? "bg-slate-800 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Klas VI S2 (Smt 12)
                </button>
                <button
                  onClick={() => setOlahNilaiTab("asaj")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "asaj"
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Nilai ASAJ/US
                </button>
                <button
                  onClick={() => setOlahNilaiTab("karakter")}
                  className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all ${
                    olahNilaiTab === "karakter"
                      ? "bg-emerald-600 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Nilai Karakter
                </button>
              </div>

              {/* Utility buttons */}
              <div className="flex flex-row gap-1.5 items-center justify-end w-full md:w-auto">
                {!isReadOnlyEdit && (
                  <>
                    <button
                      onClick={handleAutofillAllSemesters}
                      className="bg-sky-600 hover:bg-sky-700 text-white font-extrabold px-2.5 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                      title="Tarik nilai rapor yang tersimpan pada database system saat ini"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" /> Sinkron Rapor Aktif
                    </button>

                    {olahNilaiTab === "asaj" && (
                      <button
                        onClick={handleCopyRaporToAsaj}
                        className="bg-indigo-700 hover:bg-indigo-800 text-white font-extrabold px-2.5 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                        title="Copy average of Kelas V & VI reports as ASAJ score"
                      >
                        📝 Salin dr Rata Rapor
                      </button>
                    )}

                    {olahNilaiTab === "karakter" && (
                      <button
                        onClick={handleSetDefaultCharacters}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-2.5 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                      >
                        ⭐️ Set Default Karakter
                      </button>
                    )}
                  </>
                )}

                <button
                  onClick={handleExportOlahNilaiExcel}
                  className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-extrabold px-2.5 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                >
                  <Download className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Ekspor
                </button>

                {!isReadOnlyEdit && (
                  <label className="bg-teal-600 hover:bg-teal-700 text-white font-extrabold px-2.5 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs select-none text-center">
                    📂 Import
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      onChange={handleImportOlahNilaiExcel}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Students Olah Nilai Table */}
            {studentsClassVI.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 p-12 text-center rounded-xl space-y-2">
                <p className="text-slate-500 font-bold font-sans">
                  Tidak ada murid terdaftar di Kelas {targetKelas}
                  {!isAllParalel ? ` Paralel ${normalizedParalel}` : ""}.
                </p>
                <p className="text-slate-400 text-[10px]">
                  Silakan pilih paralel lain pada bar atas atau tambahkan data murid Kelas {targetKelas}
                  {!isAllParalel ? `-${normalizedParalel}` : ""} di menu <b>Data Murid</b> terlebih dahulu.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-sans text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 border-b border-slate-200 text-slate-200">
                        <th className="px-3 py-3 w-12 font-black text-center">NO</th>
                        <th className="px-3 py-3 w-28 font-black">NISN</th>
                        <th className="px-4 py-3 font-black">NAMA LENGKAP SISWA</th>

                        {olahNilaiTab !== "karakter" ? (
                          mapelListVI.map(mapel => (
                            <th key={mapel.id} className="px-2 py-3 w-24 text-center font-black truncate max-w-[80px]" title={mapel.nama}>
                              {mapel.kode}
                            </th>
                          ))
                        ) : (
                          <>
                            <th className="px-2 py-3 w-24 text-center font-black">RELIGIUS</th>
                            <th className="px-2 py-3 w-24 text-center font-black">NASIONALIS</th>
                            <th className="px-2 py-3 w-24 text-center font-black">INTEGRITAS</th>
                            <th className="px-2 py-3 w-24 text-center font-black">MANDIRI</th>
                            <th className="px-2 py-3 w-24 text-center font-black">GOTONG ROYONG</th>
                            <th className="px-2 py-3 w-20 text-center font-black text-indigo-400 bg-slate-950">RATA-RATA</th>
                            <th className="px-2 py-3 w-20 text-center font-black text-indigo-400 bg-slate-950">PREDIKAT</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {studentsClassVI.map((siswa, index) => {
                        return (
                          <tr key={siswa.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-3 py-2 text-center font-bold text-slate-400">{index + 1}</td>
                            <td className="px-3 py-2 text-slate-600 font-mono text-[11px]">{siswa.nisn}</td>
                            <td className="px-4 py-2 font-black text-slate-800 uppercase text-[11px] truncate max-w-[180px]">{siswa.nama}</td>

                            {olahNilaiTab !== "karakter" ? (
                              mapelListVI.map(mapel => {
                                const termKeys: Record<string, string> = {
                                  "v_s1": "GRAD_V_1",
                                  "v_s2": "GRAD_V_2",
                                  "vi_s1": "GRAD_VI_1",
                                  "vi_s2": "GRAD_VI_2",
                                  "asaj": "GRAD_ASAJ"
                                };
                                const term = termKeys[olahNilaiTab];
                                const currentScore = getGradeValue(siswa.id, term, mapel.id);

                                return (
                                  <td key={mapel.id} className="px-2 py-2 text-center">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      disabled={isReadOnlyEdit}
                                      value={currentScore}
                                      placeholder="-"
                                      onChange={e => handleGradeChange(siswa.id, term, mapel.id, e.target.value)}
                                      className="w-16 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:bg-white focus:ring-2 focus:ring-slate-900 rounded py-1 px-1 text-center font-mono font-bold text-[11px] text-slate-800 outline-none transition-all disabled:opacity-75 disabled:cursor-not-allowed"
                                    />
                                  </td>
                                );
                              })
                            ) : (
                              <>
                                {["religius", "nasionalis", "integritas", "mandiri", "gotongRoyong"].map(field => {
                                  const cScore = getCharValue(siswa.id, field);
                                  return (
                                    <td key={field} className="px-2 py-2 text-center">
                                      <input
                                        type="number"
                                        min="41"
                                        max="100"
                                        disabled={isReadOnlyEdit}
                                        value={cScore}
                                        placeholder="-"
                                        onChange={e => handleCharChange(siswa.id, field, e.target.value)}
                                        onBlur={e => handleCharBlur(siswa.id, field, e.target.value)}
                                        className="w-16 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:bg-white focus:ring-2 focus:ring-slate-900 rounded py-1 px-1 text-center font-mono font-bold text-[11px] text-slate-800 outline-none transition-all disabled:opacity-75 disabled:cursor-not-allowed"
                                      />
                                      <span className="text-[9px] text-slate-400 font-bold block mt-0.5">
                                        ({getKarakterPredikat(cScore)})
                                      </span>
                                    </td>
                                  );
                                })}

                                {(() => {
                                  const rowScores = ["religius", "nasionalis", "integritas", "mandiri", "gotongRoyong"]
                                    .map(f => getCharValue(siswa.id, f))
                                    .filter(val => typeof val === "number") as number[];
                                  
                                  const avgRor = rowScores.length > 0
                                    ? Math.round(rowScores.reduce((a,b)=>a+b,0) / rowScores.length)
                                    : "";

                                  return (
                                    <>
                                      <td className="px-2 py-2 text-center font-mono font-bold text-[11px] text-indigo-700 bg-slate-50">
                                        {avgRor !== "" ? avgRor : "-"}
                                      </td>
                                      <td className="px-2 py-2 text-center bg-slate-50">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                          typeof avgRor === "number" && avgRor >= 80 ? "bg-emerald-50 text-emerald-700" :
                                          typeof avgRor === "number" && avgRor >= 71 ? "bg-blue-50 text-blue-700" :
                                          typeof avgRor === "number" && avgRor >= 61 ? "bg-amber-50 text-amber-700" :
                                          typeof avgRor === "number" ? "bg-rose-50 text-rose-700" : "text-slate-400"
                                        }`}>
                                          {getKarakterPredikat(avgRor)}
                                        </span>
                                      </td>
                                    </>
                                  );
                                })()}
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================================== TAB 2: NILAI IJAZAH REKAP ==================================== */}
        {activeTab === "nilai_ijazah" && (
          <div className="p-4 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-100 p-2.5 rounded-lg border border-slate-200">
              <div className="flex flex-col">
                <h3 className="font-extrabold text-slate-800 uppercase tracking-widest text-[9.5px]">REKAPITULASI NILAI IJAZAH</h3>
                <p className="text-[10px] text-slate-500 leading-tight">Daftar nilai rata-rata rapor sem. 9-12 dan nilai asesmen sekolah.</p>
              </div>

              {!isMuridMode && (
                <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                  <div className="relative shrink-0">
                    <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                    <input
                      type="text"
                      placeholder="Cari murid..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded text-[11px] w-48 outline-none font-bold"
                    />
                  </div>

                  <button
                    onClick={handleExportIjazahExcel}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-3 py-1.5 rounded text-[9.5px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> Ekspor Excel Ijazah
                  </button>
                </div>
              )}
            </div>

            {/* Sub-Tab I: Tabel Nilai Ijazah */}
            {nilaiIjazahTab === "rekap" && (
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-sans text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 border-b border-slate-200 text-slate-200">
                        <th className="px-2 py-3 w-10 font-black text-center">NO</th>
                        <th className="px-3 py-3 font-black">NAMA SISWA</th>
                        <th className="px-2 py-3 w-20 font-black text-center">NIS</th>
                        {mapelListVI.map(m => (
                          <th key={m.id} className="px-1.5 py-3 w-14 text-center font-black truncate" title={m.nama}>
                            {m.kode}
                          </th>
                        ))}
                        <th className="px-2 py-3 w-14 text-center font-black text-amber-400 bg-slate-950">JML</th>
                        <th className="px-2 py-3 w-16 text-center font-black text-amber-400 bg-slate-950">RATA</th>
                        <th className="px-1.5 py-3 w-14 text-center font-black text-sky-400 bg-slate-950">RANK</th>
                        <th className="px-2 py-3 w-20 text-center font-black text-emerald-400 bg-slate-950">RATA CHAR</th>
                        <th className="px-2 py-3 w-14 text-center font-black text-emerald-400 bg-slate-950">PRED</th>
                        <th className="px-3 py-3 w-36 text-center font-black bg-indigo-950 text-indigo-300">KEPUTUSAN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {filteredRekap.length === 0 ? (
                        <tr>
                          <td colSpan={9 + mapelListVI.length} className="px-4 py-8 text-center text-slate-500 text-xs">
                            Belum ada data siswa yang cocok pada Kelas {targetKelas}{isAllParalel ? "" : ` Paralel ${normalizedParalel}`}.
                          </td>
                        </tr>
                      ) : filteredRekap.map((item, index) => {
                        return (
                          <tr key={item.siswa.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-2 py-2.5 text-center font-bold text-slate-400">{index + 1}</td>
                            <td className="px-3 py-2.5 font-extrabold text-slate-800 uppercase text-[10.5px] truncate max-w-[165px]">{item.siswa.nama}</td>
                            <td className="px-2 py-2.5 text-center text-slate-600 font-mono text-[10px]">{item.siswa.nis}</td>
                            
                            {mapelListVI.map(mapel => {
                              const mScore = item.scoresMap[mapel.id];
                              return (
                                <td key={mapel.id} className="px-1.5 py-2.5 text-center font-mono font-bold text-[11px] text-slate-800">
                                  {mScore !== null ? mScore : "-"}
                                </td>
                              );
                            })}

                            <td className="px-2 py-2.5 text-center font-mono font-black text-[11px] bg-slate-50 text-slate-800 border-l border-slate-200">
                              {Math.round(item.total)}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-black text-slate-900 bg-slate-100/70 border-l border-slate-200">
                              {item.average.toFixed(2)}
                            </td>
                            <td className="px-1.5 py-2.5 text-center font-mono font-black text-indigo-700 bg-indigo-50/20 border-l border-slate-200">
                              {item.rank}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-black text-emerald-700 bg-emerald-50/20 border-l border-slate-200">
                              {item.avgChar !== null ? item.avgChar.toFixed(2) : "-"}
                            </td>
                            <td className="px-2 py-2.5 text-center bg-emerald-50/10 col-span-1">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                item.predikatChar === "A" ? "bg-emerald-100 text-emerald-800" :
                                item.predikatChar === "B" ? "bg-blue-100 text-blue-800" :
                                item.predikatChar === "C" ? "bg-amber-100 text-amber-800" :
                                item.predikatChar === "D" ? "bg-orange-100 text-orange-800" :
                                item.predikatChar === "E" ? "bg-rose-100 text-rose-800" : "text-slate-400"
                              }`}>
                                {item.predikatChar}
                              </span>
                            </td>

                            {/* MANUAL OVERRIDE KEPUTUSAN */}
                            <td className="px-3 py-2.5 text-center bg-slate-50 font-black">
                              {isReadOnlyEdit ? (
                                <span
                                  className={`block w-full px-2 py-1 rounded text-[10px] font-black uppercase text-center ${
                                    item.gradStatus === 1
                                      ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                      : "bg-rose-100 text-rose-900 border border-rose-300"
                                  }`}
                                >
                                  {item.gradStatus === 1 ? "🟢 LULUS" : "🔴 TIDAK LULUS"}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleToggleGradStatus(item.siswa.id, item.gradStatus)}
                                  className={`w-full px-2 py-1 rounded text-[10px] font-black uppercase text-center cursor-pointer transition-all ${
                                    item.gradStatus === 1
                                      ? "bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200"
                                      : "bg-rose-100 text-rose-900 border border-rose-300 hover:bg-rose-200"
                                  }`}
                                >
                                  {item.gradStatus === 1 ? "🟢 LULUS" : "🔴 TIDAK LULUS"}
                                </button>
                              )}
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
        )}

        {/* ==================================== TAB 3: KELULUSAN DOCUMENTS ==================================== */}
        {activeTab === "kelulusan" && (
          <div className="p-4 space-y-4">
            
            {/* CETAK MASSAL SUB-PANEL CONTROLS */}
            {!isMuridMode && (
              <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border border-slate-800 no-print">
                <div className="space-y-1">
                  <h3 className="text-xs font-black tracking-wider uppercase text-white flex items-center gap-2">
                    <span>🖨️</span> PORTAL CETAK SURAT KELULUSAN MASSAL KELAS VI
                  </h3>
                  <p className="text-[10.5px] text-slate-300">
                    Klik tombol di bawah untuk mengaktifkan cetak massal satu kali proses guna memuat seluruh siswa ke dalam satu dokumen gabungan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={studentsClassVI.length === 0}
                    onClick={() => {
                      setIsBulkPrint(true);
                      setBulkPrintDoc("skl");
                    }}
                    className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all flex items-center gap-1.5 border leading-none disabled:opacity-40 disabled:cursor-not-allowed ${
                      isBulkPrint && bulkPrintDoc === "skl"
                        ? "bg-amber-500 text-slate-950 font-black border-amber-500 scale-105 shadow-xs"
                        : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
                    }`}
                  >
                    📄 Cetak Massal SKL
                  </button>
                  <button
                    type="button"
                    disabled={studentsClassVI.length === 0}
                    onClick={() => {
                      setIsBulkPrint(true);
                      setBulkPrintDoc("transkrip");
                    }}
                    className={`px-3 py-1.5 rounded font-black text-[9px] uppercase transition-all flex items-center gap-1.5 border leading-none disabled:opacity-40 disabled:cursor-not-allowed ${
                      isBulkPrint && bulkPrintDoc === "transkrip"
                        ? "bg-amber-500 text-slate-950 font-black border-amber-500 scale-105 shadow-xs"
                        : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
                    }`}
                  >
                    📝 Cetak Massal Transkrip
                  </button>
                  {isBulkPrint && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsBulkPrint(false);
                      }}
                      className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold px-3 py-1.5 rounded text-[9px] uppercase flex items-center gap-1 transition-all leading-none"
                    >
                      ❌ Mode Tunggal
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-100 p-2.5 rounded-lg border border-slate-200 no-print">
              <div className="flex flex-wrap gap-1.5 items-center w-full md:w-auto">
                {isMuridMode ? (
                  <div className="bg-white border border-indigo-200 rounded px-2.5 py-1.5 font-black text-indigo-900 text-[11px] flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>{activeStudent ? `${activeStudent.nisn} - ${activeStudent.nama.toUpperCase()}` : "Memuat data murid..."}</span>
                  </div>
                ) : (
                  <>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mr-1 select-none">Pilih Murid:</span>
                    <select
                      value={selectedStudentId}
                      onChange={e => setSelectedStudentId(e.target.value)}
                      disabled={isBulkPrint}
                      className={`bg-white border border-slate-300 rounded px-2.5 py-1.5 font-black text-slate-700 text-[11px] max-w-xs outline-none ${isBulkPrint ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      {studentsClassVI.map(siswa => (
                        <option key={siswa.id} value={siswa.id}>
                          {siswa.nisn} - {siswa.nama.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    {isBulkPrint && (
                      <span className="bg-amber-100 text-amber-900 text-[9px] font-black uppercase px-2 py-1 rounded border border-amber-300">
                        Mode Massal Aktif
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Document Type tabs */}
              {!isBulkPrint ? (
                <div className="flex flex-wrap gap-1">
                  <button
                    onClick={() => setDocTab("pengumuman")}
                    className={`px-3 py-1.5 rounded font-black text-[9.5px] uppercase transition-all ${
                      docTab === "pengumuman"
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    📢 Pengumuman
                  </button>
                  <button
                    onClick={() => setDocTab("skl")}
                    className={`px-3 py-1.5 rounded font-black text-[9.5px] uppercase transition-all ${
                      docTab === "skl"
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    📄 Surat Ket. Lulus (SKL)
                  </button>
                  <button
                    onClick={() => setDocTab("karakter")}
                    className={`px-3 py-1.5 rounded font-black text-[9.5px] uppercase transition-all ${
                      docTab === "karakter"
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    🌟 Sertifikat Karakter
                  </button>
                  <button
                    onClick={() => setDocTab("transkrip")}
                    className={`px-3 py-1.5 rounded font-black text-[9.5px] uppercase transition-all ${
                      docTab === "transkrip"
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    📝 Transkrip Nilai
                  </button>
                  <button
                    onClick={() => setDocTab("simudik")}
                    className={`px-3 py-1.5 rounded font-black text-[9.5px] uppercase transition-all ${
                      docTab === "simudik"
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    📋 Form SIMUDIK
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-indigo-800 font-extrabold text-[10px]">
                  <span>🖨️</span> CETAK MASSAL: <span className="bg-indigo-100 text-indigo-950 px-2.5 py-0.5 rounded border border-indigo-200 font-bold uppercase">{bulkPrintDoc === "skl" ? "Surat Keterangan Lulus (SKL)" : "Transkrip Nilai Akademis"}</span>
                </div>
              )}

              {/* Action */}
              <button
                type="button"
                disabled={studentsClassVI.length === 0}
                onClick={() => window.print()}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold px-3.5 py-1.5 rounded text-[10px] uppercase flex items-center gap-1 cursor-pointer transition-all shadow-md"
              >
                <Printer className="w-4 h-4 shrink-0" /> {isBulkPrint ? "Cetak Massal Sekarang" : "Cetak PDF Sekarang"}
              </button>
            </div>

            {studentsClassVI.length === 0 ? (
              <div className="bg-slate-50 p-10 rounded-xl border border-slate-200 text-center no-print">
                <p className="font-bold text-slate-700 text-sm">
                  Belum ada data siswa untuk Kelas {targetKelas}{isAllParalel ? "" : ` Paralel ${normalizedParalel}`}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Silakan pilih paralel lain pada pemilih kelas di bagian atas atau tambahkan data siswa Kelas {targetKelas} terlebih dahulu.
                </p>
              </div>
            ) : isBulkPrint ? (
              <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 flex justify-center shadow-inner min-h-[400px] no-print">
                <div className="bg-white text-slate-900 w-full max-w-[800px] shadow-lg rounded-sm border border-slate-300 p-8 leading-normal font-sans space-y-6">
                  {/* Dashboard Header */}
                  <div className="border-b-2 border-dashed border-slate-200 pb-4 text-center">
                    <span className="bg-amber-100 text-amber-950 font-black text-[9px] uppercase tracking-wider px-2.5 py-1 rounded border border-amber-300 inline-block">
                      PRATINJAU CETAK MASSAL AKTIF
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-800 mt-2">
                      Dokumen Cetak: {bulkPrintDoc === "skl" ? "Surat Keterangan Lulus (SKL) Kelas VI" : "Transkrip Nilai Akademis Kelulusan"}
                    </h3>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Siap memproses seluruh <strong className="font-extrabold text-slate-800">{studentsClassVI.length} siswa</strong> ke dalam format cetakan PDF/Print terpadu.
                    </p>
                  </div>

                  {/* Printing guidelines */}
                  <div className="bg-blue-50 border border-blue-200 rounded p-4 text-[10px] text-blue-900 space-y-1.5 leading-relaxed">
                    <p className="font-bold flex items-center gap-1 text-[10.5px]">
                      💡 PETUNJUK UTAMA PROSES CETAK MASSAL:
                    </p>
                    <ul className="list-disc list-inside space-y-1 font-semibold ml-1">
                      <li>Gunakan tombol <strong className="font-extrabold text-indigo-900">Cetak Massal Sekarang</strong> di bagian kanan atas atau bawah panel pratinjau ini.</li>
                      <li>Pada jendela printer browser Anda, pastikan setting/pilihan <strong className="font-extrabold text-indigo-900">&quot;Headers and footers&quot; (Header dan Footer) TIDAK CENTANG</strong> agar identitas penjelajah tidak ikut tercetak di bagian atas/bawah halaman dokumen.</li>
                      <li>Pastikan pilihan <strong className="font-extrabold text-indigo-900">&quot;Background graphics&quot; (Simulasi Grafis Latar Belakang) DICENTANG / AKTIF</strong> sehingga warna sel transkrip & KOP Sekolah tampil berbayang secara profesional.</li>
                      <li>Gunakan opsi <strong className="font-extrabold text-indigo-900">Save as PDF</strong> pada tujuan pencetak untuk menyimpan dalam bentuk 1 file PDF besar, atau pilih printer fisik berukuran kertas <strong className="font-extrabold text-indigo-900">A4</strong>.</li>
                    </ul>
                  </div>

                  {/* Students list checkout table */}
                  <div className="space-y-2">
                    <h4 className="font-extrabold text-slate-800 text-[10.5px] uppercase tracking-wider">
                      Daftar Urutan Siswa Yang Akan Dicetak ({studentsClassVI.length}):
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-[10px] border-collapse bg-slate-50/50">
                        <thead>
                          <tr className="bg-slate-200 text-slate-700 uppercase font-black tracking-wider text-[8.5px] border-b border-slate-200 font-sans">
                            <th className="px-3 py-2 w-10">No</th>
                            <th className="px-3 py-2 w-28">NISN</th>
                            <th className="px-4 py-2">Nama Siswa</th>
                            <th className="px-3 py-2 w-20 text-center">Rata Akhir</th>
                            <th className="px-3 py-2 w-28 text-center">Nomor SKL No.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {studentsClassVI.map((student, idx) => {
                            const scores = rekapData.find(r => r.siswa.id === student.id);
                            const meta = docMetadata[student.id];
                            return (
                              <tr key={student.id} className="border-b border-slate-200 bg-white hover:bg-slate-50/50">
                                <td className="px-3 py-1.5 font-mono text-slate-500">{idx+1}</td>
                                <td className="px-3 py-1.5 font-mono text-slate-600 font-bold">{student.nisn}</td>
                                <td className="px-4 py-1.5 font-extrabold text-slate-800 uppercase">{student.nama}</td>
                                <td className="px-3 py-1.5 text-center font-mono font-bold text-indigo-700">
                                  {scores ? formatNilaiIndo(scores.average) : "-"}
                                </td>
                                <td className="px-3 py-1.5 font-mono text-center text-slate-500 text-[9px]">
                                  {meta?.nomorSkl || "400.3.11.2/083/02.70/2025"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* CTA Footer */}
                  <div className="text-center pt-4 border-t border-slate-100 flex justify-center gap-2">
                    <button
                      onClick={() => {
                        setIsBulkPrint(false);
                      }}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-4 py-2 rounded text-[10px] uppercase flex items-center gap-1.5 transition-all"
                    >
                      ❌ Tutup
                    </button>
                    <button
                      onClick={() => window.print()}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-2 rounded text-[10px] uppercase flex items-center gap-1.5 cursor-pointer transition-all shadow-md hover:scale-105"
                    >
                      <Printer className="w-4 h-4 shrink-0" /> Mulai Cetak Massal ({studentsClassVI.length} Siswa)
                    </button>
                  </div>
                </div>
              </div>
            ) : activeStudent ? (() => {
              const studentId = activeStudent.id;
              const sIjazah = docMetadata[studentId]?.seriIjazah ?? "DN-24 Dd/06 000563";
              const sSklNum = docMetadata[studentId]?.nomorSkl ?? "400.3.11.2/083/02.70/2025";
              const sCert = docMetadata[studentId]?.nomorSertifikat ?? "400.3.11.2/083.4Krd/V/2025";
              const sSkPen = docMetadata[studentId]?.skPenetapan ?? "400.3.11.2/068 TAHUN 2025";
              
              const tglIj = docMetadata[studentId]?.tglIjazah ?? settings.tglIjazah;
              const tglSk = docMetadata[studentId]?.tglKelulusan ?? settings.tglKelulusan;
              const tglCe = docMetadata[studentId]?.tglSertifikat ?? settings.tglSertifikatKarakter;
              
              const academicMapels = getSortedMapels(mapelListVI);
              const mainMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
              const mulokMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");

              return (
                <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 flex justify-center shadow-inner min-h-[400px]">
                  {/* Visual A4 paper mimic wrapper */}
                  <div className="bg-white text-slate-900 w-full max-w-[800px] shadow-lg rounded-sm border border-slate-300 p-10 leading-normal font-sans">
                    
                    {/* PENGUMUMAN FORM */}
                    {docTab === "pengumuman" && (
                      <div className="space-y-4">
                        {/* Header KOP A */}
                        <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                          <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                            <img 
                              src={customLogoUrl || "/Logo 3D baru - med.png"} 
                              alt="Logo" 
                              className="w-16 h-16 object-contain" 
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          
                          <div className="text-center font-bold font-sans grow pr-10">
                            <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                            <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                            <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                              {kopAlamatSekolah}
                            </div>
                            <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                              Email: {kopEmailSekolah}
                            </div>
                          </div>
                        </div>

                        {/* Title */}
                        <div className="text-center space-y-1 select-none py-2">
                          <h3 className="font-extrabold text-[12.5px] uppercase underline text-slate-900 tracking-wider">PENGUMUMAN KELULUSAN SISWA KELAS VI</h3>
                          <p className="font-bold text-[10.5px] text-slate-700 font-mono">Nomor: {sSklNum}</p>
                        </div>

                        {/* Content text */}
                        <div className="text-justify text-[11px] leading-relaxed space-y-3 font-normal text-slate-800">
                          <p>
                            Yang bertanda tangan di bawah ini, Kepala {sekolah?.namaSekolah || "Sekolah Dasar"}, Kecamatan {kecamatanHeader}, {kabKotaHeader}, menerangkan bahwa:
                          </p>

                          <div className="pl-6 py-1">
                            <table className="w-full text-left text-[11px] leading-relaxed">
                              <tbody>
                                <tr>
                                  <td className="w-48 py-1 text-slate-500 font-semibold">Nama</td>
                                  <td className="w-4">:</td>
                                  <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                                </tr>
                                <tr>
                                  <td className="py-1 text-slate-500 font-semibold">NIS / NISN</td>
                                  <td>:</td>
                                  <td className="font-mono text-slate-950 font-bold">{activeStudent.nis} / {activeStudent.nisn}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          <p>
                            Berdasarkan Rapat Dewan Guru tentang Penentuan Kelulusan yang dilaksanakan pada hari Senin, tanggal {formatTanggalIndo(tglSk)}, dengan ini peserta didik tersebut di atas dinyatakan:
                          </p>

                          {/* Status Box */}
                          <div className="py-2 flex justify-center text-center">
                            <span className="px-16 py-2.5 rounded border border-slate-950 bg-slate-100 font-black text-sm tracking-[0.25em] text-slate-950 uppercase shadow-xs">
                              {activeStudentScores?.gradStatus === 1 ? "LULUS" : "TIDAK LULUS"}
                            </span>
                          </div>

                          <p>
                            dari satuan pendidikan setelah memenuhi seluruh kriteria sesuai dengan peraturan perundang-undangan dengan hasil nilai sebagai berikut:
                          </p>

                          {/* Table of Grades */}
                          <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                            <thead>
                              <tr className="bg-slate-100 font-bold border border-black uppercase text-black">
                                <th className="px-1 py-1 border border-black w-10">No.</th>
                                <th className="px-3 py-1 border border-black text-left">Mata Pelajaran</th>
                                <th className="px-1 py-1 border border-black w-24">Nilai</th>
                              </tr>
                            </thead>
                            <tbody>
                              {mainMapels.map((mapel, index) => (
                                <tr key={mapel.id} className="border border-black font-semibold text-black">
                                  <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">{index + 1}.</td>
                                  <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                  <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                    {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                  </td>
                                </tr>
                              ))}
                              <tr className="border border-black font-bold text-black bg-slate-100/30">
                                <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">9.</td>
                                <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold">Muatan Lokal</td>
                                <td className="px-1 py-1 border border-black font-mono text-center"></td>
                              </tr>
                              {mulokMapels.map((mapel, index) => (
                                <tr key={mapel.id} className="border border-black font-semibold text-black">
                                  <td className="px-1 py-1 border border-black font-mono text-center text-[10px]"></td>
                                  <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                    {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                  </td>
                                  <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                    {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                  </td>
                                </tr>
                              ))}
                              <tr className="border border-black font-black uppercase text-black bg-slate-100/50">
                                <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider text-[10px]">Rata-rata</td>
                                <td className="px-1 py-1.5 border border-black font-mono text-center font-black text-[10.5px]">
                                  {activeStudentScores ? formatNilaiIndo(activeStudentScores.average) : "-"}
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <p className="pt-2">
                            Sehingga yang bersangkutan berhak menerima Surat Keterangan Lulus sebagai pengganti Ijazah selama Ijazah yang asli belum diterbitkan.
                          </p>
                          <p>
                            Demikian surat pengumuman ini dibuat dengan sebenar-benarnya untuk diketahui dan digunakan sebagaimana mestinya.
                          </p>
                        </div>

                        {/* Signature section */}
                        <div className="pt-6 flex justify-end text-[10.5px] leading-relaxed font-sans pr-4 text-black">
                          <div className="text-left w-56 space-y-0.5">
                            <p>{tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                            <p className="font-semibold">Kepala Sekolah,</p>
                            <div className="h-16" />
                            <p className="font-extrabold underline uppercase">{sekolah?.namaKepalaSekolah || "................................................"}</p>
                            <p className="text-[9px] text-slate-500 font-mono leading-none mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* SKL FORM */}
                    {docTab === "skl" && (
                      <div className="space-y-4">
                        {/* Header KOP B */}
                        <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                          <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                            <img 
                              src={customLogoUrl || "/Logo 3D baru - med.png"} 
                              alt="Logo" 
                              className="w-16 h-16 object-contain" 
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          
                          <div className="text-center font-bold font-sans grow pr-10">
                            <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                            <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                            <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                              {kopAlamatSekolah}
                            </div>
                            <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                              Email: {kopEmailSekolah}
                            </div>
                          </div>
                        </div>

                        {/* Title and Nom */}
                        <div className="text-center space-y-1 py-1">
                          <h4 className="font-extrabold text-[13px] uppercase tracking-wider underline leading-none">SURAT KETERANGAN LULUS</h4>
                          <p className="text-[10px] font-bold text-slate-700 font-mono">Nomor: {sSklNum}</p>
                        </div>

                        {/* Content text */}
                        <div className="text-[10.5px] text-justify space-y-2.5 text-slate-800 leading-relaxed">
                          <p>
                            Berdasarkan Peraturan Menteri Pendidikan Dasar dan Menengah Republik Indonesia Nomor 10 Tahun 2025 Tentang Standar Kompetensi Lulusan, Peraturan Menteri Pendidikan Kebudayaan Riset dan Teknologi Nomor 21 Tahun 2022 Tentang Standar Penilaian Pendidikan, dan Keputusan Kepala {sekolah?.namaSekolah || "Sekolah Dasar"} Nomor {sSkPen}, Tanggal {formatTanggalIndo(tglSk)} Tentang Penetapan Kelulusan Murid Kelas VI Tahun Ajaran {sekolah?.tahunPelajaran || "2025/2026"} dengan ini menerangkan bahwa :
                          </p>

                          {/* Student Identity list */}
                          <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                            <table className="w-full text-[10.5px] leading-relaxed">
                              <tbody>
                                <tr>
                                  <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                                  <td className="w-4">:</td>
                                  <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                                  <td>:</td>
                                  <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                                  <td>:</td>
                                  <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional</td>
                                  <td>:</td>
                                  <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                                  <td>:</td>
                                  <td className="text-slate-800 font-medium">{activeStudent.namaAyah}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          <p>
                            Dinyatakan{" "}
                            {activeStudentScores?.gradStatus === 1 ? (
                              <>
                                <strong className="uppercase">LULUS</strong> / <s className="text-slate-400">TIDAK LULUS</s>
                              </>
                            ) : (
                              <>
                                <s className="text-slate-400">LULUS</s> / <strong className="uppercase text-rose-700">TIDAK LULUS</strong>
                              </>
                            )}{" "}
                            dengan nilai sebagai berikut:
                          </p>

                          {/* Grade Table sorted with isSklOrder (SBD then PJOK) */}
                          <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                            <thead>
                              <tr className="bg-slate-100 font-bold border border-black uppercase text-black">
                                <th className="px-1 py-1 border border-black w-10">No</th>
                                <th className="px-3 py-1 border border-black text-left">Mata Pelajaran</th>
                                <th className="px-1 py-1 border border-black w-24">Nilai</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(() => {
                                const sklSortedMapels = getSortedMapels(mapelListVI, true);
                                const mainSklMapels = sklSortedMapels.filter(m => m.tipe !== "Muatan Lokal");
                                const mulokSklMapels = sklSortedMapels.filter(m => m.tipe === "Muatan Lokal");
                                return (
                                  <>
                                    {mainSklMapels.map((mapel, index) => (
                                      <tr key={mapel.id} className="border border-black font-semibold text-black">
                                        <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">{index + 1}</td>
                                        <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                        <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                          {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                        </td>
                                      </tr>
                                    ))}
                                    <tr className="border border-black font-semibold text-black bg-slate-100/30">
                                      <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">9</td>
                                      <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold">Muatan Lokal</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                    </tr>
                                    {mulokSklMapels.map((mapel, index) => (
                                      <tr key={mapel.id} className="border border-black font-semibold text-black">
                                        <td className="px-1 py-1 border border-black font-mono text-center text-[10px]"></td>
                                        <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                          {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                        </td>
                                        <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                          {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                        </td>
                                      </tr>
                                    ))}
                                  </>
                                );
                              })()}
                              <tr className="border border-black font-black uppercase text-black bg-slate-100/50">
                                <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider text-[10px]">Rata-rata</td>
                                <td className="px-1 py-1.5 border border-black font-mono text-center font-bold text-[10.5px]">
                                  {activeStudentScores ? formatNilaiIndo(activeStudentScores.average) : "-"}
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <p className="pt-1 select-none">
                            Surat Keterangan ini berlaku sampai dengan diterbitkannya ijazah.
                          </p>
                        </div>

                        {/* Sign & Photo Grid */}
                        <div className="pt-4 flex justify-end items-end gap-[0.7cm] pr-4 text-[10.5px] leading-relaxed text-black">
                          {/* Box Photo */}
                          <div className="pb-1">
                            <div className="w-[84px] h-[112px] border border-black flex items-center justify-center font-mono text-slate-400 text-[9px] uppercase font-bold tracking-tight bg-slate-50/10">
                              Pas Foto 3x4
                            </div>
                          </div>
                          
                          {/* Signature on Right */}
                          <div className="text-left w-56 space-y-0.5">
                            <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                            <p className="font-semibold">Kepala Sekolah,</p>
                            <div className="h-16" />
                            <p className="font-extrabold underline uppercase">{sekolah?.namaKepalaSekolah || "................................................"}</p>
                            <p className="text-[9px] font-mono text-slate-500">NIP. {sekolah?.nipKepalaSekolah || "-"}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* SERTIFIKAT KARAKTER FORM */}
                    {docTab === "karakter" && (
                      <div className="space-y-4">
                        {/* Header KOP C */}
                        <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                          <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                            <img 
                              src={customLogoUrl || "/Logo 3D baru - med.png"} 
                              alt="Logo" 
                              className="w-16 h-16 object-contain" 
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          
                          <div className="text-center font-bold font-sans grow pr-10">
                            <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                            <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                            <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                              {kopAlamatSekolah}
                            </div>
                            <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                              Email: {kopEmailSekolah}
                            </div>
                          </div>
                        </div>

                        {/* Title and Nom */}
                        <div className="text-center space-y-1 py-1">
                          <h4 className="font-extrabold text-[13px] uppercase tracking-wider underline leading-none">SERTIFIKAT KARAKTER</h4>
                          <p className="text-[10px] font-bold text-slate-700 font-mono">Nomor: {sCert}</p>
                        </div>

                        {/* Description */}
                        <div className="text-[10.5px] text-justify space-y-2 text-slate-800 leading-relaxed">
                          <p>
                            Berdasarkan Keputusan Kepala {sekolah?.namaSekolah || "Sekolah Dasar"} Nomor {sCert} tanggal {formatTanggalIndo(tglCe)} menyatakan bahwa :
                          </p>

                          {/* Student Identity list */}
                          <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                            <table className="w-full text-[10.5px] leading-relaxed">
                              <tbody>
                                <tr>
                                  <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                                  <td className="w-4">:</td>
                                  <td className="font-extrabold uppercase text-slate-900">{activeStudent.nama}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                                  <td>:</td>
                                  <td className="font-medium text-slate-800">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                                  <td>:</td>
                                  <td className="text-slate-800">{activeStudent.namaAyah}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                                  <td>:</td>
                                  <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional</td>
                                  <td>:</td>
                                  <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          <span className="block text-center mt-4 text-[10.5px]">
                            Memperoleh kualifikasi pendidikan karakter dengan predikat sebagai berikut :
                          </span>

                          {/* Character Table */}
                          <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                            <thead>
                              <tr className="bg-slate-100 font-bold border border-black uppercase text-black">
                                <th className="px-1 py-1 border border-black w-10 text-center">No</th>
                                <th className="px-3 py-1 border border-black text-left">Nilai Utama Karakter</th>
                                <th className="px-2 py-1 border border-black w-24 text-center">Predikat</th>
                                <th className="px-3 py-1 border border-black w-40 text-left">Keterangan</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                { no: "1.", name: "Religius", state: "religius" },
                                { no: "2.", name: "Nasionalis", state: "nasionalis" },
                                { no: "3.", name: "Integritas", state: "integritas" },
                                { no: "4.", name: "Mandiri", state: "mandiri" },
                                { no: "5.", name: "Gotong Royong", state: "gotongRoyong" }
                              ].map((char, index) => {
                                const val = getCharValue(activeStudent.id, char.state);
                                const pred = getKarakterPredikat(val);
                                return (
                                  <tr key={char.state} className="border border-black font-semibold text-black">
                                    <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">{char.no}</td>
                                    <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{char.name}</td>
                                    <td className="px-2 py-1 border border-black font-mono text-center font-bold text-[10px]">{pred}</td>
                                    {index === 0 && (
                                      <td rowSpan={5} className="px-3 py-1 border border-black text-left text-[9px] font-mono leading-relaxed align-top">
                                        <div className="font-bold mb-0.5">A : Sangat Baik (80~100)</div>
                                        <div className="font-bold mb-0.5">B : Baik (71~80)</div>
                                        <div className="font-bold mb-0.5">C : Cukup (61~70)</div>
                                        <div className="font-bold mb-0.5">D : Kurang (51~60)</div>
                                        <div className="font-bold">E : Sangat Kurang (41~50)</div>
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>

                          <p className="pt-1 text-[10.5px]">
                            Sertifikat ini dibuat sesuai dengan keadaan sebenarnya dan dapat dipergunakan sebagaimana mestinya.
                          </p>
                        </div>

                        {/* Sign & Photo Grid */}
                        <div className="pt-4 flex justify-end items-end gap-[0.7cm] pr-4 text-[10.5px] leading-relaxed text-black">
                          {/* Photo Frame */}
                          <div className="pb-1">
                            <div className="w-[84px] h-[112px] border border-black flex items-center justify-center font-mono text-slate-400 text-[9px] uppercase font-bold tracking-tight bg-slate-50/10">
                              Pas Foto 3x4
                            </div>
                          </div>
                          
                          {/* Signature on Right */}
                          <div className="text-left w-56 space-y-0.5">
                            <p>{tempatLokasiTtd}, {formatTanggalIndo(tglCe)}</p>
                            <p className="font-semibold">Kepala Sekolah,</p>
                            <div className="h-16" />
                            <p className="font-extrabold underline uppercase">{sekolah?.namaKepalaSekolah || "................................................"}</p>
                            <p className="text-[9px] font-mono text-slate-500">NIP. {sekolah?.nipKepalaSekolah || "-"}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* TRANSKRIP NILAI FORM */}
                    {docTab === "transkrip" && (
                      <div className="space-y-4">
                        {/* Header KOP D */}
                        <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                          <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                            <img 
                              src={customLogoUrl || "/Logo 3D baru - med.png"} 
                              alt="Logo" 
                              className="w-16 h-16 object-contain" 
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          
                          <div className="text-center font-bold font-sans grow pr-10">
                            <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                            <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                            <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                              {kopAlamatSekolah}
                            </div>
                            <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                              Email: {kopEmailSekolah}
                            </div>
                          </div>
                        </div>

                        {/* Title and Nom */}
                        <div className="text-center space-y-1 py-1">
                          <h4 className="font-extrabold text-[13px] uppercase tracking-wider underline leading-none">TRANSKRIP NILAI AKADEMIS KELULUSAN</h4>
                          <p className="text-[10px] font-bold text-slate-700 font-mono">Nomor: TRANSKRIP/{activeStudent.nisn}/{new Date().getFullYear()}</p>
                          <p className="text-[9px] text-slate-500 font-semibold uppercase tracking-wider">{`Tahun Pelajaran ${sekolah?.tahunPelajaran || "2025/2026"}`}</p>
                        </div>

                        {/* Student Identity Box matching PDF */}
                        <div className="pl-6 py-2 border border-slate-200 bg-slate-50/40 rounded-sm leading-relaxed text-[10.5px]">
                          <table className="w-full">
                            <tbody>
                              <tr>
                                <td className="w-64 py-0.5 text-slate-700 font-semibold">Satuan Pendidikan</td>
                                <td className="w-4">:</td>
                                <td className="font-bold uppercase text-slate-950">{kopNamaSekolah}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Nomor Pokok Sekolah Nasional (NPSN)</td>
                                <td>:</td>
                                <td className="font-mono font-bold text-slate-900">{sekolah?.npsn || "-"}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Nama Lengkap Siswa</td>
                                <td>:</td>
                                <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Tempat, Tanggal Lahir</td>
                                <td>:</td>
                                <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Nomor Induk Siswa Nasional (NISN)</td>
                                <td>:</td>
                                <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Nomor Ijazah (Nomor Seri Ijazah)</td>
                                <td>:</td>
                                <td className="font-mono font-bold text-red-600">{sIjazah}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-700 font-semibold">Tanggal Kelulusan / SKL</td>
                                <td>:</td>
                                <td className="font-bold text-slate-900">{formatTanggalIndo(tglSk)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {/* Transkrip Table matching Transkrip Nilai.pdf */}
                        <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                          <thead>
                            <tr className="bg-slate-100 font-bold border border-black uppercase text-black text-[10px]">
                              <th className="px-1 py-1.5 border border-black w-12">No</th>
                              <th className="px-3 py-1.5 border border-black text-left">Mata Pelajaran</th>
                              <th className="px-1 py-1.5 border border-black w-28">Nilai</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const sortedAcademic = getSortedMapels(mapelListVI, true);
                              const mainTransMapels = sortedAcademic.filter(m => m.tipe !== "Muatan Lokal");
                              const mulokTransMapels = sortedAcademic.filter(m => m.tipe === "Muatan Lokal");
                              return (
                                <>
                                  {mainTransMapels.map((mapel, index) => (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black">
                                      <td className="px-1 py-1.5 border border-black font-mono text-center text-[10px]">{index + 1}</td>
                                      <td className="px-3 py-1.5 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                      <td className="px-1 py-1.5 border border-black font-mono text-center font-bold text-[10.5px]">
                                        {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                      </td>
                                    </tr>
                                  ))}
                                  <tr className="border border-black font-semibold text-black bg-slate-100/30">
                                    <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">9</td>
                                    <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold">Muatan Lokal</td>
                                    <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                  </tr>
                                  {mulokTransMapels.map((mapel, index) => (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black">
                                      <td className="px-1 py-1 border border-black font-mono text-center text-[10px]"></td>
                                      <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                        {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                      </td>
                                      <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                        {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                      </td>
                                    </tr>
                                  ))}
                                </>
                              );
                            })()}
                            <tr className="border border-black font-black uppercase text-black bg-slate-100/50">
                              <td colSpan={2} className="px-3 py-2 border border-black text-center font-bold tracking-wider text-[10px]">Rata-rata</td>
                              <td className="px-1 py-2 border border-black font-mono text-center font-bold text-[11px]">
                                {activeStudentScores ? formatNilaiIndo(activeStudentScores.average) : "-"}
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* Sign ( rata-kiri, on the right half, no photo frame as per instruction ) */}
                        <div className="pt-4 flex justify-end items-end text-[10.5px] leading-relaxed text-black">
                          {/* Signature Block */}
                          <div className="text-left w-56 space-y-0.5">
                            <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglIj)}</p>
                            <p className="font-semibold font-sans">Kepala Sekolah,</p>
                            <div className="h-14" />
                            <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                            <span className="block text-[9px] font-mono text-slate-500">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* FORM SIMUDIK */}
                    {docTab === "simudik" && (
                      <div className="space-y-4 font-sans text-xs">
                        {/* Header KOP */}
                        <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-2">
                          <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                            <img 
                              src={customLogoUrl || "/Logo 3D baru - med.png"} 
                              alt="Logo" 
                              className="w-16 h-16 object-contain" 
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          
                          <div className="text-center font-bold font-sans grow pr-10">
                            <div className="text-[11px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                            <div className="text-[14px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                            <div className="text-[8.5px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                              {kopAlamatSekolah}
                            </div>
                            <div className="text-[8px] font-mono text-slate-600 tracking-tight leading-tight">
                              Email: {kopEmailSekolah}
                            </div>
                          </div>
                        </div>

                        {/* Title */}
                        <div className="text-center py-1">
                          <h4 className="font-extrabold text-[13px] uppercase tracking-wider text-slate-950 underline leading-none">FORM UNTUK PENGISIAN SIMUDIK</h4>
                          <p className="text-[9px] text-zinc-500 font-bold uppercase mt-1 leading-none">{`TAHUN AJARAN ${sekolah?.tahunPelajaran || "2025/2026"}`}</p>
                        </div>

                        {/* Left Info and Right Info Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-[10px] leading-relaxed border-b border-dashed border-slate-200 pb-3">
                          {/* Student Identity Left */}
                          <div className="md:col-span-7 space-y-1">
                            <table className="w-full text-[10px]">
                              <tbody>
                                <tr>
                                  <td className="w-32 font-semibold text-slate-500">Nama Lengkap</td>
                                  <td className="w-3">:</td>
                                  <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                                </tr>
                                <tr>
                                  <td className="font-semibold text-slate-500">Tempat, Tanggal Lahir</td>
                                  <td>:</td>
                                  <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                                </tr>
                                <tr>
                                  <td className="font-semibold text-slate-500">Nomor Induk Siswa</td>
                                  <td>:</td>
                                  <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                                </tr>
                                <tr>
                                  <td className="font-semibold text-slate-500">NISN</td>
                                  <td>:</td>
                                  <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Red Administrative Highlights */}
                          <div className="md:col-span-5 bg-red-50/50 p-2 border border-red-100 rounded-sm text-[9.5px] space-y-1 font-semibold text-red-900">
                            <div>
                              <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Nomor Seri Ijazah :</span>
                              <span className="font-mono text-[10.5px] font-black">{sIjazah}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Tanggal Ijazah :</span>
                              <span className="font-bold">{formatTanggalIndo(tglIj)}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Nomor SKL :</span>
                              <span className="font-mono text-[10px] font-bold">{sSklNum}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Tanggal Kelulusan / SKL :</span>
                              <span className="font-bold">{formatTanggalIndo(tglSk)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Title Section 1: NILAI RAPOR */}
                        <div>
                          <h5 className="font-extrabold text-[10.5px] text-slate-900 uppercase border-l-2 border-indigo-600 pl-2 mb-1.5 font-display flex items-center justify-between">
                            <span>1. NILAI RAPOR SEMESTER (KELAS 5 & 6)</span>
                            <span className="text-[8.5px] text-zinc-500 font-mono italic capitalize">Dihitung otomatis dari database</span>
                          </h5>

                          <table className="w-full text-center text-[9px] border-collapse border border-black font-sans font-semibold">
                            <thead>
                              <tr className="bg-slate-600 text-white uppercase font-bold border border-black text-[9px]">
                                <th className="px-1 py-1.5 border border-black w-8" rowSpan={2}>No</th>
                                <th className="px-3 py-1.5 border border-black text-left" rowSpan={2}>Mata Pelajaran</th>
                                <th className="px-1 py-1 border border-black" colSpan={4}>Semester</th>
                                <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>Jumlah</th>
                                <th className="px-1 py-1.5 border border-black w-14 font-black" rowSpan={2}>Rerata</th>
                              </tr>
                              <tr className="bg-slate-100 border border-black text-[8px] text-black font-bold">
                                <th className="px-0.5 py-1 border border-black w-12">V/1</th>
                                <th className="px-0.5 py-1 border border-black w-12">V/2</th>
                                <th className="px-0.5 py-1 border border-black w-12">VI/1</th>
                                <th className="px-0.5 py-1 border border-black w-12">VI/2</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(() => {
                                const mainTransMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
                                const mulokTransMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");
                                return (
                                  <>
                                    {mainTransMapels.map((mapel, index) => {
                                      const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                                      const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                                      const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                                      const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                                      const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                                      const total = raporNums.length > 0 ? raporNums.reduce((a, b) => a + b, 0) : null;
                                      const rAvg = total !== null ? (total / raporNums.length) : null;

                                      return (
                                        <tr key={mapel.id} className="border border-black font-semibold text-black text-[9.5px]">
                                          <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                                          <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                          <td className="px-1 py-1 border border-black font-mono text-center text-red-600 font-bold">{total !== null ? total : "-"}</td>
                                          <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{rAvg !== null ? rAvg.toFixed(2) : "-"}</td>
                                        </tr>
                                      );
                                    })}
                                    <tr className="border border-black font-bold text-black bg-slate-100/30 text-[9.5px]">
                                      <td className="px-1 py-1 border border-black font-mono text-center">9</td>
                                      <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold" colSpan={7}>Muatan Lokal</td>
                                    </tr>
                                    {mulokTransMapels.map((mapel, index) => {
                                      const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                                      const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                                      const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                                      const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                                      const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                                      const total = raporNums.length > 0 ? raporNums.reduce((a, b) => a + b, 0) : null;
                                      const rAvg = total !== null ? (total / raporNums.length) : null;

                                      return (
                                        <tr key={mapel.id} className="border border-black font-semibold text-black text-[9.5px]">
                                          <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                          <td className="px-6 py-1 border border-black text-left uppercase text-[9.5px]">
                                            {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                          </td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                          <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                          <td className="px-1 py-1 border border-black font-mono text-center text-red-600 font-bold">{total !== null ? total : "-"}</td>
                                          <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{rAvg !== null ? rAvg.toFixed(2) : "-"}</td>
                                        </tr>
                                      );
                                    })}
                                    <tr className="border border-black font-black uppercase text-black bg-slate-100/50 text-[10px]">
                                      <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider">Rerata Akhir SIMUDIK</td>
                                      <td colSpan={6} className="px-1 py-1.5 border border-black font-mono text-center font-black text-red-700">{activeStudentScores ? activeStudentScores.average.toFixed(2) : "-"}</td>
                                    </tr>
                                  </>
                                );
                              })()}
                            </tbody>
                                </table>
                        </div>

                        {/* Title Section 2: SERTIFIKAT KARAKTER */}
                        <div className="pt-2">
                          <h5 className="font-extrabold text-[10.5px] text-slate-900 uppercase border-l-2 border-indigo-600 pl-2 mb-1">
                            2. REKAP PENILAIAN KARAKTER DAN SERTIFIKAT
                          </h5>
                          
                          <div className="grid grid-cols-2 gap-3 text-[9px] mb-2 leading-relaxed bg-amber-50/40 p-2 border border-amber-100 rounded-sm">
                            <div>
                              <span className="text-slate-500 font-bold">SK Penetapan :</span> <span className="font-mono font-bold text-slate-800">{sSkPen}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 font-bold">Nomor Sertifikat :</span> <span className="font-mono font-bold text-slate-800">{sCert}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 font-bold">Tanggal Sertifikat :</span> <span className="font-bold text-slate-800">{formatTanggalIndo(tglCe)}</span>
                            </div>
                          </div>

                          {/* Character Grades table */}
                          <table className="w-full text-center text-[9px] border-collapse border border-black font-sans font-semibold">
                            <thead>
                              <tr className="bg-slate-600 text-white uppercase font-bold border border-black text-[9px]">
                                <th className="px-1 py-1 border border-black w-10">No</th>
                                <th className="px-3 py-1 border border-black text-left">Aspek Dimensi Profil Pancasila (Karakter)</th>
                                <th className="px-1 py-1 border border-black w-24">Predikat / Nilai</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                { label: "Religius", key: "religius" },
                                { label: "Nasionalisme", key: "nasionalis" },
                                { label: "Gotong Royong", key: "gotongRoyong" },
                                { label: "Integritas", key: "integritas" },
                                { label: "Mandiri", key: "mandiri" }
                              ].map((charItem, index) => {
                                const valNum = getCharValue(activeStudent.id, charItem.key);
                                const predValue = getKarakterPredikat(valNum);
                                return (
                                  <tr key={charItem.key} className="border border-black font-semibold text-black">
                                    <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                                    <td className="px-3 py-1 border border-black text-left uppercase font-bold text-slate-800">{charItem.label}</td>
                                    <td className="px-1 py-1 border border-black font-bold uppercase text-[10px]">
                                      <span className="text-red-600 font-mono font-bold">{valNum !== "" ? valNum.toFixed(1) : "-"}</span>
                                      <span className="text-slate-800 font-black ml-1">({predValue})</span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Signature */}
                        <div className="pt-2 flex justify-end items-end text-[10.5px] leading-relaxed text-black">
                          {/* Signature Block */}
                          <div className="text-left w-64 space-y-0.5">
                            <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                            <p className="font-semibold font-sans">Kepala Sekolah,</p>
                            <div className="h-10" />
                            <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                            <span className="block text-[9px] font-mono text-slate-500">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                          </div>
                        </div>
                      </div>
                    )}

                  </div>
                </div>
              );
            })() : (
              <div className="bg-slate-50 p-10 rounded-xl border border-slate-200 text-center no-print">
                <p className="font-bold text-slate-700 text-sm">Pilih siswa terlebih dahulu untuk melihat pratinjau dokumen kelulusan.</p>
              </div>
            )}

          </div>
        )}
      </div>

      {/* ========================================================================================= */}
      {/* ==================================== COMPLETE PRINT LAYOUT ============================== */}
      {/* ========================================================================================= */}
      {!isBulkPrint && studentsClassVI.length > 0 && activeStudent && activeStudentScores && (() => {
        const studentId = activeStudent.id;
        const sIjazah = docMetadata[studentId]?.seriIjazah ?? "DN-24 Dd/06 000563";
        const sSklNum = docMetadata[studentId]?.nomorSkl ?? "400.3.11.2/083/02.70/2025";
        const sCert = docMetadata[studentId]?.nomorSertifikat ?? "400.3.11.2/083.4Krd/V/2025";
        const sSkPen = docMetadata[studentId]?.skPenetapan ?? "400.3.11.2/068 TAHUN 2025";
        
        const tglIj = docMetadata[studentId]?.tglIjazah ?? settings.tglIjazah;
        const tglSk = docMetadata[studentId]?.tglKelulusan ?? settings.tglKelulusan;
        const tglCe = docMetadata[studentId]?.tglSertifikat ?? settings.tglSertifikatKarakter;
        
        const academicMapels = getSortedMapels(mapelListVI);
        const sklSortedMapels = getSortedMapels(mapelListVI, true);
        const mainMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
        const mulokMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");

        return (
          <div className="print-only bg-white text-black p-10 font-sans leading-relaxed text-xs">
            
            {/* 1. PRINT SECTION: PENGUMUMAN */}
            {docTab === "pengumuman" && (
              <div className="space-y-6">
                {/* Header KOP A */}
                <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                  <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                    <img 
                      src={customLogoUrl || "/Logo 3D baru - med.png"} 
                      alt="Logo" 
                      className="w-16 h-16 object-contain" 
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  <div className="text-center font-bold font-sans grow pr-10">
                    <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                    <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                    <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                      {kopAlamatSekolah}
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                      Email: {kopEmailSekolah}
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div className="text-center space-y-1 py-1">
                  <h3 className="font-extrabold text-[12.5px] uppercase underline text-slate-900 tracking-wider">PENGUMUMAN KELULUSAN SISWA KELAS VI</h3>
                  <p className="font-bold text-[10.5px] font-mono text-slate-800">Nomor: {sSklNum}</p>
                </div>

                {/* Content text */}
                <div className="text-justify text-[11px] leading-relaxed space-y-3 font-normal text-slate-800">
                  <p>
                    Merujuk pada Peraturan Kepala Badan Standar, Kurikulum, dan Asesmen Pendidikan Kementerian Pendidikan, Kebudayaan, Riset, dan Teknologi tentang Kelulusan Peserta Didik dari Satuan Pendidikan, serta menetapkan kriteria kelulusan dari satuan pendidikan dasar {kabKotaHeader}, Kepala Sekolah {sekolah?.namaSekolah || "Sekolah Dasar"} menerangkan bahwa:
                  </p>

                  {/* Student Identity list */}
                  <div className="pl-6 py-2 border border-slate-200 bg-slate-50/20 rounded-sm leading-relaxed">
                    <table className="w-full text-[11px]">
                      <tbody>
                        <tr>
                          <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                          <td className="w-4">:</td>
                          <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                          <td>:</td>
                          <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa (NIS)</td>
                          <td>:</td>
                          <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional (NISN)</td>
                          <td>:</td>
                          <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                          <td>:</td>
                          <td className="text-slate-800 font-medium">{activeStudent.namaAyah}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p className="pt-2">
                    Setelah dilakukan pengolahan dan evaluasi terhadap keseluruhan rekapitulasi penilaian kompetensi akademis dan sikap karakter sosial-keagamaan, dengan ini diputuskan bahwa siswa tersebut di atas dinyatakan:
                  </p>

                  <div className="py-6 flex justify-center text-center">
                    <span className="px-12 py-3 rounded border-2 border-emerald-600 font-black text-xs uppercase tracking-widest text-[#000] bg-emerald-50 max-w-[280px]">
                      {activeStudentScores.gradStatus === 1 ? "🎉 L U L U S" : "🔴 TIDAK LULUS"}
                    </span>
                  </div>

                  <p className="pt-2">
                    Sehingga yang bersangkutan berhak menerima Surat Keterangan Lulus sebagai pengganti Ijazah selama Ijazah yang asli belum diterbitkan.
                  </p>
                  <p>
                    Demikian surat pengumuman ini dibuat dengan sebenar-benarnya untuk diketahui dan digunakan sebagaimana mestinya.
                  </p>
                </div>

                {/* Signature section */}
                <div className="pt-12 flex justify-end text-[10.5px] leading-relaxed font-sans pr-4 text-black">
                  <div className="text-left w-56 space-y-0.5">
                    <p>{tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                    <p className="font-semibold">Kepala Sekolah,</p>
                    <div className="h-16" />
                    <p className="font-extrabold underline uppercase">{sekolah?.namaKepalaSekolah || "................................................"}</p>
                    <p className="text-[9px] text-slate-500 font-mono leading-none mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</p>
                  </div>
                </div>
              </div>
            )}

            {/* 2. PRINT SECTION: SKL */}
            {docTab === "skl" && (
              <div className="space-y-4">
                {/* Header KOP B */}
                <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                  <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                    <img 
                      src={customLogoUrl || "/Logo 3D baru - med.png"} 
                      alt="Logo" 
                      className="w-16 h-16 object-contain" 
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  <div className="text-center font-bold font-sans grow pr-10">
                    <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                    <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                    <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                      {kopAlamatSekolah}
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                      Email: {kopEmailSekolah}
                    </div>
                  </div>
                </div>

                {/* Title and Nom */}
                <div className="text-center space-y-1 py-1">
                  <h4 className="font-extrabold text-[13px] uppercase tracking-wider underline leading-none">SURAT KETERANGAN LULUS</h4>
                  <p className="text-[10px] font-bold text-slate-700 font-mono">Nomor: {sSklNum}</p>
                </div>

                {/* Content text */}
                <div className="text-[10.5px] text-justify space-y-2.5 text-slate-800 leading-relaxed">
                  <p>
                    Berdasarkan Peraturan Menteri Pendidikan Dasar dan Menengah Republik Indonesia Nomor 10 Tahun 2025 Tentang Standar Kompetensi Lulusan, Peraturan Menteri Pendidikan Kebudayaan Riset dan Teknologi Nomor 21 Tahun 2022 Tentang Standar Penilaian Pendidikan, dan Keputusan Kepala {sekolah?.namaSekolah || "Sekolah Dasar"} Nomor {sSkPen}, Tanggal {formatTanggalIndo(tglSk)} Tentang Penetapan Kelulusan Murid Kelas VI Tahun Ajaran {sekolah?.tahunPelajaran || "2025/2026"} dengan ini menerangkan bahwa :
                  </p>

                  {/* Student Identity list */}
                  <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                    <table className="w-full text-[10.5px] leading-relaxed">
                      <tbody>
                        <tr>
                          <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                          <td className="w-4">:</td>
                          <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                          <td>:</td>
                          <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                          <td>:</td>
                          <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional</td>
                          <td>:</td>
                          <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                          <td>:</td>
                          <td className="text-slate-800 font-medium">{activeStudent.namaAyah}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p>
                    Dinyatakan{" "}
                    {activeStudentScores.gradStatus === 1 ? (
                      <>
                        <strong className="uppercase">LULUS</strong> / <s className="text-slate-400">TIDAK LULUS</s>
                      </>
                    ) : (
                      <>
                        <s className="text-slate-400">LULUS</s> / <strong className="uppercase text-rose-700">TIDAK LULUS</strong>
                      </>
                    )}{" "}
                    dengan nilai sebagai berikut:
                  </p>

                  {/* Grade Table sorted with isSklOrder (SBD then PJOK) */}
                  <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                    <thead>
                      <tr className="bg-slate-100 font-bold border border-black uppercase text-black">
                        <th className="px-1 py-1 border border-black w-10">No</th>
                        <th className="px-3 py-1 border border-black text-left">Mata Pelajaran</th>
                        <th className="px-1 py-1 border border-black w-24">Nilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const mainSklMapels = sklSortedMapels.filter(m => m.tipe !== "Muatan Lokal");
                        const mulokSklMapels = sklSortedMapels.filter(m => m.tipe === "Muatan Lokal");
                        return (
                          <>
                            {mainSklMapels.map((mapel, index) => (
                              <tr key={mapel.id} className="border border-black font-semibold text-black">
                                <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">{index + 1}</td>
                                <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                  {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                </td>
                              </tr>
                            ))}
                            <tr className="border border-black font-semibold text-black bg-slate-100/30">
                              <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">9</td>
                              <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold">Muatan Lokal</td>
                              <td className="px-1 py-1 border border-black font-mono text-center"></td>
                            </tr>
                            {mulokSklMapels.map((mapel, index) => (
                              <tr key={mapel.id} className="border border-black font-semibold text-black">
                                <td className="px-1 py-1 border border-black font-mono text-center text-[10px]"></td>
                                <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                  {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                </td>
                                <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                  {formatNilaiIndo(activeStudentScores?.scoresMap[mapel.id])}
                                </td>
                              </tr>
                            ))}
                          </>
                        );
                      })()}
                      <tr className="border border-black font-black uppercase text-black bg-slate-100/50">
                        <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider text-[10px]">Rata-rata</td>
                        <td className="px-1 py-1.5 border border-black font-mono text-center font-bold text-[10.5px]">
                          {activeStudentScores ? formatNilaiIndo(activeStudentScores.average) : "-"}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <p className="pt-1">
                    Surat Keterangan Lulus ini berlaku sementara sampai diterbitkannya Ijazah asli bagi yang bersangkutan.
                  </p>
                </div>

                {/* Signature with Photo Frame */}
                <div className="pt-6 flex justify-end items-end gap-[0.7cm] pr-4 text-[10.5px] leading-relaxed text-black">
                  {/* Box Photo */}
                  <div className="pb-1">
                    <div className="w-[84px] h-[112px] border border-black flex items-center justify-center font-bold text-[10px] text-slate-500 bg-slate-50/50 select-none print:bg-transparent">
                      3x4
                    </div>
                  </div>
                  {/* Signature */}
                  <div className="text-left w-56 space-y-0.5">
                    <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                    <p className="font-semibold font-sans">Kepala Sekolah,</p>
                    <div className="h-16" />
                    <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                    <span className="block text-[9px] font-mono text-slate-500 mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                  </div>
                </div>
              </div>
            )}

            {/* 3. PRINT SECTION: SERTIFIKAT KARAKTER */}
            {docTab === "karakter" && (
              <div className="space-y-4">
                {/* Header KOP A */}
                <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                  <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                    <img 
                      src={customLogoUrl || "/Logo 3D baru - med.png"} 
                      alt="Logo" 
                      className="w-16 h-16 object-contain" 
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  <div className="text-center font-bold font-sans grow pr-10">
                    <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                    <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                    <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                      {kopAlamatSekolah}
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                      Email: {kopEmailSekolah}
                    </div>
                  </div>
                </div>

                {/* Title and Nom */}
                <div className="text-center space-y-1 select-none py-1.5">
                  <span className="text-[8.5px] uppercase font-black text-slate-800 border bg-slate-50 px-3 py-0.5 block w-max mx-auto font-mono tracking-widest border-black">PROYEK PENGUATAN PROFIL PELAJAR PANCASILA (P5)</span>
                  <h4 className="font-extrabold text-[12.5px] uppercase underline text-slate-900 tracking-wider">SERTIFIKAT CAPAIAN PENILAIAN KARAKTER SISWA</h4>
                  <p className="font-bold text-[10px] text-slate-700 font-mono">Nomor: {sCert}</p>
                </div>

                {/* Content text */}
                <div className="text-[10.5px] text-justify space-y-2.5 text-slate-800 leading-relaxed font-normal">
                  <p>
                    Kepala Sekolah {sekolah?.namaSekolah || "Sekolah Dasar"} menerangkan bahwa perilaku sosial kemasyarakatan, budi pekerti religiusitas, dan pembiasaan watak luhur projek penguatan profil pelajar Pancasila peserta didik:
                  </p>

                  {/* Student Identity list */}
                  <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                    <table className="w-full text-[10.5px] leading-relaxed">
                      <tbody>
                        <tr>
                          <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                          <td className="w-4">:</td>
                          <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                          <td>:</td>
                          <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                          <td>:</td>
                          <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional</td>
                          <td>:</td>
                          <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                          <td>:</td>
                          <td className="text-slate-800 font-medium">{activeStudent.namaAyah}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p>Dinyatakan memperoleh predikat integritas pembiasaan watak karakter profil pelajar Pancasila sebagai berikut :</p>

                  {/* Character profiling table */}
                  <div className="space-y-1.5 pt-1.5">
                    {[
                      { name: "RELIGIUS", state: "religius", desc: "Ketaatan melakukan ibadah harian, toleransi tinggi terhadap kemajemukan beragama, dan keluhuran kesucian akhlak dirawat baik." },
                      { name: "NASIONALIS", state: "nasionalis", desc: "Penghormatan kepahlawanan nasional, penjagaan martabat kehormatan bangsa, dan kebanggaan melestarikan adat kearifan lokal daerah." },
                      { name: "INTEGRITAS", state: "integritas", desc: "Konsistensi memegang janji lurus, tindakan transparan jujur tanpa pamrih, kepatuhan disiplin waktu, dan ketulusan niat mulia." },
                      { name: "MANDIRI", state: "mandiri", desc: "Keberanian berpijak teguh diatas kaki sendiri, ketangguhan berinisiatif belajar aktif, dan keandalan mengelola regulasi emosional diri." },
                      { name: "GOTONG ROYONG", state: "gotongRoyong", desc: "Kerelaan tolong-menolong mengatasi kesulitan sesama, kesiapan kolaborasi gotong-royong produktif, dan kepedulian tulus empati sosial." }
                    ].map(char => {
                      const val = getCharValue(activeStudent.id, char.state);
                      const pred = getKarakterPredikat(val);
                      return (
                        <div key={char.state} className="border border-slate-300 p-2 flex items-center justify-between gap-4 rounded bg-slate-50/15 leading-tight select-none">
                          <div className="space-y-0.5">
                            <h4 className="font-extrabold text-[10.5px] text-slate-950 flex items-center gap-1">
                              <span className="text-emerald-700">🌱</span> {char.name}
                            </h4>
                            <p className="text-[9px] text-slate-600 font-normal leading-normal">{char.desc}</p>
                          </div>
                          <div className="text-center font-bold shrink-0 min-w-[125px] border-2 border-dashed border-slate-400 p-2 rounded bg-white">
                            <span className="block font-mono font-black text-slate-900 text-[11.5px]">{val !== "" ? val : "-"}</span>
                            <span className="block font-black text-[9px] text-emerald-800 leading-none uppercase mt-0.5">
                              {getKarakterPredikatLabel(pred)} ({pred})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Signature Dual Column layout */}
                <div className="pt-6 grid grid-cols-2 text-[10.5px] leading-relaxed text-black">
                  <div className="text-left pl-6 space-y-0.5 select-none font-sans">
                    <p className="invisible">Space</p>
                    <p className="font-semibold">Guru Rombel / Wali Kelas VI,</p>
                    <div className="h-16" />
                    <span className="block font-bold underline uppercase text-[10.5px]">{activeWaliKelas?.nama || "................................................"}</span>
                    <span className="block text-[9px] font-mono text-slate-500">NIP. {activeWaliKelas?.nip || "................................................"}</span>
                  </div>
                  <div className="flex items-end pl-4 justify-end gap-[0.7cm] font-sans">
                    <div className="pb-1 select-none">
                      <div className="w-[84px] h-[112px] border border-black flex items-center justify-center font-bold text-[9px] text-slate-500 bg-slate-50/50 print:bg-transparent">
                        3x4
                      </div>
                    </div>
                    <div className="text-left w-56 space-y-0.5">
                      <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglCe)}</p>
                      <p className="font-semibold">Kepala Sekolah,</p>
                      <div className="h-16" />
                      <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                      <span className="block text-[9px] font-mono text-slate-500 mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 4. PRINT SECTION: TRANSKRIP NILAI */}
            {docTab === "transkrip" && (
              <div className="space-y-4">
                {/* Header KOP B */}
                <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                  <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                    <img 
                      src={customLogoUrl || "/Logo 3D baru - med.png"} 
                      alt="Logo" 
                      className="w-16 h-16 object-contain" 
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  <div className="text-center font-bold font-sans grow pr-10">
                    <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                    <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                    <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                      {kopAlamatSekolah}
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                      Email: {kopEmailSekolah}
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div className="text-center py-2">
                  <h3 className="font-extrabold text-[12.5px] uppercase underline tracking-wider leading-none">TRANSKRIP NILAI AKADEMIS KELULUSAN</h3>
                  <p className="text-[10px] font-bold text-slate-700 font-mono mt-1">Nomor: {`TRANSKRIP/${activeStudent.nisn}/${new Date().getFullYear()}`}</p>
                </div>

                {/* Identity info */}
                <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                  <table className="w-full text-[10px] leading-relaxed">
                    <tbody>
                      <tr>
                        <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama Lengkap</td>
                        <td className="w-4">:</td>
                        <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                        <td className="w-48 py-0.5 text-slate-600 font-semibold">Tempat, Tanggal Lahir</td>
                        <td className="w-4">:</td>
                        <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                        <td>:</td>
                        <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                        <td className="py-0.5 text-slate-600 font-semibold">Rombel Kelompok</td>
                        <td>:</td>
                        <td className="font-bold text-slate-900">KELAS VI ({activeStudent.paralel})</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-slate-600 font-semibold">NISN</td>
                        <td>:</td>
                        <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                        <td className="py-0.5 text-slate-600 font-semibold">Tahun Pelajaran</td>
                        <td>:</td>
                        <td className="font-bold text-slate-900">{sekolah?.tahunPelajaran || "2025/2026"}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Table */}
                <table className="w-full text-center text-[9px] border-collapse border border-black mt-2 font-sans font-semibold">
                  <thead>
                    <tr className="bg-slate-100 uppercase font-black text-black border border-black text-[9px]">
                      <th className="px-1 py-1.5 border border-black w-8" rowSpan={2}>No</th>
                      <th className="px-3 py-1.5 border border-black text-left" rowSpan={2}>Mata Pelajaran</th>
                      <th className="px-1 py-1 border border-black" colSpan={4}>Nilai Rapor Kelas V & VI</th>
                      <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>Rerata</th>
                      <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>ASAJ</th>
                      <th className="px-1 py-1.5 border border-black w-18 font-black bg-slate-200" rowSpan={2}>Nilai Akhir</th>
                    </tr>
                    <tr className="bg-slate-100 font-bold border border-black text-[8px] text-black">
                      <th className="px-0.5 py-1 border border-black w-12">V/1</th>
                      <th className="px-0.5 py-1 border border-black w-12">V/2</th>
                      <th className="px-0.5 py-1 border border-black w-12">VI/1</th>
                      <th className="px-0.5 py-1 border border-black w-12">VI/2</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const mainTransMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
                      const mulokTransMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");
                      return (
                        <>
                          {mainTransMapels.map((mapel, index) => {
                            const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                            const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                            const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                            const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                            const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                            const rAvg = raporNums.length > 0 ? (raporNums.reduce((a,b)=>a+b,0) / raporNums.length) : null;
                            const asaj = getGradeValue(activeStudent.id, "GRAD_ASAJ", mapel.id);
                            const rawFin = activeStudentScores.scoresMap[mapel.id];
                            const finS = rawFin !== null && rawFin !== undefined ? rawFin : "-";

                            return (
                              <tr key={mapel.id} className="border border-black font-semibold text-black text-[9px]">
                                <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                                <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center bg-slate-50/20">{rAvg !== null ? rAvg.toFixed(1) : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center">{asaj !== "" ? asaj : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{finS}</td>
                              </tr>
                            );
                          })}
                          <tr className="border border-black font-bold text-black bg-slate-100/30 text-[9px]">
                            <td className="px-1 py-1 border border-black font-mono text-center">9</td>
                            <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold" colSpan={8}>Muatan Lokal</td>
                          </tr>
                          {mulokTransMapels.map((mapel, index) => {
                            const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                            const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                            const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                            const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                            const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                            const rAvg = raporNums.length > 0 ? (raporNums.reduce((a,b)=>a+b,0) / raporNums.length) : null;
                            const asaj = getGradeValue(activeStudent.id, "GRAD_ASAJ", mapel.id);
                            const rawFin = activeStudentScores.scoresMap[mapel.id];
                            const finS = rawFin !== null && rawFin !== undefined ? rawFin : "-";

                            return (
                              <tr key={mapel.id} className="border border-black font-semibold text-black text-[9px]">
                                <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                  {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                </td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center bg-slate-50/20">{rAvg !== null ? rAvg.toFixed(1) : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center">{asaj !== "" ? asaj : "-"}</td>
                                <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{finS}</td>
                              </tr>
                            );
                          })}
                        </>
                      );
                    })()}
                    <tr className="border border-black font-black uppercase text-black bg-slate-100/50 text-[10px]">
                      <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider">Rata-rata Akhir (IPK)</td>
                      <td colSpan={7} className="px-1 py-1.5 border border-black font-mono text-center font-bold">{activeStudentScores.average.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Signature */}
                <div className="pt-6 flex justify-end pr-6 text-[10.5px] leading-relaxed text-black select-none">
                  <div className="text-left w-56 space-y-0.5">
                    <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglIj)}</p>
                    <p className="font-semibold">Kepala Sekolah,</p>
                    <div className="h-16" />
                    <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                    <span className="block text-[9px] font-mono text-slate-500 mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                  </div>
                </div>
              </div>
            )}

            {/* 5. PRINT SECTION: FORM SIMUDIK */}
            {docTab === "simudik" && (
              <div className="space-y-4 font-sans text-xs">
                {/* Header KOP */}
                <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-2">
                  <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                    <img
                      src={customLogoUrl || "/Logo 3D baru - med.png"}
                      alt="Logo"
                      className="w-16 h-16 object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="text-center font-bold font-sans grow pr-10">
                    <div className="text-[11px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                    <div className="text-[14px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                    <div className="text-[8.5px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                      {kopAlamatSekolah}
                    </div>
                    <div className="text-[8px] font-mono text-slate-600 tracking-tight leading-tight">
                      Email: {kopEmailSekolah}
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div className="text-center py-1">
                  <h4 className="font-extrabold text-[13px] uppercase tracking-wider text-slate-950 underline leading-none">FORM UNTUK PENGISIAN SIMUDIK</h4>
                  <p className="text-[9px] text-zinc-500 font-bold uppercase mt-1 leading-none">{`TAHUN AJARAN ${sekolah?.tahunPelajaran || "2025/2026"}`}</p>
                </div>

                {/* Identity + Admin Info */}
                <div className="grid grid-cols-12 gap-4 text-[10px] leading-relaxed border-b border-dashed border-slate-200 pb-3">
                  <div className="col-span-7 space-y-1">
                    <table className="w-full text-[10px]">
                      <tbody>
                        <tr>
                          <td className="w-32 font-semibold text-slate-500">Nama Lengkap</td>
                          <td className="w-3">:</td>
                          <td className="font-extrabold uppercase text-slate-950">{activeStudent.nama}</td>
                        </tr>
                        <tr>
                          <td className="font-semibold text-slate-500">Tempat, Tanggal Lahir</td>
                          <td>:</td>
                          <td className="font-bold text-slate-900">{activeStudent.tempatLahir}, {formatTanggalIndo(activeStudent.tanggalLahir)}</td>
                        </tr>
                        <tr>
                          <td className="font-semibold text-slate-500">Nomor Induk Siswa</td>
                          <td>:</td>
                          <td className="font-mono text-slate-800">{activeStudent.nis}</td>
                        </tr>
                        <tr>
                          <td className="font-semibold text-slate-500">NISN</td>
                          <td>:</td>
                          <td className="font-mono font-bold text-slate-950">{activeStudent.nisn}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="col-span-5 bg-red-50/50 p-2 border border-red-100 rounded-sm text-[9.5px] space-y-1 font-semibold text-red-900">
                    <div>
                      <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Nomor Seri Ijazah :</span>
                      <span className="font-mono text-[10.5px] font-black">{sIjazah}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Tanggal Ijazah :</span>
                      <span className="font-bold">{formatTanggalIndo(tglIj)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Nomor SKL :</span>
                      <span className="font-mono text-[10px] font-bold">{sSklNum}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold block text-[8px] uppercase tracking-wider">Tanggal Kelulusan / SKL :</span>
                      <span className="font-bold">{formatTanggalIndo(tglSk)}</span>
                    </div>
                  </div>
                </div>

                {/* Section 1: Nilai Rapor */}
                <div>
                  <h5 className="font-extrabold text-[10.5px] text-slate-900 uppercase border-l-2 border-indigo-600 pl-2 mb-1.5">
                    1. NILAI RAPOR SEMESTER (KELAS 5 & 6)
                  </h5>
                  <table className="w-full text-center text-[9px] border-collapse border border-black font-sans font-semibold">
                    <thead>
                      <tr className="bg-slate-600 text-white uppercase font-bold border border-black text-[9px]">
                        <th className="px-1 py-1.5 border border-black w-8" rowSpan={2}>No</th>
                        <th className="px-3 py-1.5 border border-black text-left" rowSpan={2}>Mata Pelajaran</th>
                        <th className="px-1 py-1 border border-black" colSpan={4}>Semester</th>
                        <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>Jumlah</th>
                        <th className="px-1 py-1.5 border border-black w-14 font-black" rowSpan={2}>Rerata</th>
                      </tr>
                      <tr className="bg-slate-100 border border-black text-[8px] text-black font-bold">
                        <th className="px-0.5 py-1 border border-black w-12">V/1</th>
                        <th className="px-0.5 py-1 border border-black w-12">V/2</th>
                        <th className="px-0.5 py-1 border border-black w-12">VI/1</th>
                        <th className="px-0.5 py-1 border border-black w-12">VI/2</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const mainTransMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
                        const mulokTransMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");
                        return (
                          <>
                            {mainTransMapels.map((mapel, index) => {
                              const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                              const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                              const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                              const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                              const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                              const total = raporNums.length > 0 ? raporNums.reduce((a, b) => a + b, 0) : null;
                              const rAvg = total !== null ? (total / raporNums.length) : null;
                              return (
                                <tr key={mapel.id} className="border border-black font-semibold text-black text-[9.5px]">
                                  <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                                  <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                  <td className="px-1 py-1 border border-black font-mono text-center text-red-600 font-bold">{total !== null ? total : "-"}</td>
                                  <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{rAvg !== null ? rAvg.toFixed(2) : "-"}</td>
                                </tr>
                              );
                            })}
                            <tr className="border border-black font-bold text-black bg-slate-100/30 text-[9.5px]">
                              <td className="px-1 py-1 border border-black font-mono text-center">9</td>
                              <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold" colSpan={7}>Muatan Lokal</td>
                            </tr>
                            {mulokTransMapels.map((mapel, index) => {
                              const v1 = getGradeValue(activeStudent.id, "GRAD_V_1", mapel.id);
                              const v2 = getGradeValue(activeStudent.id, "GRAD_V_2", mapel.id);
                              const vi1 = getGradeValue(activeStudent.id, "GRAD_VI_1", mapel.id);
                              const vi2 = getGradeValue(activeStudent.id, "GRAD_VI_2", mapel.id);
                              const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                              const total = raporNums.length > 0 ? raporNums.reduce((a, b) => a + b, 0) : null;
                              const rAvg = total !== null ? (total / raporNums.length) : null;
                              return (
                                <tr key={mapel.id} className="border border-black font-semibold text-black text-[9.5px]">
                                  <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                  <td className="px-6 py-1 border border-black text-left uppercase text-[9.5px]">
                                    {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                  </td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                  <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                  <td className="px-1 py-1 border border-black font-mono text-center text-red-600 font-bold">{total !== null ? total : "-"}</td>
                                  <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{rAvg !== null ? rAvg.toFixed(2) : "-"}</td>
                                </tr>
                              );
                            })}
                            <tr className="border border-black font-black uppercase text-black bg-slate-100/50 text-[10px]">
                              <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider">Rerata Akhir SIMUDIK</td>
                              <td colSpan={6} className="px-1 py-1.5 border border-black font-mono text-center font-black text-red-700">{activeStudentScores.average.toFixed(2)}</td>
                            </tr>
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                </div>

                {/* Section 2: Karakter */}
                <div className="pt-2">
                  <h5 className="font-extrabold text-[10.5px] text-slate-900 uppercase border-l-2 border-indigo-600 pl-2 mb-1">
                    2. REKAP PENILAIAN KARAKTER DAN SERTIFIKAT
                  </h5>
                  <div className="grid grid-cols-2 gap-3 text-[9px] mb-2 leading-relaxed bg-amber-50/40 p-2 border border-amber-100 rounded-sm">
                    <div>
                      <span className="text-slate-500 font-bold">SK Penetapan :</span> <span className="font-mono font-bold text-slate-800">{sSkPen}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold">Nomor Sertifikat :</span> <span className="font-mono font-bold text-slate-800">{sCert}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold">Tanggal Sertifikat :</span> <span className="font-bold text-slate-800">{formatTanggalIndo(tglCe)}</span>
                    </div>
                  </div>
                  <table className="w-full text-center text-[9px] border-collapse border border-black font-sans font-semibold">
                    <thead>
                      <tr className="bg-slate-600 text-white uppercase font-bold border border-black text-[9px]">
                        <th className="px-1 py-1 border border-black w-10">No</th>
                        <th className="px-3 py-1 border border-black text-left">Aspek Dimensi Profil Pancasila (Karakter)</th>
                        <th className="px-1 py-1 border border-black w-24">Predikat / Nilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: "Religius", key: "religius" },
                        { label: "Nasionalisme", key: "nasionalis" },
                        { label: "Gotong Royong", key: "gotongRoyong" },
                        { label: "Integritas", key: "integritas" },
                        { label: "Mandiri", key: "mandiri" }
                      ].map((charItem, index) => {
                        const valNum = getCharValue(activeStudent.id, charItem.key);
                        const predValue = getKarakterPredikat(valNum);
                        return (
                          <tr key={charItem.key} className="border border-black font-semibold text-black">
                            <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                            <td className="px-3 py-1 border border-black text-left uppercase font-bold text-slate-800">{charItem.label}</td>
                            <td className="px-1 py-1 border border-black font-bold uppercase text-[10px]">
                              <span className="text-red-600 font-mono font-bold">{valNum !== "" ? valNum.toFixed(1) : "-"}</span>
                              <span className="text-slate-800 font-black ml-1">({predValue})</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Signature */}
                <div className="pt-2 flex justify-end items-end text-[10.5px] leading-relaxed text-black">
                  <div className="text-left w-64 space-y-0.5">
                    <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                    <p className="font-semibold font-sans">Kepala Sekolah,</p>
                    <div className="h-10" />
                    <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                    <span className="block text-[9px] font-mono text-slate-500">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================================== COMPLETE BULK PRINT LAYOUT ========================== */}
      {isBulkPrint && studentsClassVI.length > 0 && (() => {
        const academicMapels = getSortedMapels(mapelListVI);
        const sklSortedMapels = getSortedMapels(mapelListVI, true);

        return (
          <div className="print-only bg-white text-black font-sans leading-relaxed text-xs">
            {studentsClassVI.map((student, studentIndex) => {
              const studentScores = rekapData.find(r => r.siswa.id === student.id);
              if (!studentScores) return null;

              const studentId = student.id;
              const sIjazah = docMetadata[studentId]?.seriIjazah ?? "DN-24 Dd/06 000563";
              const sSklNum = docMetadata[studentId]?.nomorSkl ?? "400.3.11.2/083/02.70/2025";
              const sCert = docMetadata[studentId]?.nomorSertifikat ?? "400.3.11.2/083.4Krd/V/2025";
              const sSkPen = docMetadata[studentId]?.skPenetapan ?? "400.3.11.2/068 TAHUN 2025";
              
              const tglIj = docMetadata[studentId]?.tglIjazah ?? settings.tglIjazah;
              const tglSk = docMetadata[studentId]?.tglKelulusan ?? settings.tglKelulusan;
              const tglCe = docMetadata[studentId]?.tglSertifikat ?? settings.tglSertifikatKarakter;

              return (
                <div 
                  key={studentId} 
                  className={`relative p-10 bg-white text-black min-h-screen flex flex-col justify-between ${
                    studentIndex > 0 ? "page-break mt-10 md:mt-20 print:mt-0 print:pt-4" : ""
                  }`}
                  style={{ contentVisibility: "auto" }}
                >
                  {/* BULK PRINT SECTION: SKL */}
                  {bulkPrintDoc === "skl" && (
                    <div className="space-y-4">
                      {/* Header KOP B */}
                      <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                        <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                          <img 
                            src={customLogoUrl || "/Logo 3D baru - med.png"} 
                            alt="Logo" 
                            className="w-16 h-16 object-contain" 
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        
                        <div className="text-center font-bold font-sans grow pr-10">
                          <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                          <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                          <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                            {kopAlamatSekolah}
                          </div>
                          <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                            Email: {kopEmailSekolah}
                          </div>
                        </div>
                      </div>

                      {/* Title and Nom */}
                      <div className="text-center space-y-1 py-1">
                        <h4 className="font-extrabold text-[13px] uppercase tracking-wider underline leading-none">SURAT KETERANGAN LULUS</h4>
                        <p className="text-[10px] font-bold text-slate-700 font-mono">Nomor: {sSklNum}</p>
                      </div>

                      {/* Content text */}
                      <div className="text-[10.5px] text-justify space-y-2.5 text-slate-800 leading-relaxed">
                        <p>
                          Berdasarkan Peraturan Menteri Pendidikan Dasar dan Menengah Republik Indonesia Nomor 10 Tahun 2025 Tentang Standar Kompetensi Lulusan, Peraturan Menteri Pendidikan Kebudayaan Riset dan Teknologi Nomor 21 Tahun 2022 Tentang Standar Penilaian Pendidikan, dan Keputusan Kepala {sekolah?.namaSekolah || "Sekolah Dasar"} Nomor {sSkPen}, Tanggal {formatTanggalIndo(tglSk)} Tentang Penetapan Kelulusan Murid Kelas VI Tahun Ajaran {sekolah?.tahunPelajaran || "2025/2026"} dengan ini menerangkan bahwa :
                        </p>

                        {/* Student Identity list */}
                        <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                          <table className="w-full text-[10.5px] leading-relaxed">
                            <tbody>
                              <tr>
                                <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama</td>
                                <td className="w-4">:</td>
                                <td className="font-extrabold uppercase text-slate-950">{student.nama}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-600 font-semibold">Tempat dan Tanggal Lahir</td>
                                <td>:</td>
                                <td className="font-bold text-slate-900">{student.tempatLahir}, {formatTanggalIndo(student.tanggalLahir)}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                                <td>:</td>
                                <td className="font-mono text-slate-800">{student.nis}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa Nasional</td>
                                <td>:</td>
                                <td className="font-mono font-bold text-slate-950">{student.nisn}</td>
                              </tr>
                              <tr>
                                <td className="py-0.5 text-slate-600 font-semibold">Nama Orang Tua / Wali</td>
                                <td>:</td>
                                <td className="text-slate-800 font-medium">{student.namaAyah}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        <p>
                          Dinyatakan{" "}
                          {studentScores.gradStatus === 1 ? (
                            <>
                              <strong className="uppercase">LULUS</strong> / <s className="text-slate-400">TIDAK LULUS</s>
                            </>
                          ) : (
                            <>
                              <s className="text-slate-400">LULUS</s> / <strong className="uppercase text-rose-700">TIDAK LULUS</strong>
                            </>
                          )}{" "}
                          dengan nilai sebagai berikut:
                        </p>

                        {/* Grade Table sorted with isSklOrder (SBD then PJOK) */}
                        <table className="w-full text-center text-[10px] border-collapse border border-black my-2 font-sans font-semibold">
                          <thead>
                            <tr className="bg-slate-100 font-bold border border-black uppercase text-black">
                              <th className="px-1 py-1 border border-black w-10">No</th>
                              <th className="px-3 py-1 border border-black text-left">Mata Pelajaran</th>
                              <th className="px-1 py-1 border border-black w-24">Nilai</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const mainSklMapels = sklSortedMapels.filter(m => m.tipe !== "Muatan Lokal");
                              const mulokSklMapels = sklSortedMapels.filter(m => m.tipe === "Muatan Lokal");
                              return (
                                <>
                                  {mainSklMapels.map((mapel, index) => (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black">
                                      <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">{index + 1}</td>
                                      <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                        {formatNilaiIndo(studentScores.scoresMap[mapel.id])}
                                      </td>
                                    </tr>
                                  ))}
                                  <tr className="border border-black font-semibold text-black bg-slate-100/30">
                                    <td className="px-1 py-1 border border-black font-mono text-center text-[10px]">9</td>
                                    <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold">Muatan Lokal</td>
                                    <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                  </tr>
                                  {mulokSklMapels.map((mapel, index) => (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black">
                                      <td className="px-1 py-1 border border-black font-mono text-center text-[10px]"></td>
                                      <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                        {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                      </td>
                                      <td className="px-1 py-1 border border-black font-mono text-center font-bold text-[10px]">
                                        {formatNilaiIndo(studentScores.scoresMap[mapel.id])}
                                      </td>
                                    </tr>
                                  ))}
                                </>
                              );
                            })()}
                            <tr className="border border-black font-black uppercase text-black bg-slate-100/50">
                              <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider text-[10px]">Rata-rata</td>
                              <td className="px-1 py-1.5 border border-black font-mono text-center font-bold text-[10.5px]">
                                {formatNilaiIndo(studentScores.average)}
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        <p className="pt-1">
                          Surat Keterangan Lulus ini berlaku sementara sampai diterbitkannya Ijazah asli bagi yang bersangkutan.
                        </p>
                      </div>

                      {/* Signature with Photo Frame */}
                      <div className="pt-6 flex justify-end items-end gap-[0.7cm] pr-4 text-[10.5px] leading-relaxed text-black">
                        {/* Box Photo */}
                        <div className="pb-1">
                          <div className="w-[84px] h-[112px] border border-black flex items-center justify-center font-bold text-[10px] text-slate-500 bg-slate-50/50 select-none print:bg-transparent">
                            3x4
                          </div>
                        </div>
                        {/* Signature */}
                      <div className="text-left w-56 space-y-0.5">
                          <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglSk)}</p>
                          <p className="font-semibold">Kepala Sekolah,</p>
                          <div className="h-16" />
                          <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                          <span className="block text-[9px] font-mono text-slate-500 mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* BULK PRINT SECTION: TRANSKRIP */}
                  {bulkPrintDoc === "transkrip" && (
                    <div className="space-y-4">
                      {/* Header KOP B */}
                      <div className="flex items-center justify-between border-b-[3px] border-double border-black pb-2 mb-4">
                        <div className="w-16 h-16 shrink-0 flex items-center justify-center relative">
                          <img 
                            src={customLogoUrl || "/Logo 3D baru - med.png"} 
                            alt="Logo" 
                            className="w-16 h-16 object-contain" 
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        
                        <div className="text-center font-bold font-sans grow pr-10">
                          <div className="text-[12px] tracking-wide uppercase text-slate-900 leading-tight">{pemerintahDaerahHeader}</div>
                          <div className="text-[15px] uppercase text-slate-950 font-black leading-tight mt-0.5">{kopNamaSekolah}</div>
                          <div className="text-[9px] font-normal text-slate-700 tracking-tight leading-tight mt-0.5">
                            {kopAlamatSekolah}
                          </div>
                          <div className="text-[8.5px] font-mono text-slate-600 tracking-tight leading-tight">
                            Email: {kopEmailSekolah}
                          </div>
                        </div>
                      </div>

                      {/* Title */}
                      <div className="text-center py-2">
                        <h3 className="font-extrabold text-[12.5px] uppercase underline tracking-wider leading-none">TRANSKRIP NILAI AKADEMIS KELULUSAN</h3>
                        <p className="text-[10px] font-bold text-slate-700 font-mono mt-1">Nomor: {`TRANSKRIP/${student.nisn}/${new Date().getFullYear()}`}</p>
                      </div>

                      {/* Identity info */}
                      <div className="pl-6 py-1 border border-slate-200 bg-slate-50/40 rounded-sm">
                        <table className="w-full text-[10px] leading-relaxed">
                          <tbody>
                            <tr>
                              <td className="w-48 py-0.5 text-slate-600 font-semibold">Nama Lengkap</td>
                              <td className="w-4">:</td>
                              <td className="font-extrabold uppercase text-slate-950">{student.nama}</td>
                              <td className="w-48 py-0.5 text-slate-600 font-semibold">Tempat, Tanggal Lahir</td>
                              <td className="w-4">:</td>
                              <td className="font-bold text-slate-900">{student.tempatLahir}, {formatTanggalIndo(student.tanggalLahir)}</td>
                            </tr>
                            <tr>
                              <td className="py-0.5 text-slate-600 font-semibold">Nomor Induk Siswa</td>
                              <td>:</td>
                              <td className="font-mono text-slate-800">{student.nis}</td>
                              <td className="py-0.5 text-slate-600 font-semibold">Rombel Kelompok</td>
                              <td>:</td>
                              <td className="font-bold text-slate-900">KELAS VI ({student.paralel})</td>
                            </tr>
                            <tr>
                              <td className="py-0.5 text-slate-600 font-semibold">NISN</td>
                              <td>:</td>
                              <td className="font-mono font-bold text-slate-950">{student.nisn}</td>
                              <td className="py-0.5 text-slate-600 font-semibold">Tahun Pelajaran</td>
                              <td>:</td>
                              <td className="font-bold text-slate-900">{sekolah?.tahunPelajaran || "2025/2026"}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Table */}
                      <table className="w-full text-center text-[9px] border-collapse border border-black mt-2 font-sans font-semibold">
                        <thead>
                          <tr className="bg-slate-100 uppercase font-black text-black border border-black text-[9px]">
                            <th className="px-1 py-1.5 border border-black w-8" rowSpan={2}>No</th>
                            <th className="px-3 py-1.5 border border-black text-left" rowSpan={2}>Mata Pelajaran</th>
                            <th className="px-1 py-1 border border-black" colSpan={4}>Nilai Rapor Kelas V & VI</th>
                            <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>Rerata</th>
                            <th className="px-1 py-1.5 border border-black w-16" rowSpan={2}>ASAJ</th>
                            <th className="px-1 py-1.5 border border-black w-18 font-black bg-slate-200" rowSpan={2}>Nilai Akhir</th>
                          </tr>
                          <tr className="bg-slate-100 font-bold border border-black text-[8px] text-black">
                            <th className="px-0.5 py-1 border border-black w-12">V/1</th>
                            <th className="px-0.5 py-1 border border-black w-12">V/2</th>
                            <th className="px-0.5 py-1 border border-black w-12">VI/1</th>
                            <th className="px-0.5 py-1 border border-black w-12">VI/2</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const mainTransMapels = academicMapels.filter(m => m.tipe !== "Muatan Lokal");
                            const mulokTransMapels = academicMapels.filter(m => m.tipe === "Muatan Lokal");
                            return (
                              <>
                                {mainTransMapels.map((mapel, index) => {
                                  const v1 = getGradeValue(studentId, "GRAD_V_1", mapel.id);
                                  const v2 = getGradeValue(studentId, "GRAD_V_2", mapel.id);
                                  const vi1 = getGradeValue(studentId, "GRAD_VI_1", mapel.id);
                                  const vi2 = getGradeValue(studentId, "GRAD_VI_2", mapel.id);
                                  const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                                  const rAvg = raporNums.length > 0 ? (raporNums.reduce((a,b)=>a+b,0) / raporNums.length) : null;
                                  const asaj = getGradeValue(studentId, "GRAD_ASAJ", mapel.id);
                                  const rawFin = studentScores.scoresMap[mapel.id];
                                  const finS = rawFin !== null && rawFin !== undefined ? rawFin : "-";

                                  return (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black text-[9px]">
                                      <td className="px-1 py-1 border border-black font-mono text-center">{index + 1}</td>
                                      <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px]">{mapel.nama}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center bg-slate-50/20">{rAvg !== null ? rAvg.toFixed(1) : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center">{asaj !== "" ? asaj : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{finS}</td>
                                    </tr>
                                  );
                                })}
                                <tr className="border border-black font-bold text-black bg-slate-100/30 text-[9px]">
                                  <td className="px-1 py-1 border border-black font-mono text-center">9</td>
                                  <td className="px-3 py-1 border border-black text-left uppercase text-[9.5px] font-bold" colSpan={8}>Muatan Lokal</td>
                                </tr>
                                {mulokTransMapels.map((mapel, index) => {
                                  const v1 = getGradeValue(studentId, "GRAD_V_1", mapel.id);
                                  const v2 = getGradeValue(studentId, "GRAD_V_2", mapel.id);
                                  const vi1 = getGradeValue(studentId, "GRAD_VI_1", mapel.id);
                                  const vi2 = getGradeValue(studentId, "GRAD_VI_2", mapel.id);
                                  const raporNums = [v1, v2, vi1, vi2].filter(v => typeof v === "number") as number[];
                                  const rAvg = raporNums.length > 0 ? (raporNums.reduce((a,b)=>a+b,0) / raporNums.length) : null;
                                  const asaj = getGradeValue(studentId, "GRAD_ASAJ", mapel.id);
                                  const rawFin = studentScores.scoresMap[mapel.id];
                                  const finS = rawFin !== null && rawFin !== undefined ? rawFin : "-";

                                  return (
                                    <tr key={mapel.id} className="border border-black font-semibold text-black text-[9px]">
                                      <td className="px-1 py-1 border border-black font-mono text-center"></td>
                                      <td className="px-6 py-1 border border-black text-left uppercase text-[9px]">
                                        {index === 0 ? "a. " : index === 1 ? "b. " : `${String.fromCharCode(97 + index)}. `}{mapel.nama}
                                      </td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{v1 !== "" ? v1 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{v2 !== "" ? v2 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{vi1 !== "" ? vi1 : "-"}</td>
                                      <td className="px-0.5 py-1 border border-black font-mono text-center">{vi2 !== "" ? vi2 : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center bg-slate-50/20">{rAvg !== null ? rAvg.toFixed(1) : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center">{asaj !== "" ? asaj : "-"}</td>
                                      <td className="px-1 py-1 border border-black font-mono text-center font-bold bg-slate-50">{finS}</td>
                                    </tr>
                                  );
                                })}
                              </>
                            );
                          })()}
                          <tr className="border border-black font-black uppercase text-black bg-slate-100/50 text-[10px]">
                            <td colSpan={2} className="px-3 py-1.5 border border-black text-center font-bold tracking-wider">Rata-rata Akhir (IPK)</td>
                            <td colSpan={7} className="px-1 py-1.5 border border-black font-mono text-center font-bold">{studentScores.average.toFixed(2)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Signature */}
                      <div className="pt-6 flex justify-end pr-6 text-[10.5px] leading-relaxed text-black select-none">
                        <div className="text-left w-56 space-y-0.5">
                          <p>{kabKotaHeader || tempatLokasiTtd}, {formatTanggalIndo(tglIj)}</p>
                          <p className="font-semibold">Kepala Sekolah,</p>
                          <div className="h-16" />
                          <span className="block font-black underline uppercase text-[10.5px]">{sekolah?.namaKepalaSekolah || "................................................"}</span>
                          <span className="block text-[9px] font-mono text-slate-500 mt-0.5">NIP. {sekolah?.nipKepalaSekolah || "-"}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

    </>
  );
}
