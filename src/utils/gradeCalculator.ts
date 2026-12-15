import { BobotNilaiRapor, Mapel, NilaiMap, Siswa, TP } from "../types";

export const DEFAULT_BOBOT_RAPOR: BobotNilaiRapor = {
  bobotSumatif: 50,
  bobotSas: 50
};

export function normalizeBobotRapor(bobot?: Partial<BobotNilaiRapor> | null): BobotNilaiRapor {
  if (!bobot || typeof bobot !== "object") {
    return { ...DEFAULT_BOBOT_RAPOR };
  }
  const rawSumatif = Number(bobot.bobotSumatif);
  const rawSas = Number(bobot.bobotSas);

  if (Number.isFinite(rawSumatif)) {
    const clampedSumatif = Math.max(0, Math.min(100, Math.round(rawSumatif)));
    if (Number.isFinite(rawSas) && clampedSumatif + Math.round(rawSas) === 100) {
      return { bobotSumatif: clampedSumatif, bobotSas: Math.round(rawSas) };
    }
    return { bobotSumatif: clampedSumatif, bobotSas: 100 - clampedSumatif };
  }

  if (Number.isFinite(rawSas)) {
    const clampedSas = Math.max(0, Math.min(100, Math.round(rawSas)));
    return { bobotSumatif: 100 - clampedSas, bobotSas: clampedSas };
  }

  return { ...DEFAULT_BOBOT_RAPOR };
}

const religionMapelCache = new WeakMap<Mapel[], Map<string, string>>();
const tpIndexCache = new WeakMap<TP[], Map<string, TP[]>>();

function getIndexedSubjectTPs(tpList: TP[], kelas: string, mapelId: string): TP[] {
  if (!Array.isArray(tpList) || tpList.length === 0) return [];
  let index = tpIndexCache.get(tpList);
  if (!index) {
    index = new Map<string, TP[]>();
    for (let i = 0; i < tpList.length; i++) {
      const t = tpList[i];
      if (!t) continue;
      const key = `${t.kelas}__${t.mapelId}`;
      let list = index.get(key);
      if (!list) {
        list = [];
        index.set(key, list);
      }
      list.push(t);
    }
    tpIndexCache.set(tpList, index);
  }
  return index.get(`${kelas}__${mapelId}`) || [];
}

export function resolveActiveReligionMapelId(allMapel: Mapel[], studentReligionRaw: string): string {
  const studentReligion = (studentReligionRaw || "Islam").trim().toLowerCase();
  if (!Array.isArray(allMapel) || allMapel.length === 0) return "";
  let cache = religionMapelCache.get(allMapel);
  if (!cache) {
    cache = new Map<string, string>();
    religionMapelCache.set(allMapel, cache);
  }
  const cached = cache.get(studentReligion);
  if (cached !== undefined) return cached;

  const activeReligionMapel =
    allMapel.find((m) => {
      if (m.tipe !== "Agama") return false;
      if (studentReligion.includes("islam") && m.kode.toUpperCase() === "PAIBP") return true;
      if (!studentReligion.includes("islam") && m.nama.toLowerCase().includes(studentReligion)) return true;
      return false;
    }) || allMapel.find((m) => m.kode.toUpperCase() === "PAIBP");

  const resolved = activeReligionMapel?.id || "";
  cache.set(studentReligion, resolved);
  return resolved;
}

export function isMapelActiveForStudent(m: Mapel, allMapel: Mapel[], student: Siswa): boolean {
  if (m.tipe !== "Agama") return true;
  const activeReligionId = resolveActiveReligionMapelId(allMapel, student.agama);
  return m.id === activeReligionId;
}

export interface SubjectScoreBreakdown {
  naSumatif: number | null;
  nonTes: number | undefined;
  tes: number | undefined;
  naSas: number | null;
  naSmt: number | null;
}

export function calculateSubjectBreakdown(
  studentId: string,
  mapelId: string,
  kelas: string,
  tpList: TP[],
  nilai: NilaiMap,
  bobotRapor?: Partial<BobotNilaiRapor> | null
): SubjectScoreBreakdown {
  const subjectTPs = getIndexedSubjectTPs(tpList, kelas, mapelId);
  let tpSum = 0;
  let tpCount = 0;
  const prefix = `${studentId}_${mapelId}_`;
  for (let i = 0; i < subjectTPs.length; i++) {
    const score = nilai[`${prefix}${subjectTPs[i].id}`];
    if (typeof score === "number" && !isNaN(score)) {
      tpSum += score;
      tpCount++;
    }
  }

  const naSumatif = tpCount > 0 ? tpSum / tpCount : null;

  const nonTesRaw = nilai[`${studentId}_${mapelId}_NONTES`];
  const tesRaw = nilai[`${studentId}_${mapelId}_TES`];
  const nonTes = typeof nonTesRaw === "number" && !isNaN(nonTesRaw) ? nonTesRaw : undefined;
  const tes = typeof tesRaw === "number" && !isNaN(tesRaw) ? tesRaw : undefined;

  let naSas: number | null = null;
  if (nonTes !== undefined && tes !== undefined) naSas = (nonTes + tes) / 2;
  else if (nonTes !== undefined) naSas = nonTes;
  else if (tes !== undefined) naSas = tes;

  const { bobotSumatif, bobotSas } = normalizeBobotRapor(bobotRapor);

  let naSmt: number | null = null;
  if (naSumatif !== null && naSas !== null) {
    naSmt = (naSumatif * bobotSumatif + naSas * bobotSas) / 100;
  } else if (naSumatif !== null && bobotSumatif > 0) {
    naSmt = naSumatif;
  } else if (naSas !== null && bobotSas > 0) {
    naSmt = naSas;
  }

  return { naSumatif, nonTes, tes, naSas, naSmt };
}

export function calculateSubjectFinalScore(
  studentId: string,
  mapelId: string,
  kelas: string,
  tpList: TP[],
  nilai: NilaiMap,
  bobotRapor?: Partial<BobotNilaiRapor> | null
): number | null {
  return calculateSubjectBreakdown(studentId, mapelId, kelas, tpList, nilai, bobotRapor).naSmt;
}

export function calculateStudentLegerSummary(
  siswa: Siswa,
  classMapels: Mapel[],
  allMapel: Mapel[],
  tpList: TP[],
  nilai: NilaiMap,
  bobotRapor?: Partial<BobotNilaiRapor> | null
) {
  const grades: { [mapelId: string]: number | null } = {};
  const activeMapelsForStudent: Mapel[] = [];

  classMapels.forEach((m) => {
    if (!isMapelActiveForStudent(m, allMapel, siswa)) {
      grades[m.id] = null;
      return;
    }
    activeMapelsForStudent.push(m);
    grades[m.id] = calculateSubjectFinalScore(siswa.id, m.id, siswa.kelas, tpList, nilai, bobotRapor);
  });

  const gradedScores = activeMapelsForStudent
    .map((m) => grades[m.id])
    .filter((s): s is number => s !== null);

  // Sum uses graded scores, average divides by total active subjects for fair class ranking
  const total = gradedScores.reduce((a, b) => a + b, 0);
  const totalActiveCount = activeMapelsForStudent.length;
  const average = gradedScores.length > 0 && totalActiveCount > 0 ? total / totalActiveCount : null;

  return {
    grades,
    total,
    average,
    subjectCount: gradedScores.length,
    totalActiveCount,
  };
}
