import React, { useEffect, useMemo, useState } from "react";
import {
  BobotNilaiRapor,
  KatrolBackupRecord,
  Mapel,
  NilaiMap,
  Siswa,
  TP,
  sortSiswaByName
} from "../types";
import {
  calculateSubjectBreakdown,
  isMapelActiveForStudent,
  normalizeBobotRapor
} from "../utils/gradeCalculator";
import { showAlert, showConfirm } from "../utils/uiFeedback";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Sliders,
  TrendingUp
} from "lucide-react";

type KatrolMethod = "linear" | "uniform" | "below_only";

interface KatrolNilaiProps {
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  onBulkUpdateNilai: (
    entries: Array<{ studentId: string; mapelId: string; tpId: string; val?: number }>
  ) => void;
  selectedClassAndParalel: { kelas: string; paralel: string };
  bobotRapor?: BobotNilaiRapor;
  schoolId: string;
  termKey: string;
  katrolBackups?: Record<string, KatrolBackupRecord>;
  onUpdateKatrolBackup?: (backupKey: string, record: KatrolBackupRecord | null) => void;
  isViewingArchive?: boolean;
  onAddLog?: (msg: string) => void;
  onNavigateMenu?: (menuId: string) => void;
}

interface StudentKatrolRow {
  student: Siswa;
  naSumatif: number | null;
  naSas: number | null;
  naSmt: number | null;
  baselineNaSmt: number | null;
  componentKeys: string[];
  projectedScore: number | null;
  targetScore: number | null;
  hasManualOverride: boolean;
  solvedPreviewScore: number | null;
  solvedEntries: Array<{ key: string; tpId: string; oldVal: number; newVal: number }>;
  isBelowKktp: boolean;
}

function getBackupStorageKey(schoolId: string, termKey: string, kelas: string, mapelId: string): string {
  return `raport_katrol_backup_${schoolId}_${termKey}_${kelas}_${mapelId}`;
}

function readBackupRecord(storageKey: string): KatrolBackupRecord | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.entries === "object" && parsed.entries !== null) {
      return parsed as KatrolBackupRecord;
    }
    return null;
  } catch {
    return null;
  }
}

function writeBackupRecord(storageKey: string, record: KatrolBackupRecord): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

function removeBackupRecord(storageKey: string): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

function solveComponentScoresForTarget(
  studentId: string,
  mapelId: string,
  kelas: string,
  tpList: TP[],
  nilai: NilaiMap,
  bobotRapor: BobotNilaiRapor,
  activeTPs: TP[],
  currentScore: number,
  targetScore: number,
  minGuarantee: number | null
): {
  entries: Array<{ key: string; tpId: string; oldVal: number; newVal: number }>;
  resultingNaSmt: number | null;
} {
  const candidateTpIds: string[] = [
    ...activeTPs.map((tp) => tp.id),
    "NONTES",
    "TES"
  ];

  const existingItems: Array<{ key: string; tpId: string; oldVal: number }> = [];
  for (const tpId of candidateTpIds) {
    const key = `${studentId}_${mapelId}_${tpId}`;
    const v = nilai[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      existingItems.push({ key, tpId, oldVal: v });
    }
  }

  if (existingItems.length === 0) {
    return { entries: [], resultingNaSmt: null };
  }

  const needsMinFloor =
    minGuarantee !== null && currentScore < minGuarantee - 0.001;
  if (!needsMinFloor && Math.abs(targetScore - currentScore) < 0.05) {
    return {
      entries: existingItems.map((item) => ({ ...item, newVal: item.oldVal })),
      resultingNaSmt: currentScore
    };
  }

  const workingScores = existingItems.map((item) => {
    let rawNew: number;
    if (targetScore >= currentScore && currentScore < 100) {
      const alpha = (100 - targetScore) / (100 - currentScore);
      rawNew = 100 - alpha * (100 - item.oldVal);
    } else if (targetScore < currentScore && currentScore > 0) {
      rawNew = item.oldVal * (targetScore / currentScore);
    } else {
      rawNew = targetScore;
    }
    return Math.max(0, Math.min(100, Math.round(rawNew)));
  });

  const evaluateTrial = (scoresArr: number[]): number => {
    const tempNilai: NilaiMap = {};
    existingItems.forEach((item, idx) => {
      tempNilai[item.key] = scoresArr[idx];
    });
    const res = calculateSubjectBreakdown(
      studentId,
      mapelId,
      kelas,
      tpList,
      tempNilai,
      bobotRapor
    );
    return res.naSmt ?? currentScore;
  };

  let trialScore = evaluateTrial(workingScores);

  // Greedy integer residual refinement so the weighted average matches targetScore closely
  // and honors minGuarantee (when lifting below-KKTP students to at least targetMin).
  for (let iter = 0; iter < 48; iter++) {
    const needsLiftForFloor = minGuarantee !== null && trialScore < minGuarantee - 0.001;
    const diff = targetScore - trialScore;

    if (!needsLiftForFloor && Math.abs(diff) <= 0.15) {
      break;
    }

    let bestIdx = -1;
    let bestDelta = 0;
    let bestScoreDistance = Math.abs(targetScore - trialScore);

    if (needsLiftForFloor || diff > 0) {
      for (let i = 0; i < workingScores.length; i++) {
        if (workingScores[i] >= 100) continue;
        const candidate = [...workingScores];
        candidate[i] = workingScores[i] + 1;
        const nextVal = evaluateTrial(candidate);
        if (nextVal <= trialScore) continue;
        const dist = Math.abs(targetScore - nextVal);
        if (needsLiftForFloor) {
          if (bestIdx === -1 || dist < bestScoreDistance || workingScores[i] < workingScores[bestIdx]) {
            bestIdx = i;
            bestDelta = 1;
            bestScoreDistance = dist;
          }
        } else if (dist < bestScoreDistance - 0.001) {
          bestIdx = i;
          bestDelta = 1;
          bestScoreDistance = dist;
        }
      }
    } else {
      for (let i = 0; i < workingScores.length; i++) {
        if (workingScores[i] <= 0) continue;
        const candidate = [...workingScores];
        candidate[i] = workingScores[i] - 1;
        const nextVal = evaluateTrial(candidate);
        if (nextVal >= trialScore) continue;
        if (minGuarantee !== null && nextVal < minGuarantee - 0.001) continue;
        const dist = Math.abs(targetScore - nextVal);
        if (dist < bestScoreDistance - 0.001) {
          bestIdx = i;
          bestDelta = -1;
          bestScoreDistance = dist;
        }
      }
    }

    if (bestIdx === -1) break;
    workingScores[bestIdx] += bestDelta;
    trialScore = evaluateTrial(workingScores);
  }

  return {
    entries: existingItems.map((item, idx) => ({
      key: item.key,
      tpId: item.tpId,
      oldVal: item.oldVal,
      newVal: workingScores[idx]
    })),
    resultingNaSmt: trialScore
  };
}

