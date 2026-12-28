import {
  AbsenMap,
  BobotNilaiRapor,
  DapodikSyncState,
  Guru,
  JenjangSekolah,
  Mapel,
  NilaiMap,
  RaporSettings,
  Sekolah,
  Siswa,
  SiswaEkstraMap,
  TP,
  getKelasListForJenjang,
  getMapelForKelas,
  normalizeJenjang,
  normalizeKelasCode
} from "../types";
import { calculateSubjectBreakdown, isMapelActiveForStudent, normalizeBobotRapor } from "./gradeCalculator";

export interface MissingScoreStudentDetail {
  student: Siswa;
  missingMapelNames: string[];
  missingTpCount: number;
  missingSasCount: number;
}

export interface BelowKktpDetail {
  student: Siswa;
  mapel: Mapel;
  score: number;
  kktp: number;
}

export interface ClassReadinessSummary {
  kelas: string;
  paralel: string;
  studentCount: number;
  readyStudentCount: number;
  readinessPercent: number;
  totalMapelCount: number;
  mapelsWithoutTp: Mapel[];
  missingScoreCount: number;
  missingScoreStudents: MissingScoreStudentDetail[];
  missingAbsenCount: number;
  missingAbsenStudents: Siswa[];
  missingKokurikulerCount: number;
  missingKokurikulerStudents: Siswa[];
  belowKktpCount: number;
  belowKktpDetails: BelowKktpDetail[];
  hasPrintMetadata: boolean;
  isFullyReady: boolean;
}

export function analyzeClassReadiness(params: {
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  absen: AbsenMap;
  siswaEkstra?: SiswaEkstraMap;
  kokurikuler?: {
    dimsByKelas?: Record<string, string[]>;
    kaihByKelas?: Record<string, string[]>;
  };
  bobotRapor?: Partial<BobotNilaiRapor> | null;
  raporSettings?: RaporSettings;
  kelas: string;
  paralel?: string;
  jenjang?: JenjangSekolah;
}): ClassReadinessSummary {
  const {
    siswaList,
    mapelList,
    tpList,
    nilai,
    absen,
    kokurikuler,
    bobotRapor,
    raporSettings,
    kelas,
    paralel = "Semua",
    jenjang
  } = params;

  const effectiveJenjang = normalizeJenjang(jenjang);
  const normKelas = normalizeKelasCode(kelas);
  const effectiveBobot = normalizeBobotRapor(bobotRapor);
  const classStudents = siswaList.filter((s) => {
    if (normalizeKelasCode(s.kelas) === "LULUS" || String(s.statusSiswa || "").toLowerCase() === "lulus") {
      return false;
    }
    if (normalizeKelasCode(s.kelas) !== normKelas) return false;
    if (paralel && paralel !== "Semua") {
      return String(s.paralel || "").trim().toUpperCase() === paralel.trim().toUpperCase();
    }
    return true;
  });

  const classMapels = getMapelForKelas(mapelList, normKelas, effectiveJenjang);
  const tpsByMapel = new Map<string, TP[]>();
  tpList.forEach((t) => {
    if (normalizeKelasCode(t.kelas) !== normKelas) return;
    const arr = tpsByMapel.get(t.mapelId) || [];
    arr.push(t);
    tpsByMapel.set(t.mapelId, arr);
  });

  const mapelsWithoutTp = classMapels.filter((m) => (tpsByMapel.get(m.id) || []).length === 0);

  const missingScoreStudents: MissingScoreStudentDetail[] = [];
  const missingAbsenStudents: Siswa[] = [];
  const missingKokurikulerStudents: Siswa[] = [];
  const belowKktpDetails: BelowKktpDetail[] = [];

  const classDims = kokurikuler?.dimsByKelas?.[normKelas] || [];
  const classKaih = kokurikuler?.kaihByKelas?.[normKelas] || [];
  const hasClassKokurikulerSetup = classDims.length > 0 || classKaih.length > 0;

  let readyStudentCount = 0;
  let totalCheckPoints = 0;
  let completedCheckPoints = 0;

  classStudents.forEach((student) => {
    const activeMapels = classMapels.filter((m) => isMapelActiveForStudent(m, mapelList, student));
    const missingMapelNames: string[] = [];
    let missingTpCount = 0;
    let missingSasCount = 0;
    let studentReady = true;

    activeMapels.forEach((m) => {
      totalCheckPoints += 1;
      const subjectTPs = tpsByMapel.get(m.id) || [];
      const breakdown = calculateSubjectBreakdown(
        student.id,
        m.id,
        normKelas,
        tpList,
        nilai,
        effectiveBobot
      );

      const hasAnyTpScore = subjectTPs.some(
        (tp) => typeof nilai[`${student.id}_${m.id}_${tp.id}`] === "number"
      );
      const hasAnySas = breakdown.naSas !== null;

      if (!hasAnyTpScore || (effectiveBobot.bobotSas > 0 && !hasAnySas && subjectTPs.length > 0)) {
        if (!hasAnyTpScore) missingTpCount++;
        if (effectiveBobot.bobotSas > 0 && !hasAnySas) missingSasCount++;
        missingMapelNames.push(m.kode || m.nama);
        studentReady = false;
      } else {
        completedCheckPoints += 1;
      }

      if (breakdown.naSmt !== null) {
        const rounded = Math.round(breakdown.naSmt);
        const kktp = m.kktp !== undefined ? m.kktp : 75;
        if (rounded < kktp) {
          belowKktpDetails.push({
            student,
            mapel: m,
            score: rounded,
            kktp
          });
        }
      }
    });

    if (missingMapelNames.length > 0) {
      missingScoreStudents.push({
        student,
        missingMapelNames,
        missingTpCount,
        missingSasCount
      });
    }

    // Check absen + catatan wali
    totalCheckPoints += 1;
    const abs = absen[student.id];
    const hasAbsenOrCatatan = Boolean(abs && (String(abs.catatan || "").trim().length > 0 || abs.sakit !== undefined || abs.izin !== undefined || abs.alfa !== undefined));
    if (!hasAbsenOrCatatan) {
      missingAbsenStudents.push(student);
      studentReady = false;
    } else {
      completedCheckPoints += 1;
    }

    // Check kokurikuler readiness
    totalCheckPoints += 1;
    const hasOverrideKokurikuler = Boolean(String(raporSettings?.kokurikulerOverrides?.[student.id] || "").trim());
    const hasSavedKokurikuler = Boolean(String(params.siswaEkstra?.[`${student.id}_P5_DESC`] || "").trim());
    if (!hasClassKokurikulerSetup && !hasOverrideKokurikuler && !hasSavedKokurikuler) {
      missingKokurikulerStudents.push(student);
      studentReady = false;
    } else {
      completedCheckPoints += 1;
    }

    if (studentReady) {
      readyStudentCount += 1;
    }
  });

  const missingScoreCount = missingScoreStudents.reduce(
    (sum, item) => sum + item.missingMapelNames.length,
    0
  );

  const hasPrintMetadata = Boolean(
    String(raporSettings?.tanggalCetak || "").trim() &&
      String(raporSettings?.tempatCetak || "").trim()
  );

  const readinessPercent =
    classStudents.length === 0
      ? 0
      : totalCheckPoints > 0
      ? Math.round((completedCheckPoints / totalCheckPoints) * 100)
      : 0;

  const isFullyReady =
    classStudents.length > 0 &&
    mapelsWithoutTp.length === 0 &&
    missingScoreStudents.length === 0 &&
    missingAbsenStudents.length === 0 &&
    missingKokurikulerStudents.length === 0;

  return {
    kelas: normKelas,
    paralel,
    studentCount: classStudents.length,
    readyStudentCount,
    readinessPercent,
    totalMapelCount: classMapels.length,
    mapelsWithoutTp,
    missingScoreCount,
    missingScoreStudents,
    missingAbsenCount: missingAbsenStudents.length,
    missingAbsenStudents,
    missingKokurikulerCount: missingKokurikulerStudents.length,
    missingKokurikulerStudents,
    belowKktpCount: belowKktpDetails.length,
    belowKktpDetails,
    hasPrintMetadata,
    isFullyReady
  };
}

export type GradingProgressStatus = "Lengkap" | "Berjalan" | "Belum Mulai" | "Tanpa Target";