export default function KatrolNilai({
  siswaList,
  mapelList,
  tpList,
  nilai,
  onBulkUpdateNilai,
  selectedClassAndParalel,
  bobotRapor,
  schoolId,
  termKey,
  katrolBackups,
  onUpdateKatrolBackup,
  isViewingArchive = false,
  onAddLog,
  onNavigateMenu
}: KatrolNilaiProps) {
  const [selectedMapelId, setSelectedMapelId] = useState<string>(mapelList[0]?.id || "");
  const [method, setMethod] = useState<KatrolMethod>("linear");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [onlyBelowKktp, setOnlyBelowKktp] = useState<boolean>(false);
  const [manualTargets, setManualTargets] = useState<Record<string, number>>({});
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [backupVersion, setBackupVersion] = useState<number>(0);

  const effectiveBobot = useMemo(() => normalizeBobotRapor(bobotRapor), [bobotRapor]);

  useEffect(() => {
    if (mapelList.length > 0 && !mapelList.some((m) => m.id === selectedMapelId)) {
      setSelectedMapelId(mapelList[0].id);
    } else if (mapelList.length === 0 && selectedMapelId !== "") {
      setSelectedMapelId("");
    }
  }, [mapelList, selectedMapelId]);

  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        siswaList.filter(
          (s) =>
            s.kelas === selectedClassAndParalel.kelas &&
            (selectedClassAndParalel.paralel === "Semua" ||
              s.paralel === selectedClassAndParalel.paralel)
        )
      ),
    [siswaList, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel]
  );

  // Compute summary count of students below KKTP per mapel for helpful dropdown labels
  const mapelBelowCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    mapelList.forEach((m) => {
      const kktp = m.kktp !== undefined ? m.kktp : 75;
      let under = 0;
      filteredStudents.forEach((s) => {
        if (!isMapelActiveForStudent(m, mapelList, s)) return;
        const br = calculateSubjectBreakdown(
          s.id,
          m.id,
          selectedClassAndParalel.kelas,
          tpList,
          nilai,
          effectiveBobot
        );
        if (br.naSmt !== null && br.naSmt < kktp) {
          under++;
        }
      });
      counts[m.id] = under;
    });
    return counts;
  }, [mapelList, filteredStudents, selectedClassAndParalel.kelas, tpList, nilai, effectiveBobot]);

  const selectedMapel = useMemo(
    () => mapelList.find((m) => m.id === selectedMapelId) || null,
    [mapelList, selectedMapelId]
  );

  const currentKktp = selectedMapel?.kktp !== undefined ? selectedMapel.kktp : 75;

  const activeTPs = useMemo(
    () =>
      tpList.filter(
        (t) =>
          t.kelas === selectedClassAndParalel.kelas && t.mapelId === selectedMapelId
      ),
    [tpList, selectedClassAndParalel.kelas, selectedMapelId]
  );

  const eligibleStudents = useMemo(() => {
    if (!selectedMapel) return [];
    return filteredStudents.filter((s) =>
      isMapelActiveForStudent(selectedMapel, mapelList, s)
    );
  }, [filteredStudents, selectedMapel, mapelList]);

  // Raw scores before scaling
  const rawStudentScores = useMemo(() => {
    if (!selectedMapelId) return [];
    return eligibleStudents.map((student) => {
      const breakdown = calculateSubjectBreakdown(
        student.id,
        selectedMapelId,
        selectedClassAndParalel.kelas,
        tpList,
        nilai,
        effectiveBobot
      );
      const candidateTpIds = [...activeTPs.map((tp) => tp.id), "NONTES", "TES"];
      const componentKeys = candidateTpIds
        .map((tpId) => `${student.id}_${selectedMapelId}_${tpId}`)
        .filter((k) => typeof nilai[k] === "number" && Number.isFinite(nilai[k]));

      return {
        student,
        naSumatif: breakdown.naSumatif,
        naSas: breakdown.naSas,
        naSmt: breakdown.naSmt,
        componentKeys
      };
    });
  }, [
    eligibleStudents,
    selectedMapelId,
    selectedClassAndParalel.kelas,
    tpList,
    nilai,
    effectiveBobot,
    activeTPs
  ]);

  const rawStats = useMemo(() => {
    const scores = rawStudentScores
      .map((r) => r.naSmt)
      .filter((v): v is number => v !== null);
    if (scores.length === 0) {
      return {
        gradedCount: 0,
        belowCount: 0,
        min: 0,
        max: 0,
        avg: 0
      };
    }
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const belowCount = scores.filter((s) => s < currentKktp).length;
    return {
      gradedCount: scores.length,
      belowCount,
      min,
      max,
      avg
    };
  }, [rawStudentScores, currentKktp]);

  const [targetMin, setTargetMin] = useState<number>(currentKktp);
  const [targetMax, setTargetMax] = useState<number>(100);
  const [uniformBonus, setUniformBonus] = useState<number>(0);

  // Sync defaults cleanly when switching subject or class
  useEffect(() => {
    setManualTargets({});
    setTargetMin(currentKktp);
    const suggestedMax =
      rawStats.gradedCount > 0
        ? Math.max(Math.ceil(rawStats.max), currentKktp)
        : 100;
    setTargetMax(Math.min(100, suggestedMax));
    const suggestedBonus =
      rawStats.gradedCount > 0 && rawStats.min < currentKktp
        ? Math.ceil(currentKktp - rawStats.min)
        : 0;
    setUniformBonus(Math.max(0, suggestedBonus));
  }, [selectedMapelId, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel, currentKktp]);

  // Keep uniform bonus in sync when user changes targetMin in uniform mode
  const handleTargetMinChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setTargetMin(clamped);
    if (targetMax < clamped) {
      setTargetMax(clamped);
    }
    if (rawStats.gradedCount > 0) {
      setUniformBonus(Math.max(0, Math.ceil(clamped - rawStats.min)));
    }
  };

  const handleTargetMaxChange = (nextVal: number) => {
    const clamped = Math.max(targetMin, Math.min(100, Math.round(nextVal)));
    setTargetMax(clamped);
  };

  const backupKey = useMemo(
    () =>
      getBackupStorageKey(
        schoolId,
        termKey,
        selectedClassAndParalel.kelas,
        selectedMapelId
      ),
    [schoolId, termKey, selectedClassAndParalel.kelas, selectedMapelId]
  );

  const cloudBackup = selectedMapelId ? katrolBackups?.[backupKey] || null : null;

  useEffect(() => {
    if (isViewingArchive || !selectedMapelId || cloudBackup || !onUpdateKatrolBackup) return;
    const localRec = readBackupRecord(backupKey);
    if (localRec && Object.keys(localRec.entries).length > 0) {
      onUpdateKatrolBackup(backupKey, localRec);
    }
  }, [backupKey, selectedMapelId, cloudBackup, isViewingArchive]);

  const existingBackup = useMemo(() => {
    if (!selectedMapelId) return null;
    void backupVersion;
    return cloudBackup || readBackupRecord(backupKey);
  }, [backupKey, selectedMapelId, backupVersion, cloudBackup]);

  const activeStudentIdSet = useMemo(
    () => new Set(eligibleStudents.map((s) => s.id)),
    [eligibleStudents]
  );

  const hasBackupForActiveScope = useMemo(() => {
    if (!existingBackup || !selectedMapelId) return false;
    const marker = `_${selectedMapelId}_`;
    return Object.keys(existingBackup.entries).some((fullKey) => {
      const idx = fullKey.indexOf(marker);
      if (idx <= 0) return false;
      const studentId = fullKey.slice(0, idx);
      return activeStudentIdSet.has(studentId);
    });
  }, [existingBackup, selectedMapelId, activeStudentIdSet]);

  const computedRows: StudentKatrolRow[] = useMemo(() => {
    const xMin = rawStats.min;
    const xMax = rawStats.max;

    return rawStudentScores.map((item) => {
      const baselineNaSmt = existingBackup
        ? calculateSubjectBreakdown(
            item.student.id,
            selectedMapelId,
            selectedClassAndParalel.kelas,
            tpList,
            existingBackup.entries,
            effectiveBobot
          ).naSmt
        : null;

      const x = item.naSmt;
      if (x === null || item.componentKeys.length === 0) {
        return {
          ...item,
          baselineNaSmt,
          projectedScore: null,
          targetScore: null,
          hasManualOverride: false,
          solvedPreviewScore: null,
          solvedEntries: [],
          isBelowKktp: false
        };
      }

      let projected = x;
      if (method === "linear") {
        if (xMax <= xMin) {
          projected = x < targetMin ? targetMin : x;
        } else {
          projected =
            targetMin + ((x - xMin) / (xMax - xMin)) * (targetMax - targetMin);
        }
      } else if (method === "uniform") {
        projected = Math.min(targetMax, Math.min(100, x + uniformBonus));
      } else {
        // below_only: only students below KKTP are lifted; >= KKTP stay untouched
        if (x >= currentKktp) {
          projected = x;
        } else if (targetMin < currentKktp && currentKktp > xMin) {
          projected =
            targetMin +
            ((x - xMin) / (currentKktp - xMin)) * (currentKktp - targetMin);
        } else {
          projected = targetMin;
        }
      }

      projected = Math.max(0, Math.min(100, Number(projected.toFixed(1))));

      const hasManualOverride = manualTargets[item.student.id] !== undefined;
      const targetScore = hasManualOverride
        ? Math.max(0, Math.min(100, manualTargets[item.student.id]))
        : projected;

      const minFloor = targetScore >= targetMin ? targetMin : null;
      const solved = solveComponentScoresForTarget(
        item.student.id,
        selectedMapelId,
        selectedClassAndParalel.kelas,
        tpList,
        nilai,
        effectiveBobot,
        activeTPs,
        x,
        targetScore,
        minFloor
      );

      return {
        ...item,
        baselineNaSmt,
        projectedScore: projected,
        targetScore,
        hasManualOverride,
        solvedPreviewScore: solved.resultingNaSmt,
        solvedEntries: solved.entries,
        isBelowKktp: x < currentKktp
      };
    });
  }, [
    rawStudentScores,
    rawStats.min,
    rawStats.max,
    method,
    targetMin,
    targetMax,
    uniformBonus,
    currentKktp,
    manualTargets,
    selectedMapelId,
    selectedClassAndParalel.kelas,
    tpList,
    nilai,
    effectiveBobot,
    activeTPs,
    existingBackup
  ]);

  const afterStats = useMemo(() => {
    const scores = computedRows
      .map((r) => r.solvedPreviewScore)
      .filter((v): v is number => v !== null);
    if (scores.length === 0) {
      return {
        belowCount: 0,
        min: 0,
        max: 0,
        avg: 0,
        changedStudentCount: 0
      };
    }
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const belowCount = scores.filter((s) => s < currentKktp).length;
    const changedStudentCount = computedRows.filter((r) =>
      r.solvedEntries.some((e) => e.newVal !== e.oldVal)
    ).length;

    return {
      belowCount,
      min,
      max,
      avg,
      changedStudentCount
    };
  }, [computedRows, currentKktp]);

  const displayedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return computedRows.filter((row) => {
      if (onlyBelowKktp && !row.isBelowKktp) return false;
      if (!q) return true;
      return (
        row.student.nama.toLowerCase().includes(q) ||
        row.student.nisn.toLowerCase().includes(q)
      );
    });
  }, [computedRows, searchTerm, onlyBelowKktp]);

  const handleApplyKatrol = () => {
    if (isViewingArchive) return;
    if (!selectedMapel) return;

    const changedEntries: Array<{
      studentId: string;
      mapelId: string;
      tpId: string;
      val?: number;
    }> = [];
    const backupEntries: Record<string, number> = {};

    computedRows.forEach((row) => {
      row.solvedEntries.forEach((entry) => {
        backupEntries[entry.key] = entry.oldVal;
        if (entry.newVal !== entry.oldVal) {
          changedEntries.push({
            studentId: row.student.id,
            mapelId: selectedMapelId,
            tpId: entry.tpId,
            val: entry.newVal
          });
        }
      });
    });

    if (changedEntries.length === 0) {
      showAlert(
        "Tidak ada perubahan nilai untuk diterapkan. Pastikan terdapat siswa dengan nilai di bawah target atau sesuaikan batas target katrol.",
        "info"
      );
      return;
    }

    // Preserve earliest original pre-katrol baseline per student while merging any newly scaled students
    const prevBackup = cloudBackup || readBackupRecord(backupKey);
    const mergedBackupEntries = {
      ...backupEntries,
      ...(prevBackup?.entries || {})
    };
    const nextBackupRecord: KatrolBackupRecord = {
      savedAt: prevBackup?.savedAt || Date.now(),
      studentCount: rawStats.gradedCount,
      entries: mergedBackupEntries
    };
    writeBackupRecord(backupKey, nextBackupRecord);
    onUpdateKatrolBackup?.(backupKey, nextBackupRecord);
    setBackupVersion((v) => v + 1);

    const updatedStudentsCount = afterStats.changedStudentCount;
    onBulkUpdateNilai(changedEntries);
    setManualTargets({});
    onAddLog?.(
      `Katrol Nilai diterapkan pada ${selectedMapel.nama} Kelas ${selectedClassAndParalel.kelas} (${updatedStudentsCount} siswa, metode: ${method}) dan masuk ke Leger & Raport.`
    );
    setStatusFeedback(
      `Katrol Nilai ${selectedMapel.nama} diterapkan untuk ${updatedStudentsCount} siswa, tersinkron ke cloud, dan otomatis masuk ke Leger Nilai & Cetak Raport.`
    );
  };

  const handleRestoreOriginal = async () => {
    if (isViewingArchive || !hasBackupForActiveScope || !existingBackup || !selectedMapel) return;
    const ok = await showConfirm(
      `Batalkan katrol dan kembalikan nilai asli untuk mata pelajaran ${selectedMapel.nama} (Kelas ${selectedClassAndParalel.kelas} · Ruang ${selectedClassAndParalel.paralel})?`,
      {
        title: "Kembalikan Nilai Asli",
        confirmLabel: "Kembalikan Nilai",
        danger: true
      }
    );
    if (!ok) return;

    const restoreEntries: Array<{
      studentId: string;
      mapelId: string;
      tpId: string;
      val?: number;
    }> = [];
    const remainingEntries: Record<string, number> = {};
    const marker = `_${selectedMapelId}_`;

    Object.entries(existingBackup.entries).forEach(([fullKey, val]) => {
      const idx = fullKey.indexOf(marker);
      if (idx <= 0) return;
      const studentId = fullKey.slice(0, idx);
      const tpId = fullKey.slice(idx + marker.length);
      if (
        studentId &&
        tpId &&
        typeof val === "number" &&
        Number.isFinite(val)
      ) {
        if (activeStudentIdSet.has(studentId)) {
          restoreEntries.push({
            studentId,
            mapelId: selectedMapelId,
            tpId,
            val
          });
        } else {
          remainingEntries[fullKey] = val;
        }
      }
    });

    if (restoreEntries.length > 0) {
      onBulkUpdateNilai(restoreEntries);
    }

    if (Object.keys(remainingEntries).length > 0) {
      const updatedRec: KatrolBackupRecord = {
        ...existingBackup,
        entries: remainingEntries
      };
      writeBackupRecord(backupKey, updatedRec);
      onUpdateKatrolBackup?.(backupKey, updatedRec);
    } else {
      removeBackupRecord(backupKey);
      onUpdateKatrolBackup?.(backupKey, null);
    }

    setBackupVersion((v) => v + 1);
    setManualTargets({});
    onAddLog?.(
      `Nilai asli sebelum katrol dikembalikan untuk ${selectedMapel.nama} Kelas ${selectedClassAndParalel.kelas} (${selectedClassAndParalel.paralel}).`
    );
    setStatusFeedback(
      `Katrol dibatalkan — nilai asli ${selectedMapel.nama} berhasil dipulihkan dan disinkronkan ke cloud.`
    );
    setTimeout(() => setStatusFeedback(null), 4500);
  };

  const handleManualTargetInput = (studentId: string, rawVal: string) => {
    const trimmed = rawVal.trim();
    if (trimmed === "") {
      setManualTargets((prev) => {
        const next = { ...prev };
        delete next[studentId];
        return next;
      });
      return;
    }
    const parsed = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(100, Math.round(parsed * 10) / 10));
    setManualTargets((prev) => ({ ...prev, [studentId]: clamped }));
  };

  return (
    <div className="space-y-5 font-sans text-slate-900 dark:text-slate-100">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-tight">
                Katrol Nilai Adil (Penyesuaian KKTP)
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span>
                  Kelas {selectedClassAndParalel.kelas} · Ruang {selectedClassAndParalel.paralel}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Bobot Rapor: {effectiveBobot.bobotSumatif}% Sumatif / {effectiveBobot.bobotSas}% SAS
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="restore-katrol-btn"
            type="button"
            disabled={!hasBackupForActiveScope || isViewingArchive}
            onClick={handleRestoreOriginal}
            title={
              hasBackupForActiveScope
                ? "Batalkan katrol dan pulihkan nilai asli sebelum katrol"
                : "Tombol aktif setelah Anda menerapkan katrol nilai pada mata pelajaran ini"
            }
            className="px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 disabled:opacity-45 disabled:cursor-not-allowed text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Kembalikan Nilai Asli
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Rekap
          </button>
          <button
            id="apply-katrol-btn"
            type="button"
            disabled={isViewingArchive || afterStats.changedStudentCount === 0}
            onClick={handleApplyKatrol}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            Terapkan Katrol ({afterStats.changedStudentCount} Siswa)
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 no-print">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{statusFeedback}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasBackupForActiveScope && !isViewingArchive && (
              <button
                type="button"
                onClick={handleRestoreOriginal}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Kembalikan Nilai Asli
              </button>
            )}
            {onNavigateMenu && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateMenu("leger_nilai")}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  Lihat Leger Nilai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateMenu("cetak_raport")}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Buka Cetak Raport
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {!statusFeedback && hasBackupForActiveScope && (
        <div className="bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/60 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-indigo-900 dark:text-indigo-200 no-print">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              Hasil katrol <strong className="font-semibold">{selectedMapel?.nama}</strong> aktif dan sudah masuk ke <strong className="font-semibold">Leger Nilai</strong> serta <strong className="font-semibold">Cetak Raport</strong>.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isViewingArchive && (
              <button
                type="button"
                onClick={handleRestoreOriginal}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Kembalikan Nilai Asli
              </button>
            )}
            {onNavigateMenu && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateMenu("leger_nilai")}
                  className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/50 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  Leger Nilai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateMenu("cetak_raport")}
                  className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Cetak Raport
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Configuration Deck */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4 no-print">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Subject Selector */}
          <div className="lg:col-span-5">
            <label
              htmlFor="katrol-mapel-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Mata Pelajaran yang Dikatrol
            </label>
            <select
              id="katrol-mapel-select"
              value={selectedMapelId}
              onChange={(e) => setSelectedMapelId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
            >
              {mapelList.map((m) => {
                const kktpVal = m.kktp !== undefined ? m.kktp : 75;
                const underCount = mapelBelowCounts[m.id] || 0;
                return (
                  <option key={m.id} value={m.id}>
                    {m.nama} (KKTP {kktpVal}
                    {underCount > 0 ? ` · ${underCount} siswa < KKTP` : " · Tuntas"})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Target Min / KKTP */}
          <div className="lg:col-span-2">
            <label
              htmlFor="katrol-target-min"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Target Minimum (KKTP: {currentKktp})
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="katrol-target-min"
                type="number"
                min={0}
                max={100}
                disabled={isViewingArchive}
                value={targetMin}
                onChange={(e) => handleTargetMinChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
              />
              {targetMin !== currentKktp && (
                <button
                  type="button"
                  onClick={() => handleTargetMinChange(currentKktp)}
                  className="px-2.5 py-2 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Kembalikan ke KKTP mata pelajaran"
                >
                  KKTP
                </button>
              )}
            </div>
          </div>

          {/* Target Max */}
          <div className="lg:col-span-3">
            <label
              htmlFor="katrol-target-max"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Batas Atas (Target Maksimum)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="katrol-target-max"
                type="number"
                min={targetMin}
                max={100}
                disabled={isViewingArchive || method === "below_only"}
                value={targetMax}
                onChange={(e) => handleTargetMaxChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={isViewingArchive || method === "below_only" || rawStats.gradedCount === 0}
                onClick={() =>
                  handleTargetMaxChange(Math.max(Math.ceil(rawStats.max), targetMin))
                }
                className="px-2.5 py-2 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                title="Gunakan nilai tertinggi aktual kelas sebagai batas atas"
              >
                Tertinggi
              </button>
              <button
                type="button"
                disabled={isViewingArchive || method === "below_only"}
                onClick={() => handleTargetMaxChange(100)}
                className="px-2.5 py-2 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                100
              </button>
            </div>
          </div>

          {/* Uniform Bonus Input (when uniform mode) */}
          <div className="lg:col-span-2">
            <label
              htmlFor="katrol-uniform-bonus"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              {method === "uniform" ? "Tambahan Poin (+)" : "Komponen Terhubung"}
            </label>
            {method === "uniform" ? (
              <input
                id="katrol-uniform-bonus"
                type="number"
                min={0}
                max={100}
                disabled={isViewingArchive}
                value={uniformBonus}
                onChange={(e) =>
                  setUniformBonus(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
              />
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {activeTPs.length} TP + SAS
              </div>
            )}
          </div>
        </div>

        {/* Fair Method Selector */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Metode Katrol Adil</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {method === "linear"
                ? `Rumus: ${targetMin} + ((Nilai − ${rawStats.min.toFixed(1)}) / ${Math.max(0.1, rawStats.max - rawStats.min).toFixed(1)}) × (${targetMax} − ${targetMin})`
                : method === "uniform"
                ? `Rumus: min(${targetMax}, Nilai + ${uniformBonus})`
                : `Rumus: Hanya nilai < ${currentKktp} diangkat proporsional ke ${targetMin}`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setMethod("linear")}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                method === "linear"
                  ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 dark:border-indigo-500"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  1. Interpolasi Linear Adil
                </span>
                <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                  Disarankan
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Menskalakan rentang nilai terendah–tertinggi ke [{targetMin}–{targetMax}]. Urutan peringkat dan selisih capaian antarsiswa tetap terjaga adil.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMethod("uniform")}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                method === "uniform"
                  ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 dark:border-indigo-500"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                2. Tambah Poin Sama Rata
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Menambahkan poin yang sama (+{uniformBonus}) ke semua siswa yang dinilai agar adil tanpa menggeser jarak poin, dibatasi maksimal {targetMax}.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMethod("below_only")}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                method === "below_only"
                  ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 dark:border-indigo-500"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                3. Khusus Siswa &lt; KKTP
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Siswa yang sudah ≥ {currentKktp} tidak berubah; hanya siswa di bawah {currentKktp} yang diangkat ke batas minimal {targetMin}.
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Tabular Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Siswa Di Bawah KKTP ({currentKktp})
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold text-rose-600 dark:text-rose-400">
              {rawStats.belowCount}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {afterStats.belowCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              / {rawStats.gradedCount} dinilai
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Nilai Terendah Kelas
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-700 dark:text-slate-200">
              {rawStats.gradedCount > 0 ? rawStats.min.toFixed(1) : "-"}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {rawStats.gradedCount > 0 ? afterStats.min.toFixed(1) : "-"}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Nilai Tertinggi Kelas
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-700 dark:text-slate-200">
              {rawStats.gradedCount > 0 ? rawStats.max.toFixed(1) : "-"}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {rawStats.gradedCount > 0 ? afterStats.max.toFixed(1) : "-"}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Rata-Rata Kelas
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-700 dark:text-slate-200">
              {rawStats.gradedCount > 0 ? rawStats.avg.toFixed(1) : "-"}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {rawStats.gradedCount > 0 ? afterStats.avg.toFixed(1) : "-"}
            </span>
            {rawStats.gradedCount > 0 && afterStats.avg > rawStats.avg && (
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                +{(afterStats.avg - rawStats.avg).toFixed(1)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari nama atau NISN..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 w-56"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setOnlyBelowKktp(false)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  !onlyBelowKktp
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Semua ({computedRows.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyBelowKktp(true)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  onlyBelowKktp
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Di Bawah KKTP ({rawStats.belowCount})
              </button>
            </div>
          </div>

          {Object.keys(manualTargets).length > 0 && (
            <button
              type="button"
              onClick={() => setManualTargets({})}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Penyesuaian Manual
            </button>
          )}
        </div>

        {/* Print Header */}
        <div className="hidden print:block p-4 border-b border-slate-300">
          <h3 className="font-bold text-sm uppercase">
            Pratinjau Katrol Nilai Adil — {selectedMapel?.nama || "-"} (KKTP: {currentKktp})
          </h3>
          <p className="text-xs text-slate-600">
            Kelas {selectedClassAndParalel.kelas} Ruang {selectedClassAndParalel.paralel} · Metode:{" "}
            {method === "linear"
              ? "Interpolasi Linear Adil"
              : method === "uniform"
              ? "Tambah Poin Sama Rata"
              : "Khusus Di Bawah KKTP"}
          </p>
        </div>

        {rawStats.gradedCount === 0 ? (
          <div className="p-8 text-center space-y-2">
            <TrendingUp className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Belum ada nilai yang diinput untuk {selectedMapel?.nama || "mata pelajaran ini"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Silakan input nilai TP atau SAS terlebih dahulu melalui menu Input Nilai Sumatif, lalu kembali ke menu ini jika ada nilai di bawah KKTP ({currentKktp}).
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Compact Card List */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800 no-print">
              {displayedRows.map((row, idx) => {
                const hasScore = row.naSmt !== null;
                const delta =
                  hasScore && row.solvedPreviewScore !== null
                    ? row.solvedPreviewScore - (row.naSmt as number)
                    : 0;
                const finalUnderKktp =
                  row.solvedPreviewScore !== null &&
                  row.solvedPreviewScore < currentKktp;

                return (
                  <div
                    key={row.student.id}
                    className={`p-3.5 space-y-2.5 ${
                      row.isBelowKktp ? "bg-rose-50/40 dark:bg-rose-950/15" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {idx + 1}. {row.student.nama}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          NISN {row.student.nisn} · {row.student.kelas}-{row.student.paralel}
                        </div>
                      </div>
                      {row.isBelowKktp && (
                        <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-100/70 dark:bg-rose-950/40 px-2 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3" /> &lt;KKTP
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-slate-800/60 rounded-lg p-2 font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-slate-500">Asli</div>
                        <div className={`text-sm font-bold ${row.isBelowKktp ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"}`}>
                          {hasScore ? (row.naSmt as number).toFixed(1) : "-"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Proyeksi</div>
                        <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                          {row.projectedScore !== null ? row.projectedScore.toFixed(1) : "-"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Hasil</div>
                        <div className={`text-sm font-bold ${finalUnderKktp ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                          {row.solvedPreviewScore !== null ? row.solvedPreviewScore.toFixed(1) : "-"}
                          {Math.abs(delta) >= 0.05 && (
                            <span className="text-[10px] ml-0.5">
                              ({delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {hasScore && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Target Manual:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={100}
                            step="0.5"
                            disabled={isViewingArchive}
                            value={row.hasManualOverride ? manualTargets[row.student.id] : ""}
                            placeholder={row.projectedScore !== null ? row.projectedScore.toFixed(1) : ""}
                            onChange={(e) => handleManualTargetInput(row.student.id, e.target.value)}
                            className="w-24 text-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                          />
                          {row.hasManualOverride && (
                            <button
                              type="button"
                              onClick={() => handleManualTargetInput(row.student.id, "")}
                              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              title="Reset ke proyeksi otomatis"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {displayedRows.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada siswa yang sesuai dengan filter pencarian saat ini.
                </div>
              )}
            </div>

            <div className="hidden md:block print:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Nama Siswa</th>
                  <th className="py-2.5 px-3 text-center w-24">Sumatif (A)</th>
                  <th className="py-2.5 px-3 text-center w-20">SAS (B)</th>
                  <th className="py-2.5 px-3 text-center w-28">NA SMT Asli</th>
                  <th className="py-2.5 px-3 text-center w-28">Proyeksi Adil</th>
                  <th className="py-2.5 px-3 text-center w-32 no-print">Target Manual</th>
                  <th className="py-2.5 px-3 text-center w-32">Hasil Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedRows.map((row, idx) => {
                  const hasScore = row.naSmt !== null;
                  const delta =
                    hasScore && row.solvedPreviewScore !== null
                      ? row.solvedPreviewScore - (row.naSmt as number)
                      : 0;
                  const finalUnderKktp =
                    row.solvedPreviewScore !== null &&
                    row.solvedPreviewScore < currentKktp;

                  return (
                    <tr
                      key={row.student.id}
                      className={`transition-colors ${
                        row.isBelowKktp
                          ? "bg-rose-50/35 dark:bg-rose-950/15 hover:bg-rose-50/60 dark:hover:bg-rose-950/25"
                          : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.student.nama}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          NISN {row.student.nisn} · {row.student.kelas}-{row.student.paralel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.naSumatif !== null ? row.naSumatif.toFixed(1) : "-"}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.naSas !== null ? row.naSas.toFixed(1) : "-"}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                        {hasScore ? (
                          <div className="inline-flex flex-col items-center">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className={`font-bold ${
                                  row.isBelowKktp
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-slate-800 dark:text-slate-200"
                                }`}
                              >
                                {(row.naSmt as number).toFixed(1)}
                              </span>
                              {row.isBelowKktp && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400"
                                  title={`Di bawah KKTP ${currentKktp}`}
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  &lt;KKTP
                                </span>
                              )}
                            </div>
                            {row.baselineNaSmt !== null &&
                              Math.abs(row.baselineNaSmt - (row.naSmt as number)) >= 0.05 && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  Awal {row.baselineNaSmt.toFixed(1)}
                                </span>
                              )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.projectedScore !== null ? row.projectedScore.toFixed(1) : "-"}
                      </td>
                      <td className="py-2.5 px-3 text-center no-print">
                        {hasScore ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              disabled={isViewingArchive}
                              value={
                                row.hasManualOverride
                                  ? manualTargets[row.student.id]
                                  : ""
                              }
                              placeholder={
                                row.projectedScore !== null
                                  ? row.projectedScore.toFixed(1)
                                  : ""
                              }
                              onChange={(e) =>
                                handleManualTargetInput(row.student.id, e.target.value)
                              }
                              className="w-20 text-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                            />
                            {row.hasManualOverride && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleManualTargetInput(row.student.id, "")
                                }
                                title="Gunakan proyeksi otomatis"
                                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                        {row.solvedPreviewScore !== null ? (
                          <div className="inline-flex flex-col items-center">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className={`font-bold ${
                                  finalUnderKktp
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {row.solvedPreviewScore.toFixed(1)}
                              </span>
                              {Math.abs(delta) >= 0.05 && (
                                <span
                                  className={`text-[10px] font-semibold ${
                                    delta > 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-amber-600 dark:text-amber-400"
                                  }`}
                                >
                                  {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                              Leger/Raport: {Math.round(row.solvedPreviewScore)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {displayedRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      Tidak ada siswa yang sesuai dengan filter pencarian saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