export interface TeacherProgressSummary {
  guru: Guru;
  coveredKelas: string[];
  paralelScope: string;
  coveredMapels: Mapel[];
  isGuruMapel: boolean;
  tpReadyCount: number;
  tpExpectedCount: number;
  expectedCells: number;
  gradedCells: number;
  missingCells: number;
  belowKktpCount: number;
  completionPercent: number;
  status: GradingProgressStatus;
}

export interface MapelProgressSummary {
  mapel: Mapel;
  coveredKelas: string[];
  classesWithTp: number;
  totalTpCount: number;
  expectedStudents: number;
  gradedStudents: number;
  missingStudents: number;
  belowKktpCount: number;
  averageScore: number | null;
  completionPercent: number;
  status: GradingProgressStatus;
}

export function analyzeTeacherAndMapelProgress(params: {
  guruList: Guru[];
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  bobotRapor?: Partial<BobotNilaiRapor> | null;
  kelasFilter?: string;
  jenjang?: JenjangSekolah;
}): {
  teacherProgress: TeacherProgressSummary[];
  mapelProgress: MapelProgressSummary[];
  overallCompletionPercent: number;
} {
  const {
    guruList,
    siswaList,
    mapelList,
    tpList,
    nilai,
    bobotRapor,
    kelasFilter = "Semua",
    jenjang
  } = params;

  const effectiveJenjang = normalizeJenjang(jenjang);
  const validKelasOrder = getKelasListForJenjang(effectiveJenjang);
  const effectiveBobot = normalizeBobotRapor(bobotRapor);
  const normFilterKelas = kelasFilter !== "Semua" ? normalizeKelasCode(kelasFilter) : "Semua";

  const activeStudents = siswaList.filter(
    (s) =>
      normalizeKelasCode(s.kelas) !== "LULUS" &&
      String(s.statusSiswa || "").toLowerCase() !== "lulus"
  );

  // Pre-index TPs by `${kelas}_${mapelId}`
  const tpIndex = new Map<string, TP[]>();
  tpList.forEach((t) => {
    const k = normalizeKelasCode(t.kelas);
    const key = `${k}_${t.mapelId}`;
    const arr = tpIndex.get(key) || [];
    arr.push(t);
    tpIndex.set(key, arr);
  });

  // 1. Per-Teacher Progress
  const teacherProgress: TeacherProgressSummary[] = guruList
    .map((guru) => {
      const assignedMulti = (guru.assignedKelasList || [])
        .map((k) => normalizeKelasCode(k))
        .filter((k) => validKelasOrder.includes(k));
      const singleKelas = normalizeKelasCode(guru.kelas || "");
      let coveredKelas =
        assignedMulti.length > 0
          ? Array.from(new Set(assignedMulti))
          : validKelasOrder.includes(singleKelas)
          ? [singleKelas]
          : [];

      if (normFilterKelas !== "Semua") {
        coveredKelas = coveredKelas.filter((k) => k === normFilterKelas);
      }

      coveredKelas.sort((a, b) => validKelasOrder.indexOf(a) - validKelasOrder.indexOf(b));

      const rawParalel = String(guru.paralel || "").trim().toUpperCase();
      const paralelScope =
        assignedMulti.length > 1 || !rawParalel || rawParalel === "-" || rawParalel === "SEMUA"
          ? "Semua"
          : rawParalel;

      const isGuruMapel =
        (guru.assignedMapelIds && guru.assignedMapelIds.length > 0) ||
        (guru.assignedKelasList && guru.assignedKelasList.length > 1) ||
        /mapel|pai|pjok|agama|olahraga|inggris/i.test(String(guru.jabatan || ""));

      const assignedMapelSet =
        guru.assignedMapelIds && guru.assignedMapelIds.length > 0
          ? new Set(guru.assignedMapelIds)
          : null;

      const coveredMapelById = new Map<string, Mapel>();
      let tpExpectedCount = 0;
      let tpReadyCount = 0;
      let expectedCells = 0;
      let gradedCells = 0;
      let belowKktpCount = 0;

      coveredKelas.forEach((k) => {
        const classMapels = getMapelForKelas(mapelList, k, effectiveJenjang).filter((m) =>
          assignedMapelSet ? assignedMapelSet.has(m.id) : true
        );
        classMapels.forEach((m) => {
          coveredMapelById.set(m.id, m);
          tpExpectedCount += 1;
          const subjectTps = tpIndex.get(`${k}_${m.id}`) || [];
          if (subjectTps.length > 0) tpReadyCount += 1;
        });

        const targetStudents = activeStudents.filter((s) => {
          if (normalizeKelasCode(s.kelas) !== k) return false;
          if (paralelScope !== "Semua") {
            return String(s.paralel || "A").trim().toUpperCase() === paralelScope;
          }
          return true;
        });

        targetStudents.forEach((student) => {
          classMapels.forEach((m) => {
            if (!isMapelActiveForStudent(m, mapelList, student)) return;
            expectedCells += 1;
            const subjectTps = tpIndex.get(`${k}_${m.id}`) || [];
            const breakdown = calculateSubjectBreakdown(
              student.id,
              m.id,
              k,
              tpList,
              nilai,
              effectiveBobot
            );
            const hasAnyTpScore = subjectTps.some(
              (tp) => typeof nilai[`${student.id}_${m.id}_${tp.id}`] === "number"
            );
            const hasAnySas = breakdown.naSas !== null;
            const isGraded =
              hasAnyTpScore && (effectiveBobot.bobotSas <= 0 || hasAnySas || subjectTps.length === 0);

            if (isGraded) {
              gradedCells += 1;
            }
            if (breakdown.naSmt !== null) {
              const rounded = Math.round(breakdown.naSmt);
              const kktp = m.kktp !== undefined ? m.kktp : 75;
              if (rounded < kktp) {
                belowKktpCount += 1;
              }
            }
          });
        });
      });

      const missingCells = Math.max(0, expectedCells - gradedCells);
      const completionPercent =
        expectedCells > 0 ? Math.round((gradedCells / expectedCells) * 100) : 0;

      let status: GradingProgressStatus = "Tanpa Target";
      if (expectedCells > 0) {
        if (gradedCells >= expectedCells && tpReadyCount >= tpExpectedCount) {
          status = "Lengkap";
        } else if (gradedCells > 0) {
          status = "Berjalan";
        } else {
          status = "Belum Mulai";
        }
      }

      return {
        guru,
        coveredKelas,
        paralelScope,
        coveredMapels: Array.from(coveredMapelById.values()),
        isGuruMapel,
        tpReadyCount,
        tpExpectedCount,
        expectedCells,
        gradedCells,
        missingCells,
        belowKktpCount,
        completionPercent,
        status
      };
    })
    .filter((row) => normFilterKelas === "Semua" || row.coveredKelas.length > 0);

  // 2. Per-Mapel Progress
  const targetClasses =
    normFilterKelas !== "Semua"
      ? [normFilterKelas]
      : validKelasOrder.filter((k) =>
          activeStudents.some((s) => normalizeKelasCode(s.kelas) === k)
        );
  const effectiveClasses = targetClasses.length > 0 ? targetClasses : validKelasOrder;

  const mapelProgress: MapelProgressSummary[] = mapelList
    .map((mapel) => {
      const coveredKelas = effectiveClasses.filter(
        (k) => !(mapel.excludedKelas || []).includes(k)
      );
      let classesWithTp = 0;
      let totalTpCount = 0;
      let expectedStudents = 0;
      let gradedStudents = 0;
      let belowKktpCount = 0;
      let scoreSum = 0;
      let scoreCount = 0;

      coveredKelas.forEach((k) => {
        const subjectTps = tpIndex.get(`${k}_${mapel.id}`) || [];
        totalTpCount += subjectTps.length;
        if (subjectTps.length > 0) classesWithTp += 1;

        const classStudents = activeStudents.filter((s) => normalizeKelasCode(s.kelas) === k);
        classStudents.forEach((student) => {
          if (!isMapelActiveForStudent(mapel, mapelList, student)) return;
          expectedStudents += 1;
          const breakdown = calculateSubjectBreakdown(
            student.id,
            mapel.id,
            k,
            tpList,
            nilai,
            effectiveBobot
          );
          const hasAnyTpScore = subjectTps.some(
            (tp) => typeof nilai[`${student.id}_${mapel.id}_${tp.id}`] === "number"
          );
          const hasAnySas = breakdown.naSas !== null;
          const isGraded =
            hasAnyTpScore && (effectiveBobot.bobotSas <= 0 || hasAnySas || subjectTps.length === 0);

          if (isGraded) {
            gradedStudents += 1;
          }
          if (breakdown.naSmt !== null) {
            const rounded = Math.round(breakdown.naSmt);
            scoreSum += rounded;
            scoreCount += 1;
            const kktp = mapel.kktp !== undefined ? mapel.kktp : 75;
            if (rounded < kktp) {
              belowKktpCount += 1;
            }
          }
        });
      });

      const missingStudents = Math.max(0, expectedStudents - gradedStudents);
      const completionPercent =
        expectedStudents > 0 ? Math.round((gradedStudents / expectedStudents) * 100) : 0;

      let status: GradingProgressStatus = "Tanpa Target";
      if (expectedStudents > 0) {
        if (gradedStudents >= expectedStudents && classesWithTp >= coveredKelas.length) {
          status = "Lengkap";
        } else if (gradedStudents > 0) {
          status = "Berjalan";
        } else {
          status = "Belum Mulai";
        }
      }

      return {
        mapel,
        coveredKelas,
        classesWithTp,
        totalTpCount,
        expectedStudents,
        gradedStudents,
        missingStudents,
        belowKktpCount,
        averageScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : null,
        completionPercent,
        status
      };
    })
    .filter((row) => row.coveredKelas.length > 0);

  const totalExpectedAll = mapelProgress.reduce((acc, m) => acc + m.expectedStudents, 0);
  const totalGradedAll = mapelProgress.reduce((acc, m) => acc + m.gradedStudents, 0);
  const overallCompletionPercent =
    totalExpectedAll > 0 ? Math.round((totalGradedAll / totalExpectedAll) * 100) : 0;

  return {
    teacherProgress,
    mapelProgress,
    overallCompletionPercent
  };
}

export interface DapodikClassProgress {
  kelas: string;
  studentCount: number;
  matevTotal: number;
  matevSent: number;
  matevPercent: number;
  nilaiPotential: number;
  nilaiReady: number;
  nilaiSent: number;
  nilaiPercent: number;
}

export interface DapodikDeliveryProgress {
  semesterId: string;
  totalMatevTarget: number;
  totalMatevSent: number;
  matevPercent: number;
  totalNilaiPotential: number;
  totalNilaiReady: number;
  totalNilaiSent: number;
  nilaiPercent: number;
  overallPercent: number;
  perClass: DapodikClassProgress[];
  lastPushAt?: number;
  lastPushSummary?: string;
}

export function deriveDapodikSemesterIdFromSchool(tahunPelajaran: string, semester: string): string {
  const yearMatch = String(tahunPelajaran || "").match(/(\d{4})/);
  const startYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const semLower = String(semester || "").toLowerCase();
  const semDigit =
    semLower.includes("1") || semLower.includes("ganjil") || semLower.includes("gasal") ? "1" : "2";
  return `${startYear}${semDigit}`;
}

export function analyzeDapodikSyncProgress(params: {
  sekolah: Sekolah;
  siswaList: Siswa[];
  mapelList: Mapel[];
  tpList: TP[];
  nilai: NilaiMap;
  bobotRapor?: Partial<BobotNilaiRapor> | null;
  dapodikSyncState?: DapodikSyncState;
}): DapodikDeliveryProgress {
  const { sekolah, siswaList, mapelList, tpList, nilai, bobotRapor, dapodikSyncState } = params;
  const semesterId = deriveDapodikSemesterIdFromSchool(sekolah.tahunPelajaran, sekolah.semester);
  const matevMap = dapodikSyncState?.matevSent || {};
  const nilaiMap = dapodikSyncState?.nilaiSent || {};
  const effectiveBobot = normalizeBobotRapor(bobotRapor);

  const activeStudents = siswaList.filter(
    (s) =>
      normalizeKelasCode(s.kelas) !== "LULUS" &&
      String(s.statusSiswa || "").toLowerCase() !== "lulus"
  );

  const effectiveJenjang = normalizeJenjang(sekolah.jenjang);
  const classOrder = getKelasListForJenjang(effectiveJenjang);
  const rombelsByKelas = new Map<string, Set<string>>();
  activeStudents.forEach((s) => {
    const k = normalizeKelasCode(s.kelas);
    if (!classOrder.includes(k)) return;
    const p = String(s.paralel || "A").trim().toUpperCase();
    const set = rombelsByKelas.get(k) || new Set<string>();
    set.add(p);
    rombelsByKelas.set(k, set);
  });

  const perClass: DapodikClassProgress[] = classOrder
    .map((k) => {
      const classStudents = activeStudents.filter((s) => normalizeKelasCode(s.kelas) === k);
      const classMapels = getMapelForKelas(mapelList, k, effectiveJenjang);
      const rombelParalels = Array.from(rombelsByKelas.get(k) || (classStudents.length > 0 ? ["A"] : []));

      let matevTotal = 0;
      let matevSent = 0;
      rombelParalels.forEach((p) => {
        classMapels.forEach((m) => {
          matevTotal += 1;
          const key = `${semesterId}_${k}_${p}_${m.id}`;
          if (matevMap[key]) matevSent += 1;
        });
      });

      let nilaiPotential = 0;
      let nilaiReady = 0;
      let nilaiSent = 0;
      classStudents.forEach((student) => {
        classMapels.forEach((m) => {
          if (!isMapelActiveForStudent(m, mapelList, student)) return;
          nilaiPotential += 1;
          const breakdown = calculateSubjectBreakdown(
            student.id,
            m.id,
            k,
            tpList,
            nilai,
            effectiveBobot
          );
          if (breakdown.naSmt !== null) {
            nilaiReady += 1;
          }
          const key = `${semesterId}_${student.id}_${m.id}`;
          if (nilaiMap[key]) {
            nilaiSent += 1;
          }
        });
      });

      const matevPercent = matevTotal > 0 ? Math.min(100, Math.round((matevSent / matevTotal) * 100)) : 0;
      const nilaiDenominator = nilaiPotential > 0 ? nilaiPotential : nilaiReady;
      const nilaiPercent =
        nilaiDenominator > 0 ? Math.min(100, Math.round((nilaiSent / nilaiDenominator) * 100)) : 0;

      return {
        kelas: k,
        studentCount: classStudents.length,
        matevTotal,
        matevSent,
        matevPercent,
        nilaiPotential,
        nilaiReady,
        nilaiSent,
        nilaiPercent
      };
    })
    .filter((c) => c.studentCount > 0);

  const totalMatevTarget = perClass.reduce((s, c) => s + c.matevTotal, 0);
  const totalMatevSent = perClass.reduce((s, c) => s + c.matevSent, 0);
  const totalNilaiPotential = perClass.reduce((s, c) => s + c.nilaiPotential, 0);
  const totalNilaiReady = perClass.reduce((s, c) => s + c.nilaiReady, 0);
  const totalNilaiSent = perClass.reduce((s, c) => s + c.nilaiSent, 0);

  const matevPercent =
    totalMatevTarget > 0 ? Math.min(100, Math.round((totalMatevSent / totalMatevTarget) * 100)) : 0;
  const nilaiDenom = totalNilaiPotential > 0 ? totalNilaiPotential : totalNilaiReady;
  const nilaiPercent =
    nilaiDenom > 0 ? Math.min(100, Math.round((totalNilaiSent / nilaiDenom) * 100)) : 0;
  const overallPercent =
    totalMatevTarget + nilaiDenom > 0
      ? Math.min(100, Math.round(((totalMatevSent + totalNilaiSent) / (totalMatevTarget + nilaiDenom)) * 100))
      : 0;

  return {
    semesterId,
    totalMatevTarget,
    totalMatevSent,
    matevPercent,
    totalNilaiPotential,
    totalNilaiReady,
    totalNilaiSent,
    nilaiPercent,
    overallPercent,
    perClass,
    lastPushAt: dapodikSyncState?.lastPushAt,
    lastPushSummary: dapodikSyncState?.lastPushSummary
  };
}

