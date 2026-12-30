import express from "express";
import http from "http";
import https from "https";
import path from "path";
import fs from "fs";
import net from "net";
import dns from "dns";
import crypto from "crypto";
import zlib from "zlib";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import {
  MultiTenantStore,
  TenantContext,
  HarvestedMasterMapelInput,
  buildBackupSummary,
  createInitialServerDb,
  formatNamaGuru,
  normalizeSchoolId,
  SAFE_BACKUP_ID_RE,
  SAFE_SCHOOL_ID_RE
} from "./server/tenantStore.ts";
import { RAPOR_OFFICIAL_KNOWLEDGE_BASE } from "./server/raporKnowledgeBase.ts";

dotenv.config();

const indonesianNamesFirst = [
  "Muhammad", "Ahmad", "Dimas", "Rafi", "Yusuf", "Aura", "Riska", "Dewi", "Intan", "Zahra", 
  "Budi", "Candra", "Danang", "Eko", "Fajar", "Guntur", "Hadi", "Irfan", "Joko", "Kurniawan", 
  "Lutfi", "Maulana", "Nugroho", "Oki", "Pratama", "Rian", "Setyawan", "Taufik", "Umar", "Wibowo", 
  "Yudi", "Zainal", "Anisa", "Bella", "Citra", "Dian", "Elsa", "Fitri", "Gita", "Hana", 
  "Indah", "Kartika", "Lestari", "Maya", "Nabila", "Olivia", "Putri", "Ratih", "Sari", "Tiara", 
  "Wulandari", "Yulia", "Zulfa", "Rizky", "Rian", "Hendri", "Satria", "Putra", "Aditya", "Bagas"
];

const indonesianNamesLast = [
  "Wicaksana", "Saputri", "Anggraeni", "Susanto", "Maharani", "Adyatma", "Wibowo", "Khasanah", "Pratama", "Hidayat", 
  "Lestari", "Setyawan", "Santoso", "Bahri", "Ningrum", "Suryani", "Wijaya", "Kurnia", "Fitriani", "Utami", 
  "Rahmawati", "Kusuma", "Saputra", "Prasetyo", "Nugraha", "Akbar", "Mahendra", "Purnama", "Subekti", "Widianto",
  "Ardiansyah", "Hidayatullah", "Ramadhan", "Setiawan", "Pradana", "Hariyanto", "Gunawan", "Siregar"
];

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

function sortStudentsAlphabetically<T extends { nama?: string; nisn?: string; nis?: string }>(list: T[]): T[] {
  if (!Array.isArray(list) || list.length <= 1) {
    return Array.isArray(list) ? [...list] : [];
  }
  return [...list].sort((a, b) => {
    const nameA = String(a?.nama || "").trim();
    const nameB = String(b?.nama || "").trim();
    const cmp = nameA.localeCompare(nameB, "id", { sensitivity: "base" });
    if (cmp !== 0) return cmp;
    const nisnA = String(a?.nisn || "").trim();
    const nisnB = String(b?.nisn || "").trim();
    const nisnCmp = nisnA.localeCompare(nisnB, "id", { numeric: true });
    if (nisnCmp !== 0) return nisnCmp;
    return String(a?.nis || "").trim().localeCompare(String(b?.nis || "").trim(), "id", { numeric: true });
  });
}

function generateMockStudents() {
  const students = [];

  const classDist = [
    { name: "I", count: 100 },
    { name: "II", count: 100 },
    { name: "III", count: 105 },
    { name: "IV", count: 105 },
    { name: "V", count: 85 },
    { name: "VI", count: 105 }
  ];

  let studentId = students.length + 1;
  classDist.forEach(cd => {
    const existingCount = students.filter(s => s.kelas === cd.name).length;
    const remainingCount = cd.count - existingCount;
    
    for (let i = 0; i < remainingCount; i++) {
      const idx1 = (studentId * 17) % indonesianNamesFirst.length;
      const idx2 = (studentId * 23) % indonesianNamesLast.length;
      const termFirst = indonesianNamesFirst[idx1];
      const termLast = indonesianNamesLast[idx2];
      
      const isFemale = idx1 % 2 === 1;
      const jk = isFemale ? "Perempuan" : "Laki-laki";
      const nama = `${termFirst} ${termLast}`.toUpperCase();
      
      const nis = String(8000 + studentId);
      const nisn = "0135" + String(544000 + studentId).padStart(6, '0');
      const paralel = (i % 2 === 0) ? "A" : "B";
      
      students.push({
        nama,
        nis,
        nisn,
        jenisKelamin: jk,
        tempatLahir: "Jakarta",
        tanggalLahir: `201${11 - (cd.name === "I" ? 1 : cd.name === "II" ? 2 : cd.name === "III" ? 3 : cd.name === "IV" ? 4 : cd.name === "V" ? 5 : 6)}-0${(i % 9) + 1}-${10 + (i % 18)}`,
        agama: "Islam",
        alamatRumah: `Jl. Merdeka RT 0${(i % 5) + 1} RW 0${(i % 3) + 1}`,
        namaAyah: `${termLast} Senior`.toUpperCase(),
        pekerjaanAyah: "Swasta",
        namaIbu: "SITI",
        pekerjaanIbu: "IRT",
        noHp: "081234567" + String(100 + (studentId % 900)),
        desaKelurahan: "Nusantara",
        kecamatan: "Tengah",
        kabupatenKota: "Nusantara",
        provinsi: "Indonesia",
        kelas: cd.name,
        paralel
      });
      studentId++;
    }
  });

  return sortStudentsAlphabetically(students);
}

function getInitialTeachers() {
  const list = [
    { nama: "KEPALA SEKOLAH CONTOH, S.Pd.", nip: "197001011995011001", jabatan: "Kepala Sekolah", kelas: "-", paralel: "-" },
    { nama: "ALIF HABIBU, S.Pd.", nip: "199408122020121002", jabatan: "Guru Kelas V", kelas: "V", paralel: "A" },
    { nama: "BUDI SANTOSO, S.Pd.", nip: "198805122015031004", jabatan: "Guru Kelas I", kelas: "I", paralel: "A" },
    { nama: "DIANING TRISMINARSIH, S.Pd.", nip: "198305212009032005", jabatan: "Guru Kelas II", kelas: "II", paralel: "A" },
    { nama: "HENDRA WIJAYA, S.Pd.", nip: "198506252012121003", jabatan: "Guru Kelas IV", kelas: "IV", paralel: "A" },
    { nama: "NANI SURYANI, S.Pd.", nip: "197311181999032001", jabatan: "Guru Kelas VI", kelas: "VI", paralel: "A" },
    { nama: "BAMBANG SETYADI, S.Pd.", nip: "198004152006041002", jabatan: "Guru Kelas III", kelas: "III", paralel: "A" },
    { nama: "SITI RAHAYU, S.Pd.", nip: "198207182009122001", jabatan: "Guru Kelas V", kelas: "V", paralel: "B" },
    { nama: "AHMAD SUBAGJO, S.Pd.", nip: "197509122000031003", jabatan: "Guru Agama Islam", kelas: "-", paralel: "-" },
    { nama: "SRI WAHYUNI, S.Pd.", nip: "197801302005012002", jabatan: "Guru PJOK", kelas: "-", paralel: "-" },
    { nama: "RATNA INDAH, S.Pd.", nip: "198603222010122003", jabatan: "Guru Bahasa Inggris", kelas: "-", paralel: "-" },
    { nama: "TRI HARTONO, S.Pd.", nip: "198910052014021005", jabatan: "Guru Kelas I", kelas: "I", paralel: "B" },
    { nama: "EDY SUPRAPTO, S.Pd.", nip: "197711122003121002", jabatan: "Guru Kelas II", kelas: "II", paralel: "B" },
    { nama: "NURUL HIDAYATI, S.Pd.", nip: "198402142008012004", jabatan: "Guru Kelas III", kelas: "III", paralel: "B" },
    { nama: "DWI ARYANTO, S.Pd.", nip: "198308252009031002", jabatan: "Guru Kelas IV", kelas: "IV", paralel: "B" },
    { nama: "LILIS SETYOWATI, S.Pd.", nip: "198505042011012006", jabatan: "Guru Kelas VI", kelas: "VI", paralel: "B" },
    { nama: "JOKO WIJONARKO, S.Pd.I.", nip: "197412151998031001", jabatan: "Guru Agama Kristen", kelas: "-", paralel: "-" }
  ];
  return list.map((teacher, i) => ({
    id: `g${i + 1}`,
    ...teacher
  }));
}

function getInitialStudents() {
  const students = generateMockStudents();
  return students.map((std, i) => ({
    id: `s${i + 1}`,
    ...std
  }));
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function extractEmbeddedIpv4FromIpv6(lowerIpv6: string): string | null {
  const clean = lowerIpv6.split("%")[0];
  // Dotted IPv4-mapped or IPv4-compatible form (e.g. ::ffff:127.0.0.1 or ::127.0.0.1)
  const dottedMatch = clean.match(/^(?:(?:0*:){0,5}(?:0+|ffff):)?(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (dottedMatch && net.isIP(dottedMatch[1]) === 4) {
    return dottedMatch[1];
  }
  // Hex IPv4-mapped form (e.g. ::ffff:7f00:1 or 0:0:0:0:0:ffff:7f00:0001)
  const hexMatch = clean.match(/^(?:(?:0*:){0,5}ffff|::ffff):([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (hexMatch) {
    const hi = parseInt(hexMatch[1], 16);
    const lo = parseInt(hexMatch[2], 16);
    if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

function isBlockedIpAddress(rawIp: string): boolean {
  const lower = String(rawIp || "").toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    return isBlockedIpv4(lower);
  }
  if (ipType === 6) {
    if (lower === "::1" || lower === "::" || /^0+(:0+)*$/.test(lower)) return true;
    const embeddedV4 = extractEmbeddedIpv4FromIpv6(lower);
    if (embeddedV4) {
      return isBlockedIpv4(embeddedV4);
    }
    const firstHextet = lower.split(":")[0] || "";
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("ff")) {
      return true;
    }
    // fe80::/10 covers fe80..febf
    if (/^fe[89ab][0-9a-f]?$/.test(firstHextet)) {
      return true;
    }
  }
  return false;
}

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (
    !lower ||
    lower === "localhost" ||
    lower === "localhost.localdomain" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost")
  ) {
    return true;
  }

  // Block integer / hex / octal encoded IPv4 bypasses (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(lower)) {
    return true;
  }
  if (/^0\d*(?:\.\d+){1,3}$/.test(lower)) {
    return true;
  }

  if (net.isIP(lower) !== 0) {
    return isBlockedIpAddress(lower);
  }
  return false;
}

async function resolvePublicAddress(
  targetUrl: string
): Promise<{ ip: string; family: 4 | 6; hostname: string }> {
  const parsed = new URL(targetUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (isPrivateOrBlockedHostname(host)) {
    throw new Error("Alamat lokal atau jaringan privat tidak diizinkan.");
  }
  const ipVersion = net.isIP(host);
  if (ipVersion !== 0) {
    if (isBlockedIpAddress(host)) {
      throw new Error("Alamat IP target termasuk jaringan lokal/privat yang diblokir.");
    }
    return { ip: host, family: ipVersion as 4 | 6, hostname: host };
  }
  const records = await dns.promises.lookup(host, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error("Hostname target tidak dapat diresolusi DNS.");
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error("DNS hostname target mengarah ke alamat lokal/privat yang diblokir.");
    }
  }
  // Prefer IPv4 to avoid IPv6 stalls to ngrok/Cloudflare from cloud containers
  const preferred = records.find((r) => r.family === 4) || records[0];
  return {
    ip: preferred.address,
    family: preferred.family === 6 ? 6 : 4,
    hostname: host
  };
}

async function assertPublicResolvableUrl(targetUrl: string): Promise<void> {
  await resolvePublicAddress(targetUrl);
}

function validateDapodikHost(rawHost: string): { valid: boolean; normalizedHost?: string; error?: string } {
  if (!rawHost || typeof rawHost !== "string") {
    return { valid: false, error: "Parameter host harus berupa URL yang valid." };
  }
  try {
    const parsed = new URL(rawHost.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "Protokol host hanya diizinkan http:// atau https://." };
    }
    if (isPrivateOrBlockedHostname(parsed.hostname)) {
      return {
        valid: false,
        error: "Alamat host lokal/privat tidak dapat diakses langsung dari server cloud. Gunakan Mode Sandbox atau alamat domain publik terotorisasi."
      };
    }
    return { valid: true, normalizedHost: parsed.origin };
  } catch {
    return { valid: false, error: "Format URL host Dapodik tidak valid." };
  }
}

function validateHttpsTunnelUrl(rawUrl: string): { valid: boolean; origin?: string; error?: string } {
  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, error: "URL Tunnel HTTPS Dapodik wajib diisi." };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return { valid: false, error: "URL Tunnel wajib menggunakan protokol https:// (contoh: https://xxx.trycloudflare.com)." };
    }
    if (isPrivateOrBlockedHostname(parsed.hostname)) {
      return {
        valid: false,
        error: "Alamat lokal atau jaringan privat tidak diizinkan. Gunakan URL HTTPS tunnel publik (Cloudflare Tunnel / ngrok)."
      };
    }
    return { valid: true, origin: parsed.origin };
  } catch {
    return { valid: false, error: "Format URL Tunnel HTTPS tidak valid." };
  }
}

function extractDapodikRows(payload: any): any[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.rows)) return payload.rows;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.results)) return payload.results;
  if (payload.rows && typeof payload.rows === "object") return [payload.rows];
  if (payload.data && typeof payload.data === "object") return [payload.data];
  if (typeof payload === "object" && (payload.nama || payload.npsn || payload.sekolah_id)) return [payload];
  return [];
}

function parseKelasAndParalel(rawRombel: string, rawTingkat?: string | number): { kelas: string; paralel: string } {
  const rombelStr = String(rawRombel || "").trim();
  const romanMap: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI" };

  const matchDigit = rombelStr.match(/(?:Kelas\s*)?([1-6])\s*[-.]?\s*([A-Za-z])?/i);
  if (matchDigit) {
    return {
      kelas: romanMap[matchDigit[1]] || "V",
      paralel: (matchDigit[2] || "A").toUpperCase()
    };
  }

  const matchRoman = rombelStr.match(/(?:Kelas\s*)?(VI|IV|V|III|II|I)\s*[-.]?\s*([A-Za-z])?/i);
  if (matchRoman) {
    return {
      kelas: matchRoman[1].toUpperCase(),
      paralel: (matchRoman[2] || "A").toUpperCase()
    };
  }

  const tingkatNum = String(rawTingkat || "").replace(/\D/g, "");
  return {
    kelas: romanMap[tingkatNum] || "V",
    paralel: "A"
  };
}

function parseDapodikTahunDanSemester(...sources: any[]): { tahunPelajaran: string; semester: string } {
  let tahunPelajaran = "";
  let semester = "";

  const tryText = (raw: unknown) => {
    if (raw === undefined || raw === null) return;
    const str = String(raw).trim();
    if (!str) return;

    const semIdMatch = str.match(/^(\d{4})([12])$/);
    if (semIdMatch) {
      const startYear = parseInt(semIdMatch[1], 10);
      if (startYear >= 2000 && startYear <= 2100) {
        if (!tahunPelajaran) tahunPelajaran = `${startYear}/${startYear + 1}`;
        if (!semester) semester = semIdMatch[2] === "2" ? "2 (Genap)" : "1 (Ganjil)";
        return;
      }
    }

    const rangeMatch = str.match(/(\d{4})\s*[/-]\s*(\d{4})/);
    if (rangeMatch) {
      if (!tahunPelajaran) tahunPelajaran = `${rangeMatch[1]}/${rangeMatch[2]}`;
    } else if (/^\d{4}$/.test(str)) {
      const yr = parseInt(str, 10);
      if (yr >= 2000 && yr <= 2100 && !tahunPelajaran) {
        tahunPelajaran = `${yr}/${yr + 1}`;
      }
    }

    const lower = str.toLowerCase();
    if (!semester) {
      if (
        lower.includes("genap") ||
        lower === "2" ||
        /\b(?:smt|semester)\s*2\b/i.test(lower) ||
        lower === "2 (genap)"
      ) {
        semester = "2 (Genap)";
      } else if (
        lower.includes("ganjil") ||
        lower.includes("gasal") ||
        lower === "1" ||
        /\b(?:smt|semester)\s*1\b/i.test(lower) ||
        lower === "1 (ganjil)"
      ) {
        semester = "1 (Ganjil)";
      }
    }
  };

  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    tryText(src.semester_id);
    tryText(src.semester_aktif);
    tryText(src.semester_id_str);
    tryText(src.nama_semester);
    tryText(src.semester_str);
    tryText(src.tahun_ajaran_id_str);
    tryText(src.tahun_pelajaran);
    tryText(src.tahun_ajaran);
    tryText(src.tahun_ajaran_id);
    tryText(src.tapel);
    tryText(src.thn_ajaran);
    tryText(src.semester);
  }

  return { tahunPelajaran, semester };
}

function detectJenjangFromDapodikSekolah(row: any): "PAUD" | "SD" | "SMP" | "SMA" | "SMK" | "PKBM" | "SLB" | undefined {
  if (!row || typeof row !== "object") return undefined;

  const bentukStr = String(
    row.bentuk_pendidikan_id_str || row.bentuk_pendidikan || row.jenjang_pendidikan_str || ""
  ).trim();

  if (bentukStr) {
    // Deteksi SLB lebih awal agar SDLB/SMPLB/SMALB/TKLB tidak tertangkap sebagai SD/SMP/SMA/PAUD
    if (/\b(slb|sdlb|smplb|smalb|tklb|smklb|pendidikan\s*khusus|luar\s*biasa)\b/i.test(bentukStr)) return "SLB";
    if (/\b(pkbm|skb|paket\s*[abc])\b/i.test(bentukStr)) return "PKBM";
    if (/\b(smk|mak)\b/i.test(bentukStr)) return "SMK";
    if (/\b(sma|smu|ma)\b/i.test(bentukStr)) return "SMA";
    if (/\b(smp|sltp|mts)\b/i.test(bentukStr)) return "SMP";
    if (/\b(sd|sdtk|mi)\b/i.test(bentukStr)) return "SD";
    if (/\b(paud|tk|kb|tpa|sps|ra|ba|ta)\b/i.test(bentukStr)) return "PAUD";
  }

  const rawCode = String(row.bentuk_pendidikan_id ?? "").trim();
  if (/^\d+$/.test(rawCode)) {
    const code = Number(rawCode);
    if ([7, 8, 14, 29].includes(code)) return "SLB";
    if ([1, 2, 3, 4, 43].includes(code)) return "PAUD";
    if ([5, 9, 53].includes(code)) return "SD";
    if ([6, 10, 54].includes(code)) return "SMP";
    if ([13, 16, 55].includes(code)) return "SMA";
    if ([15, 17].includes(code)) return "SMK";
    if ([27, 28].includes(code)) return "PKBM";
  }

  const namaSek = String(row.nama || row.nama_sekolah || "").trim();
  if (namaSek) {
    if (/^(slb|slbn|slbs|sdlb|smplb|smalb|tklb|smklb)\b/i.test(namaSek)) return "SLB";
    if (/^(pkbm|skb)\b/i.test(namaSek)) return "PKBM";
    if (/^(smk|smkn|smks|smkit|mak)\b/i.test(namaSek)) return "SMK";
    if (/^(sma|sman|smas|smait|ma|man|mas)\b/i.test(namaSek)) return "SMA";
    if (/^(smp|smpn|smps|smpit|mts|mtsn|mtss)\b/i.test(namaSek)) return "SMP";
    if (/^(sd|sdn|sds|sdit|sdi|sdk|sdm|mi|min|mis)\b/i.test(namaSek)) return "SD";
    if (/^(paud|tk|tkn|tks|tkit|kb|tpa|sps|ra|ran|ras)\b/i.test(namaSek)) return "PAUD";
  }

  return undefined;
}

function parseDapodikJenisSekolah(row: any): "Negeri" | "Swasta" | undefined {
  if (!row || typeof row !== "object") return undefined;
  const rawStr = String(row.status_sekolah_str || row.status_sekolah || "").trim().toLowerCase();
  if (!rawStr) return undefined;
  if (rawStr === "1" || rawStr.includes("negeri")) return "Negeri";
  if (rawStr === "2" || rawStr.includes("swasta")) return "Swasta";
  return undefined;
}

function normalizePersonNameForMatch(name: string): string {
  return String(name || "")
    .toUpperCase()
    .replace(/\b(S\.?PD\.?I?|M\.?PD\.?|S\.?AG\.?|S\.?E\.?|S\.?SOS\.?|DRS?|DRA|H\.?|HJ\.?|PROF\.?|DR\.?)\b/gi, " ")
    .replace(/[^A-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanDapodikNip(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s || s === "-" || s === "0" || /^0+$/.test(s)) return "";
  return s;
}

function resolveKepsekFromGtkRows(gtkRows: any[], existingNamaKepsek?: string): { nama: string; nip: string } {
  if (!Array.isArray(gtkRows) || gtkRows.length === 0) {
    return { nama: "", nip: "" };
  }

  const formatGtkNama = (row: any) =>
    [row.gelar_depan, String(row.nama || "").trim(), row.gelar_belakang]
      .filter(Boolean)
      .map((s: any) => String(s).trim())
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  let kepsekRow = gtkRows.find((row: any) => {
    const roleText = [
      row.jenis_ptk_id_str,
      row.jabatan_ptk,
      row.jabatan_ptk_id_str,
      row.tugas_tambahan,
      row.tugas_tambahan_id_str,
      row.tugas_tambahan_jabatan
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return roleText.includes("kepala sekolah") || String(row.jenis_ptk_id || "") === "20";
  });

  if (!kepsekRow && existingNamaKepsek) {
    const targetNorm = normalizePersonNameForMatch(existingNamaKepsek);
    if (targetNorm) {
      kepsekRow = gtkRows.find((row: any) => {
        const rowNorm = normalizePersonNameForMatch(String(row.nama || ""));
        return rowNorm && (rowNorm === targetNorm || rowNorm.includes(targetNorm) || targetNorm.includes(rowNorm));
      });
    }
  }

  if (!kepsekRow) {
    return { nama: "", nip: "" };
  }

  return {
    nama: formatNamaGuru(formatGtkNama(kepsekRow)),
    nip: cleanDapodikNip(kepsekRow.nip)
  };
}

function buildDapodikWebServiceUrl(
  origin: string,
  endpointName: string,
  npsn: string,
  extraQuery?: Record<string, string>
): string {
  const params = new URLSearchParams();
  params.set("npsn", npsn);
  if (extraQuery) {
    for (const [k, v] of Object.entries(extraQuery)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        params.set(k, String(v).trim());
      }
    }
  }
  return `${origin}/WebService/${endpointName}?${params.toString()}`;
}

function parseDapodikTextPayload(text: string) {
  const cleanedText = text.replace(/^\uFEFF/, "").trim();
  let json: any = null;
  if (cleanedText) {
    try {
      json = JSON.parse(cleanedText);
    } catch {
      const firstBrace = cleanedText.indexOf("{");
      const firstBracket = cleanedText.indexOf("[");
      const startIdx =
        firstBrace === -1
          ? firstBracket
          : firstBracket === -1
          ? firstBrace
          : Math.min(firstBrace, firstBracket);
      const lastBrace = cleanedText.lastIndexOf("}");
      const lastBracket = cleanedText.lastIndexOf("]");
      const endIdx = Math.max(lastBrace, lastBracket);
      if (startIdx >= 0 && endIdx > startIdx) {
        try {
          json = JSON.parse(cleanedText.slice(startIdx, endIdx + 1));
        } catch {
          try {
            // Fallback: handle only leading garbage when closing brace is intact
            json = JSON.parse(cleanedText.slice(startIdx));
          } catch {
            json = null;
          }
        }
      }
    }
  }
  const logicalError =
    json && typeof json === "object" && !Array.isArray(json) && json.success === false
      ? String(json.message || json.error || "Permintaan ditolak oleh Web Service Dapodik.")
      : null;
  return { cleanedText, json, logicalError };
}

function sanitizeDapodikToken(rawToken: string): string {
  return String(rawToken || "")
    .trim()
    .replace(/^Bearer\s+/i, "")
    .trim();
}

function decodeHtmlEntitiesBasic(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

function extractDapodikErrorDetail(rawText: string, maxLen = 220): string {
  const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!text) return "";

  // JSON message if payload is structured error
  const parsed = parseDapodikTextPayload(text);
  if (parsed.json && typeof parsed.json === "object" && !Array.isArray(parsed.json)) {
    const msg = parsed.json.message || parsed.json.error || parsed.json.msg || parsed.json.detail;
    if (msg && typeof msg === "string" && msg.trim()) {
      return msg.replace(/\s+/g, " ").trim().slice(0, maxLen);
    }
  }

  const looksLikeHtml = /<!doctype html|<html[\s>]|<head[\s>]|<body[\s>]|<style[\s>]|<title[\s>]/i.test(text);
  if (!looksLikeHtml) {
    return text.replace(/\s+/g, " ").trim().slice(0, maxLen);
  }

  // Strip CSS/JS blocks before extracting readable text so Symfony CSS comments never appear
  const withoutBlocks = text
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const stripTags = (html: string) =>
    decodeHtmlEntitiesBasic(html.replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();

  const isGenericWrapper = (s: string) =>
    /^(whoops,?\s*looks like something went wrong\.?|oops!\s*an error occurred|internal server error|error\s*500|500\s*internal server error)$/i.test(
      s.trim()
    );

  const candidates: string[] = [];
  const patterns = [
    /class="[^"]*exception-message[^"]*"[^>]*>([\s\S]*?)<\//gi,
    /class="[^"]*exception_message[^"]*"[^>]*>([\s\S]*?)<\//gi,
    /class="[^"]*block-exception[^"]*"[^>]*>([\s\S]*?)<\/div>/gi,
    /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi,
    /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi,
    /<title\b[^>]*>([\s\S]*?)<\/title>/gi,
    /<p\b[^>]*>([\s\S]*?)<\/p>/gi
  ];

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(withoutBlocks)) !== null) {
      const cleaned = stripTags(m[1] || "");
      if (cleaned && cleaned.length >= 4 && !candidates.includes(cleaned)) {
        candidates.push(cleaned);
      }
      if (candidates.length >= 12) break;
    }
  }

  const specific = candidates.filter((c) => !isGenericWrapper(c));
  if (specific.length > 0) {
    return specific.slice(0, 2).join(" — ").slice(0, maxLen);
  }
  if (candidates.length > 0) {
    return candidates[0].slice(0, maxLen);
  }

  const bodyOnly = stripTags(withoutBlocks);
  return bodyOnly ? bodyOnly.slice(0, maxLen) : "";
}

function detectTunnelProvider(targetUrl?: string): "cloudflare" | "ngrok" | "generic" {
  const raw = String(targetUrl || "").toLowerCase();
  if (!raw) return "generic";
  let host = raw;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    host = raw;
  }
  if (/trycloudflare\.com|cloudflare/i.test(host)) return "cloudflare";
  if (/ngrok(-free)?\.(app|dev|io)|ngrok\.com/i.test(host)) return "ngrok";
  return "generic";
}

function formatDapodikHttpError(
  status: number,
  rawText: string,
  endpointName: string,
  isHttpOkNonJson = false,
  origin?: string
): string {
  const detail = extractDapodikErrorDetail(rawText, 220);
  const raw = String(rawText || "");
  const provider = detectTunnelProvider(origin);
  const isCloudflareError = provider === "cloudflare" || /developers\.cloudflare\.com|cloudflare-5xx-errors|error-502|error-503|error-504|error-52\d/i.test(raw);
  const isNgrokError = provider === "ngrok" || /ERR_NGROK_\d+|ngrok\.com/i.test(raw);
  const isSymfonyError = /<!doctype html/i.test(raw) && (/Whoops|exception|sf-reset|symfony|Copyright \(c\) 2010, Yahoo/i.test(raw) || status === 500);

  if (status === 401 || status === 403) {
    return `Autentikasi ditolak oleh Web Service Dapodik saat mengakses ${endpointName}. Periksa kembali Access Token dan NPSN.`;
  }
  if (status === 404) {
    return `Endpoint ${endpointName} tidak ditemukan (HTTP 404). Pastikan URL tunnel meneruskan ke port 5774 aplikasi Dapodik${detail ? ` (${detail})` : ""}.`;
  }
  if (status === 502) {
    return `${isCloudflareError ? "Cloudflare Tunnel" : isNgrokError ? "ngrok" : "Tunnel"} gagal terhubung ke Dapodik lokal (HTTP 502 Bad Gateway) saat mengakses ${endpointName}. Pastikan aplikasi Dapodik aktif di http://127.0.0.1:5774 dan tunnel mengarah ke port 5774.`;
  }
  if (status === 503) {
    return `Dapodik lokal atau tunnel sedang tidak tersedia sementara (HTTP 503) saat mengakses ${endpointName}.${detail ? ` (${detail})` : ""}`;
  }
  if (status === 504 || status === 524) {
    return `${isCloudflareError ? "Cloudflare Tunnel" : isNgrokError ? "ngrok" : "Tunnel"} timeout menunggu respons Dapodik (HTTP ${status}) saat mengakses ${endpointName}. Tutup sementara tab browser Dapodik atau restart layanan Web Service Dapodik.`;
  }
  if (status >= 520 && status <= 523) {
    return `Cloudflare Tunnel tidak dapat menjangkau server Dapodik lokal (HTTP ${status}) saat mengakses ${endpointName}. Periksa layanan Dapodik di http://127.0.0.1:5774 dan terminal cloudflared.`;
  }
  if (status === 500) {
    const reason = detail ? ` Detail dari server: ${detail}.` : "";
    const hostHint = isSymfonyError
      ? " (Server Dapodik/Symfony lokal mengembalikan error internal.)"
      : "";
    const tunnelHint =
      provider === "cloudflare"
        ? "pastikan cloudflared diarahkan ke http://127.0.0.1:5774 (contoh: cloudflared tunnel --url http://127.0.0.1:5774)"
        : provider === "ngrok"
        ? "jalankan ngrok dengan perintah lengkap: ngrok http 127.0.0.1:5774 --host-header=127.0.0.1:5774"
        : "pastikan tunnel aktif dan meneruskan ke http://127.0.0.1:5774";
    return `Server Web Service Dapodik merespons HTTP 500 saat mengakses ${endpointName}.${hostHint}${reason} Uji lokal di PowerShell/CMD dengan: curl.exe -H "Authorization: Bearer <TOKEN>" "http://127.0.0.1:5774/WebService/${endpointName}?npsn=<NPSN>" (membuka URL langsung di browser tanpa token memang memunculkan "Access denied #1"), restart layanan DapodikWebSrv, dan ${tunnelHint}.`;
  }
  if (isHttpOkNonJson) {
    return `Respons dari tunnel bukan JSON valid dari Web Service Dapodik (${endpointName}). Pastikan tunnel meneruskan ke port 5774${detail ? ` (${detail})` : ""}.`;
  }
  return `Endpoint Dapodik (${endpointName}) merespons HTTP ${status}. Pastikan Web Service Dapodik aktif.${detail ? ` (${detail})` : ""}`;
}

interface DapodikRequestTimings {
  dnsMs: number;
  tlsMs: number;
  ttfbMs: number;
  totalMs: number;
}

function formatDapodikTimingsNote(timings?: Partial<DapodikRequestTimings> | null): string {
  if (!timings) return "";
  const parts: string[] = [];
  if (typeof timings.dnsMs === "number") parts.push(`DNS ${timings.dnsMs}ms`);
  if (typeof timings.tlsMs === "number" && timings.tlsMs > 0) parts.push(`TLS ${timings.tlsMs}ms`);
  if (typeof timings.ttfbMs === "number" && timings.ttfbMs > 0) parts.push(`TTFB ${timings.ttfbMs}ms`);
  if (typeof timings.totalMs === "number") parts.push(`Total ${timings.totalMs}ms`);
  return parts.length > 0 ? ` [${parts.join(" • ")}]` : "";
}

async function dapodikHttpsRequest(params: {
  origin: string;
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<{
  status: number;
  httpOk: boolean;
  text: string;
  timings: DapodikRequestTimings;
}> {
  const { origin, url, method, headers, body, timeoutMs, externalSignal } = params;
  const startedAt = Date.now();
  let stage: "dns" | "koneksi TLS ke tunnel" | "menunggu respons tunnel/Dapodik" | "membaca isi respons" = "dns";
  const timings: DapodikRequestTimings = { dnsMs: 0, tlsMs: 0, ttfbMs: 0, totalMs: 0 };

  const makeAbortError = () => {
    const e: any = new Error("The operation was aborted.");
    e.name = "AbortError";
    e.dapodikStage = stage;
    e.dapodikTimings = { ...timings, totalMs: Date.now() - startedAt };
    return e;
  };

  if (externalSignal?.aborted) {
    throw makeAbortError();
  }

  let resolved: { ip: string; family: 4 | 6; hostname: string };
  try {
    resolved = await resolvePublicAddress(origin);
    timings.dnsMs = Date.now() - startedAt;
  } catch (err: any) {
    if (err && typeof err === "object") {
      err.dapodikStage = stage;
      err.dapodikTimings = { ...timings, totalMs: Date.now() - startedAt };
    }
    throw err;
  }

  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== "https:") {
    throw new Error("URL Tunnel wajib menggunakan protokol https://.");
  }

  const requestPath = `${parsedUrl.pathname}${parsedUrl.search}`;
  const reqHeaders: Record<string, string> = {
    ...headers,
    "Host": parsedUrl.host,
    "Accept-Encoding": "identity",
    "Connection": "close"
  };
  if (body !== undefined) {
    reqHeaders["Content-Length"] = String(Buffer.byteLength(body, "utf8"));
  }

  stage = "koneksi TLS ke tunnel";

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishReject = (err: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (err && typeof err === "object") {
        if (!err.dapodikStage) err.dapodikStage = stage;
        if (!err.dapodikTimings) {
          err.dapodikTimings = { ...timings, totalMs: Date.now() - startedAt };
        }
      }
      reject(err);
    };

    const req = https.request(
      {
        host: resolved.ip,
        port: parsedUrl.port ? Number(parsedUrl.port) : 443,
        servername: resolved.hostname,
        family: resolved.family,
        path: requestPath,
        method,
        headers: reqHeaders,
        // Fresh socket per request prevents stale pooled connections through ngrok/Cloudflare
        agent: false
      },
      (res) => {
        timings.ttfbMs = Date.now() - startedAt;
        stage = "membaca isi respons";
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          externalSignal?.removeEventListener("abort", onExternalAbort);
          timings.totalMs = Date.now() - startedAt;
          const status = res.statusCode || 0;
          resolve({
            status,
            httpOk: status >= 200 && status < 300,
            text: Buffer.concat(chunks).toString("utf8"),
            timings
          });
        });
        res.on("error", (resErr) => finishReject(resErr));
      }
    );

    const onTimeout = () => {
      const err = makeAbortError();
      req.destroy(err);
      finishReject(err);
    };

    const onExternalAbort = () => {
      const err = makeAbortError();
      err.dapodikCancelled = true;
      req.destroy(err);
      finishReject(err);
    };

    const timer = setTimeout(onTimeout, timeoutMs);
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

    req.on("socket", (socket) => {
      socket.once("secureConnect", () => {
        timings.tlsMs = Date.now() - startedAt;
        if (stage === "koneksi TLS ke tunnel") {
          stage = "menunggu respons tunnel/Dapodik";
        }
      });
    });

    req.on("error", (reqErr) => finishReject(reqErr));

    if (body !== undefined) {
      req.write(body, "utf8");
    }
    req.end();
  });
}

async function fetchDapodikWebService(
  origin: string,
  endpointName: string,
  npsn: string,
  token: string,
  timeoutMs = 30000,
  extraQuery?: Record<string, string>,
  externalSignal?: AbortSignal
) {
  const url = buildDapodikWebServiceUrl(origin, endpointName, npsn, extraQuery);
  const cleanToken = sanitizeDapodikToken(token);
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${cleanToken}`,
    "Accept": "application/json, text/plain, */*",
    "User-Agent": "RaportMerdeka/2.6"
  };
  if (detectTunnelProvider(origin) === "ngrok") {
    headers["ngrok-skip-browser-warning"] = "true";
  }
  const res = await dapodikHttpsRequest({
    origin,
    url,
    method: "GET",
    headers,
    timeoutMs,
    externalSignal
  });
  const { cleanedText, json, logicalError } = parseDapodikTextPayload(res.text);

  return {
    ok: res.httpOk && !logicalError && json !== null,
    httpOk: res.httpOk,
    status: res.status,
    json,
    logicalError,
    rawText: cleanedText,
    url,
    timings: res.timings
  };
}

async function postDapodikWebService(
  origin: string,
  endpointName: string,
  npsn: string,
  token: string,
  bodyPayload: any,
  extraQuery?: Record<string, string>,
  timeoutMs = 60000,
  contentType: "json" | "form" = "json",
  externalSignal?: AbortSignal
) {
  const url = buildDapodikWebServiceUrl(origin, endpointName, npsn, extraQuery);
  const cleanToken = sanitizeDapodikToken(token);
  let encodedBody: string;
  let bodyContentType: string;
  if (contentType === "form") {
    const formParams = new URLSearchParams();
    if (bodyPayload && typeof bodyPayload === "object" && !Array.isArray(bodyPayload)) {
      for (const [k, v] of Object.entries(bodyPayload)) {
        if (v !== undefined && v !== null && typeof v !== "object") {
          formParams.set(k, String(v));
        }
      }
    }
    encodedBody = formParams.toString();
    bodyContentType = "application/x-www-form-urlencoded";
  } else {
    encodedBody = JSON.stringify(bodyPayload);
    bodyContentType = "application/json";
  }
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${cleanToken}`,
    "Accept": "application/json, text/plain, */*",
    "Content-Type": bodyContentType,
    "User-Agent": "RaportMerdeka/2.6"
  };
  if (detectTunnelProvider(origin) === "ngrok") {
    headers["ngrok-skip-browser-warning"] = "true";
  }
  const res = await dapodikHttpsRequest({
    origin,
    url,
    method: "POST",
    headers,
    body: encodedBody,
    timeoutMs,
    externalSignal
  });
  const { cleanedText, json, logicalError } = parseDapodikTextPayload(res.text);

  return {
    ok: res.httpOk && !logicalError,
    httpOk: res.httpOk,
    status: res.status,
    json,
    logicalError,
    rawText: cleanedText,
    url,
    timings: res.timings
  };
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  const server = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  // Baseline HTTP security headers (compatible with embedded preview iframe)
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  // Fast gzip compression for Vite dev / static text assets (JS, CSS, HTML, SVG) >= 1KB
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers["accept-encoding"] || "").toLowerCase();
    if (
      req.method !== "GET" ||
      !/\bgzip\b/.test(acceptEnc) ||
      Boolean(req.headers.range) ||
      req.path.startsWith("/api/") ||
      req.path.startsWith("/ws-sync")
    ) {
      return next();
    }

    const isCompressibleType = (rawType: string): boolean => {
      const ct = rawType.toLowerCase();
      return (
        ct.includes("javascript") ||
        ct.includes("text/css") ||
        ct.includes("text/html") ||
        ct.includes("image/svg+xml") ||
        ct.includes("application/json")
      );
    };

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    let wroteChunks = false;

    res.write = ((chunk: any, ...args: any[]) => {
      wroteChunks = true;
      return (origWrite as any)(chunk, ...args);
    }) as any;

    res.end = ((chunk?: any, encodingOrCb?: any, maybeCb?: any) => {
      const cb = typeof encodingOrCb === "function" ? encodingOrCb : maybeCb;
      const encoding = typeof encodingOrCb === "string" ? (encodingOrCb as BufferEncoding) : "utf8";

      if (
        wroteChunks ||
        res.headersSent ||
        res.statusCode !== 200 ||
        !chunk ||
        res.getHeader("Content-Encoding")
      ) {
        return (origEnd as any)(chunk, encodingOrCb, maybeCb);
      }

      const ctHeader = String(res.getHeader("Content-Type") || "");
      if (!isCompressibleType(ctHeader)) {
        return (origEnd as any)(chunk, encodingOrCb, maybeCb);
      }

      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding);
      if (buf.length < 1024 || buf.length > 10 * 1024 * 1024) {
        return (origEnd as any)(chunk, encodingOrCb, maybeCb);
      }

      zlib.gzip(buf, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
        if (err || res.headersSent) {
          return (origEnd as any)(buf, cb);
        }
        const existingVary = String(res.getHeader("Vary") || "");
        if (!/accept-encoding/i.test(existingVary)) {
          res.setHeader("Vary", existingVary ? `${existingVary}, Accept-Encoding` : "Accept-Encoding");
        }
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Length", String(compressed.length));
        return (origEnd as any)(compressed, cb);
      });
      return res;
    }) as any;

    next();
  });

  // Fast gzip compression for JSON API payloads >= 1KB when supported by client
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers["accept-encoding"] || "").toLowerCase();
    if (!/\bgzip\b/.test(acceptEnc) || req.method === "HEAD") {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.headersSent) return origJson(body);
      let jsonStr = "";
      try {
        jsonStr = JSON.stringify(body);
      } catch {
        return origJson(body);
      }
      if (typeof jsonStr !== "string" || Buffer.byteLength(jsonStr, "utf8") < 1024) {
        return origJson(body);
      }
      const buf = Buffer.from(jsonStr, "utf8");
      zlib.gzip(buf, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
        if (err || res.headersSent) {
          return origJson(body);
        }
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Length", String(compressed.length));
        res.end(compressed);
      });
      return res;
    }) as any;
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  const store = new MultiTenantStore();

  // Security & Auth Configuration (scrypt hashed verification + Firebase ID Token verification + Bearer sessions)
  interface HashedSecret {
    salt: string;
    hash: Buffer;
  }

  interface ServerAuthUser {
    schoolId: string;
    schoolNama?: string;
    role: "admin" | "guru" | "murid";
    username: string;
    nama: string;
    nip?: string;
    nuptk?: string;
    nik?: string;
    nisn?: string;
    siswaId?: string;
    guruId?: string;
    email?: string;
    kelas?: string;
    paralel?: string;
    jabatan?: string;
    assignedKelasList?: string[];
    assignedMapelIds?: string[];
    provider: "credentials" | "google";
    requiresPasswordChange?: boolean;
  }

  interface SessionRecord {
    token: string;
    jti: string;
    user: ServerAuthUser;
    issuedAt: number;
    expiresAt: number;
  }

  const hashWithSalt = (secret: string, salt?: string): HashedSecret => {
    const s = salt || crypto.randomBytes(16).toString("hex");
    return { salt: s, hash: crypto.scryptSync(secret, s, 64) };
  };

  const verifyHashedSecret = (candidate: string, stored: HashedSecret): boolean => {
    if (typeof candidate !== "string" || !candidate) return false;
    const derived = crypto.scryptSync(candidate, stored.salt, 64);
    return derived.length === stored.hash.length && crypto.timingSafeEqual(derived, stored.hash);
  };

  const timingSafeTextEqual = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
    const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
    return crypto.timingSafeEqual(digestA, digestB);
  };

  const envAdminPass = (process.env.ADMIN_PASSWORD || "").trim();
  const envGuruPass = (process.env.GURU_DEFAULT_PASSWORD || "").trim() || "@dikdasmen123456";
  const envMuridPass = (process.env.MURID_DEFAULT_PASSWORD || "").trim() || "erapor2026";
  if (process.env.NODE_ENV === "production" && !envAdminPass) {
    console.warn("[SECURITY INFO] ADMIN_PASSWORD belum dikonfigurasi di environment; akun admin awal menggunakan bootstrap terenkripsi.");
  }
  const adminPasswordRecord = envAdminPass ? hashWithSalt(envAdminPass) : null;
  const guruPasswordRecord = envGuruPass ? hashWithSalt(envGuruPass) : null;
  const muridPasswordRecord = envMuridPass ? hashWithSalt(envMuridPass) : null;

  const verifyStoredHashRecord = (stored: any, candidate: string): boolean | null => {
    if (!stored || typeof stored.salt !== "string" || typeof stored.hashHex !== "string") {
      return null;
    }
    try {
      const storedBuf = Buffer.from(stored.hashHex, "hex");
      if (storedBuf.length === 64) {
        return verifyHashedSecret(candidate, { salt: stored.salt, hash: storedBuf });
      }
    } catch {
      return false;
    }
    return false;
  };

  const verifyAdminPassword = (db: any, candidate: string): { valid: boolean; requiresPasswordChange: boolean } => {
    const customCheck = verifyStoredHashRecord(db?.auth?.adminPasswordHash, candidate);
    if (customCheck !== null) {
      return {
        valid: customCheck,
        requiresPasswordChange: Boolean(customCheck && db?.auth?.adminPasswordHash?.mustChange)
      };
    }
    if (adminPasswordRecord) {
      const ok = verifyHashedSecret(candidate, adminPasswordRecord);
      return { valid: ok, requiresPasswordChange: false };
    }
    return { valid: false, requiresPasswordChange: false };
  };

  const verifyGuruPassword = (db: any, guruId: string, candidate: string): { valid: boolean; requiresPasswordChange: boolean } => {
    const storedRec = db?.auth?.guruPasswords?.[guruId];
    const customCheck = verifyStoredHashRecord(storedRec, candidate);
    if (customCheck !== null) {
      return {
        valid: customCheck,
        requiresPasswordChange: Boolean(customCheck && storedRec?.mustChange)
      };
    }
    if (guruPasswordRecord) {
      const ok = verifyHashedSecret(candidate, guruPasswordRecord);
      return { valid: ok, requiresPasswordChange: ok };
    }
    return { valid: false, requiresPasswordChange: false };
  };

  const verifyMuridPassword = (db: any, siswaId: string, candidate: string): { valid: boolean; requiresPasswordChange: boolean } => {
    const storedRec = db?.auth?.muridPasswords?.[siswaId];
    const customCheck = verifyStoredHashRecord(storedRec, candidate);
    if (customCheck !== null) {
      return {
        valid: customCheck,
        requiresPasswordChange: Boolean(customCheck && storedRec?.mustChange)
      };
    }
    if (muridPasswordRecord) {
      const ok = verifyHashedSecret(candidate, muridPasswordRecord);
      return { valid: ok, requiresPasswordChange: ok };
    }
    return { valid: false, requiresPasswordChange: false };
  };

  let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || "";
  try {
    const fbCfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(fbCfgPath)) {
      const fbCfg = JSON.parse(fs.readFileSync(fbCfgPath, "utf-8"));
      if (fbCfg?.projectId) firebaseProjectId = String(fbCfg.projectId);
    }
  } catch {
    // Fallback to env FIREBASE_PROJECT_ID if present
  }

  // Persistent HMAC signing secret so Bearer sessions survive server restarts safely
  const sessionSigningSecret = await store.getOrInitSessionSecret();

  const sessions = new Map<string, SessionRecord>();
  const revokedTokenJtis = new Map<string, number>();
  for (const rev of await store.preloadRevokedTokens().catch(() => [])) {
    revokedTokenJtis.set(rev.jti, rev.expiresAt);
  }
  const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

  // Simple sliding-window login/registration brute-force guard (per client IP)
  const loginAttempts = new Map<string, number[]>();
  const isLoginRateLimited = (ipKey: string): boolean => {
    const now = Date.now();
    const recent = (loginAttempts.get(ipKey) || []).filter(ts => now - ts < 5 * 60 * 1000);
    loginAttempts.set(ipKey, recent);
    return recent.length >= 25;
  };
  const recordFailedLogin = (ipKey: string) => {
    const now = Date.now();
    const recent = (loginAttempts.get(ipKey) || []).filter(ts => now - ts < 5 * 60 * 1000);
    recent.push(now);
    loginAttempts.set(ipKey, recent);
  };

  const signTokenPayload = (payloadB64: string): string =>
    crypto.createHmac("sha256", sessionSigningSecret).update(payloadB64).digest("base64url");

  const createSession = (user: ServerAuthUser): SessionRecord => {
    const issuedAt = Date.now();
    const expiresAt = issuedAt + SESSION_TTL_MS;
    const jti = crypto.randomBytes(16).toString("hex");
    const payloadB64 = Buffer.from(JSON.stringify({ jti, user, issuedAt, expiresAt }), "utf-8").toString("base64url");
    const sig = signTokenPayload(payloadB64);
    const token = `${payloadB64}.${sig}`;
    const rec: SessionRecord = { token, jti, user, issuedAt, expiresAt };
    sessions.set(token, rec);
    return rec;
  };

  const extractBearerToken = (req: express.Request): string | null => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      return authHeader.slice(7).trim() || null;
    }
    return null;
  };

  const resolveValidSession = (token: string | null): SessionRecord | null => {
    if (!token) return null;
    const now = Date.now();
    const cached = sessions.get(token);
    if (cached) {
      if (now > cached.expiresAt || revokedTokenJtis.has(cached.jti)) {
        sessions.delete(token);
        return null;
      }
      return cached;
    }
    const dotIdx = token.indexOf(".");
    if (dotIdx <= 0) return null;
    const payloadB64 = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    const expectedSig = signTokenPayload(payloadB64);
    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8"));
      if (!parsed?.user || typeof parsed.expiresAt !== "number" || now > parsed.expiresAt) {
        return null;
      }
      const jti = String(parsed.jti || "");
      if (jti && revokedTokenJtis.has(jti)) {
        return null;
      }
      if (!parsed.user.schoolId) {
        parsed.user.schoolId = store.defaultSchoolId;
      }
      const issuedAt = typeof parsed.issuedAt === "number" ? parsed.issuedAt : 0;
      const rec: SessionRecord = { token, jti, user: parsed.user, issuedAt, expiresAt: parsed.expiresAt };
      sessions.set(token, rec);
      return rec;
    } catch {
      return null;
    }
  };

  const isSessionInvalidatedByPasswordChange = (session: SessionRecord, tenantDb: any): boolean => {
    const authMeta = tenantDb?.auth;
    if (!authMeta || typeof authMeta !== "object") return false;
    const issuedAt = session.issuedAt || 0;
    if (session.user.role === "admin" && typeof authMeta.adminAuthChangedAt === "number" && issuedAt < authMeta.adminAuthChangedAt) {
      return true;
    }
    if (session.user.role === "guru" && session.user.guruId && authMeta.guruAuthChangedAt) {
      const changedAt = authMeta.guruAuthChangedAt[String(session.user.guruId)];
      if (typeof changedAt === "number" && issuedAt < changedAt) {
        return true;
      }
    }
    if (session.user.role === "murid" && session.user.siswaId && authMeta.muridAuthChangedAt) {
      const changedAt = authMeta.muridAuthChangedAt[String(session.user.siswaId)];
      if (typeof changedAt === "number" && issuedAt < changedAt) {
        return true;
      }
    }
    return false;
  };

  const requireAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const token = extractBearerToken(req);
    const session = resolveValidSession(token);
    if (!session) {
      return res.status(401).json({ status: "error", message: "Sesi autentikasi tidak valid atau telah berakhir. Silakan masuk kembali." });
    }
    if (session.jti && await store.isTokenJtiRevoked(session.jti)) {
      revokedTokenJtis.set(session.jti, session.expiresAt);
      sessions.delete(session.token);
      return res.status(401).json({ status: "error", message: "Sesi autentikasi telah berakhir. Silakan masuk kembali." });
    }
    try {
      const tenant = await store.getTenant(session.user.schoolId || store.defaultSchoolId);
      if (!tenant) {
        return res.status(401).json({ status: "error", message: "Data sekolah untuk sesi ini tidak ditemukan. Silakan masuk kembali." });
      }
      if (isSessionInvalidatedByPasswordChange(session, tenant.db)) {
        sessions.delete(session.token);
        return res.status(401).json({ status: "error", message: "Sesi Anda berakhir karena kata sandi akun diperbarui. Silakan masuk kembali." });
      }
      (req as any).authSession = session;
      (req as any).authUser = session.user;
      (req as any).tenant = tenant;
      return next();
    } catch (err: any) {
      console.error("Database resolution error in requireAuth:", err);
      return res.status(503).json({ status: "error", message: "Layanan database sedang bersiap. Silakan coba beberapa detik lagi." });
    }
  };

  const requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user: ServerAuthUser | undefined = (req as any).authUser;
    if (!user || user.role !== "admin") {
      return res.status(403).json({ status: "error", message: "Akses ditolak. Fitur ini hanya tersedia untuk Administrator Sekolah." });
    }
    return next();
  };

  const requireNonMurid = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user: ServerAuthUser | undefined = (req as any).authUser;
    if (!user || user.role === "murid") {
      return res.status(403).json({ status: "error", message: "Akses ditolak. Akun Murid hanya memiliki izin melihat laporan nilai." });
    }
    return next();
  };

  const normalizeIdentifier = (raw: unknown): string => String(raw || "").trim();
  const normalizeDigits = (raw: unknown): string => String(raw || "").replace(/[\s.-]/g, "").trim();

  const findGuruByIdentifier = (db: any, identifier: string): any | null => {
    const clean = normalizeIdentifier(identifier);
    const cleanDigits = normalizeDigits(identifier);
    if (!clean || clean === "-") return null;

    const candidates = Array.isArray(db?.guru) ? db.guru : [];
    return candidates.find((g: any) => {
      if (!g || typeof g !== "object") return false;
      const fields = [g.nip, g.nuptk, g.nik];
      return fields.some((val) => {
        const s = normalizeIdentifier(val);
        if (!s || s === "-") return false;
        if (s.toLowerCase() === clean.toLowerCase()) return true;
        const d = normalizeDigits(s);
        return cleanDigits.length >= 8 && d === cleanDigits;
      });
    }) || null;
  };

  const findSiswaByNisn = (db: any, nisnInput: string): any | null => {
    const clean = normalizeIdentifier(nisnInput);
    const cleanDigits = normalizeDigits(nisnInput);
    if (!clean || clean === "-") return null;

    const matchList = (list: any[]) =>
      list.find((s: any) => {
        if (!s || typeof s !== "object") return false;
        const sNisn = normalizeIdentifier(s.nisn);
        if (!sNisn || sNisn === "-") return false;
        if (sNisn === clean) return true;
        const sDigits = normalizeDigits(sNisn);
        return cleanDigits.length >= 6 && sDigits === cleanDigits;
      }) || null;

    const activeMatch = matchList(Array.isArray(db?.siswa) ? db.siswa : []);
    if (activeMatch) return activeMatch;

    if (db?.academicArchives && typeof db.academicArchives === "object") {
      const archiveKeys = Object.keys(db.academicArchives).sort().reverse();
      for (const k of archiveKeys) {
        const arch = db.academicArchives[k];
        if (arch && Array.isArray(arch.siswa)) {
          const found = matchList(arch.siswa);
          if (found) return found;
        }
      }
    }
    return null;
  };

  // Cached Google Secure Token public certs for RS256 Firebase ID Token signature verification
  let googleCertsCache: { certs: Record<string, string>; expiresAt: number } | null = null;
  const getGooglePublicCerts = async (): Promise<Record<string, string>> => {
    if (googleCertsCache && Date.now() < googleCertsCache.expiresAt) {
      return googleCertsCache.certs;
    }
    const resp = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
    if (!resp.ok) {
      throw new Error(`Gagal mengunduh sertifikat publik Google (HTTP ${resp.status}).`);
    }
    const certs = await resp.json() as Record<string, string>;
    const cc = resp.headers.get("cache-control") || "";
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const ttlMs = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600 * 1000;
    googleCertsCache = { certs, expiresAt: Date.now() + Math.max(60000, ttlMs) };
    return certs;
  };

  const verifyFirebaseIdToken = async (idToken: string) => {
    if (!firebaseProjectId) {
      throw new Error("Konfigurasi Project ID Firebase tidak ditemukan di server.");
    }
    const parts = idToken.split(".");
    if (parts.length !== 3) {
      throw new Error("Format token Google/Firebase tidak valid.");
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf-8"));
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8"));

    if (header.alg !== "RS256" || !header.kid) {
      throw new Error("Algoritma atau Key ID token tidak valid.");
    }

    const certs = await getGooglePublicCerts();
    const pemCert = certs[header.kid];
    if (!pemCert) {
      // Invalidate cache once in case Google rotated keys
      googleCertsCache = null;
      const freshCerts = await getGooglePublicCerts();
      if (!freshCerts[header.kid]) {
        throw new Error("Sertifikat penandatangan Google tidak cocok.");
      }
      const verifiedRetry = crypto
        .createVerify("RSA-SHA256")
        .update(`${headerB64}.${payloadB64}`)
        .verify(freshCerts[header.kid], Buffer.from(sigB64, "base64url"));
      if (!verifiedRetry) throw new Error("Tanda tangan token Google tidak valid.");
    } else {
      const verified = crypto
        .createVerify("RSA-SHA256")
        .update(`${headerB64}.${payloadB64}`)
        .verify(pemCert, Buffer.from(sigB64, "base64url"));
      if (!verified) throw new Error("Tanda tangan token Google tidak valid.");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) {
      throw new Error("Audience token tidak sesuai dengan aplikasi ini.");
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      throw new Error("Issuer token tidak valid.");
    }
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
      throw new Error("Token Google telah kedaluwarsa.");
    }
    if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
      throw new Error("Waktu penerbitan token tidak valid.");
    }
    if (!payload.sub || typeof payload.sub !== "string") {
      throw new Error("Subject akun Google tidak valid.");
    }
    if (!payload.email || payload.email_verified !== true) {
      throw new Error("Akun Google belum memiliki email terverifikasi.");
    }
    return {
      email: String(payload.email).trim().toLowerCase(),
      name: String(payload.name || payload.email).trim(),
      uid: String(payload.sub)
    };
  };

  // WebSocket server for real-time multi-teacher collaboration (isolated strictly per schoolId)
  const wss = new WebSocketServer({ server, path: "/ws-sync" });
  const wsClientUsers = new WeakMap<WebSocket, ServerAuthUser>();

  const getSchoolWsCount = (schoolId: string): number => {
    let count = 0;
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const clientUser = wsClientUsers.get(client);
      if (clientUser && clientUser.schoolId === schoolId) {
        count++;
      }
    });
    return count;
  };

  const broadcastMessage = (schoolId: string, payload: any) => {
    const standardEncoded = JSON.stringify(payload);
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const clientUser = wsClientUsers.get(client);
      if (!clientUser || clientUser.schoolId !== schoolId) return;
      if (clientUser.role === "murid") {
        if (payload?.type === "full_sync" && payload.data) {
          client.send(JSON.stringify({
            ...payload,
            data: buildMuridScopedDbPayload(payload.data, clientUser)
          }));
          return;
        }
        if (payload?.type === "delta" && payload.delta) {
          const scopedDelta = scopeDeltaForMurid(payload.delta, clientUser, payload.sourceDb);
          client.send(JSON.stringify({ ...payload, sourceDb: undefined, delta: scopedDelta }));
          return;
        }
      }
      if (payload?.sourceDb) {
        const { sourceDb: _ignored, ...cleanPayload } = payload;
        client.send(JSON.stringify(cleanPayload));
        return;
      }
      client.send(standardEncoded);
    });
  };

  const broadcastPresence = async (schoolId: string) => {
    const tenant = await store.getTenant(schoolId).catch(() => null);
    broadcastMessage(schoolId, {
      type: "presence",
      activeClients: getSchoolWsCount(schoolId),
      revision: tenant?.db?.revision || 1
    });
  };

  wss.on("connection", (ws, req) => {
    let authed = false;
    const sendWelcome = async (user: ServerAuthUser) => {
      const tenant = await store.getTenant(user.schoolId).catch(() => null);
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({
        type: "connected",
        activeClients: getSchoolWsCount(user.schoolId),
        revision: tenant?.db?.revision || 1,
        updatedAt: tenant?.db?.updatedAt || Date.now()
      }));
      void broadcastPresence(user.schoolId);
    };

    try {
      const parsedUrl = new URL(req.url || "/", "http://localhost");
      const queryToken = parsedUrl.searchParams.get("token");
      if (queryToken) {
        const session = resolveValidSession(queryToken);
        if (!session) {
          ws.close(1008, "Unauthorized");
          return;
        }
        store.getTenant(session.user.schoolId).then(async (t) => {
          const isRevoked = session.jti ? await store.isTokenJtiRevoked(session.jti) : false;
          if (!t || isRevoked || isSessionInvalidatedByPasswordChange(session, t.db)) {
            ws.close(1008, "Unauthorized");
            return;
          }
          wsClientUsers.set(ws, session.user);
          authed = true;
          void sendWelcome(session.user);
        }).catch(() => {
          ws.close(1008, "Unauthorized");
        });
      }
    } catch {
      ws.close(1008, "Unauthorized");
      return;
    }

    const authTimeout = authed
      ? null
      : setTimeout(() => {
          if (!authed) {
            ws.close(1008, "Auth Timeout");
          }
        }, 5000);

    ws.on("message", (raw) => {
      if (authed) return;
      try {
        const msg = JSON.parse(String(raw || ""));
        if (msg?.type === "auth" && typeof msg.token === "string") {
          const session = resolveValidSession(msg.token);
          if (!session) {
            ws.close(1008, "Unauthorized");
            return;
          }
          store.getTenant(session.user.schoolId).then(async (t) => {
            const isRevoked = session.jti ? await store.isTokenJtiRevoked(session.jti) : false;
            if (!t || isRevoked || isSessionInvalidatedByPasswordChange(session, t.db)) {
              ws.close(1008, "Unauthorized");
              return;
            }
            authed = true;
            if (authTimeout) clearTimeout(authTimeout);
            wsClientUsers.set(ws, session.user);
            void sendWelcome(session.user);
          }).catch(() => {
            ws.close(1008, "Unauthorized");
          });
        }
      } catch {
        ws.close(1008, "Invalid auth frame");
      }
    });

    ws.on("close", () => {
      if (authTimeout) clearTimeout(authTimeout);
      const clientUser = wsClientUsers.get(ws);
      if (authed && clientUser) {
        void broadcastPresence(clientUser.schoolId);
      }
    });
  });

  // Health & Multi-School Public Discovery Endpoints
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      storage: store.isPostgres ? "postgres" : "local"
    });
  });

  app.get("/api/schools/lookup", async (req, res) => {
    const rawNpsn = String(req.query.npsn || "").trim();
    const schoolId = normalizeSchoolId(rawNpsn);
    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) {
      return res.status(400).json({ status: "error", message: "Format NPSN / Kode Sekolah tidak valid (4–24 karakter)." });
    }
    try {
      const info = await store.lookupSchoolPublic(schoolId);
      if (!info) {
        return res.status(404).json({ status: "error", message: `Sekolah dengan NPSN/Kode "${schoolId}" belum terdaftar.` });
      }
      return res.json({ status: "success", school: info });
    } catch (err) {
      console.error("School lookup error:", err);
      return res.status(500).json({ status: "error", message: "Gagal memeriksa kode sekolah di database." });
    }
  });

  app.post("/api/schools/register", async (req, res) => {
    const ipKey = req.ip || "unknown";
    if (isLoginRateLimited(ipKey)) {
      return res.status(429).json({
        status: "error",
        message: "Terlalu banyak permintaan pendaftaran. Silakan tunggu beberapa menit."
      });
    }
    const { npsn, namaSekolah, jenisSekolah, email, adminPassword } = req.body || {};
    const schoolId = normalizeSchoolId(npsn);
    const cleanNama = String(namaSekolah || "").trim().toUpperCase();
    const cleanJenis = jenisSekolah === "Swasta" ? "Swasta" : "Negeri";
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = typeof adminPassword === "string" ? adminPassword.trim() : "";

    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) {
      recordFailedLogin(ipKey);
      return res.status(400).json({
        status: "error",
        message: "NPSN / Kode Sekolah harus 4–24 karakter huruf atau angka tanpa spasi."
      });
    }
    if (cleanNama.length < 3 || cleanNama.length > 120 || /[<>]/.test(cleanNama)) {
      return res.status(400).json({
        status: "error",
        message: "Nama Sekolah wajib diisi (3–120 karakter) tanpa karakter khusus < atau >."
      });
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        status: "error",
        message: "Format email sekolah tidak valid."
      });
    }
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      return res.status(400).json({
        status: "error",
        message: "Kata sandi Admin sekolah minimal 6 hingga 128 karakter."
      });
    }

    try {
      const hashed = hashWithSalt(cleanPass);
      const outcome = await store.registerSchool({
        schoolId,
        namaSekolah: cleanNama,
        jenisSekolah: cleanJenis,
        email: cleanEmail,
        adminPasswordHash: {
          salt: hashed.salt,
          hashHex: hashed.hash.toString("hex"),
          updatedAt: Date.now()
        }
      });

      if (outcome.created === false && "error" in outcome) {
        recordFailedLogin(ipKey);
        return res.status(409).json({ status: "error", message: outcome.error });
      }

      const session = createSession({
        schoolId: outcome.ctx.schoolId,
        schoolNama: cleanNama,
        role: "admin",
        username: "Admin",
        nama: `Administrator (${cleanNama})`,
        jabatan: "Administrator Sekolah",
        email: cleanEmail || undefined,
        provider: "credentials"
      });
      return res.status(201).json({
        status: "success",
        token: session.token,
        user: session.user,
        message: `Sekolah ${cleanNama} (${outcome.ctx.schoolId}) berhasil didaftarkan.`
      });
    } catch (err) {
      console.error("School registration error:", err);
      return res.status(500).json({ status: "error", message: "Gagal mendaftarkan sekolah ke database." });
    }
  });

  // First-run setup check & one-time bootstrap for DEFAULT school Admin when no env ADMIN_PASSWORD exists
  app.get("/api/auth/setup-status", async (req, res) => {
    try {
      const rawNpsn = String(req.query.npsn || "").trim();
      const targetId = rawNpsn ? normalizeSchoolId(rawNpsn) : store.defaultSchoolId;
      if (!SAFE_SCHOOL_ID_RE.test(targetId)) {
        return res.json({ defaultSetupRequired: false });
      }
      const tenant = await store.getTenant(targetId);
      const needsAdminSetup = Boolean(
        tenant &&
          targetId === store.defaultSchoolId &&
          !envAdminPass &&
          !tenant.db?.auth?.adminPasswordHash
      );
      return res.json({ defaultSetupRequired: needsAdminSetup, schoolId: targetId });
    } catch {
      return res.json({ defaultSetupRequired: false });
    }
  });

  app.post("/api/auth/bootstrap-admin", async (req, res) => {
    const ipKey = req.ip || "unknown";
    if (isLoginRateLimited(ipKey)) {
      return res.status(429).json({
        status: "error",
        message: "Terlalu banyak permintaan. Silakan tunggu beberapa menit."
      });
    }
    const { schoolId, npsn, adminPassword } = req.body || {};
    const targetId = normalizeSchoolId(schoolId || npsn || store.defaultSchoolId);
    if (targetId !== store.defaultSchoolId) {
      return res.status(403).json({
        status: "error",
        message: "Bootstrap admin hanya berlaku untuk sekolah utama. Gunakan pendaftaran sekolah untuk NPSN baru."
      });
    }
    const cleanPass = typeof adminPassword === "string" ? adminPassword.trim() : "";
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      return res.status(400).json({
        status: "error",
        message: "Kata sandi Admin awal minimal 6 hingga 128 karakter."
      });
    }
    try {
      const tenant = await store.getTenant(targetId);
      if (!tenant) {
        return res.status(404).json({ status: "error", message: "Tenant sekolah utama tidak ditemukan." });
      }
      if (envAdminPass || tenant.db?.auth?.adminPasswordHash) {
        return res.status(403).json({
          status: "error",
          message: "Kata sandi Admin sekolah utama sudah ditetapkan. Silakan masuk melalui form Login."
        });
      }
      const hashed = hashWithSalt(cleanPass);
      if (!tenant.db.auth || typeof tenant.db.auth !== "object") {
        tenant.db.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
      }
      tenant.db.auth.adminPasswordHash = {
        salt: hashed.salt,
        hashHex: hashed.hash.toString("hex"),
        updatedAt: Date.now()
      };
      tenant.db.auth.adminAuthChangedAt = Date.now();
      await store.flushTenant(tenant);
      const schoolNama = String(tenant.db?.sekolah?.namaSekolah || tenant.schoolId);
      const session = createSession({
        schoolId: tenant.schoolId,
        schoolNama,
        role: "admin",
        username: "Admin",
        nama: `Administrator (${schoolNama})`,
        jabatan: "Administrator Sekolah",
        email: tenant.db?.sekolah?.email || undefined,
        provider: "credentials"
      });
      return res.status(201).json({
        status: "success",
        token: session.token,
        user: session.user,
        message: "Kata sandi Administrator awal berhasil dibuat."
      });
    } catch (err) {
      console.error("Bootstrap admin error:", err);
      return res.status(500).json({ status: "error", message: "Gagal menyimpan kata sandi Admin awal." });
    }
  });

  // API - Authentication Endpoints
  app.post("/api/auth/login", async (req, res) => {
    const ipKey = req.ip || "unknown";
    if (isLoginRateLimited(ipKey)) {
      return res.status(429).json({
        status: "error",
        message: "Terlalu banyak percobaan login gagal. Silakan tunggu beberapa menit sebelum mencoba kembali."
      });
    }

    const { role, username, password, schoolId, npsn } = req.body || {};
    const cleanUser = normalizeIdentifier(username);
    const rawPass = typeof password === "string" ? password.trim() : "";
    const rawSchoolInput = String(schoolId || npsn || "").trim();
    if (!rawSchoolInput) {
      return res.status(400).json({
        status: "error",
        message: "NPSN / Kode Sekolah wajib diisi. Pilih 'Daftarkan Sekolah Baru' jika sekolah Anda belum terdaftar."
      });
    }
    const requestedSchoolId = normalizeSchoolId(rawSchoolInput);

    if (!SAFE_SCHOOL_ID_RE.test(requestedSchoolId)) {
      return res.status(400).json({
        status: "error",
        message: "NPSN / Kode Sekolah tidak valid (4–24 karakter huruf/angka)."
      });
    }

    if (!cleanUser || !rawPass) {
      return res.status(400).json({
        status: "error",
        message: "Username/identitas dan password wajib diisi."
      });
    }

    let tenant: TenantContext | null = null;
    try {
      tenant = await store.getTenant(requestedSchoolId);
    } catch (err) {
      console.error("Login tenant lookup error:", err);
      return res.status(503).json({ status: "error", message: "Gagal terhubung ke database sekolah. Silakan coba sesaat lagi." });
    }

    if (!tenant) {
      recordFailedLogin(ipKey);
      return res.status(401).json({
        status: "error",
        message: `NPSN / Kode Sekolah "${requestedSchoolId}" belum terdaftar. Silakan periksa kode atau daftarkan sekolah baru.`
      });
    }

    const tenantDb = tenant.db;
    const schoolNama = String(tenantDb?.sekolah?.namaSekolah || tenant.schoolId);
    const requestedRole = role === "admin" || role === "guru" || role === "murid" ? role : undefined;
    const isAdminUsername = cleanUser.toLowerCase() === "admin";

    if (requestedRole === "admin" || (!requestedRole && isAdminUsername)) {
      if (!envAdminPass && !tenantDb?.auth?.adminPasswordHash) {
        return res.status(403).json({
          status: "error",
          code: "ADMIN_SETUP_REQUIRED",
          message: "Kata sandi Admin awal untuk sekolah utama belum dibuat. Gunakan form Pengaturan Sandi Awal Admin."
        });
      }
      const adminAuth = verifyAdminPassword(tenantDb, rawPass);
      if (!isAdminUsername || !adminAuth.valid) {
        recordFailedLogin(ipKey);
        return res.status(401).json({
          status: "error",
          message: "Username Admin atau password salah."
        });
      }
      const session = createSession({
        schoolId: tenant.schoolId,
        schoolNama,
        role: "admin",
        username: "Admin",
        nama: `Administrator (${schoolNama})`,
        jabatan: "Administrator Sekolah",
        email: tenantDb.sekolah?.email || undefined,
        provider: "credentials",
        requiresPasswordChange: adminAuth.requiresPasswordChange
      });
      return res.json({ status: "success", token: session.token, user: session.user });
    }

    if (requestedRole === "murid") {
      const matchedSiswa = findSiswaByNisn(tenantDb, cleanUser);
      const storedNisn = matchedSiswa ? normalizeIdentifier(matchedSiswa.nisn) : "";
      const muridAuth = matchedSiswa && storedNisn && storedNisn !== "-"
        ? verifyMuridPassword(tenantDb, String(matchedSiswa.id), rawPass)
        : { valid: false, requiresPasswordChange: false };

      if (!muridAuth.valid || !matchedSiswa) {
        recordFailedLogin(ipKey);
        return res.status(401).json({
          status: "error",
          message: "NISN tidak terdaftar pada sekolah ini atau kata sandi tidak sesuai."
        });
      }
      const rawKelas = String(matchedSiswa.kelas || "-").trim().toUpperCase();
      const isAlumnus = rawKelas === "LULUS" || String(matchedSiswa.statusSiswa || "").toLowerCase() === "lulus";
      const session = createSession({
        schoolId: tenant.schoolId,
        schoolNama,
        role: "murid",
        username: storedNisn,
        nama: String(matchedSiswa.nama || "Murid").toUpperCase(),
        nisn: storedNisn,
        siswaId: String(matchedSiswa.id),
        kelas: rawKelas,
        paralel: String(matchedSiswa.paralel || "-").trim().toUpperCase(),
        jabatan: isAlumnus
          ? `Alumni (Lulus TA ${String(matchedSiswa.tahunLulus || "-")})`
          : `Murid Kelas ${rawKelas}`,
        provider: "credentials",
        requiresPasswordChange: muridAuth.requiresPasswordChange
      });
      return res.json({ status: "success", token: session.token, user: session.user });
    }

    // Guru login via NIP / NUPTK / NIK
    const matchedGuru = findGuruByIdentifier(tenantDb, cleanUser);
    if (!matchedGuru) {
      recordFailedLogin(ipKey);
      return res.status(401).json({
        status: "error",
        message: "NIP / NUPTK / NIK tidak ditemukan di Data Guru sekolah ini atau password salah."
      });
    }
    const guruIdStr = String(matchedGuru.id || "");
    const hasConfiguredGuruPass = Boolean(tenantDb?.auth?.guruPasswords?.[guruIdStr] || guruPasswordRecord);
    if (!hasConfiguredGuruPass) {
      return res.status(401).json({
        status: "error",
        message: "Kata sandi akun Guru belum diatur oleh Administrator sekolah (silakan hubungi Admin untuk mengatur sandi awal atau masuk melalui Akun Google)."
      });
    }
    const guruAuth = verifyGuruPassword(tenantDb, guruIdStr, rawPass);
    if (!guruAuth.valid) {
      recordFailedLogin(ipKey);
      return res.status(401).json({
        status: "error",
        message: "NIP / NUPTK / NIK tidak ditemukan di Data Guru sekolah ini atau password salah."
      });
    }

    const session = createSession({
      schoolId: tenant.schoolId,
      schoolNama,
      role: "guru",
      username: cleanUser,
      guruId: guruIdStr,
      nama: String(matchedGuru.nama || "Guru"),
      nip: matchedGuru.nip && matchedGuru.nip !== "-" ? String(matchedGuru.nip) : undefined,
      nuptk: matchedGuru.nuptk ? String(matchedGuru.nuptk) : undefined,
      nik: matchedGuru.nik ? String(matchedGuru.nik) : undefined,
      email: matchedGuru.email ? String(matchedGuru.email) : undefined,
      kelas: matchedGuru.kelas || "-",
      paralel: matchedGuru.paralel || "-",
      jabatan: matchedGuru.jabatan || "Guru",
      assignedKelasList: Array.isArray(matchedGuru.assignedKelasList) ? matchedGuru.assignedKelasList : undefined,
      assignedMapelIds: Array.isArray(matchedGuru.assignedMapelIds) ? matchedGuru.assignedMapelIds : undefined,
      provider: "credentials",
      requiresPasswordChange: guruAuth.requiresPasswordChange
    });
    return res.json({ status: "success", token: session.token, user: session.user });
  });

  // Self-service password change (Admin, Guru, and Murid)
  app.post("/api/auth/change-password", requireAuth, async (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const { currentPassword, oldPassword, newPassword } = req.body || {};
    const curPass = typeof currentPassword === "string"
      ? currentPassword.trim()
      : typeof oldPassword === "string"
      ? oldPassword.trim()
      : "";
    const nextPass = typeof newPassword === "string" ? newPassword.trim() : "";

    if (!curPass || !nextPass) {
      return res.status(400).json({ status: "error", message: "Kata sandi lama dan baru wajib diisi." });
    }
    if (nextPass.length < 6 || nextPass.length > 128) {
      return res.status(400).json({ status: "error", message: "Kata sandi baru harus 6 hingga 128 karakter." });
    }

    if (!tenantDb.auth || typeof tenantDb.auth !== "object") {
      tenantDb.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
    }

    const clearSessionsForUser = (predicate: (u: ServerAuthUser) => boolean) => {
      for (const [tok, rec] of sessions.entries()) {
        if (rec.user.schoolId === tenant.schoolId && predicate(rec.user)) {
          sessions.delete(tok);
        }
      }
    };

    if (authUser.role === "admin") {
      if (authUser.provider === "credentials") {
        const curCheck = verifyAdminPassword(tenantDb, curPass);
        if (!curCheck.valid) {
          return res.status(401).json({ status: "error", message: "Kata sandi Admin saat ini tidak sesuai." });
        }
      }
      const hashed = hashWithSalt(nextPass);
      const nowTs = Date.now();
      tenantDb.auth.adminPasswordHash = {
        salt: hashed.salt,
        hashHex: hashed.hash.toString("hex"),
        updatedAt: nowTs,
        mustChange: false
      };
      tenantDb.auth.adminAuthChangedAt = nowTs;
      clearSessionsForUser((u) => u.role === "admin");
      const refreshed = createSession({ ...authUser, requiresPasswordChange: false });
      await store.flushTenant(tenant);
      return res.json({
        status: "success",
        token: refreshed.token,
        user: refreshed.user,
        message: "Kata sandi Administrator berhasil diperbarui."
      });
    }

    if (authUser.role === "guru") {
      const matchedGuru = findGuruByIdentifier(tenantDb, authUser.username) ||
        (Array.isArray(tenantDb.guru) ? tenantDb.guru.find((g: any) => g && (g.email || "").toLowerCase() === (authUser.email || "").toLowerCase()) : null);
      if (!matchedGuru) {
        return res.status(404).json({ status: "error", message: "Data Guru tidak ditemukan." });
      }
      const gid = String(matchedGuru.id);
      if (authUser.provider === "credentials") {
        const curCheck = verifyGuruPassword(tenantDb, gid, curPass);
        if (!curCheck.valid) {
          return res.status(401).json({ status: "error", message: "Kata sandi saat ini tidak sesuai." });
        }
      }
      if (!tenantDb.auth.guruPasswords) tenantDb.auth.guruPasswords = {};
      if (!tenantDb.auth.guruAuthChangedAt) tenantDb.auth.guruAuthChangedAt = {};
      const hashed = hashWithSalt(nextPass);
      const nowTs = Date.now();
      tenantDb.auth.guruPasswords[gid] = {
        salt: hashed.salt,
        hashHex: hashed.hash.toString("hex"),
        updatedAt: nowTs,
        resetBy: authUser.nama,
        mustChange: false
      };
      tenantDb.auth.guruAuthChangedAt[gid] = nowTs;
      clearSessionsForUser((u) => u.role === "guru" && String(u.guruId || "") === gid);
      const refreshed = createSession({ ...authUser, guruId: gid, requiresPasswordChange: false });
      await store.flushTenant(tenant);
      return res.json({
        status: "success",
        token: refreshed.token,
        user: refreshed.user,
        message: "Kata sandi akun Guru berhasil diperbarui."
      });
    }

    if (authUser.role === "murid" && authUser.siswaId) {
      const sid = String(authUser.siswaId);
      let siswaObj = (Array.isArray(tenantDb.siswa) ? tenantDb.siswa : []).find((s: any) => String(s?.id) === sid);
      if (!siswaObj && tenantDb.academicArchives && typeof tenantDb.academicArchives === "object") {
        for (const arch of Object.values(tenantDb.academicArchives) as any[]) {
          if (arch && Array.isArray(arch.siswa)) {
            siswaObj = arch.siswa.find((s: any) => String(s?.id) === sid);
            if (siswaObj) break;
          }
        }
      }
      if (!siswaObj) {
        return res.status(404).json({ status: "error", message: "Data Murid tidak ditemukan." });
      }
      const storedNisn = normalizeIdentifier(siswaObj.nisn);
      const curCheck = verifyMuridPassword(tenantDb, sid, curPass);
      if (!curCheck.valid) {
        return res.status(401).json({ status: "error", message: "Kata sandi saat ini tidak sesuai." });
      }
      if (
        timingSafeTextEqual(nextPass, envMuridPass) ||
        timingSafeTextEqual(nextPass, storedNisn) ||
        (normalizeDigits(storedNisn).length >= 6 && timingSafeTextEqual(normalizeDigits(nextPass), normalizeDigits(storedNisn)))
      ) {
        return res.status(400).json({ status: "error", message: "Gunakan kata sandi baru yang berbeda dari kata sandi bawaan atau NISN Anda." });
      }
      if (!tenantDb.auth.muridPasswords) tenantDb.auth.muridPasswords = {};
      if (!tenantDb.auth.muridAuthChangedAt) tenantDb.auth.muridAuthChangedAt = {};
      const hashed = hashWithSalt(nextPass);
      const nowTs = Date.now();
      tenantDb.auth.muridPasswords[sid] = {
        salt: hashed.salt,
        hashHex: hashed.hash.toString("hex"),
        updatedAt: nowTs
      };
      tenantDb.auth.muridAuthChangedAt[sid] = nowTs;
      clearSessionsForUser((u) => u.role === "murid" && String(u.siswaId || "") === sid);
      const refreshed = createSession({ ...authUser, requiresPasswordChange: false });
      await store.flushTenant(tenant);
      return res.json({
        status: "success",
        token: refreshed.token,
        user: refreshed.user,
        message: "Kata sandi akun Murid berhasil diperbarui."
      });
    }

    return res.status(400).json({ status: "error", message: "Permintaan ubah sandi tidak valid." });
  });

  // Admin-only endpoint to reset a Murid account password back to NISN
  app.post("/api/auth/murid/reset-password", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const siswaId = String(req.body?.siswaId || "").trim();
    if (!siswaId) {
      return res.status(400).json({ status: "error", message: "ID Murid wajib disertakan." });
    }
    const target = (Array.isArray(tenantDb.siswa) ? tenantDb.siswa : []).find((s: any) => String(s?.id) === siswaId);
    if (!target) {
      return res.status(404).json({ status: "error", message: "Data Murid tidak ditemukan." });
    }
    if (!tenantDb.auth || typeof tenantDb.auth !== "object") {
      tenantDb.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
    }
    if (tenantDb.auth.muridPasswords?.[siswaId]) {
      delete tenantDb.auth.muridPasswords[siswaId];
    }
    if (!tenantDb.auth.muridAuthChangedAt) tenantDb.auth.muridAuthChangedAt = {};
    tenantDb.auth.muridAuthChangedAt[siswaId] = Date.now();
    for (const [tok, rec] of sessions.entries()) {
      if (rec.user.schoolId === tenant.schoolId && rec.user.role === "murid" && String(rec.user.siswaId || "") === siswaId) {
        sessions.delete(tok);
      }
    }
    await store.flushTenant(tenant);
    return res.json({
      status: "success",
      message: `Kata sandi akun ${target.nama} berhasil direset ke kata sandi bawaan.`
    });
  });

  // Admin-only endpoint to reset a Guru account's password (default or custom temporary password)
  app.post("/api/auth/guru/reset-password", requireAuth, requireAdmin, async (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const { guruId, newPassword } = req.body || {};
    const cleanGuruId = String(guruId || "").trim();
    if (!cleanGuruId) {
      return res.status(400).json({ status: "error", message: "ID Guru wajib disertakan." });
    }

    const targetGuru = (Array.isArray(tenantDb.guru) ? tenantDb.guru : []).find(
      (g: any) => g && String(g.id) === cleanGuruId
    );
    if (!targetGuru) {
      return res.status(404).json({ status: "error", message: "Data Guru tidak ditemukan di server." });
    }

    const customPass = typeof newPassword === "string" ? newPassword.trim() : "";
    if (!customPass && !envGuruPass) {
      return res.status(400).json({
        status: "error",
        message: "Isi kata sandi sementara baru minimal 6 karakter (server tidak mengizinkan sandi default kosong)."
      });
    }
    if (customPass && customPass.length < 6) {
      return res.status(400).json({ status: "error", message: "Kata sandi baru minimal 6 karakter." });
    }
    if (customPass.length > 128) {
      return res.status(400).json({ status: "error", message: "Kata sandi baru terlalu panjang." });
    }

    const secretToHash = customPass || envGuruPass;
    const hashed = hashWithSalt(secretToHash);
    if (!tenantDb.auth || typeof tenantDb.auth !== "object") {
      tenantDb.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
    }
    if (!tenantDb.auth.guruPasswords || typeof tenantDb.auth.guruPasswords !== "object") {
      tenantDb.auth.guruPasswords = {};
    }
    if (!tenantDb.auth.guruAuthChangedAt || typeof tenantDb.auth.guruAuthChangedAt !== "object") {
      tenantDb.auth.guruAuthChangedAt = {};
    }

    const nowTs = Date.now();
    tenantDb.auth.guruPasswords[cleanGuruId] = {
      salt: hashed.salt,
      hashHex: hashed.hash.toString("hex"),
      updatedAt: nowTs,
      resetBy: authUser.nama || authUser.username,
      mustChange: true
    };
    tenantDb.auth.guruAuthChangedAt[cleanGuruId] = nowTs;
    for (const [tok, rec] of sessions.entries()) {
      if (rec.user.schoolId === tenant.schoolId && rec.user.role === "guru" && String(rec.user.guruId || "") === cleanGuruId) {
        sessions.delete(tok);
      }
    }

    await store.flushTenant(tenant);

    return res.json({
      status: "success",
      isDefault: !customPass,
      guruNama: targetGuru.nama,
      message: customPass
        ? `Kata sandi sementara akun ${targetGuru.nama} berhasil diatur (guru diminta mengganti sandi saat login berikutnya).`
        : `Kata sandi akun ${targetGuru.nama} berhasil direset ke sandi default sekolah.`
    });
  });

  app.post("/api/auth/google", async (req, res) => {
    const { idToken, schoolId, npsn } = req.body || {};
    if (!idToken || typeof idToken !== "string") {
      return res.status(400).json({ status: "error", message: "Token autentikasi Google tidak tersedia." });
    }

    try {
      const verified = await verifyFirebaseIdToken(idToken);
      const email = verified.email;
      const envAdminEmails = String(process.env.ADMIN_EMAILS || "")
        .split(",")
        .map(s => s.trim().toLowerCase())
        .filter(Boolean);

      const checkGoogleAuthForTenant = (t: TenantContext): ServerAuthUser | null => {
        const db = t.db;
        const schoolNama = String(db?.sekolah?.namaSekolah || t.schoolId);
        const schoolEmail = String(db?.sekolah?.email || "").trim().toLowerCase();
        const storedAdminEmails: string[] = Array.isArray(db?.auth?.adminEmails)
          ? db.auth.adminEmails.map((s: any) => String(s).trim().toLowerCase()).filter(Boolean)
          : [];

        const isAuthorizedAdmin =
          (t.schoolId === store.defaultSchoolId && envAdminEmails.includes(email)) ||
          (schoolEmail !== "" && schoolEmail === email) ||
          storedAdminEmails.includes(email);

        if (isAuthorizedAdmin) {
          return {
            schoolId: t.schoolId,
            schoolNama,
            role: "admin",
            username: email,
            nama: verified.name || `Administrator (${schoolNama})`,
            jabatan: "Administrator (Google)",
            email,
            provider: "google"
          };
        }

        const matchedGuru = (Array.isArray(db?.guru) ? db.guru : []).find(
          (g: any) => g && typeof g.email === "string" && g.email.trim().toLowerCase() === email
        );
        if (matchedGuru) {
          return {
            schoolId: t.schoolId,
            schoolNama,
            role: "guru",
            username: email,
            guruId: String(matchedGuru.id || ""),
            nama: String(matchedGuru.nama || verified.name),
            nip: matchedGuru.nip && matchedGuru.nip !== "-" ? String(matchedGuru.nip) : undefined,
            nuptk: matchedGuru.nuptk ? String(matchedGuru.nuptk) : undefined,
            nik: matchedGuru.nik ? String(matchedGuru.nik) : undefined,
            email,
            kelas: matchedGuru.kelas || "-",
            paralel: matchedGuru.paralel || "-",
            jabatan: matchedGuru.jabatan || "Guru",
            assignedKelasList: Array.isArray(matchedGuru.assignedKelasList) ? matchedGuru.assignedKelasList : undefined,
            assignedMapelIds: Array.isArray(matchedGuru.assignedMapelIds) ? matchedGuru.assignedMapelIds : undefined,
            provider: "google"
          };
        }
        return null;
      };

      const explicitId = normalizeSchoolId(schoolId || npsn);
      if (explicitId) {
        const tenant = await store.getTenant(explicitId);
        if (!tenant) {
          return res.status(404).json({
            status: "error",
            message: `Sekolah dengan NPSN/Kode "${explicitId}" tidak ditemukan.`
          });
        }
        const matchedUser = checkGoogleAuthForTenant(tenant);
        if (matchedUser) {
          const session = createSession(matchedUser);
          return res.json({ status: "success", token: session.token, user: session.user });
        }
        return res.status(403).json({
          status: "error",
          message: `Akun Google (${email}) belum terdaftar di Profil Sekolah atau Data Guru pada NPSN ${tenant.schoolId}.`
        });
      }

      const allTenants = await store.listAllTenants();
      const matches: Array<{ tenant: TenantContext; user: ServerAuthUser }> = [];
      for (const t of allTenants) {
        const u = checkGoogleAuthForTenant(t);
        if (u) matches.push({ tenant: t, user: u });
      }

      if (matches.length === 1) {
        const session = createSession(matches[0].user);
        return res.json({ status: "success", token: session.token, user: session.user });
      }

      if (matches.length > 1) {
        return res.status(409).json({
          status: "error",
          message: "Email Google Anda terdaftar di lebih dari satu sekolah. Masukkan NPSN / Kode Sekolah terlebih dahulu sebelum masuk dengan Google."
        });
      }

      return res.status(403).json({
        status: "error",
        message: `Akun Google (${email}) belum terdaftar di Profil Sekolah atau Data Guru mana pun. Masuk dengan NPSN & sandi Admin atau daftarkan sekolah baru terlebih dahulu.`
      });
    } catch (err: any) {
      return res.status(401).json({
        status: "error",
        message: err?.message || "Verifikasi akun Google gagal."
      });
    }
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
      const dotIdx = token.indexOf(".");
      if (dotIdx > 0) {
        try {
          const parsed = JSON.parse(Buffer.from(token.slice(0, dotIdx), "base64url").toString("utf-8"));
          if (parsed?.jti) {
            const exp = typeof parsed.expiresAt === "number" ? parsed.expiresAt : Date.now() + SESSION_TTL_MS;
            revokedTokenJtis.set(String(parsed.jti), exp);
            await store.revokeTokenJti(String(parsed.jti), exp);
            if (revokedTokenJtis.size > 5000) {
              const now = Date.now();
              for (const [jti, e] of revokedTokenJtis.entries()) {
                if (e < now) revokedTokenJtis.delete(jti);
              }
            }
          }
        } catch {
          // Ignore malformed token on logout
        }
      }
    }
    return res.json({ status: "success" });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    return res.json({ status: "success", user: (req as any).authUser });
  });

  const normalizeSemesterDigitServer = (sem?: string): "1" | "2" => {
    const raw = String(sem || "").toLowerCase();
    return raw.includes("2") || raw.includes("genap") ? "2" : "1";
  };

  const normalizeSemesterLabelServer = (sem?: string): string =>
    normalizeSemesterDigitServer(sem) === "2" ? "2 (Genap)" : "1 (Ganjil)";

  const buildAcademicTermKeyServer = (tapel?: string, sem?: string): string => {
    const cleanTapel = String(tapel || "2025/2026").trim().replace(/\s+/g, "");
    return `${cleanTapel}__S${normalizeSemesterDigitServer(sem)}`;
  };

  const getNextTapelServer = (tapel?: string): string => {
    const match = String(tapel || "").match(/(\d{4})\s*[/\-]\s*(\d{4})/);
    if (match) {
      const y1 = parseInt(match[1], 10);
      const y2 = parseInt(match[2], 10);
      if (Number.isFinite(y1) && Number.isFinite(y2)) {
        return `${y1 + 1}/${y2 + 1}`;
      }
    }
    const single = String(tapel || "").match(/(\d{4})/);
    const baseYear = single ? parseInt(single[1], 10) : new Date().getFullYear();
    return `${baseYear + 1}/${baseYear + 2}`;
  };

  const ALL_MULTI_JENJANG_KELAS_SERVER = [
    "KB", "A", "B",
    "I", "II", "III", "IV", "V", "VI",
    "VII", "VIII", "IX",
    "X", "XI", "XII", "XIII"
  ];

  const normalizeJenjangServer = (raw?: string): "PAUD" | "SD" | "SMP" | "SMA" | "SMK" | "PKBM" | "SLB" => {
    const clean = String(raw || "").trim().toUpperCase();
    if (
      clean === "SLB" ||
      clean === "SDLB" ||
      clean === "SMPLB" ||
      clean === "SMALB" ||
      clean === "TKLB" ||
      clean === "SMKLB" ||
      clean.includes("LUAR BIASA")
    ) return "SLB";
    if (clean === "PAUD" || clean === "TK" || clean === "RA" || clean === "KB") return "PAUD";
    if (clean === "SMP" || clean === "MTS") return "SMP";
    if (clean === "SMA" || clean === "MA") return "SMA";
    if (clean === "SMK" || clean === "MAK") return "SMK";
    if (
      clean === "PKBM" ||
      clean === "SKB" ||
      clean === "KESETARAAN" ||
      clean.startsWith("PAKET")
    ) return "PKBM";
    return "SD";
  };

  const getJenjangLabelServer = (jenjang: "PAUD" | "SD" | "SMP" | "SMA" | "SMK" | "PKBM" | "SLB"): string => {
    if (jenjang === "SLB") return "SLB (SDLB / SMPLB / SMALB)";
    if (jenjang === "PAUD") return "PAUD / TK / RA";
    if (jenjang === "SMP") return "SMP / MTs";
    if (jenjang === "SMA") return "SMA / MA";
    if (jenjang === "SMK") return "SMK / MAK";
    if (jenjang === "PKBM") return "PKBM / SKB (Pendidikan Kesetaraan Paket A/B/C)";
    return "SD / MI";
  };

  const getFaseFromKelasServer = (kelas: string, jenjang?: string): string => {
    const norm = normalizeKelasRomanServer(kelas);
    const j = normalizeJenjangServer(jenjang);
    if (j === "PAUD" || norm === "KB" || norm === "A" || norm === "B") return "Fondasi";
    if (norm === "I" || norm === "II") return "A";
    if (norm === "III" || norm === "IV") return "B";
    if (norm === "V" || norm === "VI") return "C";
    if (norm === "VII" || norm === "VIII" || norm === "IX") return "D";
    if (norm === "X") return "E";
    if (norm === "XI" || norm === "XII" || norm === "XIII") return "F";
    return "A";
  };

  const normalizeKelasRomanServer = (raw?: string): string => {
    const clean = String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/^(KELAS|KELOMPOK|KLS)\s+/i, "")
      .replace(/\s*\(PAKET\s+[ABC]\)\s*$/i, "")
      .trim();
    const map: Record<string, string> = {
      "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI",
      "7": "VII", "8": "VIII", "9": "IX", "10": "X", "11": "XI", "12": "XII", "13": "XIII",
      "TK A": "A", "TKA": "A", "TK-A": "A",
      "TK B": "B", "TKB": "B", "TK-B": "B",
      "PAUD": "KB", "PG": "KB", "PLAYGROUP": "KB"
    };
    return map[clean] || clean;
  };

  const promoteKelasRomanServer = (kelas?: string, jenjang?: string): string => {
    const norm = normalizeKelasRomanServer(kelas);
    const j = normalizeJenjangServer(jenjang);
    if (j === "PAUD" || norm === "KB" || norm === "A" || norm === "B") {
      if (norm === "KB") return "A";
      if (norm === "A") return "B";
      if (norm === "B") return "LULUS";
    }
    const nextMap: Record<string, string> = {
      I: "II",
      II: "III",
      III: "IV",
      IV: "V",
      V: "VI",
      VI: "LULUS",
      VII: "VIII",
      VIII: "IX",
      IX: "LULUS",
      X: "XI",
      XI: "XII",
      XII: "LULUS",
      XIII: "LULUS"
    };
    return nextMap[norm] || norm;
  };

  const deepCloneJson = <T>(val: T): T => JSON.parse(JSON.stringify(val));

  const buildTermArchiveSnapshot = (sourceDb: any) => {
    const tapel = String(sourceDb?.sekolah?.tahunPelajaran || "2025/2026").trim();
    const sem = normalizeSemesterLabelServer(sourceDb?.sekolah?.semester);
    const termKey = buildAcademicTermKeyServer(tapel, sem);
    return {
      termKey,
      tahunPelajaran: tapel,
      semester: sem,
      archivedAt: Date.now(),
      guru: deepCloneJson(Array.isArray(sourceDb?.guru) ? sourceDb.guru : []),
      siswa: deepCloneJson(Array.isArray(sourceDb?.siswa) ? sourceDb.siswa : []),
      mapel: deepCloneJson(Array.isArray(sourceDb?.mapel) ? sourceDb.mapel : []),
      tp: deepCloneJson(Array.isArray(sourceDb?.tp) ? sourceDb.tp : []),
      nilai: deepCloneJson(sourceDb?.nilai && typeof sourceDb.nilai === "object" ? sourceDb.nilai : {}),
      absen: deepCloneJson(sourceDb?.absen && typeof sourceDb.absen === "object" ? sourceDb.absen : {}),
      ekstra: deepCloneJson(Array.isArray(sourceDb?.ekstra) ? sourceDb.ekstra : []),
      siswaEkstra: deepCloneJson(sourceDb?.siswaEkstra && typeof sourceDb.siswaEkstra === "object" ? sourceDb.siswaEkstra : {}),
      kokurikuler: deepCloneJson(sourceDb?.kokurikuler && typeof sourceDb.kokurikuler === "object" ? sourceDb.kokurikuler : { dimsByKelas: {}, kaihByKelas: {} }),
      bobotRapor: deepCloneJson(sourceDb?.bobotRapor && typeof sourceDb.bobotRapor === "object" ? sourceDb.bobotRapor : { bobotSumatif: 50, bobotSas: 50 }),
      raporSettings: deepCloneJson(sourceDb?.raporSettings && typeof sourceDb.raporSettings === "object" ? sourceDb.raporSettings : {}),
      katrolBackups: deepCloneJson(sourceDb?.katrolBackups && typeof sourceDb.katrolBackups === "object" ? sourceDb.katrolBackups : {}),
      classLocks: deepCloneJson(sourceDb?.classLocks && typeof sourceDb.classLocks === "object" ? sourceDb.classLocks : {}),
      dapodikSyncState: deepCloneJson(sourceDb?.dapodikSyncState && typeof sourceDb.dapodikSyncState === "object" ? sourceDb.dapodikSyncState : { matevSent: {}, nilaiSent: {} })
    };
  };

  const normalizeParalelLockKeyServer = (paralel?: string): string => {
    const raw = String(paralel || "").trim().toUpperCase();
    if (!raw || raw === "SEMUA" || raw === "ALL" || raw === "-") return "SEMUA";
    return raw;
  };

  const buildClassLockKeyServer = (termKey: string, kelas: string, paralel?: string): string => {
    return `${String(termKey || "").trim()}__${normalizeKelasRomanServer(kelas)}__${normalizeParalelLockKeyServer(paralel)}`;
  };

  const getActiveTermKeyServer = (tenantDb: any): string => {
    const tapel = String(tenantDb?.sekolah?.tahunPelajaran || "2025/2026").trim();
    const sem = normalizeSemesterLabelServer(tenantDb?.sekolah?.semester);
    return buildAcademicTermKeyServer(tapel, sem);
  };

  const getClassLockRecordServer = (tenantDb: any, kelas?: string, paralel?: string) => {
    const locks = tenantDb?.classLocks;
    if (!locks || typeof locks !== "object") return null;
    const termKey = getActiveTermKeyServer(tenantDb);
    const normKelas = normalizeKelasRomanServer(kelas);
    if (!normKelas) return null;
    const normParalel = normalizeParalelLockKeyServer(paralel);
    const specific = locks[buildClassLockKeyServer(termKey, normKelas, normParalel)];
    if (specific?.locked) return specific;
    if (normParalel !== "SEMUA") {
      const gradeWide = locks[buildClassLockKeyServer(termKey, normKelas, "SEMUA")];
      if (gradeWide?.locked) return gradeWide;
    }
    return null;
  };

  const isAdminOrKepsekServer = (authUser: ServerAuthUser, tenantDb?: any): boolean => {
    if (!authUser) return false;
    if (authUser.role === "admin") return true;
    let jab = String(authUser.jabatan || "").toLowerCase();
    if (!jab && authUser.guruId && Array.isArray(tenantDb?.guru)) {
      const g = tenantDb.guru.find((item: any) => String(item?.id) === String(authUser.guruId));
      jab = String(g?.jabatan || "").toLowerCase();
    }
    return jab.includes("kepala sekolah") || jab.includes("kepsek");
  };

  const MAX_AUDIT_LOGS = 1000;
  const appendNilaiAuditLog = (
    tenantDb: any,
    authUser: ServerAuthUser,
    student: any,
    nilaiKey: string,
    oldValue: number | null,
    newValue: number | null,
    source = "Input Nilai"
  ) => {
    if (oldValue === newValue) return;
    if (!Array.isArray(tenantDb.nilaiAuditLogs)) tenantDb.nilaiAuditLogs = [];
    const sid = String(student?.id || "");
    const mapelId = sid ? (resolveMapelIdFromNilaiKey(nilaiKey, sid, tenantDb.mapel) || "") : "";
    const mapelObj = Array.isArray(tenantDb.mapel)
      ? tenantDb.mapel.find((m: any) => String(m?.id) === mapelId)
      : undefined;
    const prefix = sid && mapelId ? `${sid}_${mapelId}_` : "";
    const tpId = prefix && nilaiKey.startsWith(prefix) ? nilaiKey.slice(prefix.length) : "";
    let tpKode = tpId;
    if (tpId === "SAS") tpKode = "SAS";
    else if (tpId === "ASAJ") tpKode = "ASAJ";
    else if (tpId.startsWith("sumatif_")) tpKode = tpId.toUpperCase();
    else {
      const tpObj = Array.isArray(tenantDb.tp) ? tenantDb.tp.find((t: any) => String(t?.id) === tpId) : undefined;
      if (tpObj?.kode) tpKode = String(tpObj.kode);
    }
    tenantDb.nilaiAuditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      actorName: String(authUser.nama || authUser.username || "Pengguna").slice(0, 120),
      actorRole: String(authUser.role || "guru"),
      actorUsername: String(authUser.username || "").slice(0, 80),
      siswaId: sid,
      siswaNama: String(student?.nama || "Siswa").slice(0, 120),
      kelas: normalizeKelasRomanServer(student?.kelas),
      paralel: String(student?.paralel || "").trim().toUpperCase() || "-",
      mapelId,
      mapelKode: String(mapelObj?.kode || mapelId || "-").slice(0, 24),
      mapelNama: String(mapelObj?.nama || mapelId || "Mata Pelajaran").slice(0, 100),
      tpId,
      tpKode: String(tpKode || "-").slice(0, 32),
      oldValue: oldValue === undefined ? null : oldValue,
      newValue: newValue === undefined ? null : newValue,
      source: String(source || "Input Nilai").slice(0, 40)
    });
    if (tenantDb.nilaiAuditLogs.length > MAX_AUDIT_LOGS) {
      tenantDb.nilaiAuditLogs.length = MAX_AUDIT_LOGS;
    }
  };

  const buildSanitizedDbPayload = (source: any) => {
    const { auth: _ignoredAuth, ...rest } = source || {};
    const defaults = createInitialServerDb();
    return {
      sekolah: rest.sekolah || defaults.sekolah,
      guru: Array.isArray(rest.guru) ? rest.guru : [],
      siswa: Array.isArray(rest.siswa) ? sortStudentsAlphabetically(rest.siswa) : [],
      mapel: Array.isArray(rest.mapel) ? rest.mapel : defaults.mapel,
      tp: Array.isArray(rest.tp) ? rest.tp : [],
      nilai: rest.nilai && typeof rest.nilai === "object" && !Array.isArray(rest.nilai) ? rest.nilai : {},
      absen: rest.absen && typeof rest.absen === "object" && !Array.isArray(rest.absen) ? rest.absen : {},
      ekstra: (() => {
        const baseList = Array.isArray(rest.ekstra)
          ? rest.ekstra.filter((e: any) => e && typeof e.id === "string" && typeof e.nama === "string")
          : [...defaults.ekstra];
        const nextList = [...baseList];
        const hasPramuka = nextList.some((e: any) => String(e.nama || "").toLowerCase().includes("pramuka"));
        if (!hasPramuka) {
          const pramukaId = nextList.some((e: any) => e.id === "ek1") ? "ek_pramuka" : "ek1";
          nextList.unshift({ id: pramukaId, nama: "Pramuka" });
        }
        const hasBtq = nextList.some((e: any) => {
          const lower = String(e.nama || "").toLowerCase().trim();
          return /\bbtq\b/.test(lower) || lower.includes("baca tulis al-qur") || lower.includes("baca tulis alqur") || lower.includes("baca tulis qur");
        });
        if (!hasBtq) {
          const btqId = nextList.some((e: any) => e.id === "ek_btq") ? `ek_btq_default` : "ek_btq";
          const pramukaIdx = nextList.findIndex((e: any) => String(e.nama || "").toLowerCase().includes("pramuka"));
          if (pramukaIdx >= 0) {
            nextList.splice(pramukaIdx + 1, 0, { id: btqId, nama: "BTQ" });
          } else {
            nextList.unshift({ id: btqId, nama: "BTQ" });
          }
        }
        return nextList;
      })(),
      siswaEkstra: rest.siswaEkstra && typeof rest.siswaEkstra === "object" && !Array.isArray(rest.siswaEkstra) ? rest.siswaEkstra : {},
      kokurikuler: rest.kokurikuler && typeof rest.kokurikuler === "object" ? rest.kokurikuler : { dimsByKelas: {}, kaihByKelas: {} },
      bobotRapor: rest.bobotRapor && typeof rest.bobotRapor === "object" ? rest.bobotRapor : { bobotSumatif: 50, bobotSas: 50 },
      gradSettings: rest.gradSettings && typeof rest.gradSettings === "object" ? rest.gradSettings : defaults.gradSettings,
      gradMetadata: rest.gradMetadata && typeof rest.gradMetadata === "object" && !Array.isArray(rest.gradMetadata) ? rest.gradMetadata : {},
      raporSettings: rest.raporSettings && typeof rest.raporSettings === "object" && !Array.isArray(rest.raporSettings)
        ? {
            tanggalCetak: rest.raporSettings.tanggalCetak || defaults.raporSettings.tanggalCetak,
            tempatCetak: rest.raporSettings.tempatCetak || "",
            customLogoUrl: rest.raporSettings.customLogoUrl || "",
            paperSize: rest.raporSettings.paperSize === "f4" ? "f4" : "a4",
            marginMm: rest.raporSettings.marginMm && typeof rest.raporSettings.marginMm === "object" ? rest.raporSettings.marginMm : undefined,
            showQrVerification: typeof rest.raporSettings.showQrVerification === "boolean" ? rest.raporSettings.showQrVerification : true,
            ttdKepsekUrl: rest.raporSettings.ttdKepsekUrl || "",
            ttdWaliByKelas: rest.raporSettings.ttdWaliByKelas && typeof rest.raporSettings.ttdWaliByKelas === "object" ? rest.raporSettings.ttdWaliByKelas : {},
            keputusanBySiswa: rest.raporSettings.keputusanBySiswa && typeof rest.raporSettings.keputusanBySiswa === "object" ? rest.raporSettings.keputusanBySiswa : {},
            catatanOverrides: rest.raporSettings.catatanOverrides && typeof rest.raporSettings.catatanOverrides === "object" ? rest.raporSettings.catatanOverrides : {},
            kokurikulerOverrides: rest.raporSettings.kokurikulerOverrides && typeof rest.raporSettings.kokurikulerOverrides === "object" ? rest.raporSettings.kokurikulerOverrides : {},
            deskripsiOverrides: rest.raporSettings.deskripsiOverrides && typeof rest.raporSettings.deskripsiOverrides === "object" ? rest.raporSettings.deskripsiOverrides : {}
          }
        : defaults.raporSettings,
      katrolBackups: rest.katrolBackups && typeof rest.katrolBackups === "object" && !Array.isArray(rest.katrolBackups) ? rest.katrolBackups : {},
      classLocks: rest.classLocks && typeof rest.classLocks === "object" && !Array.isArray(rest.classLocks) ? rest.classLocks : {},
      dapodikSyncState: rest.dapodikSyncState && typeof rest.dapodikSyncState === "object"
        ? {
            matevSent: rest.dapodikSyncState.matevSent || {},
            nilaiSent: rest.dapodikSyncState.nilaiSent || {},
            lastPushAt: rest.dapodikSyncState.lastPushAt,
            lastPushSummary: rest.dapodikSyncState.lastPushSummary,
            lastPullAt: rest.dapodikSyncState.lastPullAt,
            lastPullSource: rest.dapodikSyncState.lastPullSource,
            lastPullSummary: rest.dapodikSyncState.lastPullSummary
          }
        : { matevSent: {}, nilaiSent: {} },
      academicArchives:
        rest.academicArchives && typeof rest.academicArchives === "object" && !Array.isArray(rest.academicArchives)
          ? rest.academicArchives
          : {},
      lastAcademicPromotion:
        rest.lastAcademicPromotion && typeof rest.lastAcademicPromotion === "object" && !Array.isArray(rest.lastAcademicPromotion)
          ? rest.lastAcademicPromotion
          : undefined,
      revision: typeof rest.revision === "number" ? rest.revision : 1,
      updatedAt: typeof rest.updatedAt === "number" ? rest.updatedAt : Date.now()
    };
  };

  const scopeSingleTermForMurid = (termData: any, selfId: string, selfNisn: string, fallbackKelas?: string) => {
    const rawSiswa = Array.isArray(termData?.siswa) ? termData.siswa : [];
    const rawGuru = Array.isArray(termData?.guru) ? termData.guru : [];
    const rawNilai = termData?.nilai && typeof termData.nilai === "object" ? termData.nilai : {};
    const rawAbsen = termData?.absen && typeof termData.absen === "object" ? termData.absen : {};
    const rawSiswaEkstra = termData?.siswaEkstra && typeof termData.siswaEkstra === "object" ? termData.siswaEkstra : {};
    const rawGradMetadata = termData?.gradMetadata && typeof termData.gradMetadata === "object" ? termData.gradMetadata : {};
    const rawRapor = termData?.raporSettings && typeof termData.raporSettings === "object" ? termData.raporSettings : {};

    const selfStudent = rawSiswa.find((s: any) => {
      if (!s) return false;
      if (selfId && String(s.id) === selfId) return true;
      if (selfNisn && normalizeIdentifier(s.nisn) === selfNisn) return true;
      return false;
    });
    if (!selfStudent && fallbackKelas === undefined) {
      return null;
    }

    const effectiveSelfId = selfStudent ? String(selfStudent.id) : selfId;
    const targetKelas = String(selfStudent?.kelas || fallbackKelas || "").trim().toUpperCase();

    const scopedGuru = rawGuru.map((g: any) => ({
      id: g.id,
      nama: g.nama,
      nip: g.nip || "-",
      jabatan: g.jabatan,
      kelas: g.kelas,
      paralel: g.paralel
    }));

    const sameClassStudents = rawSiswa.filter((s: any) => {
      if (!s) return false;
      if (effectiveSelfId && String(s.id) === effectiveSelfId) return true;
      return targetKelas !== "" && String(s.kelas || "").trim().toUpperCase() === targetKelas;
    });

    const sortedIds = Array.from(
      new Set<string>(rawSiswa.map((s: any) => String(s?.id || "")).filter(Boolean))
    ).sort((a, b) => b.length - a.length);

    const resolveRecordStudentId = (recordKey: string): string | null => {
      for (const sid of sortedIds) {
        if (recordKey.startsWith(`${sid}_`)) {
          return sid;
        }
      }
      return null;
    };

    const allowedStudentIds = new Set(sameClassStudents.map((s: any) => String(s.id)));

    const scopedSiswa = sameClassStudents.map((s: any) => {
      if (effectiveSelfId && String(s.id) === effectiveSelfId) return s;
      // Strip peer NIS/NISN & private biodata so students cannot enumerate peers' credentials
      return {
        id: s.id,
        nama: s.nama,
        nis: "",
        nisn: "",
        jenisKelamin: s.jenisKelamin,
        tempatLahir: "",
        tanggalLahir: "",
        agama: s.agama,
        alamatRumah: "",
        namaAyah: "",
        pekerjaanAyah: "",
        namaIbu: "",
        pekerjaanIbu: "",
        noHp: "",
        namaWali: "",
        pekerjaanWali: "",
        sekolahAsal: "",
        desaKelurahan: "",
        kecamatan: "",
        kabupatenKota: "",
        provinsi: "",
        kelas: s.kelas,
        paralel: s.paralel,
        statusSiswa: s.statusSiswa,
        tahunLulus: s.tahunLulus
      };
    });

    const scopedNilai: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawNilai)) {
      const sid = resolveRecordStudentId(k);
      if (sid && allowedStudentIds.has(sid) && typeof v === "number") {
        scopedNilai[k] = v;
      }
    }

    const scopedAbsen: Record<string, any> = {};
    if (effectiveSelfId && rawAbsen[effectiveSelfId]) {
      scopedAbsen[effectiveSelfId] = rawAbsen[effectiveSelfId];
    }

    const scopedSiswaEkstra: Record<string, string> = {};
    if (effectiveSelfId) {
      for (const [k, v] of Object.entries(rawSiswaEkstra)) {
        const sid = resolveRecordStudentId(k);
        if (sid === effectiveSelfId) {
          scopedSiswaEkstra[k] = String(v);
        }
      }
    }

    const scopedGradMetadata: Record<string, any> = {};
    if (effectiveSelfId && rawGradMetadata[effectiveSelfId]) {
      scopedGradMetadata[effectiveSelfId] = rawGradMetadata[effectiveSelfId];
    }

    const scopedRaporSettings = {
      tanggalCetak: rawRapor.tanggalCetak,
      tempatCetak: rawRapor.tempatCetak,
      customLogoUrl: rawRapor.customLogoUrl,
      paperSize: rawRapor.paperSize || "a4",
      marginMm: rawRapor.marginMm,
      showQrVerification: rawRapor.showQrVerification !== undefined ? rawRapor.showQrVerification : true,
      ttdKepsekUrl: rawRapor.ttdKepsekUrl || "",
      ttdWaliByKelas: rawRapor.ttdWaliByKelas || {},
      keputusanBySiswa: effectiveSelfId && rawRapor.keputusanBySiswa?.[effectiveSelfId] ? { [effectiveSelfId]: rawRapor.keputusanBySiswa[effectiveSelfId] } : {},
      catatanOverrides: effectiveSelfId && rawRapor.catatanOverrides?.[effectiveSelfId] ? { [effectiveSelfId]: rawRapor.catatanOverrides[effectiveSelfId] } : {},
      kokurikulerOverrides: effectiveSelfId && rawRapor.kokurikulerOverrides?.[effectiveSelfId] ? { [effectiveSelfId]: rawRapor.kokurikulerOverrides[effectiveSelfId] } : {},
      deskripsiOverrides: effectiveSelfId && rawRapor.deskripsiOverrides && typeof rawRapor.deskripsiOverrides === "object"
        ? Object.fromEntries(
            Object.entries(rawRapor.deskripsiOverrides).filter(([dk]) =>
              dk.startsWith(`${effectiveSelfId}_`) || dk.includes(`__${effectiveSelfId}__`)
            )
          )
        : {}
    };

    return {
      guru: scopedGuru,
      siswa: scopedSiswa,
      nilai: scopedNilai,
      absen: scopedAbsen,
      siswaEkstra: scopedSiswaEkstra,
      gradMetadata: scopedGradMetadata,
      raporSettings: scopedRaporSettings,
      dapodikSyncState: { matevSent: {}, nilaiSent: {} }
    };
  };

  const buildMuridScopedDbPayload = (source: any, authUser: ServerAuthUser) => {
    const base = buildSanitizedDbPayload(source);
    const selfId = String(authUser.siswaId || "");
    const selfNisn = normalizeIdentifier(authUser.nisn || authUser.username || "");
    const scopedActive = scopeSingleTermForMurid(base, selfId, selfNisn, String(authUser.kelas || ""))!;

    const scopedArchives: Record<string, any> = {};
    if (base.academicArchives && typeof base.academicArchives === "object") {
      for (const [termKey, arch] of Object.entries(base.academicArchives)) {
        if (!arch || typeof arch !== "object") continue;
        const scopedTerm = scopeSingleTermForMurid(arch, selfId, selfNisn);
        if (!scopedTerm) continue;
        scopedArchives[termKey] = {
          termKey: (arch as any).termKey || termKey,
          tahunPelajaran: (arch as any).tahunPelajaran,
          semester: (arch as any).semester,
          archivedAt: (arch as any).archivedAt,
          mapel: Array.isArray((arch as any).mapel) ? (arch as any).mapel : base.mapel,
          tp: Array.isArray((arch as any).tp) ? (arch as any).tp : [],
          ekstra: Array.isArray((arch as any).ekstra) ? (arch as any).ekstra : base.ekstra,
          kokurikuler: (arch as any).kokurikuler || { dimsByKelas: {}, kaihByKelas: {} },
          bobotRapor: (arch as any).bobotRapor || base.bobotRapor,
          guru: scopedTerm.guru,
          siswa: scopedTerm.siswa,
          nilai: scopedTerm.nilai,
          absen: scopedTerm.absen,
          siswaEkstra: scopedTerm.siswaEkstra,
          raporSettings: scopedTerm.raporSettings,
          dapodikSyncState: scopedTerm.dapodikSyncState
        };
      }
    }

    return {
      ...base,
      ...scopedActive,
      academicArchives: scopedArchives,
      classLocks: {},
      lastAcademicPromotion: undefined
    };
  };

  const scopeDeltaForMurid = (delta: any, authUser: ServerAuthUser, tenantDb?: any) => {
    if (!delta || typeof delta !== "object") return {};
    const selfId = String(authUser.siswaId || "");
    const allSiswa = Array.isArray(tenantDb?.siswa) ? tenantDb.siswa : [];
    const selfStudent = allSiswa.find((s: any) => s && String(s.id) === selfId);
    const targetKelas = String(selfStudent?.kelas || authUser.kelas || "").trim().toUpperCase();
    const allowedStudentIds = new Set(
      allSiswa
        .filter((s: any) => s && (String(s.id) === selfId || String(s.kelas || "").trim().toUpperCase() === targetKelas))
        .map((s: any) => String(s.id))
    );
    const sortedIds = Array.from(
      new Set<string>(allSiswa.map((s: any) => String(s?.id || "")).filter(Boolean))
    ).sort((a, b) => b.length - a.length);

    const resolveDeltaStudentId = (recordKey: string): string | null => {
      for (const sid of sortedIds) {
        if (recordKey.startsWith(`${sid}_`)) return sid;
      }
      return null;
    };

    const nextDelta: any = {};
    if (delta.nilai && typeof delta.nilai === "object") {
      const filteredNilai: Record<string, any> = {};
      for (const [k, v] of Object.entries(delta.nilai)) {
        const sid = resolveDeltaStudentId(k);
        if (sid && allowedStudentIds.has(sid)) {
          filteredNilai[k] = v;
        }
      }
      if (Object.keys(filteredNilai).length > 0) {
        nextDelta.nilai = filteredNilai;
      }
    }
    if (delta.kokurikuler) nextDelta.kokurikuler = delta.kokurikuler;
    if (delta.bobotRapor) nextDelta.bobotRapor = delta.bobotRapor;
    if (delta.gradSettings) nextDelta.gradSettings = delta.gradSettings;
    if (delta.gradMetadata && selfId && delta.gradMetadata[selfId] !== undefined) {
      nextDelta.gradMetadata = { [selfId]: delta.gradMetadata[selfId] };
    }
    if (delta.raporSettings && typeof delta.raporSettings === "object") {
      const r: any = {};
      if (delta.raporSettings.tanggalCetak !== undefined) r.tanggalCetak = delta.raporSettings.tanggalCetak;
      if (delta.raporSettings.tempatCetak !== undefined) r.tempatCetak = delta.raporSettings.tempatCetak;
      if (delta.raporSettings.customLogoUrl !== undefined) r.customLogoUrl = delta.raporSettings.customLogoUrl;
      if (delta.raporSettings.paperSize !== undefined) r.paperSize = delta.raporSettings.paperSize;
      if (delta.raporSettings.marginMm !== undefined) r.marginMm = delta.raporSettings.marginMm;
      if (delta.raporSettings.showQrVerification !== undefined) r.showQrVerification = delta.raporSettings.showQrVerification;
      if (delta.raporSettings.ttdKepsekUrl !== undefined) r.ttdKepsekUrl = delta.raporSettings.ttdKepsekUrl;
      if (delta.raporSettings.ttdWaliByKelas !== undefined) r.ttdWaliByKelas = delta.raporSettings.ttdWaliByKelas;
      if (selfId && delta.raporSettings.keputusanBySiswa?.[selfId] !== undefined) {
        r.keputusanBySiswa = { [selfId]: delta.raporSettings.keputusanBySiswa[selfId] };
      }
      if (selfId && delta.raporSettings.catatanOverrides?.[selfId] !== undefined) {
        r.catatanOverrides = { [selfId]: delta.raporSettings.catatanOverrides[selfId] };
      }
      if (selfId && delta.raporSettings.kokurikulerOverrides?.[selfId] !== undefined) {
        r.kokurikulerOverrides = { [selfId]: delta.raporSettings.kokurikulerOverrides[selfId] };
      }
      if (selfId && delta.raporSettings.deskripsiOverrides && typeof delta.raporSettings.deskripsiOverrides === "object") {
        const filteredDesk = Object.fromEntries(
          Object.entries(delta.raporSettings.deskripsiOverrides).filter(([dk]) =>
            dk.startsWith(`${selfId}_`) || dk.includes(`__${selfId}__`)
          )
        );
        if (Object.keys(filteredDesk).length > 0) r.deskripsiOverrides = filteredDesk;
      }
      if (Object.keys(r).length > 0) nextDelta.raporSettings = r;
    }
    if (delta.absen && selfId && delta.absen[selfId] !== undefined) {
      nextDelta.absen = { [selfId]: delta.absen[selfId] };
    }
    if (delta.siswaEkstra && selfId) {
      const filteredEkstra: Record<string, any> = {};
      for (const [k, v] of Object.entries(delta.siswaEkstra)) {
        if (resolveDeltaStudentId(k) === selfId) filteredEkstra[k] = v;
      }
      if (Object.keys(filteredEkstra).length > 0) {
        nextDelta.siswaEkstra = filteredEkstra;
      }
    }
    return nextDelta;
  };

  // API - Get DB State
  app.get("/api/db", requireAuth, (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const payload = authUser.role === "murid"
      ? buildMuridScopedDbPayload(tenant.db, authUser)
      : buildSanitizedDbPayload(tenant.db);
    res.json({
      ...payload,
      activeClients: getSchoolWsCount(tenant.schoolId)
    });
  });

  // API - Incremental change log polling fallback
  app.get("/api/sync/changes", requireAuth, (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const sinceRevision = parseInt(String(req.query.sinceRevision || "0"), 10) || 0;
    const schoolWsCount = getSchoolWsCount(tenant.schoolId);
    if (sinceRevision >= tenantDb.revision) {
      return res.json({
        status: "up_to_date",
        revision: tenantDb.revision,
        activeClients: schoolWsCount,
        changes: []
      });
    }
    const missed = tenant.changeLog.filter(c => c.revision > sinceRevision);
    if (missed.length === 0 || sinceRevision === 0) {
      return res.json({
        status: "full_sync_required",
        revision: tenantDb.revision,
        activeClients: schoolWsCount,
        data: authUser.role === "murid"
          ? buildMuridScopedDbPayload(tenantDb, authUser)
          : buildSanitizedDbPayload(tenantDb)
      });
    }
    const changesOut = authUser.role === "murid"
      ? missed.map(c => ({ ...c, delta: scopeDeltaForMurid(c.delta, authUser, tenantDb) }))
      : missed;
    return res.json({
      status: "changes",
      revision: tenantDb.revision,
      activeClients: schoolWsCount,
      changes: changesOut
    });
  });

  // RBAC Helpers for class-scoped Guru permissions
  const normalizeKelasKey = (k: unknown): string => {
    const raw = String(k || "").trim().toUpperCase().replace(/^KELAS\s+/i, "");
    const map: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI" };
    return map[raw] || raw;
  };

  const isSubjectSpecialistGuru = (authUser: ServerAuthUser): boolean => {
    if (authUser.role === "admin") return true;
    if (Array.isArray(authUser.assignedKelasList) && authUser.assignedKelasList.length > 0) {
      return false; // Explicitly scoped to assignedKelasList
    }
    const gKls = normalizeKelasKey(authUser.kelas);
    const jab = String(authUser.jabatan || "").toLowerCase();
    return !gKls || gKls === "-" || gKls === "SEMUA" || jab.includes("agama") || jab.includes("pjok") || jab.includes("olahraga") || jab.includes("inggris") || jab.includes("kepala") || jab.includes("mapel");
  };

  const getLiveGuruAuthProfile = (authUser: ServerAuthUser, tenantDb: any) => {
    const guruRec = authUser.guruId && Array.isArray(tenantDb?.guru)
      ? tenantDb.guru.find((g: any) => g && String(g.id) === String(authUser.guruId))
      : null;
    const assignedKelasList = Array.isArray(guruRec?.assignedKelasList) && guruRec.assignedKelasList.length > 0
      ? guruRec.assignedKelasList
      : (Array.isArray(authUser.assignedKelasList) ? authUser.assignedKelasList : undefined);
    const assignedMapelIds = Array.isArray(guruRec?.assignedMapelIds) && guruRec.assignedMapelIds.length > 0
      ? guruRec.assignedMapelIds
      : (Array.isArray(authUser.assignedMapelIds) ? authUser.assignedMapelIds : undefined);
    return {
      ...authUser,
      kelas: guruRec?.kelas ?? authUser.kelas,
      paralel: guruRec?.paralel ?? authUser.paralel,
      jabatan: guruRec?.jabatan ?? authUser.jabatan,
      assignedKelasList,
      assignedMapelIds
    };
  };

  const isGuruAuthorizedForKelas = (authUser: ServerAuthUser, targetKelas: string, targetParalel?: string, tenantDb?: any): boolean => {
    if (authUser.role === "admin") return true;
    const effective = tenantDb ? getLiveGuruAuthProfile(authUser, tenantDb) : authUser;
    const tKls = normalizeKelasKey(targetKelas);
    if (Array.isArray(effective.assignedKelasList) && effective.assignedKelasList.length > 0) {
      const allowedSet = new Set(effective.assignedKelasList.map(normalizeKelasKey).filter(Boolean));
      if (!allowedSet.has(tKls)) return false;
      const gPar = String(effective.paralel || "").trim().toUpperCase();
      const tPar = String(targetParalel || "").trim().toUpperCase();
      if (!gPar || gPar === "-" || gPar === "SEMUA" || !tPar || tPar === "-") return true;
      return gPar === tPar;
    }
    if (isSubjectSpecialistGuru(effective)) return true;
    const gKls = normalizeKelasKey(effective.kelas);
    if (!gKls || gKls !== tKls) return false;
    const gPar = String(effective.paralel || "").trim().toUpperCase();
    const tPar = String(targetParalel || "").trim().toUpperCase();
    if (!gPar || gPar === "-" || gPar === "SEMUA" || !tPar || tPar === "-") return true;
    return gPar === tPar;
  };

  const isGuruAuthorizedForMapel = (authUser: ServerAuthUser, mapelId: string, tenantDb?: any): boolean => {
    if (authUser.role === "admin") return true;
    const effective = tenantDb ? getLiveGuruAuthProfile(authUser, tenantDb) : authUser;
    if (!Array.isArray(effective.assignedMapelIds) || effective.assignedMapelIds.length === 0) {
      return true; // Wali Kelas or general specialist without mapel restriction
    }
    return effective.assignedMapelIds.includes(mapelId);
  };

  const buildStudentLookup = (tenantDb: any) => {
    const map = new Map<string, any>();
    const ids: string[] = [];
    for (const s of (Array.isArray(tenantDb?.siswa) ? tenantDb.siswa : [])) {
      if (s && s.id) {
        const sid = String(s.id);
        map.set(sid, s);
        ids.push(sid);
      }
    }
    ids.sort((a, b) => b.length - a.length);
    const resolveStudentByKey = (key: string) => {
      for (const sid of ids) {
        if (key === sid || key.startsWith(`${sid}_`)) {
          return map.get(sid);
        }
      }
      return null;
    };
    return { map, resolveStudentByKey };
  };

  const resolveMapelIdFromNilaiKey = (key: string, studentId: string | undefined, mapelList: any[]): string => {
    if (!studentId || !key.startsWith(`${studentId}_`)) return "";
    const rest = key.slice(studentId.length + 1);
    const sortedIds = (Array.isArray(mapelList) ? mapelList : [])
      .map((m: any) => String(m?.id || ""))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    for (const mid of sortedIds) {
      if (rest === mid || rest.startsWith(`${mid}_`)) return mid;
    }
    return "";
  };

  // API - Granular Multi-User Delta Sync (safe for concurrent teachers across classes with strict RBAC + bounds)
  app.post("/api/sync/delta", requireAuth, requireNonMurid, (req, res) => {
    const { delta, senderId } = req.body || {};
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    if (!delta || typeof delta !== "object" || Array.isArray(delta)) {
      return res.status(400).json({ status: "error", message: "Payload delta tidak valid." });
    }

    const isAdmin = authUser.role === "admin";
    const { map: siswaById, resolveStudentByKey } = buildStudentLookup(tenantDb);
    const appliedDelta: any = {};

    if (delta.nilai && typeof delta.nilai === "object" && !Array.isArray(delta.nilai)) {
      appliedDelta.nilai = {};
      const auditSource = typeof req.body?.source === "string" ? req.body.source : "Input Nilai";
      for (const [k, v] of Object.entries(delta.nilai)) {
        const targetStudent = resolveStudentByKey(k);
        if (targetStudent && !isGuruAuthorizedForKelas(authUser, targetStudent.kelas, targetStudent.paralel, tenantDb)) {
          return res.status(403).json({
            status: "error",
            message: `Akses ditolak. Anda tidak berwenang mengubah nilai siswa kelas ${targetStudent.kelas}-${targetStudent.paralel}.`
          });
        }
        if (targetStudent) {
          const lockRec = getClassLockRecordServer(tenantDb, targetStudent.kelas, targetStudent.paralel);
          if (lockRec) {
            return res.status(423).json({
              status: "error",
              code: "CLASS_LOCKED",
              message: `Nilai Kelas ${normalizeKelasRomanServer(targetStudent.kelas)}${targetStudent.paralel ? `-${targetStudent.paralel}` : ""} sudah disetujui dan dikunci oleh ${lockRec.lockedBy}. Admin atau Kepala Sekolah harus membuka kunci terlebih dahulu untuk mengubah nilai.`
            });
          }
        }
        if (targetStudent && !isAdmin) {
          const mapelId = resolveMapelIdFromNilaiKey(k, String(targetStudent.id), tenantDb.mapel);
          if (mapelId && !isGuruAuthorizedForMapel(authUser, mapelId, tenantDb)) {
            return res.status(403).json({
              status: "error",
              message: "Akses ditolak. Anda hanya berwenang mengubah nilai mata pelajaran yang Anda ampu."
            });
          }
        }
        const prevRaw = tenantDb.nilai[k];
        const prevVal = typeof prevRaw === "number" && Number.isFinite(prevRaw) ? prevRaw : null;
        if (v === null || v === undefined) {
          if (prevVal !== null && targetStudent) {
            appendNilaiAuditLog(tenantDb, authUser, targetStudent, k, prevVal, null, auditSource);
          }
          delete tenantDb.nilai[k];
          appliedDelta.nilai[k] = null;
        } else if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100) {
          if (prevVal !== v && targetStudent) {
            appendNilaiAuditLog(tenantDb, authUser, targetStudent, k, prevVal, v, auditSource);
          }
          tenantDb.nilai[k] = v;
          appliedDelta.nilai[k] = v;
        } else {
          return res.status(400).json({
            status: "error",
            message: `Nilai tidak valid (${String(v)}). Nilai harus berupa angka 0 sampai 100.`
          });
        }
      }
    }

    if (delta.absen && typeof delta.absen === "object" && !Array.isArray(delta.absen)) {
      appliedDelta.absen = {};
      for (const [studentId, entry] of Object.entries(delta.absen)) {
        const targetStudent = siswaById.get(studentId);
        if (targetStudent && !isGuruAuthorizedForKelas(authUser, targetStudent.kelas, targetStudent.paralel)) {
          return res.status(403).json({
            status: "error",
            message: `Akses ditolak. Anda tidak berwenang mengubah absensi/catatan siswa kelas ${targetStudent.kelas}-${targetStudent.paralel}.`
          });
        }
        if (targetStudent) {
          const lockRec = getClassLockRecordServer(tenantDb, targetStudent.kelas, targetStudent.paralel);
          if (lockRec) {
            return res.status(423).json({
              status: "error",
              code: "CLASS_LOCKED",
              message: `Absensi & catatan Kelas ${normalizeKelasRomanServer(targetStudent.kelas)}${targetStudent.paralel ? `-${targetStudent.paralel}` : ""} sudah dikunci oleh ${lockRec.lockedBy}.`
            });
          }
        }
        if (entry === null) {
          delete tenantDb.absen[studentId];
          appliedDelta.absen[studentId] = null;
        } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          const prev = tenantDb.absen[studentId] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
          const rawEntry = entry as Record<string, any>;
          const parseAbsenDays = (field: "sakit" | "izin" | "alfa", val: any, fallback: number): { ok: true; value: number } | { ok: false; error: string } => {
            if (val === undefined) return { ok: true, value: fallback };
            const n = Number(val);
            if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 365) {
              return { ok: false, error: `Jumlah hari absensi (${field}) tidak valid (${String(val)}). Harus angka bulat 0 sampai 365.` };
            }
            return { ok: true, value: n };
          };
          const sCheck = parseAbsenDays("sakit", rawEntry.sakit, prev.sakit || 0);
          if (sCheck.ok === false) return res.status(400).json({ status: "error", message: sCheck.error });
          const iCheck = parseAbsenDays("izin", rawEntry.izin, prev.izin || 0);
          if (iCheck.ok === false) return res.status(400).json({ status: "error", message: iCheck.error });
          const aCheck = parseAbsenDays("alfa", rawEntry.alfa, prev.alfa || 0);
          if (aCheck.ok === false) return res.status(400).json({ status: "error", message: aCheck.error });

          const mergedEntry = {
            sakit: sCheck.value,
            izin: iCheck.value,
            alfa: aCheck.value,
            catatan: rawEntry.catatan !== undefined ? String(rawEntry.catatan).slice(0, 1500) : (prev.catatan || "")
          };
          tenantDb.absen[studentId] = mergedEntry;
          appliedDelta.absen[studentId] = mergedEntry;
        }
      }
    }

    if (delta.siswaEkstra && typeof delta.siswaEkstra === "object" && !Array.isArray(delta.siswaEkstra)) {
      appliedDelta.siswaEkstra = {};
      for (const [k, v] of Object.entries(delta.siswaEkstra)) {
        const targetStudent = resolveStudentByKey(k);
        if (targetStudent && !isGuruAuthorizedForKelas(authUser, targetStudent.kelas, targetStudent.paralel)) {
          return res.status(403).json({
            status: "error",
            message: `Akses ditolak. Anda tidak berwenang mengubah data ekskul/kokurikuler kelas ${targetStudent.kelas}-${targetStudent.paralel}.`
          });
        }
        if (targetStudent) {
          const lockRec = getClassLockRecordServer(tenantDb, targetStudent.kelas, targetStudent.paralel);
          if (lockRec) {
            return res.status(423).json({
              status: "error",
              code: "CLASS_LOCKED",
              message: `Data ekskul/kokurikuler Kelas ${normalizeKelasRomanServer(targetStudent.kelas)}${targetStudent.paralel ? `-${targetStudent.paralel}` : ""} sudah dikunci oleh ${lockRec.lockedBy}.`
            });
          }
        }
        if (v === null || v === undefined) {
          delete tenantDb.siswaEkstra[k];
          appliedDelta.siswaEkstra[k] = null;
        } else {
          const valStr = String(v).slice(0, 1000);
          tenantDb.siswaEkstra[k] = valStr;
          appliedDelta.siswaEkstra[k] = valStr;
        }
      }
    }

    if (delta.kokurikuler && typeof delta.kokurikuler === "object" && !Array.isArray(delta.kokurikuler)) {
      if (!tenantDb.kokurikuler) tenantDb.kokurikuler = { dimsByKelas: {}, kaihByKelas: {} };
      appliedDelta.kokurikuler = {};
      const checkKokurikulerClassKey = (k: string) => {
        const clsPart = String(k || "").split("_")[0];
        return !clsPart || isGuruAuthorizedForKelas(authUser, clsPart);
      };
      const kokurikulerMapFields = [
        "dimsByKelas",
        "kaihByKelas",
        "caraByKelas",
        "selectedTemaIdsByKelas",
        "selectedTemaG7ByKelas",
        "customTemasByKelas",
        "caraLainnyaTemasByKelas",
        "temaDimensiByKelas"
      ] as const;
      for (const field of kokurikulerMapFields) {
        const patchObj = delta.kokurikuler[field];
        if (patchObj && typeof patchObj === "object" && !Array.isArray(patchObj)) {
          for (const k of Object.keys(patchObj)) {
            if (!checkKokurikulerClassKey(k)) {
              return res.status(403).json({ status: "error", message: "Tidak berwenang mengubah kokurikuler kelas lain." });
            }
          }
          tenantDb.kokurikuler[field] = {
            ...(tenantDb.kokurikuler[field] || {}),
            ...patchObj
          };
          appliedDelta.kokurikuler[field] = patchObj;
        }
      }
    }

    if (delta.bobotRapor && typeof delta.bobotRapor === "object" && !Array.isArray(delta.bobotRapor)) {
      if (!isAdmin) {
        return res.status(403).json({ status: "error", message: "Pengaturan Bobot Nilai Rapor sekolah hanya dapat diubah oleh Administrator." });
      }
      const rawSumatif = Number(delta.bobotRapor.bobotSumatif);
      if (Number.isFinite(rawSumatif)) {
        const clampedSumatif = Math.max(0, Math.min(100, Math.round(rawSumatif)));
        const nextBobot = { bobotSumatif: clampedSumatif, bobotSas: 100 - clampedSumatif };
        tenantDb.bobotRapor = nextBobot;
        appliedDelta.bobotRapor = nextBobot;
      }
    }

    if (delta.gradSettings && typeof delta.gradSettings === "object" && !Array.isArray(delta.gradSettings)) {
      if (!isAdmin && !isGuruAuthorizedForKelas(authUser, "VI")) {
        return res.status(403).json({ status: "error", message: "Pengaturan Kelulusan Kelas VI hanya untuk Admin atau Guru Kelas VI." });
      }
      const prevGrad = tenantDb.gradSettings || createInitialServerDb().gradSettings;
      const bRapor = Number.isFinite(Number(delta.gradSettings.bobotRapor))
        ? Math.max(0, Math.min(100, Math.round(Number(delta.gradSettings.bobotRapor))))
        : prevGrad.bobotRapor;
      tenantDb.gradSettings = {
        bobotRapor: bRapor,
        bobotAsaj: 100 - bRapor,
        tglSertifikatKarakter: String(delta.gradSettings.tglSertifikatKarakter ?? prevGrad.tglSertifikatKarakter).slice(0, 80),
        tglKelulusan: String(delta.gradSettings.tglKelulusan ?? prevGrad.tglKelulusan).slice(0, 80),
        tglIjazah: String(delta.gradSettings.tglIjazah ?? prevGrad.tglIjazah).slice(0, 80)
      };
      appliedDelta.gradSettings = tenantDb.gradSettings;
    }

    if (delta.gradMetadata && typeof delta.gradMetadata === "object" && !Array.isArray(delta.gradMetadata)) {
      if (!tenantDb.gradMetadata) tenantDb.gradMetadata = {};
      appliedDelta.gradMetadata = {};
      for (const [sid, meta] of Object.entries(delta.gradMetadata)) {
        const targetStudent = siswaById.get(sid);
        if (targetStudent && !isGuruAuthorizedForKelas(authUser, targetStudent.kelas, targetStudent.paralel)) {
          return res.status(403).json({ status: "error", message: "Tidak berwenang mengubah nomor SKL/Ijazah kelas lain." });
        }
        if (meta && typeof meta === "object" && !Array.isArray(meta)) {
          const nextEntry = { ...(tenantDb.gradMetadata[sid] || {}), ...(meta as Record<string, any>) };
          tenantDb.gradMetadata[sid] = nextEntry;
          appliedDelta.gradMetadata[sid] = nextEntry;
        }
      }
    }

    if (delta.raporSettings && typeof delta.raporSettings === "object" && !Array.isArray(delta.raporSettings)) {
      if (!tenantDb.raporSettings) tenantDb.raporSettings = createInitialServerDb().raporSettings;
      const nextRaporDelta: any = {};
      if (delta.raporSettings.tanggalCetak !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Tanggal cetak rapor sekolah hanya dapat diubah oleh Administrator." });
        tenantDb.raporSettings.tanggalCetak = String(delta.raporSettings.tanggalCetak || "").slice(0, 40);
        nextRaporDelta.tanggalCetak = tenantDb.raporSettings.tanggalCetak;
      }
      if (delta.raporSettings.tempatCetak !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Tempat cetak rapor sekolah hanya dapat diubah oleh Administrator." });
        tenantDb.raporSettings.tempatCetak = String(delta.raporSettings.tempatCetak || "").slice(0, 80);
        nextRaporDelta.tempatCetak = tenantDb.raporSettings.tempatCetak;
      }
      if (delta.raporSettings.customLogoUrl !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Logo rapor sekolah hanya dapat diubah oleh Administrator." });
        const logoStr = String(delta.raporSettings.customLogoUrl || "");
        if (logoStr && !logoStr.startsWith("data:image/")) {
          return res.status(400).json({ status: "error", message: "Format gambar logo tidak valid." });
        }
        tenantDb.raporSettings.customLogoUrl = logoStr.slice(0, 3_000_000);
        nextRaporDelta.customLogoUrl = tenantDb.raporSettings.customLogoUrl;
      }
      if (delta.raporSettings.paperSize !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Ukuran kertas rapor hanya dapat diubah oleh Administrator." });
        tenantDb.raporSettings.paperSize = delta.raporSettings.paperSize === "f4" ? "f4" : "a4";
        nextRaporDelta.paperSize = tenantDb.raporSettings.paperSize;
      }
      if (delta.raporSettings.marginMm !== undefined && delta.raporSettings.marginMm && typeof delta.raporSettings.marginMm === "object") {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Margin cetak rapor hanya dapat diubah oleh Administrator." });
        const m = delta.raporSettings.marginMm;
        const clampM = (val: any, def: number) => {
          const n = Number(val);
          return Number.isFinite(n) ? Math.max(5, Math.min(35, Math.round(n))) : def;
        };
        const nextM = {
          top: clampM(m.top, 12),
          right: clampM(m.right, 12),
          bottom: clampM(m.bottom, 12),
          left: clampM(m.left, 12)
        };
        tenantDb.raporSettings.marginMm = nextM;
        nextRaporDelta.marginMm = nextM;
      }
      if (delta.raporSettings.showQrVerification !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Pengaturan QR verifikasi hanya dapat diubah oleh Administrator." });
        tenantDb.raporSettings.showQrVerification = Boolean(delta.raporSettings.showQrVerification);
        nextRaporDelta.showQrVerification = tenantDb.raporSettings.showQrVerification;
      }
      if (delta.raporSettings.ttdKepsekUrl !== undefined) {
        if (!isAdmin) return res.status(403).json({ status: "error", message: "Tanda tangan Kepala Sekolah hanya dapat diubah oleh Administrator." });
        const ttdStr = String(delta.raporSettings.ttdKepsekUrl || "");
        if (ttdStr && !ttdStr.startsWith("data:image/")) {
          return res.status(400).json({ status: "error", message: "Format gambar tanda tangan tidak valid." });
        }
        tenantDb.raporSettings.ttdKepsekUrl = ttdStr.slice(0, 1_500_000);
        nextRaporDelta.ttdKepsekUrl = tenantDb.raporSettings.ttdKepsekUrl;
      }
      if (delta.raporSettings.ttdWaliByKelas && typeof delta.raporSettings.ttdWaliByKelas === "object" && !Array.isArray(delta.raporSettings.ttdWaliByKelas)) {
        if (!tenantDb.raporSettings.ttdWaliByKelas) tenantDb.raporSettings.ttdWaliByKelas = {};
        nextRaporDelta.ttdWaliByKelas = {};
        for (const [kKey, val] of Object.entries(delta.raporSettings.ttdWaliByKelas)) {
          const [clsPart, parPart] = String(kKey).split("_");
          if (clsPart && !isGuruAuthorizedForKelas(authUser, clsPart, parPart, tenantDb)) {
            return res.status(403).json({ status: "error", message: `Tidak berwenang mengubah tanda tangan wali kelas ${clsPart}.` });
          }
          if (val === null || val === undefined || val === "") {
            delete tenantDb.raporSettings.ttdWaliByKelas[kKey];
            nextRaporDelta.ttdWaliByKelas[kKey] = null;
          } else {
            const sVal = String(val);
            if (!sVal.startsWith("data:image/")) {
              return res.status(400).json({ status: "error", message: "Format gambar tanda tangan wali kelas tidak valid." });
            }
            const sliced = sVal.slice(0, 1_500_000);
            tenantDb.raporSettings.ttdWaliByKelas[kKey] = sliced;
            nextRaporDelta.ttdWaliByKelas[kKey] = sliced;
          }
        }
      }
      for (const mapField of ["keputusanBySiswa", "catatanOverrides", "kokurikulerOverrides", "deskripsiOverrides"] as const) {
        const incomingMap = delta.raporSettings[mapField];
        if (incomingMap && typeof incomingMap === "object" && !Array.isArray(incomingMap)) {
          if (!tenantDb.raporSettings[mapField]) tenantDb.raporSettings[mapField] = {};
          nextRaporDelta[mapField] = {};
          for (const [sid, val] of Object.entries(incomingMap)) {
            let targetStudent = siswaById.get(sid);
            if (!targetStudent && mapField === "deskripsiOverrides") {
              // Key format: `${termKey}__${siswaId}__${mapelId}` or `${siswaId}_${mapelId}`
              const parts = String(sid).split("__");
              if (parts.length >= 3) {
                targetStudent = siswaById.get(parts[1]);
              } else {
                targetStudent = resolveStudentByKey(sid) || undefined;
              }
            }
            if (targetStudent && !isGuruAuthorizedForKelas(authUser, targetStudent.kelas, targetStudent.paralel, tenantDb)) {
              return res.status(403).json({ status: "error", message: `Tidak berwenang mengubah pengaturan rapor siswa kelas ${targetStudent.kelas}.` });
            }
            if (val === null || val === undefined) {
              delete tenantDb.raporSettings[mapField][sid];
              nextRaporDelta[mapField][sid] = null;
            } else {
              const sVal = String(val).slice(0, 2000);
              tenantDb.raporSettings[mapField][sid] = sVal;
              nextRaporDelta[mapField][sid] = sVal;
            }
          }
        }
      }
      if (Object.keys(nextRaporDelta).length > 0) {
        appliedDelta.raporSettings = nextRaporDelta;
      }
    }

    if (delta.katrolBackups && typeof delta.katrolBackups === "object" && !Array.isArray(delta.katrolBackups)) {
      if (!tenantDb.katrolBackups || typeof tenantDb.katrolBackups !== "object") {
        tenantDb.katrolBackups = {};
      }
      appliedDelta.katrolBackups = {};
      for (const [bKey, bVal] of Object.entries(delta.katrolBackups)) {
        if (bVal === null) {
          delete tenantDb.katrolBackups[bKey];
          appliedDelta.katrolBackups[bKey] = null;
        } else if (bVal && typeof bVal === "object" && !Array.isArray(bVal)) {
          const rec = bVal as Record<string, any>;
          if (rec.entries && typeof rec.entries === "object" && !Array.isArray(rec.entries)) {
            const cleanRec = {
              savedAt: Number.isFinite(Number(rec.savedAt)) ? Number(rec.savedAt) : Date.now(),
              studentCount: Number.isFinite(Number(rec.studentCount)) ? Number(rec.studentCount) : 0,
              entries: rec.entries
            };
            tenantDb.katrolBackups[bKey] = cleanRec;
            appliedDelta.katrolBackups[bKey] = cleanRec;
          }
        }
      }
    }

    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = Date.now();

    const changeEvent = {
      revision: tenantDb.revision,
      delta: appliedDelta,
      senderId,
      actor: authUser.nama,
      updatedAt: tenantDb.updatedAt
    };
    tenant.changeLog.push(changeEvent);
    if (tenant.changeLog.length > 500) {
      tenant.changeLog.splice(0, tenant.changeLog.length - 500);
    }

    store.schedulePersist(tenant);
    broadcastMessage(tenant.schoolId, { type: "delta", ...changeEvent, sourceDb: tenantDb });

    res.json({
      status: "success",
      revision: tenantDb.revision,
      updatedAt: tenantDb.updatedAt
    });
  });

  // API - Full Sync State (Admin controls master school/guru/siswa/mapel/bobot/force-sync; Guru can sync TP & class-scoped records)
  app.post("/api/sync", requireAuth, requireNonMurid, (req, res) => {
    const clientData = req.body;
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    if (!clientData || typeof clientData !== "object" || Array.isArray(clientData)) {
      return res.status(400).json({ status: "error", message: "Payload sinkronisasi tidak valid." });
    }

    const clientRevision = typeof clientData.revision === "number" ? clientData.revision : 0;
    const isForce = req.query.force === "true";

    if (isForce && authUser.role !== "admin") {
      return res.status(403).json({
        status: "error",
        message: "Force Push master database hanya diperbolehkan untuk Administrator."
      });
    }

    // Revision-based conflict resolution (immune to client clock skew)
    if (clientRevision < (tenantDb.revision || 1) && !isForce) {
      return res.status(200).json({
        status: "conflict",
        message: "Server memiliki revisi data yang lebih baru. Silakan selesaikan konflik atau muat ulang dari cloud.",
        data: buildSanitizedDbPayload(tenantDb)
      });
    }

    const isAdmin = authUser.role === "admin";
    if (!isAdmin && !isForce) {
      const wipingTp = Array.isArray(clientData.tp) && clientData.tp.length === 0 && Array.isArray(tenantDb.tp) && tenantDb.tp.length > 0;
      const wipingEkstra = Array.isArray(clientData.ekstra) && clientData.ekstra.length === 0 && Array.isArray(tenantDb.ekstra) && tenantDb.ekstra.length > 0;
      if (wipingTp || wipingEkstra) {
        return res.status(403).json({
          status: "error",
          message: "Penghapusan massal seluruh data sekolah hanya diperbolehkan untuk Administrator."
        });
      }
    }

    // Merge kelas-scoped Siswa mutations safely if Guru edits a student in their own class
    let nextSiswa = tenantDb.siswa;
    if (isAdmin && Array.isArray(clientData.siswa)) {
      nextSiswa = clientData.siswa;
    } else if (!isAdmin && Array.isArray(clientData.siswa)) {
      const existingById = new Map((Array.isArray(tenantDb.siswa) ? tenantDb.siswa : []).map((s: any) => [String(s?.id), s]));
      const merged: any[] = [];
      for (const s of (Array.isArray(tenantDb.siswa) ? tenantDb.siswa : [])) {
        if (!s) continue;
        const fromClient = clientData.siswa.find((cs: any) => cs && String(cs.id) === String(s.id));
        if (fromClient && isGuruAuthorizedForKelas(authUser, s.kelas, s.paralel)) {
          merged.push(fromClient);
        } else {
          merged.push(s);
        }
      }
      for (const cs of clientData.siswa) {
        if (cs && cs.id && !existingById.has(String(cs.id)) && isGuruAuthorizedForKelas(authUser, cs.kelas, cs.paralel)) {
          merged.push(cs);
        }
      }
      nextSiswa = merged;
    }

    // Isolate TP edits per authorized class & mapel when non-admin Guru performs full sync
    let nextTp = tenantDb.tp;
    if (isAdmin && Array.isArray(clientData.tp)) {
      nextTp = clientData.tp;
    } else if (!isAdmin && Array.isArray(clientData.tp)) {
      const preservedUnauthorizedTp = (Array.isArray(tenantDb.tp) ? tenantDb.tp : []).filter(
        (t: any) =>
          t &&
          (!isGuruAuthorizedForKelas(authUser, t.kelas, undefined, tenantDb) ||
            !isGuruAuthorizedForMapel(authUser, String(t.mapelId || ""), tenantDb))
      );
      const clientAuthorizedTp = clientData.tp.filter(
        (t: any) =>
          t &&
          typeof t === "object" &&
          isGuruAuthorizedForKelas(authUser, t.kelas, undefined, tenantDb) &&
          isGuruAuthorizedForMapel(authUser, String(t.mapelId || ""), tenantDb)
      );
      nextTp = [...preservedUnauthorizedTp, ...clientAuthorizedTp];
    }

    const nextRevision = (tenantDb.revision || 1) + 1;
    tenant.db = {
      sekolah: isAdmin && clientData.sekolah ? clientData.sekolah : tenantDb.sekolah,
      guru: isAdmin && Array.isArray(clientData.guru) ? clientData.guru : tenantDb.guru,
      siswa: sortStudentsAlphabetically(Array.isArray(nextSiswa) ? nextSiswa : []),
      mapel: isAdmin && Array.isArray(clientData.mapel) ? clientData.mapel : tenantDb.mapel,
      tp: nextTp,
      nilai: isAdmin && clientData.nilai && typeof clientData.nilai === "object" && !Array.isArray(clientData.nilai) ? clientData.nilai : tenantDb.nilai,
      absen: isAdmin && clientData.absen && typeof clientData.absen === "object" && !Array.isArray(clientData.absen) ? clientData.absen : tenantDb.absen,
      ekstra: isAdmin && Array.isArray(clientData.ekstra) ? clientData.ekstra : tenantDb.ekstra,
      siswaEkstra: isAdmin && clientData.siswaEkstra && typeof clientData.siswaEkstra === "object" && !Array.isArray(clientData.siswaEkstra) ? clientData.siswaEkstra : tenantDb.siswaEkstra,
      kokurikuler: isAdmin && clientData.kokurikuler && typeof clientData.kokurikuler === "object" ? clientData.kokurikuler : (tenantDb.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} }),
      bobotRapor: (() => {
        if (!isAdmin) return tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 };
        const raw = clientData.bobotRapor;
        if (raw && typeof raw === "object" && Number.isFinite(Number(raw.bobotSumatif))) {
          const clamped = Math.max(0, Math.min(100, Math.round(Number(raw.bobotSumatif))));
          return { bobotSumatif: clamped, bobotSas: 100 - clamped };
        }
        return tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 };
      })(),
      gradSettings: isAdmin && clientData.gradSettings && typeof clientData.gradSettings === "object" ? clientData.gradSettings : (tenantDb.gradSettings || createInitialServerDb().gradSettings),
      gradMetadata: isAdmin && clientData.gradMetadata && typeof clientData.gradMetadata === "object" ? clientData.gradMetadata : (tenantDb.gradMetadata || {}),
      raporSettings: isAdmin && clientData.raporSettings && typeof clientData.raporSettings === "object" ? clientData.raporSettings : (tenantDb.raporSettings || createInitialServerDb().raporSettings),
      katrolBackups: isAdmin && clientData.katrolBackups && typeof clientData.katrolBackups === "object" && !Array.isArray(clientData.katrolBackups)
        ? clientData.katrolBackups
        : (tenantDb.katrolBackups || {}),
      classLocks: tenantDb.classLocks || {},
      nilaiAuditLogs: Array.isArray(tenantDb.nilaiAuditLogs) ? tenantDb.nilaiAuditLogs : [],
      dapodikSyncState:
        isAdmin && clientData.dapodikSyncState && typeof clientData.dapodikSyncState === "object" && !Array.isArray(clientData.dapodikSyncState)
          ? {
              matevSent: clientData.dapodikSyncState.matevSent || {},
              nilaiSent: clientData.dapodikSyncState.nilaiSent || {},
              lastPushAt: clientData.dapodikSyncState.lastPushAt,
              lastPushSummary: clientData.dapodikSyncState.lastPushSummary
            }
          : (tenantDb.dapodikSyncState || { matevSent: {}, nilaiSent: {} }),
      academicArchives:
        isAdmin && clientData.academicArchives && typeof clientData.academicArchives === "object" && !Array.isArray(clientData.academicArchives)
          ? clientData.academicArchives
          : (tenantDb.academicArchives || {}),
      lastAcademicPromotion: tenantDb.lastAcademicPromotion,
      auth: tenantDb.auth,
      revision: nextRevision,
      updatedAt: Date.now()
    };

    if (isAdmin && Array.isArray(clientData.guru) && tenant.db.auth?.guruPasswords) {
      const validGuruIds = new Set((tenant.db.guru || []).map((g: any) => String(g?.id || "")));
      for (const gid of Object.keys(tenant.db.auth.guruPasswords)) {
        if (!validGuruIds.has(gid)) {
          delete tenant.db.auth.guruPasswords[gid];
        }
      }
    }

    tenant.changeLog.length = 0; // Reset delta history after full snapshot sync
    store.schedulePersist(tenant);
    const sanitizedAfterSync = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, {
      type: "full_sync",
      data: sanitizedAfterSync,
      senderId: clientData.senderId
    });

    res.json({
      status: "success",
      message: "Sync berhasil",
      data: sanitizedAfterSync
    });
  });

  // API - Academic Term Archive, Semester Transition, & Grade Promotion (Admin only)
  app.post("/api/academic/transition", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const { action, targetTahunPelajaran, targetSemester, targetTermKey, keepTp, promoteStudents } = req.body || {};

    if (!tenantDb.academicArchives || typeof tenantDb.academicArchives !== "object" || Array.isArray(tenantDb.academicArchives)) {
      tenantDb.academicArchives = {};
    }

    const currentTapel = String(tenantDb?.sekolah?.tahunPelajaran || "2025/2026").trim();
    const currentSem = normalizeSemesterLabelServer(tenantDb?.sekolah?.semester);
    const currentKey = buildAcademicTermKeyServer(currentTapel, currentSem);
    const currentSnapshot = buildTermArchiveSnapshot(tenantDb);
    let message = "";

    if (action === "archive_current") {
      tenantDb.academicArchives[currentKey] = currentSnapshot;
      message = `Arsip TA ${currentTapel} Semester ${currentSem} berhasil disimpan.`;
    } else if (action === "next_semester") {
      tenantDb.academicArchives[currentKey] = currentSnapshot;
      const nextSem = targetSemester
        ? normalizeSemesterLabelServer(String(targetSemester))
        : (normalizeSemesterDigitServer(currentSem) === "1" ? "2 (Genap)" : "1 (Ganjil)");
      const targetKey = buildAcademicTermKeyServer(currentTapel, nextSem);
      const existingTarget = tenantDb.academicArchives[targetKey];

      if (existingTarget) {
        tenantDb.sekolah.tahunPelajaran = existingTarget.tahunPelajaran || currentTapel;
        tenantDb.sekolah.semester = normalizeSemesterLabelServer(existingTarget.semester || nextSem);
        tenantDb.guru = deepCloneJson(existingTarget.guru || []);
        tenantDb.siswa = deepCloneJson(existingTarget.siswa || []);
        tenantDb.mapel = deepCloneJson(existingTarget.mapel || tenantDb.mapel || []);
        tenantDb.tp = deepCloneJson(existingTarget.tp || []);
        tenantDb.nilai = deepCloneJson(existingTarget.nilai || {});
        tenantDb.absen = deepCloneJson(existingTarget.absen || {});
        tenantDb.ekstra = deepCloneJson(existingTarget.ekstra || tenantDb.ekstra || []);
        tenantDb.siswaEkstra = deepCloneJson(existingTarget.siswaEkstra || {});
        tenantDb.kokurikuler = deepCloneJson(existingTarget.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} });
        tenantDb.bobotRapor = deepCloneJson(existingTarget.bobotRapor || tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 });
        tenantDb.raporSettings = {
          ...(tenantDb.raporSettings || {}),
          ...(existingTarget.raporSettings ? deepCloneJson(existingTarget.raporSettings) : {})
        };
        tenantDb.katrolBackups = deepCloneJson(existingTarget.katrolBackups || {});
        tenantDb.classLocks = deepCloneJson(existingTarget.classLocks || {});
        tenantDb.dapodikSyncState = deepCloneJson(existingTarget.dapodikSyncState || { matevSent: {}, nilaiSent: {} });
        message = `Periode TA ${currentTapel} Semester ${currentSem} diarsipkan dan beralih ke data tersimpan Semester ${nextSem}.`;
      } else {
        tenantDb.sekolah.semester = nextSem;
        tenantDb.nilai = {};
        tenantDb.absen = {};
        tenantDb.siswaEkstra = {};
        tenantDb.katrolBackups = {};
        tenantDb.classLocks = {};
        tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
        const currentSemDigit = normalizeSemesterDigitServer(currentSem);
        const nextSemDigit = normalizeSemesterDigitServer(nextSem);
        const normalizedTPs = (Array.isArray(tenantDb.tp) ? tenantDb.tp : []).map((t: any) =>
          t && typeof t === "object"
            ? { ...t, semester: normalizeSemesterDigitServer(t.semester || currentSemDigit) }
            : t
        );
        const otherSemTPs = normalizedTPs.filter((t: any) => t && t.semester !== nextSemDigit);
        if (keepTp === true) {
          const clonedForNextSem = normalizedTPs
            .filter((t: any) => t && t.semester === currentSemDigit)
            .map((t: any) => ({
              ...t,
              id: `tp_${Math.random().toString(36).slice(2, 11)}`,
              semester: nextSemDigit
            }));
          tenantDb.tp = [...otherSemTPs, ...clonedForNextSem];
        } else {
          tenantDb.tp = otherSemTPs;
        }
        tenantDb.raporSettings = {
          ...(tenantDb.raporSettings || {}),
          keputusanBySiswa: {},
          catatanOverrides: {},
          kokurikulerOverrides: {},
          deskripsiOverrides: {}
        };
        message = `TA ${currentTapel} Semester ${currentSem} berhasil diarsipkan. Periode aktif sekarang: Semester ${nextSem}.`;
      }
    } else if (action === "promote_year") {
      const rawNextTapel = targetTahunPelajaran !== undefined
        ? String(targetTahunPelajaran).trim()
        : getNextTapelServer(currentTapel);
      const tapelMatch = rawNextTapel.match(/^(\d{4})\/(\d{4})$/);
      const y1 = tapelMatch ? parseInt(tapelMatch[1], 10) : NaN;
      const y2 = tapelMatch ? parseInt(tapelMatch[2], 10) : NaN;
      if (!tapelMatch || !Number.isFinite(y1) || !Number.isFinite(y2) || y1 < 2000 || y1 > 2100 || y2 !== y1 + 1) {
        return res.status(400).json({
          status: "error",
          message: "Format Tahun Pelajaran tujuan tidak valid. Gunakan format YYYY/YYYY berurutan (contoh: 2026/2027)."
        });
      }
      if (rawNextTapel === currentTapel) {
        return res.status(400).json({
          status: "error",
          message: "Tahun Pelajaran tujuan harus berbeda dari Tahun Pelajaran aktif saat ini."
        });
      }
      tenantDb.academicArchives[currentKey] = currentSnapshot;
      const nextTapel = rawNextTapel;
      const nextSem = "1 (Ganjil)";
      const targetKey = buildAcademicTermKeyServer(nextTapel, nextSem);
      const existingTarget = tenantDb.academicArchives[targetKey];

      if (existingTarget) {
        tenantDb.sekolah.tahunPelajaran = existingTarget.tahunPelajaran || nextTapel;
        tenantDb.sekolah.semester = normalizeSemesterLabelServer(existingTarget.semester || nextSem);
        tenantDb.guru = deepCloneJson(existingTarget.guru || []);
        tenantDb.siswa = deepCloneJson(existingTarget.siswa || []);
        tenantDb.mapel = deepCloneJson(existingTarget.mapel || tenantDb.mapel || []);
        tenantDb.tp = deepCloneJson(existingTarget.tp || []);
        tenantDb.nilai = deepCloneJson(existingTarget.nilai || {});
        tenantDb.absen = deepCloneJson(existingTarget.absen || {});
        tenantDb.ekstra = deepCloneJson(existingTarget.ekstra || tenantDb.ekstra || []);
        tenantDb.siswaEkstra = deepCloneJson(existingTarget.siswaEkstra || {});
        tenantDb.kokurikuler = deepCloneJson(existingTarget.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} });
        tenantDb.bobotRapor = deepCloneJson(existingTarget.bobotRapor || tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 });
        tenantDb.raporSettings = {
          ...(tenantDb.raporSettings || {}),
          ...(existingTarget.raporSettings ? deepCloneJson(existingTarget.raporSettings) : {})
        };
        tenantDb.katrolBackups = deepCloneJson(existingTarget.katrolBackups || {});
        tenantDb.dapodikSyncState = deepCloneJson(existingTarget.dapodikSyncState || { matevSent: {}, nilaiSent: {} });
        message = `Periode aktif dipindahkan ke data tersimpan TA ${nextTapel} Semester ${nextSem}.`;
      } else {
        const keputusanMap = (tenantDb.raporSettings?.keputusanBySiswa && typeof tenantDb.raporSettings.keputusanBySiswa === "object")
          ? tenantDb.raporSettings.keputusanBySiswa
          : {};
        let promotedCount = 0;
        let graduatedCount = 0;
        let retainedCount = 0;
        const promotionRecords: Record<string, any> = {};

        if (promoteStudents !== false && Array.isArray(tenantDb.siswa)) {
          tenantDb.siswa = tenantDb.siswa.map((s: any) => {
            if (!s) return s;
            const normKelas = normalizeKelasRomanServer(s.kelas);
            const curStatus = String(s.statusSiswa || "Aktif");
            if (curStatus === "Mutasi" || curStatus === "Lulus" || normKelas === "LULUS") {
              return s;
            }
            const keputusan = String(keputusanMap[s.id] || "").toLowerCase();
            if (keputusan.includes("tinggal")) {
              retainedCount++;
              return { ...s, statusSiswa: "Aktif" };
            }
            const nextKelas = promoteKelasRomanServer(normKelas);
            if (nextKelas === "LULUS") {
              graduatedCount++;
              promotionRecords[s.id] = {
                siswaId: String(s.id),
                nama: String(s.nama || ""),
                nis: String(s.nis || ""),
                nisn: String(s.nisn || ""),
                paralel: String(s.paralel || ""),
                prevKelas: normKelas,
                nextKelas: "LULUS",
                prevStatusSiswa: curStatus,
                nextStatusSiswa: "Lulus",
                prevTahunLulus: s.tahunLulus ? String(s.tahunLulus) : undefined,
                type: "graduated",
                reverted: false
              };
              return {
                ...s,
                kelas: "LULUS",
                statusSiswa: "Lulus",
                tahunLulus: currentTapel
              };
            }
            promotedCount++;
            if (nextKelas !== normKelas) {
              promotionRecords[s.id] = {
                siswaId: String(s.id),
                nama: String(s.nama || ""),
                nis: String(s.nis || ""),
                nisn: String(s.nisn || ""),
                paralel: String(s.paralel || ""),
                prevKelas: normKelas,
                nextKelas,
                prevStatusSiswa: curStatus,
                nextStatusSiswa: "Aktif",
                prevTahunLulus: s.tahunLulus ? String(s.tahunLulus) : undefined,
                type: "promoted",
                reverted: false
              };
            }
            return {
              ...s,
              kelas: nextKelas,
              statusSiswa: "Aktif"
            };
          });
        }

        if (Object.keys(promotionRecords).length > 0) {
          tenantDb.lastAcademicPromotion = {
            sourceTermKey: currentKey,
            sourceTapel: currentTapel,
            targetTermKey: targetKey,
            targetTapel: nextTapel,
            promotedAt: Date.now(),
            promotedBy: String((req as any).authUser?.nama || (req as any).authUser?.username || "Admin"),
            records: promotionRecords
          };
        } else {
          tenantDb.lastAcademicPromotion = undefined;
        }

        tenantDb.sekolah.tahunPelajaran = nextTapel;
        tenantDb.sekolah.semester = nextSem;
        tenantDb.nilai = {};
        tenantDb.absen = {};
        tenantDb.siswaEkstra = {};
        tenantDb.katrolBackups = {};
        tenantDb.classLocks = {};
        tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
        if (keepTp === true) {
          const currentSemDigit = normalizeSemesterDigitServer(currentSem);
          tenantDb.tp = (Array.isArray(tenantDb.tp) ? tenantDb.tp : [])
            .filter((t: any) => t && normalizeSemesterDigitServer(t.semester || currentSemDigit) === currentSemDigit)
            .map((t: any) => ({
              ...t,
              semester: "1"
            }));
        } else {
          tenantDb.tp = [];
        }
        tenantDb.raporSettings = {
          ...(tenantDb.raporSettings || {}),
          keputusanBySiswa: {},
          catatanOverrides: {},
          kokurikulerOverrides: {}
        };
        message = `Arsip ${currentTapel} disimpan. Tahun Ajaran baru ${nextTapel} Smt 1 aktif (${promotedCount} naik kelas, ${graduatedCount} lulus Kelas VI, ${retainedCount} tinggal kelas).`;
      }
    } else if (action === "switch_term") {
      const cleanTargetKey = String(targetTermKey || "").trim();
      const targetArchive = tenantDb.academicArchives[cleanTargetKey];
      if (!cleanTargetKey || !targetArchive) {
        return res.status(404).json({ status: "error", message: "Arsip semester/tahun ajaran tujuan tidak ditemukan." });
      }
      if (cleanTargetKey !== currentKey) {
        tenantDb.academicArchives[currentKey] = currentSnapshot;
      }
      tenantDb.sekolah.tahunPelajaran = targetArchive.tahunPelajaran || currentTapel;
      tenantDb.sekolah.semester = normalizeSemesterLabelServer(targetArchive.semester);
      tenantDb.guru = deepCloneJson(targetArchive.guru || []);
      tenantDb.siswa = deepCloneJson(targetArchive.siswa || []);
      tenantDb.mapel = deepCloneJson(targetArchive.mapel || tenantDb.mapel || []);
      tenantDb.tp = deepCloneJson(targetArchive.tp || []);
      tenantDb.nilai = deepCloneJson(targetArchive.nilai || {});
      tenantDb.absen = deepCloneJson(targetArchive.absen || {});
      tenantDb.ekstra = deepCloneJson(targetArchive.ekstra || tenantDb.ekstra || []);
      tenantDb.siswaEkstra = deepCloneJson(targetArchive.siswaEkstra || {});
      tenantDb.kokurikuler = deepCloneJson(targetArchive.kokurikuler || { dimsByKelas: {}, kaihByKelas: {} });
      tenantDb.bobotRapor = deepCloneJson(targetArchive.bobotRapor || tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 });
      tenantDb.raporSettings = {
        ...(tenantDb.raporSettings || {}),
        ...(targetArchive.raporSettings ? deepCloneJson(targetArchive.raporSettings) : {})
      };
      tenantDb.katrolBackups = deepCloneJson(targetArchive.katrolBackups || {});
      tenantDb.dapodikSyncState = deepCloneJson(targetArchive.dapodikSyncState || { matevSent: {}, nilaiSent: {} });
      message = `Berhasil beralih ke periode aktif TA ${tenantDb.sekolah.tahunPelajaran} Semester ${tenantDb.sekolah.semester}.`;
    } else {
      return res.status(400).json({ status: "error", message: "Jenis transisi akademik tidak dikenali." });
    }

    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = Date.now();
    tenant.changeLog.length = 0;
    await store.flushTenant(tenant);

    const sanitizedAfter = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, {
      type: "full_sync",
      data: sanitizedAfter
    });
    return res.json({
      status: "success",
      message,
      data: sanitizedAfter
    });
  });

  // API - Revert or Reapply Auto-Graduation / Auto-Promotion for Specific Students (Admin only, New Academic Year only)
  app.post("/api/academic/revert-promotion", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;
    const promo = tenantDb?.lastAcademicPromotion;

    if (!promo || typeof promo !== "object" || !promo.records || typeof promo.records !== "object") {
      return res.status(400).json({
        status: "error",
        message: "Belum ada data kenaikan kelas / kelulusan otomatis dari Tahun Ajaran baru yang dapat dibatalkan."
      });
    }

    const activeTapel = String(tenantDb?.sekolah?.tahunPelajaran || "").trim();
    if (!activeTapel || activeTapel !== String(promo.targetTapel || "").trim()) {
      return res.status(400).json({
        status: "error",
        message: `Pembatalan lulus / naik kelas hanya berfungsi pada Tahun Ajaran baru (${promo.targetTapel}), bukan pada periode ${activeTapel || "-"}.`
      });
    }

    const rawIds = req.body?.siswaIds;
    const mode = req.body?.mode === "reapply" ? "reapply" : "revert";
    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 500) {
      return res.status(400).json({
        status: "error",
        message: "Pilih minimal 1 peserta didik (maksimal 500) yang akan diproses."
      });
    }

    const targetIds = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0 && id.length <= 120)
          .map((id) => id.trim())
      )
    );
    if (targetIds.length === 0) {
      return res.status(400).json({ status: "error", message: "ID peserta didik tidak valid." });
    }

    const validRecordsMap = promo.records as Record<string, any>;
    const targetIdSet = new Set(targetIds.filter((id) => Boolean(validRecordsMap[id])));
    if (targetIdSet.size === 0) {
      return res.status(404).json({
        status: "error",
        message: "Peserta didik yang dipilih tidak ditemukan dalam riwayat kelulusan/kenaikan kelas terbaru."
      });
    }

    let affectedCount = 0;
    const nowTs = Date.now();
    if (Array.isArray(tenantDb.siswa)) {
      tenantDb.siswa = tenantDb.siswa.map((s: any) => {
        if (!s || !targetIdSet.has(String(s.id))) return s;
        const rec = validRecordsMap[String(s.id)];
        if (!rec) return s;

        if (mode === "revert") {
          if (rec.reverted) return s;
          affectedCount++;
          rec.reverted = true;
          rec.revertedAt = nowTs;
          const updated: any = {
            ...s,
            kelas: rec.prevKelas,
            statusSiswa: rec.prevStatusSiswa || "Aktif"
          };
          if (rec.prevTahunLulus) {
            updated.tahunLulus = rec.prevTahunLulus;
          } else {
            delete updated.tahunLulus;
          }
          return updated;
        } else {
          if (!rec.reverted) return s;
          affectedCount++;
          rec.reverted = false;
          delete rec.revertedAt;
          const updated: any = {
            ...s,
            kelas: rec.nextKelas,
            statusSiswa: rec.nextStatusSiswa || (rec.nextKelas === "LULUS" ? "Lulus" : "Aktif")
          };
          if (rec.nextKelas === "LULUS") {
            updated.tahunLulus = promo.sourceTapel;
          } else {
            delete updated.tahunLulus;
          }
          return updated;
        }
      });
    }

    if (affectedCount === 0) {
      return res.status(400).json({
        status: "error",
        message:
          mode === "revert"
            ? "Status kelulusan / kenaikan kelas peserta didik tersebut sudah dibatalkan sebelumnya."
            : "Status kelulusan / kenaikan kelas peserta didik tersebut sudah aktif."
      });
    }

    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = nowTs;
    tenant.changeLog.length = 0;
    await store.flushTenant(tenant);

    const sanitizedAfter = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, {
      type: "full_sync",
      data: sanitizedAfter
    });

    const msg =
      mode === "revert"
        ? `${affectedCount} peserta didik berhasil dibatalkan status lulus/naik kelasnya dan dikembalikan ke kelas sebelumnya.`
        : `${affectedCount} peserta didik berhasil dipulihkan kembali status lulus/naik kelasnya.`;

    return res.json({
      status: "success",
      message: msg,
      affectedCount,
      data: sanitizedAfter
    });
  });

  // API - Reset DB to Initial Empty School State (Admin only)
  app.post("/api/reset", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const prevRevision = tenant.db.revision || 1;
    const prevAuth = tenant.db.auth;
    const prevSekolah = tenant.db.sekolah;
    const isDefaultSchool = tenant.schoolId === store.defaultSchoolId;
    const fresh = createInitialServerDb({
      npsn: isDefaultSchool ? "" : tenant.schoolId,
      namaSekolah: isDefaultSchool ? "" : prevSekolah?.namaSekolah,
      jenisSekolah: prevSekolah?.jenisSekolah,
      email: isDefaultSchool ? "" : prevSekolah?.email
    });
    fresh.auth = prevAuth || fresh.auth;
    fresh.revision = prevRevision + 1;
    fresh.updatedAt = Date.now();
    tenant.db = fresh;
    tenant.changeLog.length = 0;
    await store.flushTenant(tenant);
    const sanitizedReset = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, {
      type: "full_sync",
      data: sanitizedReset
    });
    res.json({
      status: "success",
      message: "Data server sekolah telah direset ke setelan awal.",
      data: sanitizedReset
    });
  });

  // API - Gemini AI Recommendation / Descriptive generator
  app.post("/api/gemini-saran", requireAuth, requireNonMurid, async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      const { studentName, classInfo, subjects, averageScore } = req.body || {};
      const cleanStudentName = String(studentName || "").trim();
      if (!cleanStudentName || cleanStudentName.length > 120) {
        return res.status(400).json({
          status: "error",
          message: "Nama siswa wajib diisi (maksimal 120 karakter)."
        });
      }
      const cleanClassInfo = String(classInfo || "").trim().slice(0, 120);
      const cleanAvg = Number.isFinite(Number(averageScore)) ? Number(averageScore).toFixed(1) : "0";
      const cleanSubjects = Array.isArray(subjects)
        ? subjects.slice(0, 20)
        : String(subjects || "").slice(0, 1500);

      if (!apiKey) {
        return res.json({
          saranWaliKelas: `${cleanStudentName} menunjukkan semangat belajar yang stabil. Pertahankan partisipasi aktif dalam diskusi kelas dan tingkatkan latihan soal secara konsisten.`,
          rekomendasiOrangTua: "Disarankan bagi orang tua untuk mendampingi belajar mandiri di rumah secara terjadwal serta memberikan apresiasi atas usahanya.",
          analisisKekuatan: "Siswa menonjol pada mata pelajaran konseptual dan diskusi kelas.",
          analisisHambatan: "Masih memerlukan bimbingan bertahap pada pemecahan masalah terstruktur."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
      const prompt = `Anda adalah seorang Guru Kelas Sekolah Dasar (SD) profesional di Indonesia yang menggunakan Kurikulum Merdeka.
Berikan rekomendasi rapor deskriptif dan saran perkembangan yang hangat, solutif, konstruktif, dan memotivasi untuk siswa berikut:
Nama Siswa: ${cleanStudentName}
Kelas: ${cleanClassInfo}
Rata-rata Nilai Akhir: ${cleanAvg}
Mata Pelajaran yang Diikuti & Deskripsi singkat pencapaian pembelajaran mereka:
${typeof cleanSubjects === "string" ? cleanSubjects : JSON.stringify(cleanSubjects, null, 2)}

Format respon harus berupa JSON murni dengan key persis seperti ini:
{
  "saranWaliKelas": "[Saran wali kelas di rapor]",
  "rekomendasiOrangTua": "[Saran khusus untuk orang tua di rumah]",
  "analisisKekuatan": "[Deskripsi mapel mana yang paling dikuasai dan alasannya]",
  "analisisHambatan": "[Deskripsi aspek di mana siswa masih perlu bimbingan atau tantangan belajar tambahan]"
}

Kembalikan HANYA objek JSON tersebut. Jangan berikan formatting markdown \`\`\`json atau teks apapun di luar JSON. Harus dalam Bahasa Indonesia yang formal namun ramah dan mendidik.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json'
        }
      });

      const responseText = response.text || "{}";
      const parsed = JSON.parse(responseText.trim());
      res.json(parsed);

    } catch (error: any) {
      console.error("Gemini Error:", error);
      res.status(502).json({
        status: "error",
        message: "Layanan AI sedang sibuk atau gagal merespons. Menggunakan saran lokal.",
        saranWaliKelas: "Siswa menunjukkan perkembangan yang baik dan berpartisipasi aktif dalam kegiatan belajar mengajar.",
        rekomendasiOrangTua: "Diharapkan orang tua memberikan dukungan belajar terarah di rumah melalui latihan harian mandiri.",
        analisisKekuatan: "Siswa menguasai kompetensi dasar dengan baik pada mata pelajaran yang berfokus pada materi konseptual.",
        analisisHambatan: "Siswa masih memerlukan pendampingan berkelanjutan untuk pendalaman materi lanjutan."
      });
    }
  });

  // In-memory multi-turn chat session store isolated per authenticated user & school
  interface RaporChatTurn {
    role: "user" | "model";
    text: string;
  }
  interface RaporChatSessionEntry {
    previousInteractionId?: string;
    turns: RaporChatTurn[];
    updatedAt: number;
  }
  const raporChatSessions = new Map<string, RaporChatSessionEntry>();
  const MAX_CHAT_SESSIONS = 300;
  const CHAT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

  const pruneRaporChatSessions = () => {
    const now = Date.now();
    for (const [k, v] of raporChatSessions.entries()) {
      if (now - v.updatedAt > CHAT_SESSION_TTL_MS) {
        raporChatSessions.delete(k);
      }
    }
    while (raporChatSessions.size > MAX_CHAT_SESSIONS) {
      const oldestKey = raporChatSessions.keys().next().value;
      if (!oldestKey) break;
      raporChatSessions.delete(oldestKey);
    }
  };

  // API - Class Lock / Unlock (Strictly Admin or Kepala Sekolah)
  app.post("/api/class-lock", requireAuth, requireNonMurid, (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;

    if (!isAdminOrKepsekServer(authUser, tenantDb)) {
      return res.status(403).json({
        status: "error",
        message: "Hanya Administrator atau Kepala Sekolah yang berwenang mengunci atau membuka kunci nilai kelas."
      });
    }

    const { kelas, paralel, locked, note } = req.body || {};
    const normKelas = normalizeKelasRomanServer(kelas);
    if (!ALL_MULTI_JENJANG_KELAS_SERVER.includes(normKelas)) {
      return res.status(400).json({ status: "error", message: "Jenjang kelas tidak valid (gunakan KB/A/B untuk PAUD/TK atau I–XII untuk SD–SMA/SMK)." });
    }
    const normParalel = normalizeParalelLockKeyServer(paralel);
    const termKey = getActiveTermKeyServer(tenantDb);
    const lockKey = buildClassLockKeyServer(termKey, normKelas, normParalel);

    if (!tenantDb.classLocks || typeof tenantDb.classLocks !== "object") {
      tenantDb.classLocks = {};
    }

    const now = Date.now();
    const shouldLock = Boolean(locked);
    const prevRec = tenantDb.classLocks[lockKey];
    const nextRec = shouldLock
      ? {
          locked: true,
          kelas: normKelas,
          paralel: normParalel,
          lockedAt: now,
          lockedBy: String(authUser.nama || authUser.username || "Admin").slice(0, 120),
          lockedByRole: isAdminOrKepsekServer(authUser, tenantDb)
            ? (authUser.role === "admin" ? "Administrator" : "Kepala Sekolah")
            : authUser.role,
          note: String(note || "").trim().slice(0, 300) || undefined
        }
      : {
          ...(prevRec || { kelas: normKelas, paralel: normParalel, lockedAt: now, lockedBy: "" }),
          locked: false,
          unlockedAt: now,
          unlockedBy: String(authUser.nama || authUser.username || "Admin").slice(0, 120),
          note: String(note || "").trim().slice(0, 300) || undefined
        };

    tenantDb.classLocks[lockKey] = nextRec;
    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = now;

    const changeEvent = {
      revision: tenantDb.revision,
      delta: { classLocks: { [lockKey]: nextRec } },
      senderId: typeof req.body?.senderId === "string" ? req.body.senderId : undefined,
      actor: authUser.nama,
      updatedAt: now
    };
    tenant.changeLog.push(changeEvent);
    if (tenant.changeLog.length > 500) {
      tenant.changeLog.splice(0, tenant.changeLog.length - 500);
    }

    store.schedulePersist(tenant);
    broadcastMessage(tenant.schoolId, { type: "delta", ...changeEvent, sourceDb: tenantDb });

    return res.json({
      status: "success",
      lockKey,
      lock: nextRec,
      revision: tenantDb.revision,
      message: shouldLock
        ? `Nilai Kelas ${normKelas}${normParalel !== "SEMUA" ? `-${normParalel}` : ""} berhasil disetujui dan dikunci.`
        : `Kunci nilai Kelas ${normKelas}${normParalel !== "SEMUA" ? `-${normParalel}` : ""} berhasil dibuka.`
    });
  });

  // API - Audit Log Perubahan Nilai (Admin/Kepsek see all, Guru sees authorized classes)
  app.get("/api/audit-logs", requireAuth, requireNonMurid, (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant.db;

    const rawLogs = Array.isArray(tenantDb.nilaiAuditLogs) ? tenantDb.nilaiAuditLogs : [];
    const kelasFilter = req.query.kelas ? normalizeKelasRomanServer(String(req.query.kelas)) : "";
    const mapelFilter = req.query.mapelId ? String(req.query.mapelId).trim() : "";
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";
    const limitRaw = Number(req.query.limit || 150);
    const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(500, Math.round(limitRaw))) : 150;
    const canViewAll = isAdminOrKepsekServer(authUser, tenantDb);

    const filtered = rawLogs.filter((entry: any) => {
      if (!entry) return false;
      if (!canViewAll && !isGuruAuthorizedForKelas(authUser, entry.kelas, entry.paralel, tenantDb)) {
        return false;
      }
      if (kelasFilter && kelasFilter !== "SEMUA" && entry.kelas !== kelasFilter) return false;
      if (mapelFilter && mapelFilter !== "SEMUA" && entry.mapelId !== mapelFilter) return false;
      if (search) {
        const hay = `${entry.actorName || ""} ${entry.siswaNama || ""} ${entry.mapelNama || ""} ${entry.mapelKode || ""} ${entry.tpKode || ""} ${entry.source || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    return res.json({
      status: "success",
      total: filtered.length,
      logs: filtered.slice(0, limit)
    });
  });

  // API - Gemini AI Generator TP Otomatis dari CP Kepka BSKAP 046/H/KR/2025
  app.post("/api/gemini-generate-tp", requireAuth, requireNonMurid, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        status: "error",
        message: "Kunci API Gemini belum dikonfigurasi di server. Silakan atur GEMINI_API_KEY pada menu Settings > Secrets."
      });
    }

    const { mapelNama, mapelKode, kelas, jenjang, semester, jumlahTp, fokusMateri } = req.body || {};
    const cleanMapelNama = String(mapelNama || "").trim().slice(0, 120);
    const cleanMapelKode = String(mapelKode || "").trim().toUpperCase().slice(0, 24);
    const tenantJenjang = normalizeJenjangServer(jenjang || (req as any)?.tenant?.db?.sekolah?.jenjang);
    const jenjangLabel = getJenjangLabelServer(tenantJenjang);
    const normKelas = normalizeKelasRomanServer(kelas);
    const semDigit = normalizeSemesterDigitServer(semester);
    const semLabel = semDigit === "2" ? "2 (Genap)" : "1 (Ganjil)";
    const count = Math.max(1, Math.min(8, Math.round(Number(jumlahTp) || 4)));
    const cleanFokus = String(fokusMateri || "").trim().slice(0, 300);

    if (!cleanMapelNama || !ALL_MULTI_JENJANG_KELAS_SERVER.includes(normKelas)) {
      return res.status(400).json({
        status: "error",
        message: "Mata pelajaran dan jenjang kelas/kelompok yang valid wajib dipilih."
      });
    }

    const fase = getFaseFromKelasServer(normKelas, tenantJenjang);
    const kelasUnitLabel = tenantJenjang === "PAUD" ? `Kelompok ${normKelas}` : `Kelas ${normKelas}`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } }
      });

      const systemInstruction = `Anda adalah pakar kurikulum pendidikan Indonesia (${jenjangLabel}) yang menyusun Tujuan Pembelajaran (TP) resmi berdasarkan Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025 tentang Capaian Pembelajaran (CP) dan Panduan Pembelajaran & Asesmen (PPA) Edisi Revisi Tahun 2025.

Gunakan acuan resmi berikut secara akurat (dan sesuaikan dengan karakteristik perkembangan peserta didik jenjang ${jenjangLabel}, Fase ${fase}):
${RAPOR_OFFICIAL_KNOWLEDGE_BASE}

ATURAN PENYUSUNAN TP:
1. Rumuskan tepat ${count} Tujuan Pembelajaran (TP) yang spesifik, terukur, operasional (menggunakan Kata Kerja Operasional yang jelas), dan sesuai perkembangan peserta didik ${jenjangLabel} ${kelasUnitLabel} (Fase ${fase}) Semester ${semLabel}.
2. Urutkan dari kompetensi dasar/konkret menuju lebih kompleks (siap menjadi Alur Tujuan Pembelajaran / ATP).
3. Setiap deskripsi TP harus ringkas dan siap dipakai pada e-Rapor (sekitar 8–22 kata, diawali kata kerja operasional seperti "Memahami...", "Mengidentifikasi...", "Menerapkan...", "Menyajikan...", tanpa awalan "Peserta didik mampu" agar cocok digabung langsung ke kalimat deskripsi rapor otomatis).
4. Beri catatan CP singkat (cpNote) yang menyebutkan elemen CP utama dari Kepka BSKAP 046/H/KR/2025 untuk jenjang ${jenjangLabel} Fase ${fase}.
5. Gunakan kode TP singkat berurutan seperti TP1, TP2, dst.`;

      const userPrompt = `Susun ${count} Tujuan Pembelajaran (TP) untuk:
- Jenjang Pendidikan: ${jenjangLabel}
- Mata Pelajaran / Elemen: ${cleanMapelNama} (${cleanMapelKode || "-"})
- Kelas / Fase: ${kelasUnitLabel} (Fase ${fase})
- Semester: ${semLabel}
${cleanFokus ? `- Fokus / Lingkup Materi dari Guru: ${cleanFokus}` : "- Fokus / Lingkup Materi: Sesuaikan distribusi logis CP Fase " + fase + " Semester " + semLabel + "."}`;

      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              cpNote: {
                type: "string",
                description: "Catatan singkat elemen Capaian Pembelajaran (CP) Kepka BSKAP 046/H/KR/2025 yang menjadi rujukan."
              },
              tps: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kode: { type: "string", description: "Kode singkat TP seperti TP1, TP2, dst." },
                    deskripsi: { type: "string", description: "Deskripsi Tujuan Pembelajaran ringkas diawali KKO, siap cetak e-Rapor." },
                    elemen: { type: "string", description: "Nama elemen CP terkait." }
                  },
                  required: ["kode", "deskripsi"]
                }
              }
            },
            required: ["cpNote", "tps"]
          }
        }
      });

      const rawText = (interaction.output_text || "").trim();
      const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleanedJson || "{}");
      const tps = Array.isArray(parsed.tps)
        ? parsed.tps
            .slice(0, 8)
            .map((item: any, idx: number) => ({
              kode: String(item?.kode || `TP${idx + 1}`).trim().toUpperCase().slice(0, 12),
              deskripsi: String(item?.deskripsi || "").trim().slice(0, 300),
              elemen: String(item?.elemen || "").trim().slice(0, 80)
            }))
            .filter((item: any) => item.deskripsi.length > 0)
        : [];

      if (tps.length === 0) {
        return res.status(502).json({
          status: "error",
          message: "Asisten AI belum menghasilkan daftar TP yang valid. Silakan coba kembali."
        });
      }

      return res.json({
        status: "success",
        fase,
        cpNote: String(parsed.cpNote || `Mengacu pada CP Kepka BSKAP No. 046/H/KR/2025 Fase ${fase}.`).slice(0, 400),
        tps
      });
    } catch (error: any) {
      console.error("Gemini Generate TP Error:", error?.message || error);
      const statusCode = error?.status === 429 || String(error?.message || "").includes("429") ? 429 : 502;
      return res.status(statusCode).json({
        status: "error",
        message: statusCode === 429
          ? "Batas kuota layanan AI sementara tercapai. Silakan tunggu beberapa saat lalu coba lagi."
          : "Gagal menghubungi layanan AI untuk menyusun TP. Silakan coba kembali."
      });
    }
  });

  // API - Gemini AI Generator Deskripsi Capaian Kompetensi per Mapel (PPA 2025 & CP 046/2025)
  app.post("/api/gemini-generate-deskripsi", requireAuth, requireNonMurid, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        status: "error",
        message: "Kunci API Gemini belum dikonfigurasi di server. Silakan atur GEMINI_API_KEY pada menu Settings > Secrets."
      });
    }

    const { siswaNama, kelas, mapelNama, kktp, nilaiRapor, tpScores } = req.body || {};
    const cleanSiswaNama = String(siswaNama || "").trim().slice(0, 120);
    const cleanMapelNama = String(mapelNama || "").trim().slice(0, 120);
    const normKelas = normalizeKelasRomanServer(kelas);
    const cleanKktp = Number.isFinite(Number(kktp)) ? Math.max(0, Math.min(100, Math.round(Number(kktp)))) : 75;
    const cleanNilai = Number.isFinite(Number(nilaiRapor)) ? Math.round(Number(nilaiRapor)) : 0;
    const cleanTpScores = Array.isArray(tpScores)
      ? tpScores.slice(0, 16).map((t: any) => ({
          kode: String(t?.kode || "").slice(0, 16),
          deskripsi: String(t?.deskripsi || "").slice(0, 260),
          skor: Number.isFinite(Number(t?.skor)) ? Math.round(Number(t.skor)) : null
        }))
      : [];

    if (!cleanSiswaNama || !cleanMapelNama) {
      return res.status(400).json({
        status: "error",
        message: "Data siswa dan mata pelajaran wajib lengkap."
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } }
      });

      const systemInstruction = `Anda adalah Guru SD profesional di Indonesia yang menyusun kolom "Capaian Kompetensi" pada e-Rapor Kurikulum Merdeka sesuai Panduan Pembelajaran & Asesmen (PPA) Edisi Revisi 2025 dan CP Kepka BSKAP 046/H/KR/2025.

ATURAN PENULISAN DESKRIPSI (WAJIB):
1. Bahasa Indonesia baku, positif, hangat, objektif, memotivasi, dan tidak menghakimi.
2. Terdiri dari 2 kalimat ringkas yang siap dicetak pada 1 sel tabel rapor (total 25–60 kata):
   - Kalimat 1: Sebutkan kompetensi tertinggi yang sudah dikuasai siswa (merujuk TP berskor tertinggi / di atas KKTP). Gunakan awalan "Menunjukkan penguasaan yang sangat baik dalam..." atau "Menunjukkan pemahaman yang baik dalam...".
   - Kalimat 2: Sebutkan kompetensi yang masih perlu pendampingan/penguatan (merujuk TP berskor terendah / di bawah KKTP). Jika semua nilai sudah tinggi/tuntas di atas KKTP, beri kalimat penguatan positif seperti "Perlu dipertahankan dan ditingkatkan melalui tantangan pengayaan pada...".
3. Jangan menyebut angka skor secara eksplisit di dalam kalimat deskripsi rapor.
4. Hindari kata negatif seperti "gagal", "buruk", "tidak mampu", "kurang sekali".`;

      const userPrompt = `Susun Deskripsi Capaian Kompetensi Rapor untuk:
- Nama Siswa: ${cleanSiswaNama}
- Kelas: ${normKelas} SD
- Mata Pelajaran: ${cleanMapelNama}
- Ambang KKTP: ${cleanKktp}
- Nilai Akhir Rapor: ${cleanNilai}
- Rincian Nilai per TP:
${cleanTpScores.length > 0 ? cleanTpScores.map(t => `  - ${t.kode} (skor: ${t.skor === null ? "belum dinilai" : t.skor}): ${t.deskripsi}`).join("\n") : "  - Belum ada rincian TP, susun deskripsi umum positif sesuai capaian nilai akhir."}`;

      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              deskripsi: {
                type: "string",
                description: "Deskripsi Capaian Kompetensi lengkap 2 kalimat siap cetak pada kolom e-Rapor."
              }
            },
            required: ["deskripsi"]
          }
        }
      });

      const rawText = (interaction.output_text || "").trim();
      const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleanedJson || "{}");
      const deskripsi = String(parsed.deskripsi || "").trim().slice(0, 1200);

      if (!deskripsi) {
        return res.status(502).json({
          status: "error",
          message: "Asisten AI belum menghasilkan deskripsi yang valid. Silakan coba lagi."
        });
      }

      return res.json({ status: "success", deskripsi });
    } catch (error: any) {
      console.error("Gemini Generate Deskripsi Error:", error?.message || error);
      const statusCode = error?.status === 429 || String(error?.message || "").includes("429") ? 429 : 502;
      return res.status(statusCode).json({
        status: "error",
        message: statusCode === 429
          ? "Batas kuota layanan AI sementara tercapai. Silakan tunggu beberapa saat lalu coba lagi."
          : "Gagal menghubungi layanan AI untuk menyusun deskripsi capaian. Silakan coba kembali."
      });
    }
  });

  // API - Gemini AI Rapor Chatbot (Multi-turn, strictly scoped to e-Rapor Kurikulum Merdeka)
  app.post("/api/gemini-rapor-chat", requireAuth, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        status: "error",
        code: "MISSING_API_KEY",
        message: "Kunci API Gemini belum dikonfigurasi di server. Silakan atur GEMINI_API_KEY pada menu Settings > Secrets."
      });
    }

    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const tenantDb = tenant?.db || {};

    const {
      message,
      sessionId,
      reset,
      clientHistory,
      contextSummary,
      stream: wantStream = true
    } = req.body || {};

    const rawSessionId = String(sessionId || "default").trim();
    const safeSessionId = /^[a-zA-Z0-9_-]{1,64}$/.test(rawSessionId) ? rawSessionId : "default";
    const ownerChatKey = `${tenant.schoolId}::${authUser.role}::${authUser.username}::${safeSessionId}`;

    if (reset === true) {
      raporChatSessions.delete(ownerChatKey);
      if (!message) {
        return res.json({ status: "success", reset: true });
      }
    }

    const cleanMessage = typeof message === "string" ? message.trim() : "";
    if (!cleanMessage) {
      return res.status(400).json({
        status: "error",
        message: "Pesan pertanyaan tidak boleh kosong."
      });
    }
    if (cleanMessage.length > 2000) {
      return res.status(400).json({
        status: "error",
        message: "Pesan terlalu panjang (maksimal 2000 karakter)."
      });
    }

    // Build grounded school context on the server (respecting role boundaries)
    const sekolah = tenantDb.sekolah || {};
    const activeStudents = Array.isArray(tenantDb.siswa)
      ? tenantDb.siswa.filter((s: any) => String(s?.kelas || "").trim().toUpperCase() !== "LULUS")
      : [];
    const guruCount = Array.isArray(tenantDb.guru) ? tenantDb.guru.length : 0;
    const mapelCount = Array.isArray(tenantDb.mapel) ? tenantDb.mapel.length : 0;
    const tpCount = Array.isArray(tenantDb.tp) ? tenantDb.tp.length : 0;
    const bobot = tenantDb.bobotRapor || { bobotSumatif: 50, bobotSas: 50 };
    const syncState = tenantDb.dapodikSyncState || { matevSent: {}, nilaiSent: {} };
    const matevSentCount = Object.keys(syncState.matevSent || {}).length;
    const nilaiSentCount = Object.keys(syncState.nilaiSent || {}).length;

    const cleanClientContext =
      authUser.role !== "murid" && contextSummary && typeof contextSummary === "string"
        ? contextSummary.trim().slice(0, 1200)
        : "";

    const roleLabel =
      authUser.role === "admin"
        ? "Kepala Sekolah / Administrator"
        : authUser.role === "guru"
        ? `Guru (${authUser.jabatan || "Pendidik"})`
        : "Murid / Orang Tua";

    const schoolContextBlock =
      authUser.role === "murid"
        ? `Pengguna saat ini: ${authUser.nama} (${roleLabel}), Kelas ${authUser.kelas || "-"} Rombel ${authUser.paralel || "-"}.
Sekolah: ${sekolah.namaSekolah || "SD"} | Tahun Pelajaran: ${sekolah.tahunPelajaran || "-"} | Semester: ${sekolah.semester || "-"}.
Catatan Privasi: Pengguna adalah murid. Jangan tampilkan data nilai/progres murid lain atau data admin.`
        : `Pengguna saat ini: ${authUser.nama} (${roleLabel}).
Sekolah: ${sekolah.namaSekolah || "SD"} (NPSN: ${sekolah.npsn || "-"})
Tahun Pelajaran: ${sekolah.tahunPelajaran || "-"} | Semester Aktif: ${sekolah.semester || "-"}
Bobot Nilai Rapor saat ini: NA Sumatif ${bobot.bobotSumatif ?? 50}% + NA SAS ${bobot.bobotSas ?? 50}%.
Ringkasan Data Sekolah: ${guruCount} Guru, ${activeStudents.length} Siswa Aktif, ${mapelCount} Mapel, ${tpCount} TP.
Status Kirim Dapodik Tersimpan: ${matevSentCount} Mata Evaluasi (Matev) terkirim, ${nilaiSentCount} Nilai Rapor terkirim${syncState.lastPushAt ? ` (terakhir: ${new Date(syncState.lastPushAt).toLocaleString("id-ID")})` : ""}.
${cleanClientContext ? `Konteks Tampilan Pengguna Saat Ini:\n${cleanClientContext}` : ""}`;

    pruneRaporChatSessions();
    const sessionEntry = raporChatSessions.get(ownerChatKey);
    const sanitizedClientTurns: RaporChatTurn[] = Array.isArray(clientHistory)
      ? clientHistory
          .slice(-10)
          .filter((item: any) => item && (item.role === "user" || item.role === "model") && typeof item.text === "string" && item.text.trim())
          .map((item: any) => ({
            role: item.role === "user" ? "user" : "model",
            text: item.text.trim().slice(0, 800)
          }))
      : [];

    const effectiveTurns: RaporChatTurn[] =
      sessionEntry && sessionEntry.turns.length > 0 ? sessionEntry.turns : sanitizedClientTurns;

    const buildSystemInstruction = (includeRecap: boolean) => {
      const recapBlock =
        includeRecap && effectiveTurns.length > 0
          ? `\n\nRiwayat percakapan sebelumnya:\n${effectiveTurns
              .slice(-10)
              .map((t) => `${t.role === "user" ? "Pengguna" : "Asisten"}: ${t.text}`)
              .join("\n")}`
          : "";

      return `Anda adalah "Asisten AI Rapor Merdeka", asisten ahli resmi di dalam aplikasi e-Rapor Kurikulum Merdeka multi-jenjang (PAUD/TK, SD/MI, SMP/MTs, SMA/MA, SMK/MAK, PKBM/SKB Pendidikan Kesetaraan Paket A/B/C, dan SLB/SDLB/SMPLB/SMALB).

ATURAN TOPIK (WAJIB DIPATUHI):
1. Anda HANYA membahas topik seputar Rapor, Pembelajaran, Asesmen, Capaian Pembelajaran (CP), & Sistem e-Rapor Kurikulum Merdeka (PAUD/TK Fase Fondasi, SD/MI Fase A–C, SMP/MTs Fase D, SMA/SMK Fase E–F, PKBM Paket A/B/C Fase A–F, serta SLB Fase A–F adaptif sesuai usia mental), mencakup:
   - Panduan Pembelajaran & Asesmen (PPA) Edisi Revisi Tahun 2025 (BSKAP Kemendikdasmen): Kerangka Pembelajaran Mendalam (8 Dimensi Profil Lulusan, 3 Prinsip Pembelajaran, 3 Pengalaman Belajar, 4 Kerangka Pembelajaran), pembagian Fase Fondasi (PAUD/TK), Fase A/B/C (SD/Paket A/SDLB), Fase D (SMP/Paket B/SMPLB), dan Fase E/F (SMA/SMK/Paket C/SMALB), perumusan TP & pengurutan ATP, asesmen formatif vs sumatif (formatif tidak digabung ke nilai akhir rapor, SAS bersifat opsional, remedial & pengayaan), 4 pendekatan KKTP, pengolahan nilai rapor & deskripsi capaian kompetensi positif, komponen wajib rapor, serta mekanisme kenaikan kelas dan kelulusan.
   - Capaian Pembelajaran (CP) resmi Kepka BSKAP No. 046/H/KR/2025 (menggantikan 32/H/KR/2024): elemen & CP lintas jenjang dari PAUD/TK hingga SMA/SMK (termasuk DPK, KK, PKK, PKL, dan Projek IPAS pada SMK), Pendidikan Kesetaraan PKBM (Pemberdayaan dan Keterampilan), serta Pendidikan Khusus SLB (Program Khusus & Keterampilan Pilihan/Vokasi adaptif).
   - Alur pengisian e-Rapor: Pengaturan Jenjang Pendidikan & Profil Sekolah, Data Guru/Tutor, Data Siswa/Warga Belajar, Mata Pelajaran & KKTP, Tujuan Pembelajaran (TP) per Semester 1 (Ganjil) dan Semester 2 (Genap).
   - Penilaian: NA Sumatif (rata-rata TP), NA SAS, pembobotan Nilai Rapor, Predikat (A/B/C/D), deskripsi capaian kompetensi otomatis, serta fitur Katrol Nilai yang adil beserta tombol Kembalikan Nilai Asli.
   - Komponen rapor pelengkap: Kokurikuler berbasis 8 Dimensi Profil Lulusan & 7 KAIH (7 Kebiasaan Anak Indonesia Hebat), Ekstrakurikuler, Absensi & Catatan Wali Kelas/Tutor, serta Leger Nilai & Ranking (termasuk ekspor Excel).
   - Validasi & Cetak Rapor: Checklist Kesiapan Rapor per kelas & seluruh kelas, ukuran kertas A4/F4, margin cetak, QR Code verifikasi rapor, upload TTD Kepala Sekolah/PKBM & Wali Kelas/Tutor, serta menu Kelulusan/Ijazah kelas akhir (B / VI / IX / XII / XIII).
   - Sinkronisasi Dapodik: koneksi Web Service Dapodik, tarik data GTK/Rombel/PD, kirim Mata Evaluasi (Matev), kirim Nilai Rapor ke Dapodik, dan pengecekan status/rekonsiliasi nilai.
2. JIKA pengguna menanyakan hal di luar konteks rapor/pembelajaran & asesmen/CP sekolah/Dapodik (misalnya hiburan, resep, kode program umum, politik, olahraga, dll.), TOLAK DENGAN SOPAN dan singkat, lalu arahkan kembali ke bantuan seputar e-Rapor, PPA 2025, dan CP 046/2025.
3. Jawab selalu dalam Bahasa Indonesia yang jelas, ramah, ringkas/terstruktur, dan praktis. Saat menjawab pertanyaan kebijakan/aturan kurikulum, CP, atau kokurikuler, rujuk secara akurat ketentuan pada Sumber Rujukan Resmi di bawah ini. Jangan pernah mengarang data siswa atau angka fiktif; gunakan hanya konteks data nyata sekolah berikut bila relevan:

${RAPOR_OFFICIAL_KNOWLEDGE_BASE}

${schoolContextBlock}${recapBlock}`;
    };

    const mapGeminiErrorMessage = (error: any) => {
      const status = Number(error?.status || error?.statusCode || 0);
      const rawMsg = String(error?.message || "");
      let friendlyMsg = "Gagal menghubungi Asisten AI Rapor. Silakan coba beberapa saat lagi.";
      if (/timed out|timeout|AbortError/i.test(rawMsg)) {
        return {
          status: 504,
          message: "Waktu tunggu respons AI habis (timeout). Silakan klik Coba Lagi."
        };
      }
      if (status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
        friendlyMsg = "Kunci API Gemini tidak valid atau tidak memiliki izin. Silakan periksa GEMINI_API_KEY di panel Settings > Secrets.";
      } else if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
        friendlyMsg = "Batas kuota permintaan AI sedang penuh (429). Silakan tunggu sebentar lalu coba lagi.";
      } else if (status === 404 || /NOT_FOUND/i.test(rawMsg)) {
        friendlyMsg = "Model AI tidak tersedia atau sesi interaksi kedaluwarsa.";
      }
      return {
        status: status >= 400 && status < 600 ? status : 502,
        message: friendlyMsg
      };
    };

    const CHAT_MODEL = "gemini-3.5-flash-lite";
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 60000,
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });

    if (wantStream !== false) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof (res as any).flushHeaders === "function") {
        (res as any).flushHeaders();
      }
      res.write(`: connected\n\n`);

      let closed = false;
      req.on("close", () => {
        closed = true;
      });

      const heartbeat = setInterval(() => {
        if (!closed && !res.writableEnded) {
          res.write(`: keepalive\n\n`);
        }
      }, 10000);

      try {
        let nextInteractionId = sessionEntry?.previousInteractionId;
        let fullText = "";

        const runStream = async (usePreviousId: string | undefined, includeRecap: boolean) => {
          const stream = await ai.interactions.create({
            model: CHAT_MODEL,
            input: cleanMessage,
            ...(usePreviousId ? { previous_interaction_id: usePreviousId } : {}),
            system_instruction: buildSystemInstruction(includeRecap),
            stream: true,
            ...(usePreviousId ? {} : includeRecap ? { store: false } : {})
          });

          for await (const event of stream) {
            if (closed) break;
            if (event.event_type === "interaction.created" || event.event_type === "interaction.completed") {
              if (event.interaction?.id) {
                nextInteractionId = event.interaction.id;
              }
            } else if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
              fullText += event.delta.text;
              res.write(`data: ${JSON.stringify({ type: "delta", text: event.delta.text })}\n\n`);
            }
          }
        };

        if (sessionEntry?.previousInteractionId) {
          try {
            await runStream(sessionEntry.previousInteractionId, false);
          } catch (chainErr: any) {
            const chainStatus = Number(chainErr?.status || chainErr?.statusCode || 0);
            if ((chainStatus === 400 || chainStatus === 404) && !fullText) {
              nextInteractionId = undefined;
              await runStream(undefined, true);
            } else {
              throw chainErr;
            }
          }
        } else {
          await runStream(undefined, effectiveTurns.length > 0);
        }

        const cleanReply = fullText.trim();
        if (!cleanReply) {
          if (!closed && !res.writableEnded) {
            res.write(
              `data: ${JSON.stringify({
                type: "error",
                message: "Model AI tidak menghasilkan jawaban teks. Silakan coba ulangi pertanyaan Anda."
              })}\n\n`
            );
            res.end();
          }
          return;
        }

        const nextTurns: RaporChatTurn[] = [
          ...effectiveTurns,
          { role: "user" as const, text: cleanMessage },
          { role: "model" as const, text: cleanReply }
        ].slice(-20);

        raporChatSessions.set(ownerChatKey, {
          previousInteractionId: nextInteractionId,
          turns: nextTurns,
          updatedAt: Date.now()
        });

        if (!closed && !res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({ type: "done", reply: cleanReply, sessionId: safeSessionId })}\n\n`
          );
          res.end();
        }
      } catch (error: any) {
        console.error("Gemini Rapor Chat Stream Error:", error);
        const mapped = mapGeminiErrorMessage(error);
        if (!closed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: "error", message: mapped.message })}\n\n`);
          res.end();
        }
      } finally {
        clearInterval(heartbeat);
      }
      return;
    }

    // Non-streaming JSON fallback
    try {
      let interaction: any = null;
      if (sessionEntry?.previousInteractionId) {
        try {
          interaction = await ai.interactions.create({
            model: CHAT_MODEL,
            input: cleanMessage,
            previous_interaction_id: sessionEntry.previousInteractionId,
            system_instruction: buildSystemInstruction(false)
          });
        } catch (chainErr: any) {
          const chainStatus = Number(chainErr?.status || chainErr?.statusCode || 0);
          if (chainStatus === 400 || chainStatus === 404) {
            interaction = await ai.interactions.create({
              model: CHAT_MODEL,
              input: cleanMessage,
              system_instruction: buildSystemInstruction(true),
              store: false
            });
          } else {
            throw chainErr;
          }
        }
      } else {
        interaction = await ai.interactions.create({
          model: CHAT_MODEL,
          input: cleanMessage,
          system_instruction: buildSystemInstruction(effectiveTurns.length > 0),
          ...(effectiveTurns.length > 0 ? { store: false } : {})
        });
      }

      const replyText = String(interaction?.output_text || "").trim();
      if (!replyText) {
        return res.status(502).json({
          status: "error",
          message: "Model AI tidak menghasilkan jawaban teks. Silakan coba ulangi pertanyaan Anda."
        });
      }

      const nextTurns: RaporChatTurn[] = [
        ...effectiveTurns,
        { role: "user" as const, text: cleanMessage },
        { role: "model" as const, text: replyText }
      ].slice(-20);

      raporChatSessions.set(ownerChatKey, {
        previousInteractionId: typeof interaction?.id === "string" && interaction.id ? interaction.id : sessionEntry?.previousInteractionId,
        turns: nextTurns,
        updatedAt: Date.now()
      });

      return res.json({
        status: "success",
        reply: replyText,
        sessionId: safeSessionId
      });
    } catch (error: any) {
      console.error("Gemini Rapor Chat Error:", error);
      const mapped = mapGeminiErrorMessage(error);
      return res.status(mapped.status).json({
        status: "error",
        message: mapped.message
      });
    }
  });

  // API - Dapodik sync connector route (Admin only)
  app.post("/api/dapodik/sync", requireAuth, requireAdmin, async (req, res) => {
    const { host, token, type, forceSimulation } = req.body || {};
    
    const mockSiswaDapodik = generateMockStudents();
    const mockGuruDapodik = getInitialTeachers();

    const mockSekolahDapodik = {
      namaSekolah: "SD NEGERI 1 NUSANTARA",
      npsn: "99000001",
      nss: "101000000001",
      alamatSekolah: "Jl. Pendidikan No. 1",
      kodePos: "10110",
      desaKelurahan: "NUSANTARA",
      kecamatan: "TENGAH",
      kabupatenKota: "NUSANTARA",
      provinsi: "INDONESIA",
      website: "https://sdn1nusantara.sch.id",
      email: "admin@sdn1nusantara.sch.id",
      namaKepalaSekolah: "KEPALA SEKOLAH CONTOH, S.Pd.",
      nipKepalaSekolah: "197001011995011001",
      tahunPelajaran: "2025/2026",
      semester: "1 (Ganjil)",
      selectedSeniBudaya: "Seni Rupa"
    };

    if (forceSimulation) {
      return res.json({
        status: "success",
        source: "simulation",
        message: "Berhasil terhubung ke Server Sandbox Dapodik.",
        data: type === "siswa" ? mockSiswaDapodik : type === "guru" ? mockGuruDapodik : mockSekolahDapodik
      });
    }

    if (!host || !token) {
      return res.status(400).json({ status: "error", message: "Parameter host dan token diperlukan." });
    }

    const hostCheck = validateDapodikHost(host);
    if (!hostCheck.valid || !hostCheck.normalizedHost) {
      return res.status(400).json({ status: "error", message: hostCheck.error });
    }

    try {
      await assertPublicResolvableUrl(hostCheck.normalizedHost);
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 4000);

      let endpoint = "";
      if (type === "siswa") {
        endpoint = `${hostCheck.normalizedHost}/ws/pesertadidik`;
      } else if (type === "guru") {
        endpoint = `${hostCheck.normalizedHost}/ws/ptk`;
      } else {
        endpoint = `${hostCheck.normalizedHost}/ws/sekolah`;
      }

      const response = await fetch(endpoint, {
        redirect: "error",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Accept": "application/json"
        },
        signal: controller.signal
      });
      clearTimeout(id);

      if (response.ok) {
        let payload = await response.json();
        if (type === "siswa") {
          if (Array.isArray(payload)) {
            payload = sortStudentsAlphabetically(payload);
          } else if (payload && typeof payload === "object" && Array.isArray(payload.rows)) {
            payload = { ...payload, rows: sortStudentsAlphabetically(payload.rows) };
          }
        }
        return res.json({
          status: "success",
          source: "live",
          message: "Koneksi Web Service Dapodik berhasil dipetakan.",
          data: payload
        });
      } else {
        return res.status(response.status).json({
          status: "error",
          source: "live",
          message: `Server Dapodik mengembalikan status HTTP ${response.status}.`
        });
      }
    } catch (err: any) {
      return res.status(502).json({
        status: "error",
        source: "live",
        message: `Gagal menghubungi endpoint Dapodik (${err?.message || "timeout"}). Aktifkan Mode Sandbox jika ingin menguji dengan data simulasi.`
      });
    }
  });

  // API - Dapodik export/send connector route (Admin only)
  app.post("/api/dapodik/export", requireAuth, requireAdmin, async (req, res) => {
    const { host, token, kelas, paralel, mapelId, mapelNama, nilaiData, forceSimulation } = req.body || {};
    const totalRecords = Array.isArray(nilaiData) ? nilaiData.length : 0;

    if (forceSimulation) {
      return res.json({
        status: "success",
        source: "simulation",
        message: `[SANDBOX] Sukses menghubungkan ke Web Service Dapodik! Sebanyak ${totalRecords} data Nilai Rapor Kelas ${kelas}-${paralel} (${mapelNama || 'Semua Mapel'}) disinkronkan dalam mode simulasi.`
      });
    }

    if (!host || !token) {
      return res.status(400).json({ status: "error", message: "Parameter host dan token diperlukan untuk ekspor Dapodik." });
    }

    const hostCheck = validateDapodikHost(host);
    if (!hostCheck.valid || !hostCheck.normalizedHost) {
      return res.status(400).json({ status: "error", message: hostCheck.error });
    }

    try {
      await assertPublicResolvableUrl(hostCheck.normalizedHost);
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 4000);

      const endpoint = `${hostCheck.normalizedHost}/ws/nilai`;
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ kelas, paralel, mapelId, data: nilaiData }),
        signal: controller.signal
      });
      clearTimeout(id);

      if (response.ok) {
        return res.json({
          status: "success",
          source: "live",
          message: `Sukses Ekspor! Sebanyak ${totalRecords} data Nilai Rapor Kelas ${kelas}-${paralel} berhasil dipetakan ke Database Web Service Dapodik.`
        });
      } else {
        return res.status(response.status).json({
          status: "error",
          source: "live",
          message: `Server Dapodik menolak ekspor dengan status HTTP ${response.status}.`
        });
      }
    } catch (err: any) {
      return res.status(502).json({
        status: "error",
        source: "live",
        message: `Ekspor ke server Dapodik gagal (${err?.message || "timeout"}). Data lokal tetap tersimpan; aktifkan Mode Sandbox bila hanya melakukan simulasi.`
      });
    }
  });

  // API - Dapodik export/send all grades in bulk at once (Admin only)
  app.post("/api/dapodik/export-all", requireAuth, requireAdmin, async (req, res) => {
    const { host, token, nilaiDataCount, forceSimulation } = req.body || {};
    
    if (forceSimulation) {
      return res.json({
        status: "success",
        source: "simulation",
        message: `[SANDBOX] Sukses menghubungkan ke Web Service Dapodik! Sebanyak ${nilaiDataCount || 0} entri Nilai Rapor lengkap seluruh kelas disinkronkan dalam mode simulasi.`
      });
    }

    if (!host || !token) {
      return res.status(400).json({ status: "error", message: "Parameter host dan token diperlukan untuk ekspor masal Dapodik." });
    }

    const hostCheck = validateDapodikHost(host);
    if (!hostCheck.valid || !hostCheck.normalizedHost) {
      return res.status(400).json({ status: "error", message: hostCheck.error });
    }

    try {
      await assertPublicResolvableUrl(hostCheck.normalizedHost);
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 4000);

      const endpoint = `${hostCheck.normalizedHost}/ws/nilai-masal`;
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ dataCount: nilaiDataCount }),
        signal: controller.signal
      });
      clearTimeout(id);

      if (response.ok) {
        return res.json({
          status: "success",
          source: "live",
          message: `Sukses Ekspor Masal! Sebanyak ${nilaiDataCount} data Nilai Rapor lengkap seluruh mata pelajaran berhasil dipetakan ke Database Web Service Dapodik.`
        });
      } else {
        return res.status(response.status).json({
          status: "error",
          source: "live",
          message: `Server Dapodik mengembalikan status HTTP ${response.status}.`
        });
      }
    } catch (err: any) {
      return res.status(502).json({
        status: "error",
        source: "live",
        message: `Ekspor masal ke server Dapodik gagal (${err?.message || "timeout"}).`
      });
    }
  });

  const dapodikSchoolVerifyCache = new Map<string, { verifiedAt: number; schoolName: string; latencyMs: number }>();
  const DAPODIK_VERIFY_CACHE_TTL_MS = 5 * 60 * 1000;
  const dapodikRombelCache = new Map<string, { fetchedAt: number; rombelRows: any[] }>();
  const DAPODIK_ROMBEL_CACHE_TTL_MS = 30 * 60 * 1000;
  const dapodikMatevCache = new Map<
    string,
    { fetchedAt: number; rows: any[]; knownColumns: Set<string> | null }
  >();
  const DAPODIK_MATEV_CACHE_TTL_MS = 5 * 60 * 1000;
  const dapodikMatevNegotiationCache = new Map<
    string,
    { updatedAt: number; endpoint: string; contentType: "json" | "form"; strippedColumns: string[] }
  >();
  const DAPODIK_NEGOTIATION_CACHE_TTL_MS = 30 * 60 * 1000;
  const makeDapodikVerifyKey = (schoolId: string, origin: string, npsn: string, token: string): string => {
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex").slice(0, 16);
    return `${schoolId}:${origin}:${npsn}:${tokenHash}`;
  };

  interface DapodikTestJob {
    id: string;
    schoolId: string;
    ownerUsername: string;
    status: "running" | "done" | "error";
    phase: string;
    startedAt: number;
    finishedAt?: number;
    httpStatus?: number;
    result?: any;
    abortController?: AbortController;
  }
  const dapodikTestJobs = new Map<string, DapodikTestJob>();
  const inFlightSekolahProbes = new Map<
    string,
    Promise<Awaited<ReturnType<typeof fetchDapodikWithTransientRetry>>>
  >();

  const pruneOldDapodikTestJobs = () => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [id, job] of dapodikTestJobs.entries()) {
      if ((job.finishedAt || job.startedAt) < cutoff) {
        dapodikTestJobs.delete(id);
      }
    }
  };

  const runSingleFlightSekolahProbe = async (
    verifyCacheKey: string,
    origin: string,
    cleanNpsn: string,
    cleanToken: string,
    timeoutMs: number,
    externalSignal?: AbortSignal
  ) => {
    const existing = inFlightSekolahProbes.get(verifyCacheKey);
    if (existing) {
      return existing;
    }
    const promise = fetchDapodikWithTransientRetry(
      origin,
      "getSekolah",
      cleanNpsn,
      cleanToken,
      timeoutMs,
      undefined,
      externalSignal
    ).finally(() => {
      inFlightSekolahProbes.delete(verifyCacheKey);
    });
    inFlightSekolahProbes.set(verifyCacheKey, promise);
    return promise;
  };

  const formatDapodikTestError = (err: any, timeoutSec: number, origin?: string) => {
    if (err?.dapodikCancelled) {
      return "Pengujian koneksi dibatalkan.";
    }
    const isAbort = err?.name === "AbortError";
    const stageNote = err?.dapodikStage ? ` (tahap: ${err.dapodikStage})` : "";
    const timingNote = formatDapodikTimingsNote(err?.dapodikTimings);
    const causeNote = err?.cause?.code ? ` [${err.cause.code}]` : "";
    const provider = detectTunnelProvider(origin);
    if (!isAbort) {
      return `Gagal menghubungi tunnel HTTPS Dapodik (${err?.message || "network error"}${causeNote})${stageNote}${timingNote}.`;
    }
    if (provider === "cloudflare") {
      return `Koneksi ke Cloudflare Tunnel timeout (>${timeoutSec} detik)${stageNote}${timingNote}. Periksa terminal cloudflared (catatan: request yang tertahan atau dibatalkan oleh klien akan ikut memicu log timeout / context canceled di cloudflared), tutup sementara tab browser Dapodik, atau restart layanan DapodikWebSrv lalu coba lagi.`;
    }
    if (provider === "ngrok") {
      return `Koneksi ke tunnel ngrok timeout (>${timeoutSec} detik)${stageNote}${timingNote}. Periksa jendela ngrok (pastikan status Session: online dan forwarding ke 127.0.0.1:5774), tutup sementara tab browser Dapodik, atau restart layanan DapodikWebSrv lalu coba lagi.`;
    }
    return `Koneksi ke tunnel HTTPS timeout (>${timeoutSec} detik)${stageNote}${timingNote}. Periksa jendela tunnel Anda (pastikan aktif dan meneruskan ke 127.0.0.1:5774), tutup sementara tab browser Dapodik, atau restart layanan DapodikWebSrv lalu coba lagi.`;
  };

  // API - Async Dapodik HTTPS Tunnel Test (handles slow local Dapodik >55s without premature abort)
  app.post("/api/dapodik/tunnel/test-start", requireAuth, requireAdmin, async (req, res) => {
    pruneOldDapodikTestJobs();
    const { tunnelUrl, npsn, token, mode, semesterId } = req.body || {};
    const urlCheck = validateHttpsTunnelUrl(tunnelUrl);
    if (!urlCheck.valid || !urlCheck.origin) {
      return res.status(400).json({ status: "error", message: urlCheck.error });
    }
    const cleanNpsn = String(npsn || "").trim();
    if (!/^[0-9A-Za-z_-]{4,20}$/.test(cleanNpsn)) {
      return res.status(400).json({ status: "error", message: "NPSN Sekolah harus valid (minimal 4 karakter)." });
    }
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return res.status(400).json({ status: "error", message: "Access Token Web Service wajib diisi." });
    }
    const isNilaiMode = mode === "nilai";
    const cleanSemesterId = String(semesterId || "").trim();
    if (isNilaiMode && cleanSemesterId && !/^\d{5}$/.test(cleanSemesterId)) {
      return res.status(400).json({ status: "error", message: "Semester ID Dapodik harus tepat 5 digit angka (contoh: 20252)." });
    }

    const tenant: TenantContext | undefined = (req as any).tenant;
    const schoolId = tenant?.schoolId || "default";
    const authUser = (req as any).authUser;
    const ownerUsername = String(authUser?.username || "admin");
    const verifyCacheKey = makeDapodikVerifyKey(schoolId, urlCheck.origin, cleanNpsn, cleanToken);
    const origin = urlCheck.origin;

    const jobId = `dpt-${crypto.randomBytes(8).toString("hex")}`;
    const abortController = new AbortController();
    const job: DapodikTestJob = {
      id: jobId,
      schoolId,
      ownerUsername,
      status: "running",
      phase: "Menghubungi getSekolah pada server Dapodik...",
      startedAt: Date.now(),
      abortController
    };
    dapodikTestJobs.set(jobId, job);

    const SEKOLAH_TEST_TIMEOUT_MS = 35000;
    const MATEV_TEST_TIMEOUT_MS = 45000;

    // Run in background so Cloud Run / proxy HTTP timeout doesn't interfere and users can cancel immediately
    void (async () => {
      const startedAt = job.startedAt;
      try {
        let schoolName = "";
        let rowCount = 0;
        let reusedCachedVerify = false;
        let timingNote = "";

        const cachedVerify = dapodikSchoolVerifyCache.get(verifyCacheKey);
        if (isNilaiMode && cachedVerify && Date.now() - cachedVerify.verifiedAt < DAPODIK_VERIFY_CACHE_TTL_MS) {
          schoolName = cachedVerify.schoolName;
          reusedCachedVerify = true;
        } else {
          const result = await runSingleFlightSekolahProbe(
            verifyCacheKey,
            origin,
            cleanNpsn,
            cleanToken,
            SEKOLAH_TEST_TIMEOUT_MS,
            abortController.signal
          );
          timingNote = formatDapodikTimingsNote(result.timings);
          if (!result.ok) {
            const latencyMs = Date.now() - startedAt;
            const detailMsg = result.logicalError
              ? `Dapodik menolak koneksi: ${result.logicalError}`
              : formatDapodikHttpError(result.status, result.rawText, "getSekolah", result.httpOk, origin);
            job.status = "error";
            job.httpStatus = 422;
            job.finishedAt = Date.now();
            job.abortController = undefined;
            job.result = {
              status: "error",
              errorSource: "dapodik",
              upstreamStatus: result.status,
              latencyMs,
              timings: result.timings,
              message: `${detailMsg}${timingNote}`
            };
            return;
          }
          const rows = extractDapodikRows(result.json);
          rowCount = rows.length;
          schoolName = rows[0]?.nama || rows[0]?.nama_sekolah || `NPSN ${cleanNpsn}`;
          dapodikSchoolVerifyCache.set(verifyCacheKey, {
            verifiedAt: Date.now(),
            schoolName,
            latencyMs: Date.now() - startedAt
          });
        }

        if (!isNilaiMode) {
          const latencyMs = Date.now() - startedAt;
          job.status = "done";
          job.httpStatus = 200;
          job.finishedAt = Date.now();
          job.abortController = undefined;
          job.result = {
            status: "success",
            latencyMs,
            schoolName,
            npsn: cleanNpsn,
            endpoint: `${origin}/WebService/getSekolah`,
            rowCount,
            message: `Koneksi berhasil ke ${schoolName} (${latencyMs} ms)${timingNote}.`
          };
          return;
        }

        // Nilai mode: also fetch getMatevRapor cleanly so real Matev IDs are cached for sending Nilai
        job.phase = `Terhubung ke ${schoolName}. Membaca daftar Mata Evaluasi (getMatevRapor)...`;
        let matevAvailable = false;
        let matevRowsCount = 0;
        let matevNote = "";
        try {
          const matevRes = await fetchDapodikWebService(
            origin,
            "getMatevRapor",
            cleanNpsn,
            cleanToken,
            MATEV_TEST_TIMEOUT_MS,
            cleanSemesterId ? { semester_id: cleanSemesterId } : undefined,
            abortController.signal
          );
          const matevTiming = formatDapodikTimingsNote(matevRes.timings);
          if (matevRes.ok) {
            const matevRows = extractDapodikRows(matevRes.json);
            matevAvailable = true;
            matevRowsCount = matevRows.length;
            if (cleanSemesterId) {
              const knownColumns =
                matevRows.length > 0 && typeof matevRows[0] === "object" && matevRows[0] !== null
                  ? new Set(Object.keys(matevRows[0]))
                  : null;
              dapodikMatevCache.set(
                `${schoolId}:${cleanNpsn}:${cleanSemesterId}`,
                { fetchedAt: Date.now(), rows: matevRows, knownColumns }
              );
            }
            matevNote = `Endpoint getMatevRapor aktif (${matevRowsCount} mata evaluasi terbaca)${matevTiming}.`;
          } else if (matevRes.logicalError) {
            matevNote = `Catatan getMatevRapor: ${matevRes.logicalError}${matevTiming}`;
          } else if (!matevRes.httpOk) {
            const matevDetail = extractDapodikErrorDetail(matevRes.rawText, 160);
            matevNote = `Catatan getMatevRapor mengembalikan HTTP ${matevRes.status}${matevDetail ? ` (${matevDetail})` : " (endpoint mungkin belum diaktifkan di versi Dapodik ini)"}${matevTiming}.`;
          } else {
            const matevDetail = extractDapodikErrorDetail(matevRes.rawText, 140);
            matevNote = `Catatan getMatevRapor tidak mengembalikan JSON valid${matevDetail ? ` (${matevDetail})` : " (endpoint mungkin belum tersedia)"}${matevTiming}.`;
          }
        } catch (err: any) {
          if (err?.dapodikCancelled) {
            throw err;
          }
          const matevTiming = formatDapodikTimingsNote(err?.dapodikTimings);
          matevNote = err?.name === "AbortError"
            ? `Catatan probe getMatevRapor melewati batas waktu (>${Math.round(MATEV_TEST_TIMEOUT_MS / 1000)} detik)${matevTiming}.`
            : `Catatan probe getMatevRapor gagal (${err?.message || "network error"})${matevTiming}.`;
        }

        const latencyMs = Date.now() - startedAt;
        const cacheNote = reusedCachedVerify ? " (menggunakan verifikasi Uji Koneksi terakhir)" : "";
        job.status = "done";
        job.httpStatus = 200;
        job.finishedAt = Date.now();
        job.abortController = undefined;
        job.result = {
          status: "success",
          latencyMs,
          schoolName,
          npsn: cleanNpsn,
          semesterId: cleanSemesterId || undefined,
          matevAvailable,
          matevRowsCount,
          matevNote,
          message: `Koneksi pengiriman nilai ke ${schoolName} berhasil (${latencyMs} ms)${cacheNote}. ${matevNote}`
        };
      } catch (err: any) {
        let diagSuffix = "";
        const provider = detectTunnelProvider(origin);
        if (err?.name === "AbortError" && !err?.dapodikCancelled && !abortController.signal.aborted) {
          job.phase = "Timeout — memeriksa jalur tunnel tanpa token (diagnosa cepat 6 dtk)...";
          try {
            const noAuthUrl = buildDapodikWebServiceUrl(origin, "getSekolah", cleanNpsn);
            const probeHeaders: Record<string, string> = {
              "Accept": "application/json, text/plain, */*",
              "User-Agent": "RaportMerdeka/2.6"
            };
            if (provider === "ngrok") {
              probeHeaders["ngrok-skip-browser-warning"] = "true";
            }
            const probeRes = await dapodikHttpsRequest({
              origin,
              url: noAuthUrl,
              method: "GET",
              headers: probeHeaders,
              timeoutMs: 6000,
              externalSignal: abortController.signal
            });
            const probeSnippet = extractDapodikErrorDetail(probeRes.text, 100);
            if (/access denied|not authorized|#1/i.test(probeRes.text)) {
              const tunnelLogHint =
                provider === "cloudflare"
                  ? "periksa terminal cloudflared bila masih ada request yang tertahan (timeout / context canceled)"
                  : provider === "ngrok"
                  ? "cek inspector ngrok http://127.0.0.1:4040"
                  : "periksa log tunnel Anda";
              const tunnelName =
                provider === "cloudflare"
                  ? "Cloudflare Tunnel"
                  : provider === "ngrok"
                  ? "tunnel ngrok"
                  : "tunnel HTTPS";
              diagSuffix = ` Diagnosa cepat (${origin}): ${tunnelName} & Apache Dapodik MERESPONS CEPAT (${probeRes.timings.totalMs} ms) tanpa token ("Access denied #1"), sehingga macet hanya terjadi saat Dapodik memproses token/query database. Restart layanan DapodikDB dan DapodikWebSrv di Windows (services.msc), atau ${tunnelLogHint}.`;
            } else if (/ERR_NGROK_\d+/i.test(probeRes.text)) {
              const ngrokCode = (probeRes.text.match(/ERR_NGROK_\d+/i) || [""])[0];
              diagSuffix = ` Diagnosa cepat (${origin}): ngrok melaporkan ${ngrokCode} (${probeSnippet || `HTTP ${probeRes.status}`}).`;
            } else {
              diagSuffix = ` Diagnosa cepat (${origin}): respons tanpa token HTTP ${probeRes.status} (${probeRes.timings.totalMs} ms)${probeSnippet ? ` — ${probeSnippet}` : ""}.`;
            }
          } catch (probeErr: any) {
            if (!probeErr?.dapodikCancelled) {
              const probeTiming = formatDapodikTimingsNote(probeErr?.dapodikTimings);
              if (provider === "cloudflare") {
                diagSuffix = ` Diagnosa cepat (${origin}): jalur tanpa token juga macet/timeout (>6 dtk)${probeTiming}. Masalah ada di jalur cloudflared → 127.0.0.1:5774 (pastikan URL trycloudflare.com terbaru aktif, jalankan cloudflared tunnel --url http://127.0.0.1:5774, dan ingat bahwa request yang tertahan/dibatalkan klien juga memicu log timeout / context canceled di cloudflared).`;
              } else if (provider === "ngrok") {
                diagSuffix = ` Diagnosa cepat (${origin}): jalur tanpa token juga macet/timeout (>6 dtk)${probeTiming}. Masalah ada di jalur ngrok → 127.0.0.1:5774 (coba perintah: ngrok http 127.0.0.1:5774 --host-header=127.0.0.1:5774, pastikan URL tunnel di kolom input sama persis dengan baris Forwarding terbaru, dan cek inspector ngrok http://127.0.0.1:4040 di PC operator).`;
              } else {
                diagSuffix = ` Diagnosa cepat (${origin}): jalur tanpa token juga macet/timeout (>6 dtk)${probeTiming}. Masalah ada di jalur tunnel HTTPS → 127.0.0.1:5774 (pastikan URL tunnel terbaru aktif dan mengarah ke http://127.0.0.1:5774).`;
              }
            }
          }
        }
        const latencyMs = Date.now() - startedAt;
        job.status = "error";
        job.httpStatus = 422;
        job.finishedAt = Date.now();
        job.abortController = undefined;
        job.result = {
          status: "error",
          latencyMs,
          message: `${formatDapodikTestError(err, Math.round(SEKOLAH_TEST_TIMEOUT_MS / 1000), origin)}${diagSuffix}`
        };
      }
    })();

    return res.json({ status: "running", jobId, phase: job.phase });
  });

  app.post("/api/dapodik/tunnel/test-cancel/:jobId", requireAuth, requireAdmin, (req, res) => {
    const tenant: TenantContext | undefined = (req as any).tenant;
    const schoolId = tenant?.schoolId || "default";
    const authUser = (req as any).authUser;
    const ownerUsername = String(authUser?.username || "admin");
    const job = dapodikTestJobs.get(String(req.params.jobId || ""));
    if (!job || job.schoolId !== schoolId || job.ownerUsername !== ownerUsername) {
      return res.json({ status: "ok", cancelled: false });
    }
    if (job.status === "running" && job.abortController) {
      job.abortController.abort();
      job.abortController = undefined;
      job.status = "error";
      job.httpStatus = 422;
      job.finishedAt = Date.now();
      job.result = {
        status: "error",
        latencyMs: Date.now() - job.startedAt,
        message: "Pengujian koneksi dibatalkan."
      };
      return res.json({ status: "ok", cancelled: true });
    }
    return res.json({ status: "ok", cancelled: false });
  });

  app.get("/api/dapodik/tunnel/test-status/:jobId", requireAuth, requireAdmin, (req, res) => {
    const tenant: TenantContext | undefined = (req as any).tenant;
    const schoolId = tenant?.schoolId || "default";
    const authUser = (req as any).authUser;
    const ownerUsername = String(authUser?.username || "admin");
    const job = dapodikTestJobs.get(String(req.params.jobId || ""));
    if (!job || job.schoolId !== schoolId || job.ownerUsername !== ownerUsername) {
      return res.status(404).json({ status: "error", message: "Status pengujian koneksi tidak ditemukan atau sudah kedaluwarsa." });
    }
    return res.json({
      status: job.status,
      phase: job.phase,
      elapsedMs: (job.finishedAt || Date.now()) - job.startedAt,
      httpStatus: job.httpStatus,
      result: job.result
    });
  });

  // API - Dapodik HTTPS Tunnel Connection Test (Admin only, sync fallback with single-flight guard)
  app.post("/api/dapodik/tunnel/test", requireAuth, requireAdmin, async (req, res) => {
    const { tunnelUrl, npsn, token } = req.body || {};
    const urlCheck = validateHttpsTunnelUrl(tunnelUrl);
    if (!urlCheck.valid || !urlCheck.origin) {
      return res.status(400).json({ status: "error", message: urlCheck.error });
    }

    const cleanNpsn = String(npsn || "").trim();
    if (!/^[0-9A-Za-z_-]{4,20}$/.test(cleanNpsn)) {
      return res.status(400).json({ status: "error", message: "NPSN Sekolah harus valid (minimal 4 karakter)." });
    }

    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return res.status(400).json({ status: "error", message: "Access Token Web Service wajib diisi." });
    }

    const tenant: TenantContext | undefined = (req as any).tenant;
    const verifyCacheKey = makeDapodikVerifyKey(tenant?.schoolId || "default", urlCheck.origin, cleanNpsn, cleanToken);
    const startedAt = Date.now();
    try {
      const result = await runSingleFlightSekolahProbe(verifyCacheKey, urlCheck.origin, cleanNpsn, cleanToken, 55000);
      const latencyMs = Date.now() - startedAt;

      if (!result.ok) {
        const detailMsg = result.logicalError
          ? `Dapodik menolak koneksi: ${result.logicalError}`
          : formatDapodikHttpError(result.status, result.rawText, "getSekolah", result.httpOk, urlCheck.origin);
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          upstreamStatus: result.status,
          latencyMs,
          message: detailMsg
        });
      }

      const rows = extractDapodikRows(result.json);
      const sekolahRow = rows[0] || {};
      const schoolName = sekolahRow.nama || sekolahRow.nama_sekolah || `NPSN ${cleanNpsn}`;
      dapodikSchoolVerifyCache.set(verifyCacheKey, { verifiedAt: Date.now(), schoolName, latencyMs });

      return res.json({
        status: "success",
        latencyMs,
        schoolName,
        npsn: cleanNpsn,
        endpoint: `${urlCheck.origin}/WebService/getSekolah`,
        rowCount: rows.length,
        message: `Koneksi berhasil ke ${schoolName} (${latencyMs} ms).`
      });
    } catch (err: any) {
      const latencyMs = Date.now() - startedAt;
      return res.status(422).json({
        status: "error",
        latencyMs,
        message: formatDapodikTestError(err, 55)
      });
    }
  });

  interface DapodikPullJob {
    id: string;
    schoolId: string;
    ownerUsername: string;
    status: "running" | "done" | "error";
    phase: string;
    startedAt: number;
    finishedAt?: number;
    httpStatus?: number;
    result?: any;
  }

  const pruneOldDapodikJobs = () => {
    void store.pruneOldDapodikJobs(15 * 60 * 1000);
  };

  const fetchDapodikWithTransientRetry = async (
    origin: string,
    endpointName: string,
    cleanNpsn: string,
    cleanToken: string,
    timeoutMs: number,
    extraQuery?: Record<string, string>,
    externalSignal?: AbortSignal
  ) => {
    let lastError: any;
    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptStarted = Date.now();
      try {
        const res = await fetchDapodikWebService(
          origin,
          endpointName,
          cleanNpsn,
          cleanToken,
          timeoutMs,
          extraQuery,
          externalSignal
        );
        const attemptMs = Date.now() - attemptStarted;
        // Retry once only on fast transient gateway hiccups (502/503/504 or empty HTTP 200)
        const isTransientGateway = !res.httpOk && [502, 503, 504].includes(res.status);
        const isEmptyBody = res.httpOk && res.json === null && !res.rawText;
        if ((isTransientGateway || isEmptyBody) && attempt === 0 && attemptMs < 10000 && !externalSignal?.aborted) {
          await new Promise(resolve => setTimeout(resolve, 900));
          continue;
        }
        return res;
      } catch (err: any) {
        lastError = err;
        const attemptMs = Date.now() - attemptStarted;
        // Do NOT retry timeouts, cancellations, or slow failures to avoid queueing duplicate PHP queries
        if (
          err?.name === "AbortError" ||
          err?.dapodikCancelled ||
          externalSignal?.aborted ||
          attemptMs >= 10000 ||
          attempt === 1
        ) {
          throw err;
        }
        await new Promise(resolve => setTimeout(resolve, 900));
      }
    }
    throw lastError;
  };

  const executeDapodikTunnelPull = async (
    params: {
      origin: string;
      cleanNpsn: string;
      cleanToken: string;
      selected: { sekolah: boolean; gtk: boolean; rombel: boolean; pesertaDidik: boolean };
      rombelLookup?: any;
      gtkLookup?: any;
    },
    onPhase?: (phase: string) => void
  ): Promise<{ httpStatus: number; payload: any }> => {
    const { origin, cleanNpsn, cleanToken, selected, rombelLookup, gtkLookup } = params;
    const warnings: string[] = [];

    let pulledSekolah: any = null;
    let pulledGuru: any[] = [];
    let pulledRombel: any[] = [];
    let pulledSiswa: any[] = [];
    const ptkIdToGuru = new Map<string, any>();

    if (Array.isArray(gtkLookup) && gtkLookup.length > 0 && !selected.gtk) {
      pulledGuru = gtkLookup
        .filter((g: any) => g && typeof g === "object" && String(g.nama || "").trim())
        .map((g: any) => {
          const item = {
            ptkId: String(g.ptkId || ""),
            nama: formatNamaGuru(String(g.nama || "")),
            nip: String(g.nip || "-").trim(),
            nuptk: String(g.nuptk || "").trim(),
            nik: String(g.nik || "").trim(),
            email: String(g.email || "").trim(),
            jabatan: String(g.jabatan || "Guru").trim(),
            kelas: String(g.kelas || "-").trim(),
            paralel: String(g.paralel || "-").trim()
          };
          if (item.ptkId) ptkIdToGuru.set(item.ptkId, item);
          return item;
        });
    }

    const rombelIdToMeta = new Map<string, { kelas: string; paralel: string; nama: string }>();
    if (rombelLookup && typeof rombelLookup === "object") {
      for (const [rid, meta] of Object.entries(rombelLookup)) {
        if (meta && typeof meta === "object") {
          const m = meta as any;
          rombelIdToMeta.set(String(rid), {
            kelas: String(m.kelas || "V"),
            paralel: String(m.paralel || "A"),
            nama: String(m.nama || "")
          });
        }
      }
    }

    const hasProvidedGtkLookup = Array.isArray(gtkLookup) && gtkLookup.length > 0;
    const needSekolah = selected.sekolah;
    const needGtk = selected.gtk || (selected.rombel && !hasProvidedGtkLookup);
    const needRombel = selected.rombel || (selected.pesertaDidik && rombelIdToMeta.size === 0);
    const needPd = selected.pesertaDidik;

    try {
      await assertPublicResolvableUrl(origin);

      // Run Dapodik Web Service requests sequentially to avoid overloading local Apache/PHP/PostgreSQL
      let resSek: Awaited<ReturnType<typeof fetchDapodikWebService>> | null = null;
      let resGtk: Awaited<ReturnType<typeof fetchDapodikWebService>> | null = null;
      let resRombel: Awaited<ReturnType<typeof fetchDapodikWebService>> | null = null;
      let resPd: Awaited<ReturnType<typeof fetchDapodikWebService>> | null = null;

      if (needSekolah) {
        onPhase?.("Menarik Identitas Sekolah (getSekolah)...");
        resSek = await fetchDapodikWithTransientRetry(origin, "getSekolah", cleanNpsn, cleanToken, 30000);
      }
      if (needGtk) {
        onPhase?.("Menarik Data Guru / PTK (getGtk)...");
        resGtk = await fetchDapodikWithTransientRetry(origin, "getGtk", cleanNpsn, cleanToken, 45000);
        const gtkErrHint = `${resGtk.logicalError || ""} ${resGtk.rawText || ""}`.toLowerCase();
        const shouldFallbackToGetPtk =
          !resGtk.ok &&
          (resGtk.status === 404 ||
            resGtk.status === 405 ||
            gtkErrHint.includes("not found") ||
            gtkErrHint.includes("does not exist") ||
            gtkErrHint.includes("tidak ditemukan"));
        if (shouldFallbackToGetPtk) {
          onPhase?.("Mencoba endpoint alternatif Data PTK (getPTK)...");
          const resPtk = await fetchDapodikWithTransientRetry(origin, "getPTK", cleanNpsn, cleanToken, 45000);
          if (resPtk.ok) {
            resGtk = resPtk;
          }
        }
      }
      if (needRombel) {
        onPhase?.("Menarik Data Kelas / Rombel (getRombonganBelajar)...");
        resRombel = await fetchDapodikWithTransientRetry(origin, "getRombonganBelajar", cleanNpsn, cleanToken, 45000);
      }
      if (needPd) {
        onPhase?.("Menarik Data Siswa (getPesertaDidik)...");
        resPd = await fetchDapodikWithTransientRetry(origin, "getPesertaDidik", cleanNpsn, cleanToken, 150000);
      }

      let gtkRowsCache: any[] = [];
      let rombelRowsCache: any[] = [];

      if (resGtk && resGtk.ok) {
        gtkRowsCache = extractDapodikRows(resGtk.json);
        pulledGuru = gtkRowsCache
          .map((row: any) => {
            const rawName = String(row.nama || "").trim();
            if (!rawName) return null;
            const fullName = formatNamaGuru(
              [row.gelar_depan, rawName, row.gelar_belakang]
                .filter(Boolean)
                .map((s: any) => String(s).trim())
                .join(" ")
            );
            const cleanNip = cleanDapodikNip(row.nip);
            const cleanNuptk = cleanDapodikNip(row.nuptk);
            const cleanNik = cleanDapodikNip(row.nik);
            const item = {
              ptkId: String(row.ptk_id || ""),
              nama: fullName,
              nip: cleanNip || cleanNuptk || "-",
              nuptk: cleanNuptk,
              nik: cleanNik,
              email: String(row.email || "").trim(),
              jabatan: String(row.jenis_ptk_id_str || row.jabatan_ptk || "Guru").trim(),
              kelas: "-",
              paralel: "-"
            };
            if (item.ptkId) ptkIdToGuru.set(item.ptkId, item);
            return item;
          })
          .filter(Boolean);
      } else if (resGtk && selected.gtk) {
        warnings.push(
          resGtk.logicalError
            ? `getGtk: ${resGtk.logicalError}`
            : `getGtk gagal (HTTP ${resGtk.status})`
        );
      }

      if (resRombel && resRombel.ok) {
        rombelRowsCache = extractDapodikRows(resRombel.json);
      }

      let activeTahunDanSemester = parseDapodikTahunDanSemester(
        resSek?.json,
        resRombel?.json,
        resGtk?.json,
        resPd?.json,
        rombelRowsCache[0],
        gtkRowsCache[0]
      );

      let kepsekFallback = { nama: "", nip: "" };

      if (resSek) {
        if (!resSek.ok) {
          return {
            httpStatus: 422,
            payload: {
              status: "error",
              errorSource: "dapodik",
              upstreamStatus: resSek.status,
              message: resSek.logicalError
                ? `Dapodik (getSekolah): ${resSek.logicalError}`
                : formatDapodikHttpError(resSek.status, resSek.rawText, "getSekolah", resSek.httpOk, origin)
            }
          };
        }
        const rows = extractDapodikRows(resSek.json);
        const row = rows[0];
        if (row) {
          const directNamaKepsek = String(
            row.kepala_sekolah || row.nama_kepsek || row.kepsek || row.nama_kepala_sekolah || row.kepala_sekolah_nama || ""
          ).trim();
          const directNipKepsek = cleanDapodikNip(
            row.nip_kepsek || row.nip_kepala_sekolah || row.kepsek_nip || row.kepala_sekolah_nip || row.nip_ks
          );
          const directTahunSem = parseDapodikTahunDanSemester(row, resSek.json);

          if (!directNamaKepsek || !directNipKepsek) {
            if (gtkRowsCache.length === 0 && !resGtk && !hasProvidedGtkLookup) {
              try {
                let fallbackGtkRes = await fetchDapodikWebService(origin, "getGtk", cleanNpsn, cleanToken, 30000);
                if (!fallbackGtkRes.ok && (fallbackGtkRes.status === 404 || fallbackGtkRes.status === 405)) {
                  const fallbackPtkRes = await fetchDapodikWebService(origin, "getPTK", cleanNpsn, cleanToken, 30000);
                  if (fallbackPtkRes.ok) {
                    fallbackGtkRes = fallbackPtkRes;
                  }
                }
                if (fallbackGtkRes.ok) {
                  gtkRowsCache = extractDapodikRows(fallbackGtkRes.json);
                  if (!directTahunSem.tahunPelajaran || !directTahunSem.semester) {
                    const fromGtk = parseDapodikTahunDanSemester(fallbackGtkRes.json, gtkRowsCache[0]);
                    activeTahunDanSemester = {
                      tahunPelajaran: activeTahunDanSemester.tahunPelajaran || fromGtk.tahunPelajaran,
                      semester: activeTahunDanSemester.semester || fromGtk.semester
                    };
                  }
                }
              } catch {
                // Non-blocking fallback
              }
            }
            if (gtkRowsCache.length > 0) {
              kepsekFallback = resolveKepsekFromGtkRows(gtkRowsCache, directNamaKepsek);
            } else if (pulledGuru.length > 0) {
              const matched = pulledGuru.find(g => String(g.jabatan || "").toLowerCase().includes("kepala sekolah"))
                || (directNamaKepsek
                  ? pulledGuru.find(g => {
                      const gNorm = normalizePersonNameForMatch(g.nama);
                      const dNorm = normalizePersonNameForMatch(directNamaKepsek);
                      return gNorm && dNorm && (gNorm.includes(dNorm) || dNorm.includes(gNorm));
                    })
                  : undefined);
              if (matched) {
                kepsekFallback = { nama: matched.nama, nip: cleanDapodikNip(matched.nip) };
              }
            }
          }

          let resolvedTahunPelajaran = directTahunSem.tahunPelajaran || activeTahunDanSemester.tahunPelajaran;
          let resolvedSemester = directTahunSem.semester || activeTahunDanSemester.semester;
          if ((!resolvedTahunPelajaran || !resolvedSemester) && rombelRowsCache.length === 0 && !resRombel) {
            try {
              const fallbackRombelRes = await fetchDapodikWebService(origin, "getRombonganBelajar", cleanNpsn, cleanToken, 30000);
              if (fallbackRombelRes.ok) {
                rombelRowsCache = extractDapodikRows(fallbackRombelRes.json);
                const fromRombel = parseDapodikTahunDanSemester(fallbackRombelRes.json, rombelRowsCache[0]);
                resolvedTahunPelajaran = resolvedTahunPelajaran || fromRombel.tahunPelajaran;
                resolvedSemester = resolvedSemester || fromRombel.semester;
              }
            } catch {
              // Non-blocking fallback
            }
          }

          activeTahunDanSemester = {
            tahunPelajaran: resolvedTahunPelajaran,
            semester: resolvedSemester
          };

          const rawKabKotaStr = String(row.kabupaten_kota || row.kabupaten || "").trim();
          const cleanKabKota = rawKabKotaStr.replace(/^(Kab\.|Kabupaten|Kota)\s+/i, "").trim();
          const isKotaPrefix = /^kota\b/i.test(rawKabKotaStr);

          const detectedJenjang = detectJenjangFromDapodikSekolah(row);
          const detectedJenisSekolah = parseDapodikJenisSekolah(row);
          const rawSekolahId = String(row.sekolah_id || "").trim();
          const rawBentukId =
            row.bentuk_pendidikan_id !== undefined && row.bentuk_pendidikan_id !== null
              ? String(row.bentuk_pendidikan_id).trim()
              : "";
          const rawBentukStr = String(row.bentuk_pendidikan_id_str || row.bentuk_pendidikan || "").trim();

          pulledSekolah = {
            namaSekolah: String(row.nama || row.nama_sekolah || "").trim(),
            npsn: String(row.npsn || cleanNpsn).trim(),
            nss: String(row.nss || "").trim(),
            alamatSekolah: String(row.alamat_jalan || row.alamat || "").trim(),
            kodePos: String(row.kode_pos || "").trim(),
            desaKelurahan: String(row.desa_kelurahan || row.desa || "").trim(),
            kecamatan: String(row.kecamatan || row.kecamatan_id_str || "").replace(/^Kec\.\s+/i, "").trim(),
            kabupatenKota: cleanKabKota,
            provinsi: String(row.provinsi || "").replace(/^Prov\.\s+/i, "").trim(),
            website: String(row.website || "").trim(),
            email: String(row.email || "").trim(),
            namaKepalaSekolah: formatNamaGuru(directNamaKepsek || kepsekFallback.nama),
            nipKepalaSekolah: directNipKepsek || kepsekFallback.nip,
            pemerintahDaerah: cleanKabKota ? `PEMERINTAH ${isKotaPrefix ? "KOTA" : "KABUPATEN"} ${cleanKabKota.toUpperCase()}` : "",
            tahunPelajaran: resolvedTahunPelajaran,
            semester: resolvedSemester,
            ...(rawSekolahId ? { sekolahId: rawSekolahId } : {}),
            ...(rawBentukId ? { bentukPendidikanId: rawBentukId } : {}),
            ...(rawBentukStr ? { bentukPendidikanStr: rawBentukStr } : {}),
            ...(detectedJenjang ? { jenjang: detectedJenjang } : {}),
            ...(detectedJenisSekolah ? { jenisSekolah: detectedJenisSekolah } : {})
          };
        }
      } else if (gtkRowsCache.length > 0) {
        kepsekFallback = resolveKepsekFromGtkRows(gtkRowsCache);
      }

      if (resRombel) {
        if (resRombel.ok) {
          const rombelRows = rombelRowsCache;
          const regularRows = rombelRows.filter((row: any) => {
            if (row.jenis_rombel === undefined || row.jenis_rombel === null || row.jenis_rombel === "") {
              return true;
            }
            const jenisStr = String(row.jenis_rombel_str || "").toLowerCase();
            return String(row.jenis_rombel) === "1" || jenisStr.includes("kelas");
          });
          const targetRombels = regularRows.length > 0 ? regularRows : rombelRows;
          if (rombelRows.length > 0) {
            const harvested = harvestMasterMapelFromRombelRows(rombelRows, pulledSekolah?.jenjang);
            if (harvested.length > 0) {
              void store.upsertMasterMapel(harvested).catch(() => {});
            }
          }

          pulledRombel = targetRombels.map((row: any) => {
            const parsed = parseKelasAndParalel(row.nama || row.nama_rombel || "", row.tingkat_pendidikan_id_str || row.tingkat_pendidikan_id);
            const rId = String(row.rombongan_belajar_id || "");
            if (rId) {
              rombelIdToMeta.set(rId, { kelas: parsed.kelas, paralel: parsed.paralel, nama: String(row.nama || "") });
            }
            const ptkId = String(row.ptk_id || "");
            const waliName = String(row.ptk_id_str || row.wali_kelas || "").trim();
            const matchedTeacher =
              (ptkId && ptkIdToGuru.get(ptkId)) ||
              pulledGuru.find(g => waliName && g.nama.toUpperCase().includes(waliName.toUpperCase()));
            if (matchedTeacher) {
              matchedTeacher.kelas = parsed.kelas;
              matchedTeacher.paralel = parsed.paralel;
              if (!matchedTeacher.jabatan.toLowerCase().includes("wali")) {
                matchedTeacher.jabatan = `Guru Kelas ${parsed.kelas}`;
              }
            }
            return {
              rombonganBelajarId: rId,
              nama: String(row.nama || `${parsed.kelas}${parsed.paralel}`),
              kelas: parsed.kelas,
              paralel: parsed.paralel,
              waliKelas: matchedTeacher?.nama || (waliName ? formatNamaGuru(waliName) : "-")
            };
          });
        } else if (selected.rombel) {
          warnings.push(
            resRombel.logicalError
              ? `getRombonganBelajar: ${resRombel.logicalError}`
              : `getRombonganBelajar gagal (HTTP ${resRombel.status})`
          );
        }
      }

      if (resPd) {
        if (!resPd.ok) {
          const code = resPd.status === 401 || resPd.status === 403 ? 401 : 422;
          return {
            httpStatus: code,
            payload: {
              status: "error",
              message: resPd.logicalError
                ? `Dapodik (getPesertaDidik): ${resPd.logicalError}`
                : formatDapodikHttpError(resPd.status, resPd.rawText, "getPesertaDidik", resPd.httpOk, origin)
            }
          };
        }
        const pdRows = extractDapodikRows(resPd.json);
        if (!activeTahunDanSemester.tahunPelajaran || !activeTahunDanSemester.semester) {
          const fromPd = parseDapodikTahunDanSemester(resPd.json, pdRows[0]);
          activeTahunDanSemester = {
            tahunPelajaran: activeTahunDanSemester.tahunPelajaran || fromPd.tahunPelajaran,
            semester: activeTahunDanSemester.semester || fromPd.semester
          };
        }
        const seenStudentKeys = new Set<string>();
        pulledSiswa = pdRows
          .map((row: any) => {
            const nama = String(row.nama || "").trim().toUpperCase();
            if (!nama) return null;
            const pdKey = String(row.peserta_didik_id || row.nisn || row.nipd || nama);
            if (seenStudentKeys.has(pdKey)) return null;
            seenStudentKeys.add(pdKey);

            const rombelMeta = row.rombongan_belajar_id ? rombelIdToMeta.get(String(row.rombongan_belajar_id)) : undefined;
            const parsedClass = rombelMeta
              ? { kelas: rombelMeta.kelas, paralel: rombelMeta.paralel }
              : parseKelasAndParalel(row.nama_rombel || row.rombel || "", row.tingkat_pendidikan_id_str || row.tingkat_pendidikan_id);
            const jkRaw = String(row.jenis_kelamin || "").trim().toUpperCase();

            return {
              nama,
              nis: String(row.nipd || row.nis || "").trim(),
              nisn: String(row.nisn || "").trim(),
              jenisKelamin: jkRaw === "P" || jkRaw.includes("PEREMPUAN") ? "Perempuan" : "Laki-laki",
              tempatLahir: String(row.tempat_lahir || "").trim(),
              tanggalLahir: String(row.tanggal_lahir || "2014-01-01").trim(),
              agama: String(row.agama_id_str || row.agama || "Islam").trim(),
              alamatRumah: String(row.alamat_jalan || row.alamat || "-").trim(),
              namaAyah: String(row.nama_ayah || "-").trim(),
              pekerjaanAyah: String(row.pekerjaan_ayah_id_str || "Swasta").trim(),
              namaIbu: String(row.nama_ibu || "-").trim(),
              pekerjaanIbu: String(row.pekerjaan_ibu_id_str || "IRT").trim(),
              noHp: String(row.nomor_telepon_seluler || row.no_hp || "-").trim(),
              namaWali: String(row.nama_wali || "-").trim(),
              pekerjaanWali: String(row.pekerjaan_wali_id_str || "-").trim(),
              sekolahAsal: String(row.sekolah_asal || "-").trim(),
              desaKelurahan: String(row.desa_kelurahan || "").trim(),
              kecamatan: String(row.kecamatan || "").trim(),
              kabupatenKota: String(row.kabupaten_kota || "").replace(/^(Kab\.|Kabupaten)\s+/i, "").trim(),
              provinsi: String(row.provinsi || "").trim(),
              kelas: parsedClass.kelas,
              paralel: parsedClass.paralel,
              pesertaDidikId: row.peserta_didik_id ? String(row.peserta_didik_id) : undefined,
              rombonganBelajarId: row.rombongan_belajar_id ? String(row.rombongan_belajar_id) : undefined
            };
          })
          .filter(Boolean);
        pulledSiswa = sortStudentsAlphabetically(pulledSiswa);
      }

      const includeGuruUpdates = selected.gtk || (selected.rombel && pulledGuru.length > 0);
      const cleanedGuru = includeGuruUpdates ? pulledGuru : [];

      const rombelLookupOut: Record<string, { kelas: string; paralel: string; nama: string }> = {};
      rombelIdToMeta.forEach((val, key) => {
        rombelLookupOut[key] = val;
      });

      return {
        httpStatus: 200,
        payload: {
          status: "success",
          warnings,
          rombelLookup: rombelLookupOut,
          gtkLookup: selected.gtk ? pulledGuru : undefined,
          activeMeta: {
            tahunPelajaran: pulledSekolah?.tahunPelajaran || activeTahunDanSemester.tahunPelajaran || "",
            semester: pulledSekolah?.semester || activeTahunDanSemester.semester || "",
            namaKepalaSekolah: pulledSekolah?.namaKepalaSekolah || kepsekFallback.nama || "",
            nipKepalaSekolah: pulledSekolah?.nipKepalaSekolah || kepsekFallback.nip || ""
          },
          summary: {
            sekolahUpdated: Boolean(pulledSekolah),
            guruCount: cleanedGuru.length,
            rombelCount: pulledRombel.length,
            siswaCount: pulledSiswa.length
          },
          data: {
            sekolah: pulledSekolah,
            guru: cleanedGuru,
            rombel: pulledRombel,
            siswa: pulledSiswa
          }
        }
      };
    } catch (err: any) {
      const isAbort = err?.name === "AbortError";
      return {
        httpStatus: 422,
        payload: {
          status: "error",
          message: isAbort
            ? `Penarikan data Dapodik timeout${selected.pesertaDidik ? " (>150 detik pada getPesertaDidik)" : ""}. Pastikan koneksi tunnel stabil dan Web Service Dapodik tidak sedang sibuk.`
            : `Gagal menarik data dari Dapodik (${err?.message || "network error"}).`
        }
      };
    }
  };

  const validatePullParams = (body: any) => {
    const { tunnelUrl, npsn, token, targets, rombelLookup, gtkLookup } = body || {};
    const urlCheck = validateHttpsTunnelUrl(tunnelUrl);
    if (!urlCheck.valid || !urlCheck.origin) {
      return { ok: false as const, status: 400, message: urlCheck.error };
    }
    const cleanNpsn = String(npsn || "").trim();
    if (!/^[0-9A-Za-z_-]{4,20}$/.test(cleanNpsn)) {
      return { ok: false as const, status: 400, message: "NPSN Sekolah tidak valid." };
    }
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return { ok: false as const, status: 400, message: "Access Token Web Service wajib diisi." };
    }
    const selected = {
      sekolah: Boolean(targets?.sekolah),
      gtk: Boolean(targets?.gtk),
      rombel: Boolean(targets?.rombel),
      pesertaDidik: Boolean(targets?.pesertaDidik)
    };
    if (!selected.sekolah && !selected.gtk && !selected.rombel && !selected.pesertaDidik) {
      return { ok: false as const, status: 400, message: "Pilih minimal satu jenis data untuk disinkronkan." };
    }
    return {
      ok: true as const,
      params: {
        origin: urlCheck.origin,
        cleanNpsn,
        cleanToken,
        selected,
        rombelLookup,
        gtkLookup
      }
    };
  };

  // API - Async Start Pull Job (avoids proxy gateway timeout on large 20+ class getPesertaDidik)
  app.post("/api/dapodik/tunnel/pull-start", requireAuth, requireAdmin, async (req, res) => {
    const check = validatePullParams(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    pruneOldDapodikJobs();
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const jobId = crypto.randomUUID();
    const job: DapodikPullJob = {
      id: jobId,
      schoolId: tenant.schoolId,
      ownerUsername: authUser.username,
      status: "running",
      phase: "Menghubungkan ke Web Service Dapodik...",
      startedAt: Date.now()
    };
    await store.upsertDapodikJob(job);

    void executeDapodikTunnelPull(check.params, (phase) => {
      job.phase = phase;
      void store.upsertDapodikJob(job);
    }).then(async (outcome) => {
      job.finishedAt = Date.now();
      job.httpStatus = outcome.httpStatus;
      job.result = outcome.payload;
      job.status = outcome.httpStatus === 200 && outcome.payload?.status === "success" ? "done" : "error";
      await store.upsertDapodikJob(job);
    }).catch(async (err: any) => {
      job.finishedAt = Date.now();
      job.httpStatus = 500;
      job.result = { status: "error", message: err?.message || "Terjadi kesalahan internal saat menarik data." };
      job.status = "error";
      await store.upsertDapodikJob(job);
    });

    return res.status(202).json({
      status: "accepted",
      jobId
    });
  });

  // API - Async Poll Pull Job Status
  app.get("/api/dapodik/tunnel/pull-status/:jobId", requireAuth, requireAdmin, async (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const job = await store.getDapodikJob(String(req.params.jobId || ""));
    if (!job || job.schoolId !== tenant.schoolId || job.ownerUsername !== authUser.username) {
      return res.status(404).json({ status: "error", message: "Job sinkronisasi tidak ditemukan atau sudah kedaluwarsa." });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      status: job.status,
      phase: job.phase,
      elapsedMs: (job.finishedAt || Date.now()) - job.startedAt,
      httpStatus: job.httpStatus,
      result: job.status === "running" ? undefined : job.result
    });
  });

  // API - Dapodik HTTPS Tunnel Pull & Normalize (Admin only, synchronous fallback)
  app.post("/api/dapodik/tunnel/pull", requireAuth, requireAdmin, async (req, res) => {
    const check = validatePullParams(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    res.setHeader("Cache-Control", "no-store");
    const outcome = await executeDapodikTunnelPull(check.params);
    return res.status(outcome.httpStatus).json(outcome.payload);
  });

  const validateDapodikNilaiConn = (body: any) => {
    const { tunnelUrl, npsn, token, semesterId } = body || {};
    const urlCheck = validateHttpsTunnelUrl(tunnelUrl);
    if (!urlCheck.valid || !urlCheck.origin) {
      return { ok: false as const, status: 400, message: urlCheck.error };
    }
    const cleanNpsn = String(npsn || "").trim();
    if (!/^[0-9A-Za-z_-]{4,20}$/.test(cleanNpsn)) {
      return { ok: false as const, status: 400, message: "NPSN Sekolah tidak valid." };
    }
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return { ok: false as const, status: 400, message: "Access Token Web Service wajib diisi." };
    }
    const cleanSemesterId = String(semesterId || "").trim();
    if (cleanSemesterId && !/^\d{5}$/.test(cleanSemesterId)) {
      return { ok: false as const, status: 400, message: "Format Semester ID Dapodik harus 5 digit (contoh: 20252)." };
    }
    return {
      ok: true as const,
      origin: urlCheck.origin,
      cleanNpsn,
      cleanToken,
      cleanSemesterId
    };
  };

  // =======================================================================
  // DUAL-MODE DAPODIK INGESTION: SHARED PARSER, UPLOAD JSON & SYNC AGENT
  // =======================================================================

  const hashSyncAgentToken = (rawToken: string): string =>
    crypto.createHash("sha256").update(String(rawToken || ""), "utf8").digest("hex");

  const verifySyncAgentToken = (providedToken: string, storedHexHash: string): boolean => {
    const cleanProvided = String(providedToken || "").trim();
    const cleanStored = String(storedHexHash || "").trim().toLowerCase();
    if (!cleanProvided || !/^[0-9a-f]{64}$/.test(cleanStored)) return false;
    const providedHex = hashSyncAgentToken(cleanProvided);
    const a = Buffer.from(providedHex, "hex");
    const b = Buffer.from(cleanStored, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  const getPublicOriginForRequest = (req: express.Request): string => {
    const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : (req.protocol || "https");
    const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    const safeHost = forwardedHost.replace(/[^A-Za-z0-9.:-]/g, "");
    return safeHost ? `${proto}://${safeHost}` : "";
  };

  function harvestMasterMapelFromRombelRows(rombelRows: any[], fallbackJenjang?: string): HarvestedMasterMapelInput[] {
    if (!Array.isArray(rombelRows) || rombelRows.length === 0) return [];
    const byId = new Map<number, HarvestedMasterMapelInput>();
    const inferUrutan = (nama: string, idStr: string, isP5: boolean, isMulok: boolean): number => {
      const s = nama.toLowerCase();
      if (isP5) return 90;
      if (s.includes("guru kelas")) return 99;
      if (s.includes("agama") || idStr.startsWith("1000")) return 1;
      if (s.includes("pancasila") || s.includes("ppkn") || idStr.startsWith("2000")) return 2;
      if (s.includes("bahasa indonesia") || idStr === "300110000") return 3;
      if (s.includes("matematika") || idStr === "401000000") return 4;
      if (s.includes("ipas") || idStr === "401900000" || /\bipa\b/.test(s)) return 5;
      if (/\bips\b/.test(s) || idStr === "401200000") return 6;
      if (s.includes("jasmani") || s.includes("olahraga") || s.includes("pjok") || idStr === "500010000") return 7;
      if (s.includes("seni") || idStr.startsWith("7001") || idStr === "843020100") return 8;
      if (s.includes("bahasa inggris") || idStr === "300210000") return 9;
      if (s.includes("informatika") || s.includes("tik") || idStr === "700106100") return 10;
      if (isMulok) return 20;
      return 50;
    };
    const cleanJenjang = String(fallbackJenjang || "").trim().toUpperCase();
    for (const rb of rombelRows) {
      const pembList = Array.isArray(rb?.pembelajaran) ? rb.pembelajaran : [];
      const rbKurikulum = String(rb?.kurikulum_id_str || "").trim();
      for (const p of pembList) {
        const rawId = String(p?.mata_pelajaran_id ?? "").trim();
        if (!/^\d{5,12}$/.test(rawId)) continue;
        const mapelId = Number(rawId);
        if (!Number.isSafeInteger(mapelId) || mapelId <= 0) continue;
        const namaResmi = String(p?.mata_pelajaran_id_str || p?.nama_mata_pelajaran || "").trim();
        const namaLokal = String(p?.nama_mata_pelajaran || "").trim();
        if (!namaResmi) continue;
        const combined = `${namaResmi} ${namaLokal}`;
        const isP5 = /berbasis\s*projek|\bp5\b|\bkokurikuler\b/i.test(combined);
        const isMulok = rawId.startsWith("3003") || /muatan\s*lokal|\bmulok\b|bahasa\s*daerah|potensi\s*daerah|bahasa\s*jawa|dawet/i.test(combined);
        const statusStr = String(p?.status_di_kurikulum_str || "").trim();
        const kelompok = isP5 ? "P5 / Kokurikuler" : isMulok ? "Muatan Lokal" : (statusStr || "Wajib");
        const kurikulum = String(p?.kurikulum_id_str || rbKurikulum || "").trim();
        const prev = byId.get(mapelId);
        byId.set(mapelId, {
          mataPelajaranId: mapelId,
          namaMapel: prev?.namaMapel || namaResmi,
          kurikulumIdStr: prev?.kurikulumIdStr || kurikulum,
          jenjang: prev?.jenjang || cleanJenjang,
          kelompokMapel: prev?.kelompokMapel || kelompok,
          urutanRapor: prev?.urutanRapor ?? inferUrutan(namaResmi, rawId, isP5, isMulok),
          isP5: Boolean(prev?.isP5 || isP5),
          isMulok: Boolean(prev?.isMulok || isMulok)
        });
      }
    }
    return Array.from(byId.values());
  }

  const parseDapodikPayloadBundle = (input: {
    sekolahJson?: any;
    gtkJson?: any;
    rombelJson?: any;
    pesertaDidikJson?: any;
    cleanNpsn?: string;
    rombelLookup?: any;
    gtkLookup?: any;
    includeGuruUpdates?: boolean;
  }) => {
    const warnings: string[] = [];
    const cleanNpsn = String(input.cleanNpsn || "").trim();
    let pulledSekolah: any = null;
    let pulledGuru: any[] = [];
    let pulledRombel: any[] = [];
    let pulledSiswa: any[] = [];
    const ptkIdToGuru = new Map<string, any>();

    if (Array.isArray(input.gtkLookup) && input.gtkLookup.length > 0 && !input.gtkJson) {
      pulledGuru = input.gtkLookup
        .filter((g: any) => g && typeof g === "object" && String(g.nama || "").trim())
        .map((g: any) => {
          const item = {
            ptkId: String(g.ptkId || ""),
            nama: formatNamaGuru(String(g.nama || "")),
            nip: String(g.nip || "-").trim(),
            nuptk: String(g.nuptk || "").trim(),
            nik: String(g.nik || "").trim(),
            email: String(g.email || "").trim(),
            jabatan: String(g.jabatan || "Guru").trim(),
            kelas: String(g.kelas || "-").trim(),
            paralel: String(g.paralel || "-").trim(),
            isActive: true
          };
          if (item.ptkId) ptkIdToGuru.set(item.ptkId, item);
          return item;
        });
    }

    const rombelIdToMeta = new Map<string, { kelas: string; paralel: string; nama: string }>();
    if (input.rombelLookup && typeof input.rombelLookup === "object") {
      for (const [rid, meta] of Object.entries(input.rombelLookup)) {
        if (meta && typeof meta === "object") {
          const m = meta as any;
          rombelIdToMeta.set(String(rid), {
            kelas: String(m.kelas || "V"),
            paralel: String(m.paralel || "A"),
            nama: String(m.nama || "")
          });
        }
      }
    }

    const gtkRowsCache = input.gtkJson ? extractDapodikRows(input.gtkJson) : [];
    const rombelRowsCache = input.rombelJson ? extractDapodikRows(input.rombelJson) : [];
    const pdRowsCache = input.pesertaDidikJson ? extractDapodikRows(input.pesertaDidikJson) : [];
    const sekRowsCache = input.sekolahJson ? extractDapodikRows(input.sekolahJson) : [];

    if (gtkRowsCache.length > 0) {
      pulledGuru = gtkRowsCache
        .map((row: any) => {
          const rawName = String(row?.nama || "").trim();
          if (!rawName) return null;
          const fullName = formatNamaGuru(
            [row.gelar_depan, rawName, row.gelar_belakang]
              .filter(Boolean)
              .map((s: any) => String(s).trim())
              .join(" ")
          );
          const cleanNip = cleanDapodikNip(row.nip);
          const cleanNuptk = cleanDapodikNip(row.nuptk);
          const cleanNik = cleanDapodikNip(row.nik);
          const item = {
            ptkId: String(row.ptk_id || "").trim(),
            nama: fullName,
            nip: cleanNip || cleanNuptk || "-",
            nuptk: cleanNuptk,
            nik: cleanNik,
            email: String(row.email || "").trim(),
            jabatan: String(row.jenis_ptk_id_str || row.jabatan_ptk || "Guru").trim(),
            kelas: "-",
            paralel: "-",
            isActive: true
          };
          if (item.ptkId) ptkIdToGuru.set(item.ptkId, item);
          return item;
        })
        .filter(Boolean);
    }

    let activeTahunDanSemester = parseDapodikTahunDanSemester(
      input.sekolahJson,
      input.rombelJson,
      input.gtkJson,
      input.pesertaDidikJson,
      sekRowsCache[0],
      rombelRowsCache[0],
      gtkRowsCache[0],
      pdRowsCache[0]
    );

    let kepsekFallback = { nama: "", nip: "" };
    if (gtkRowsCache.length > 0) {
      kepsekFallback = resolveKepsekFromGtkRows(gtkRowsCache);
    } else if (pulledGuru.length > 0) {
      const matched = pulledGuru.find(g => String(g.jabatan || "").toLowerCase().includes("kepala sekolah"));
      if (matched) kepsekFallback = { nama: matched.nama, nip: cleanDapodikNip(matched.nip) };
    }

    if (sekRowsCache.length > 0) {
      const row = sekRowsCache[0];
      const directNamaKepsek = String(
        row.kepala_sekolah || row.nama_kepsek || row.kepsek || row.nama_kepala_sekolah || row.kepala_sekolah_nama || ""
      ).trim();
      const directNipKepsek = cleanDapodikNip(
        row.nip_kepsek || row.nip_kepala_sekolah || row.kepsek_nip || row.kepala_sekolah_nip || row.nip_ks
      );
      if ((!directNamaKepsek || !directNipKepsek) && gtkRowsCache.length > 0) {
        kepsekFallback = resolveKepsekFromGtkRows(gtkRowsCache, directNamaKepsek);
      }
      const directTahunSem = parseDapodikTahunDanSemester(row, input.sekolahJson);
      const resolvedTahunPelajaran = directTahunSem.tahunPelajaran || activeTahunDanSemester.tahunPelajaran;
      const resolvedSemester = directTahunSem.semester || activeTahunDanSemester.semester;
      activeTahunDanSemester = { tahunPelajaran: resolvedTahunPelajaran, semester: resolvedSemester };

      const rawKabKotaStr = String(row.kabupaten_kota || row.kabupaten || "").trim();
      const cleanKabKota = rawKabKotaStr.replace(/^(Kab\.|Kabupaten|Kota)\s+/i, "").trim();
      const isKotaPrefix = /^kota\b/i.test(rawKabKotaStr);
      const detectedJenjang = detectJenjangFromDapodikSekolah(row);
      const detectedJenisSekolah = parseDapodikJenisSekolah(row);
      const rawSekolahId = String(row.sekolah_id || "").trim();
      const rawBentukId =
        row.bentuk_pendidikan_id !== undefined && row.bentuk_pendidikan_id !== null
          ? String(row.bentuk_pendidikan_id).trim()
          : "";
      const rawBentukStr = String(row.bentuk_pendidikan_id_str || row.bentuk_pendidikan || "").trim();

      pulledSekolah = {
        namaSekolah: String(row.nama || row.nama_sekolah || "").trim(),
        npsn: String(row.npsn || cleanNpsn).trim(),
        nss: String(row.nss || "").trim(),
        alamatSekolah: String(row.alamat_jalan || row.alamat || "").trim(),
        kodePos: String(row.kode_pos || "").trim(),
        desaKelurahan: String(row.desa_kelurahan || row.desa || "").trim(),
        kecamatan: String(row.kecamatan || row.kecamatan_id_str || "").replace(/^Kec\.\s+/i, "").trim(),
        kabupatenKota: cleanKabKota,
        provinsi: String(row.provinsi || "").replace(/^Prov\.\s+/i, "").trim(),
        website: String(row.website || "").trim(),
        email: String(row.email || "").trim(),
        namaKepalaSekolah: formatNamaGuru(directNamaKepsek || kepsekFallback.nama),
        nipKepalaSekolah: directNipKepsek || kepsekFallback.nip,
        pemerintahDaerah: cleanKabKota ? `PEMERINTAH ${isKotaPrefix ? "KOTA" : "KABUPATEN"} ${cleanKabKota.toUpperCase()}` : "",
        tahunPelajaran: resolvedTahunPelajaran,
        semester: resolvedSemester,
        ...(rawSekolahId ? { sekolahId: rawSekolahId } : {}),
        ...(rawBentukId ? { bentukPendidikanId: rawBentukId } : {}),
        ...(rawBentukStr ? { bentukPendidikanStr: rawBentukStr } : {}),
        ...(detectedJenjang ? { jenjang: detectedJenjang } : {}),
        ...(detectedJenisSekolah ? { jenisSekolah: detectedJenisSekolah } : {})
      };
    }

    if (rombelRowsCache.length > 0) {
      const regularRows = rombelRowsCache.filter((row: any) => {
        if (row.jenis_rombel === undefined || row.jenis_rombel === null || row.jenis_rombel === "") return true;
        const jenisStr = String(row.jenis_rombel_str || "").toLowerCase();
        return String(row.jenis_rombel) === "1" || jenisStr.includes("kelas");
      });
      const targetRombels = regularRows.length > 0 ? regularRows : rombelRowsCache;
      pulledRombel = targetRombels.map((row: any) => {
        const parsed = parseKelasAndParalel(row.nama || row.nama_rombel || "", row.tingkat_pendidikan_id_str || row.tingkat_pendidikan_id);
        const rId = String(row.rombongan_belajar_id || "").trim();
        if (rId) {
          rombelIdToMeta.set(rId, { kelas: parsed.kelas, paralel: parsed.paralel, nama: String(row.nama || "") });
        }
        const ptkId = String(row.ptk_id || "").trim();
        const waliName = String(row.ptk_id_str || row.wali_kelas || "").trim();
        const matchedTeacher =
          (ptkId && ptkIdToGuru.get(ptkId)) ||
          pulledGuru.find(g => waliName && g.nama.toUpperCase().includes(waliName.toUpperCase()));
        if (matchedTeacher) {
          matchedTeacher.kelas = parsed.kelas;
          matchedTeacher.paralel = parsed.paralel;
          if (!String(matchedTeacher.jabatan || "").toLowerCase().includes("wali")) {
            matchedTeacher.jabatan = `Guru Kelas ${parsed.kelas}`;
          }
        }
        return {
          rombonganBelajarId: rId,
          nama: String(row.nama || `${parsed.kelas}${parsed.paralel}`),
          kelas: parsed.kelas,
          paralel: parsed.paralel,
          waliKelas: matchedTeacher?.nama || (waliName ? formatNamaGuru(waliName) : "-")
        };
      });
    }

    if (pdRowsCache.length > 0) {
      const seenStudentKeys = new Set<string>();
      pulledSiswa = pdRowsCache
        .map((row: any) => {
          const nama = String(row?.nama || "").trim().toUpperCase();
          if (!nama) return null;
          const pdKey = String(row.peserta_didik_id || row.nisn || row.nipd || nama);
          if (seenStudentKeys.has(pdKey)) return null;
          seenStudentKeys.add(pdKey);

          const rombelMeta = row.rombongan_belajar_id ? rombelIdToMeta.get(String(row.rombongan_belajar_id)) : undefined;
          const parsedClass = rombelMeta
            ? { kelas: rombelMeta.kelas, paralel: rombelMeta.paralel }
            : parseKelasAndParalel(row.nama_rombel || row.rombel || "", row.tingkat_pendidikan_id_str || row.tingkat_pendidikan_id);
          const jkRaw = String(row.jenis_kelamin || "").trim().toUpperCase();

          return {
            nama,
            nis: String(row.nipd || row.nis || "").trim(),
            nisn: String(row.nisn || "").trim(),
            jenisKelamin: jkRaw === "P" || jkRaw.includes("PEREMPUAN") ? "Perempuan" : "Laki-laki",
            tempatLahir: String(row.tempat_lahir || "").trim(),
            tanggalLahir: String(row.tanggal_lahir || "2014-01-01").trim(),
            agama: String(row.agama_id_str || row.agama || "Islam").trim(),
            alamatRumah: String(row.alamat_jalan || row.alamat || "-").trim(),
            namaAyah: String(row.nama_ayah || "-").trim(),
            pekerjaanAyah: String(row.pekerjaan_ayah_id_str || "Swasta").trim(),
            namaIbu: String(row.nama_ibu || "-").trim(),
            pekerjaanIbu: String(row.pekerjaan_ibu_id_str || "IRT").trim(),
            noHp: String(row.nomor_telepon_seluler || row.no_hp || "-").trim(),
            namaWali: String(row.nama_wali || "-").trim(),
            pekerjaanWali: String(row.pekerjaan_wali_id_str || "-").trim(),
            sekolahAsal: String(row.sekolah_asal || "-").trim(),
            desaKelurahan: String(row.desa_kelurahan || "").trim(),
            kecamatan: String(row.kecamatan || "").trim(),
            kabupatenKota: String(row.kabupaten_kota || "").replace(/^(Kab\.|Kabupaten)\s+/i, "").trim(),
            provinsi: String(row.provinsi || "").trim(),
            kelas: parsedClass.kelas,
            paralel: parsedClass.paralel,
            pesertaDidikId: row.peserta_didik_id ? String(row.peserta_didik_id).trim() : undefined,
            rombonganBelajarId: row.rombongan_belajar_id ? String(row.rombongan_belajar_id).trim() : undefined
          };
        })
        .filter(Boolean);
      pulledSiswa = sortStudentsAlphabetically(pulledSiswa);
    }

    const rombelLookupOut: Record<string, { kelas: string; paralel: string; nama: string }> = {};
    rombelIdToMeta.forEach((val, key) => {
      rombelLookupOut[key] = val;
    });

    const cleanedGuru = input.includeGuruUpdates === false ? [] : pulledGuru;

    const harvestedMasterMapel = harvestMasterMapelFromRombelRows(rombelRowsCache, pulledSekolah?.jenjang);

    return {
      sekolah: pulledSekolah,
      guru: cleanedGuru,
      rombel: pulledRombel,
      siswa: pulledSiswa,
      rombelLookup: rombelLookupOut,
      harvestedMasterMapel,
      activeMeta: {
        tahunPelajaran: pulledSekolah?.tahunPelajaran || activeTahunDanSemester.tahunPelajaran || "",
        semester: pulledSekolah?.semester || activeTahunDanSemester.semester || "",
        namaKepalaSekolah: pulledSekolah?.namaKepalaSekolah || kepsekFallback.nama || "",
        nipKepalaSekolah: pulledSekolah?.nipKepalaSekolah || kepsekFallback.nip || ""
      },
      warnings
    };
  };

  const applyDapodikIngestToTenant = async (
    tenant: TenantContext,
    parsed: ReturnType<typeof parseDapodikPayloadBundle>,
    options: {
      source: "upload_json" | "sync_agent";
      softDeactivateMissing?: boolean;
      incomingNpsn?: string;
    }
  ) => {
    const tenantDb = tenant.db;
    const tenantNpsn = String(tenantDb?.sekolah?.npsn || tenant.schoolId || "").trim();
    const payloadNpsn = String(parsed.sekolah?.npsn || options.incomingNpsn || "").trim();

    if (
      payloadNpsn &&
      tenantNpsn &&
      !/^(default|sekolah)/i.test(tenantNpsn) &&
      payloadNpsn !== tenantNpsn
    ) {
      return {
        ok: false as const,
        httpStatus: 409,
        message: `NPSN pada data (${payloadNpsn}) tidak cocok dengan sekolah aktif (${tenantNpsn}). Penggabungan dibatalkan agar data lintas sekolah tidak tercampur.`
      };
    }

    let sekolahUpdated = false;
    let guruAdded = 0;
    let guruUpdated = 0;
    let guruDeactivated = 0;
    let siswaAdded = 0;
    let siswaUpdated = 0;
    let siswaDeactivated = 0;

    if (parsed.sekolah) {
      const s = parsed.sekolah;
      tenantDb.sekolah = {
        ...tenantDb.sekolah,
        ...(s.jenjang ? { jenjang: s.jenjang } : {}),
        ...(s.jenisSekolah ? { jenisSekolah: s.jenisSekolah } : {}),
        ...(s.sekolahId ? { sekolahId: s.sekolahId } : {}),
        ...(s.bentukPendidikanId ? { bentukPendidikanId: s.bentukPendidikanId } : {}),
        ...(s.bentukPendidikanStr ? { bentukPendidikanStr: s.bentukPendidikanStr } : {}),
        namaSekolah: s.namaSekolah || tenantDb.sekolah.namaSekolah,
        npsn: s.npsn || tenantDb.sekolah.npsn,
        nss: s.nss || tenantDb.sekolah.nss,
        alamatSekolah: s.alamatSekolah || tenantDb.sekolah.alamatSekolah,
        kodePos: s.kodePos || tenantDb.sekolah.kodePos,
        desaKelurahan: s.desaKelurahan || tenantDb.sekolah.desaKelurahan,
        kecamatan: s.kecamatan || tenantDb.sekolah.kecamatan,
        kabupatenKota: s.kabupatenKota || tenantDb.sekolah.kabupatenKota,
        provinsi: s.provinsi || tenantDb.sekolah.provinsi,
        website: s.website || tenantDb.sekolah.website,
        email: s.email || tenantDb.sekolah.email,
        namaKepalaSekolah: s.namaKepalaSekolah || tenantDb.sekolah.namaKepalaSekolah,
        nipKepalaSekolah: s.nipKepalaSekolah || tenantDb.sekolah.nipKepalaSekolah,
        pemerintahDaerah: s.pemerintahDaerah || tenantDb.sekolah.pemerintahDaerah,
        tahunPelajaran: s.tahunPelajaran || tenantDb.sekolah.tahunPelajaran,
        semester: s.semester || tenantDb.sekolah.semester
      };
      sekolahUpdated = true;
    }

    if (parsed.guru.length > 0) {
      const nextGuru = Array.isArray(tenantDb.guru) ? [...tenantDb.guru] : [];
      const seenPtkIds = new Set<string>();
      const seenGuruIndices = new Set<number>();

      for (const incoming of parsed.guru) {
        const incPtkId = String(incoming.ptkId || "").trim();
        const incNip = String(incoming.nip || "").trim();
        const hasValidNip = incNip !== "" && incNip !== "-";
        const incNamaKey = String(incoming.nama || "").trim().toUpperCase();
        const incNama = formatNamaGuru(String(incoming.nama || ""));
        if (!incNamaKey) continue;
        if (incPtkId) seenPtkIds.add(incPtkId);

        const idx = nextGuru.findIndex((g: any) => {
          const gPtkId = String(g?.ptkId || "").trim();
          if (incPtkId && gPtkId && gPtkId === incPtkId) return true;
          const gNip = String(g?.nip || "").trim();
          if (hasValidNip && gNip && gNip !== "-" && gNip === incNip) return true;
          return String(g?.nama || "").trim().toUpperCase() === incNamaKey;
        });

        if (idx !== -1) {
          const existing = nextGuru[idx];
          nextGuru[idx] = {
            ...existing,
            ...incoming,
            ptkId: incPtkId || existing.ptkId,
            nuptk: incoming.nuptk || existing.nuptk || "",
            nik: incoming.nik || existing.nik || "",
            email: incoming.email || existing.email || "",
            isActive: true,
            nama: incNama
          };
          seenGuruIndices.add(idx);
          guruUpdated++;
        } else {
          const newId = "g_" + crypto.randomBytes(5).toString("hex");
          nextGuru.push({
            id: newId,
            ...incoming,
            isActive: true,
            nama: incNama
          });
          seenGuruIndices.add(nextGuru.length - 1);
          guruAdded++;
        }
      }

      if (options.softDeactivateMissing) {
        for (let i = 0; i < nextGuru.length; i++) {
          const g = nextGuru[i];
          if (seenGuruIndices.has(i)) continue;
          const gPtkId = String(g?.ptkId || "").trim();
          // Only soft-deactivate records that originally came from Dapodik (have ptkId)
          if (gPtkId && !seenPtkIds.has(gPtkId) && g.isActive !== false) {
            nextGuru[i] = { ...g, isActive: false };
            guruDeactivated++;
          }
        }
      }

      tenantDb.guru = nextGuru;
    }

    if (parsed.siswa.length > 0) {
      const nextSiswa = Array.isArray(tenantDb.siswa) ? [...tenantDb.siswa] : [];
      const seenPdIds = new Set<string>();
      const seenSiswaIndices = new Set<number>();

      for (const incoming of parsed.siswa) {
        const incPdId = String(incoming.pesertaDidikId || "").trim();
        const incNisn = String(incoming.nisn || "").trim();
        const incNis = String(incoming.nis || "").trim();
        const hasValidNisn = incNisn !== "" && incNisn !== "-";
        const hasValidNis = incNis !== "" && incNis !== "-";
        const incNama = String(incoming.nama || "").trim().toUpperCase();
        if (!incNama) continue;
        if (incPdId) seenPdIds.add(incPdId);

        const idx = nextSiswa.findIndex((s: any) => {
          const sPdId = String(s?.pesertaDidikId || "").trim();
          if (incPdId && sPdId && sPdId === incPdId) return true;
          const sNisn = String(s?.nisn || "").trim();
          const sNis = String(s?.nis || "").trim();
          if (hasValidNisn && sNisn && sNisn !== "-" && sNisn === incNisn) return true;
          if (hasValidNis && sNis && sNis !== "-" && sNis === incNis) return true;
          if (!incPdId && !hasValidNisn && !hasValidNis) {
            return String(s?.nama || "").trim().toUpperCase() === incNama;
          }
          return false;
        });

        if (idx !== -1) {
          const existing = nextSiswa[idx];
          nextSiswa[idx] = {
            ...existing,
            ...incoming,
            pesertaDidikId: incPdId || existing.pesertaDidikId,
            rombonganBelajarId: incoming.rombonganBelajarId || existing.rombonganBelajarId,
            statusSiswa: "Aktif",
            nama: incNama
          };
          seenSiswaIndices.add(idx);
          siswaUpdated++;
        } else {
          const newId = "s_" + crypto.randomBytes(5).toString("hex");
          nextSiswa.push({
            id: newId,
            ...incoming,
            statusSiswa: "Aktif",
            nama: incNama
          });
          seenSiswaIndices.add(nextSiswa.length - 1);
          siswaAdded++;
        }
      }

      if (options.softDeactivateMissing) {
        for (let i = 0; i < nextSiswa.length; i++) {
          const s = nextSiswa[i];
          if (seenSiswaIndices.has(i)) continue;
          const sPdId = String(s?.pesertaDidikId || "").trim();
          const currentStatus = String(s?.statusSiswa || "Aktif");
          // Soft-deactivate instead of deleting so grades/attendance history stay intact
          if (sPdId && !seenPdIds.has(sPdId) && currentStatus === "Aktif") {
            nextSiswa[i] = { ...s, statusSiswa: "Mutasi" };
            siswaDeactivated++;
          }
        }
      }

      tenantDb.siswa = sortStudentsAlphabetically(nextSiswa);
    }

    const parts: string[] = [];
    if (sekolahUpdated) parts.push("Identitas sekolah diperbarui");
    if (parsed.guru.length > 0) {
      parts.push(`${guruAdded} guru baru, ${guruUpdated} diperbarui${guruDeactivated > 0 ? `, ${guruDeactivated} dinonaktifkan` : ""}`);
    }
    if (parsed.rombel.length > 0) parts.push(`${parsed.rombel.length} rombel`);
    if (parsed.siswa.length > 0) {
      parts.push(`${siswaAdded} siswa baru, ${siswaUpdated} diperbarui${siswaDeactivated > 0 ? `, ${siswaDeactivated} mutasi/nonaktif` : ""}`);
    }
    const sourceLabel = options.source === "sync_agent" ? "Sync Agent" : "Upload JSON";
    const summaryText = parts.length > 0 ? `${sourceLabel}: ${parts.join(" • ")}` : `${sourceLabel}: Tidak ada baris baru.`;

    if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
      tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
    }
    tenantDb.dapodikSyncState.lastPullAt = Date.now();
    tenantDb.dapodikSyncState.lastPullSource = options.source;
    tenantDb.dapodikSyncState.lastPullSummary = summaryText;
    tenantDb.revision = (typeof tenantDb.revision === "number" ? tenantDb.revision : 1) + 1;
    tenantDb.updatedAt = Date.now();

    let masterMapelHarvested = 0;
    if (Array.isArray(parsed.harvestedMasterMapel) && parsed.harvestedMasterMapel.length > 0) {
      const effectiveJenjang = String(parsed.sekolah?.jenjang || tenantDb.sekolah?.jenjang || "").trim().toUpperCase();
      const withJenjang = parsed.harvestedMasterMapel.map(entry => ({
        ...entry,
        jenjang: entry.jenjang || effectiveJenjang
      }));
      masterMapelHarvested = await store.upsertMasterMapel(withJenjang);
    }

    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenantDb);
    broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

    return {
      ok: true as const,
      summary: {
        sekolahUpdated,
        guruAdded,
        guruUpdated,
        guruDeactivated,
        rombelCount: parsed.rombel.length,
        siswaAdded,
        siswaUpdated,
        siswaDeactivated,
        masterMapelHarvested,
        jenjangTerdeteksi: parsed.sekolah?.jenjang || tenantDb.sekolah?.jenjang || "SD",
        summaryText
      },
      warnings: parsed.warnings
    };
  };

  // Helper bersama: autentikasi request dari Sync Agent per sekolah (token hash SHA-256 constant-time + isolasi tenant)
  const authenticateSyncAgentRequest = async (req: express.Request): Promise<{
    ok: boolean;
    tenant?: TenantContext;
    schoolId?: string;
    status?: number;
    message?: string;
  }> => {
    const authHeader = String(req.headers.authorization || "").trim();
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
    const providedToken = String(req.headers["x-sync-token"] || bearerToken || "").trim();
    const requestedSchoolId = String(
      req.headers["x-school-id"] || req.query?.schoolId || req.query?.npsn || req.body?.schoolId || req.body?.npsn || ""
    ).trim();

    if (!providedToken || !requestedSchoolId) {
      return {
        ok: false,
        status: 401,
        message: "Header X-School-Id (atau npsn) dan Token Sync Agent wajib disertakan."
      };
    }

    if (!/^[0-9A-Za-z_-]{4,40}$/.test(requestedSchoolId)) {
      return { ok: false, status: 400, message: "Identitas sekolah tidak valid." };
    }

    const fresh = await store.getSyncAgentTokenHashFresh(requestedSchoolId).catch(() => null);
    const tenant = fresh?.tenant || null;
    const storedHash = String(fresh?.hash || "").trim();
    if (!tenant || !storedHash || !verifySyncAgentToken(providedToken, storedHash)) {
      return {
        ok: false,
        status: 401,
        message: "Token Sync Agent tidak valid atau sudah dicabut."
      };
    }

    return { ok: true, tenant, schoolId: tenant.schoolId };
  };


  const summarizeAgentPushJob = (job: any) => ({
    id: String(job.id || ""),
    kind: job.kind === "nilai" ? "nilai" : "matev",
    semesterId: String(job.semesterId || ""),
    status: String(job.status || "pending"),
    label: String(job.label || ""),
    rowCount: Number(job.rowCount || 0),
    sentCount: Number(job.sentCount || 0),
    failedCount: Number(job.failedCount || 0),
    endpoint: job.endpoint ? String(job.endpoint) : undefined,
    note: job.note ? String(job.note) : undefined,
    errorMessage: job.errorMessage ? String(job.errorMessage) : undefined,
    createdAt: Number(job.createdAt || 0),
    createdBy: job.createdBy ? String(job.createdBy) : undefined,
    finishedAt: job.finishedAt ? Number(job.finishedAt) : undefined
  });

  // API - Status Sync Agent per sekolah (Admin only)
  // API - Daftar master_mapel hasil auto-harvesting getRombonganBelajar lintas sekolah/jenjang
  app.get("/api/dapodik/master-mapel", requireAuth, async (req, res) => {
    try {
      const jenjang = req.query?.jenjang ? String(req.query.jenjang).trim() : undefined;
      const items = await store.listMasterMapel(jenjang);
      return res.json({ status: "success", count: items.length, items });
    } catch (err: any) {
      return res.status(500).json({ status: "error", message: err?.message || "Gagal memuat master_mapel." });
    }
  });

  app.get("/api/dapodik/agent/status", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const fresh = await store.getSyncAgentTokenHashFresh(tenant.schoolId).catch(() => null);
    const auth = tenant.db?.auth || {};
    const origin = getPublicOriginForRequest(req);
    const pendingPushCount = await store.countPendingAgentPushJobs(tenant.schoolId, tenant).catch(() => 0);
    return res.json({
      status: "success",
      configured: Boolean(fresh ? fresh.hash : auth.dapodikAgentTokenHash),
      tokenSuffix: String(auth.dapodikAgentTokenSuffix || ""),
      createdAt: Number(auth.dapodikAgentTokenCreatedAt || 0),
      npsn: String(tenant.db?.sekolah?.npsn || tenant.schoolId || ""),
      schoolId: tenant.schoolId,
      ingestUrl: origin ? `${origin}/api/dapodik/ingest` : "/api/dapodik/ingest",
      pushQueueUrl: origin ? `${origin}/api/dapodik/agent/push-queue` : "/api/dapodik/agent/push-queue",
      reportPushUrl: origin ? `${origin}/api/dapodik/agent/report-push` : "/api/dapodik/agent/report-push",
      pendingPushCount,
      lastPullAt: Number(tenant.db?.dapodikSyncState?.lastPullAt || 0),
      lastPullSource: tenant.db?.dapodikSyncState?.lastPullSource || "",
      lastPullSummary: tenant.db?.dapodikSyncState?.lastPullSummary || "",
      lastPushAt: Number(tenant.db?.dapodikSyncState?.lastPushAt || 0),
      lastPushSummary: tenant.db?.dapodikSyncState?.lastPushSummary || ""
    });
  });

  // API - Generate / Rotasi Token Sync Agent (ditampilkan sekali saja, disimpan sebagai hash SHA-256)
  app.post("/api/dapodik/agent/token", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    if (!tenant.db.auth || typeof tenant.db.auth !== "object") {
      tenant.db.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
    }
    const rawToken = `erap_${crypto.randomBytes(24).toString("base64url")}`;
    const createdAt = Date.now();
    const tokenSuffix = rawToken.slice(-6);
    tenant.db.auth.dapodikAgentTokenHash = hashSyncAgentToken(rawToken);
    tenant.db.auth.dapodikAgentTokenSuffix = tokenSuffix;
    tenant.db.auth.dapodikAgentTokenCreatedAt = createdAt;
    await store.flushTenant(tenant);

    return res.json({
      status: "success",
      token: rawToken,
      tokenSuffix,
      createdAt,
      message: "Token Sync Agent berhasil dibuat. Salin sekarang karena tidak akan ditampilkan kembali."
    });
  });

  // API - Cabut Token Sync Agent (Admin only)
  app.delete("/api/dapodik/agent/token", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    if (tenant.db.auth && typeof tenant.db.auth === "object") {
      delete tenant.db.auth.dapodikAgentTokenHash;
      delete tenant.db.auth.dapodikAgentTokenSuffix;
      delete tenant.db.auth.dapodikAgentTokenCreatedAt;
      await store.flushTenant(tenant);
    }
    return res.json({ status: "success", message: "Token Sync Agent telah dicabut." });
  });

  // API - Antrekan Kirim Matev / Nilai Rapor untuk diambil Sync Agent Lokal (Admin only)
  app.post("/api/dapodik/agent/queue-push", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const authUser: ServerAuthUser = (req as any).authUser;
    const { kind, semesterId, rows, label } = req.body || {};

    if (kind !== "matev" && kind !== "nilai") {
      return res.status(400).json({ status: "error", message: "Jenis antrean harus 'matev' atau 'nilai'." });
    }
    const cleanSemesterId = String(semesterId || "").trim();
    if (!/^\d{4,6}$/.test(cleanSemesterId)) {
      return res.status(400).json({ status: "error", message: "Semester ID Dapodik wajib berupa 4–6 digit angka (contoh: 20252)." });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ status: "error", message: "Daftar data yang akan diantrekan tidak boleh kosong." });
    }

    const maxRows = kind === "matev" ? 500 : 5000;
    const sanitizedRows = kind === "matev"
      ? rows.slice(0, maxRows).map((item: any) => ({
          key: String(item?.key || `${cleanSemesterId}_${item?.kelas || ""}_${item?.paralel || "A"}_${item?.mapelId || ""}`).slice(0, 160),
          semesterId: cleanSemesterId,
          kelas: String(item?.kelas || "").trim().slice(0, 40),
          paralel: String(item?.paralel || "A").trim().slice(0, 20),
          mapelId: String(item?.mapelId || "").trim().slice(0, 80),
          kodeMapel: String(item?.kodeMapel || "").trim().slice(0, 40),
          namaMapel: String(item?.namaMapel || "").trim().slice(0, 120),
          kktp: Number.isFinite(Number(item?.kktp)) ? Math.max(0, Math.min(100, Math.round(Number(item.kktp)))) : 75,
          rombonganBelajarId: item?.rombonganBelajarId ? String(item.rombonganBelajarId).trim().slice(0, 64) : undefined,
          ptkId: item?.ptkId ? String(item.ptkId).trim().slice(0, 64) : undefined,
          waliKelas: item?.waliKelas ? String(item.waliKelas).trim().slice(0, 120) : undefined
        }))
      : rows.slice(0, maxRows).map((item: any) => ({
          key: String(item?.key || `${cleanSemesterId}_${item?.siswaId || ""}_${item?.mapelId || ""}`).slice(0, 160),
          semesterId: cleanSemesterId,
          siswaId: String(item?.siswaId || "").trim().slice(0, 80),
          siswaNama: String(item?.siswaNama || "").trim().slice(0, 140),
          nisn: String(item?.nisn || "").trim().slice(0, 30),
          pesertaDidikId: item?.pesertaDidikId ? String(item.pesertaDidikId).trim().slice(0, 64) : undefined,
          rombonganBelajarId: item?.rombonganBelajarId ? String(item.rombonganBelajarId).trim().slice(0, 64) : undefined,
          kelas: String(item?.kelas || "").trim().slice(0, 40),
          paralel: String(item?.paralel || "A").trim().slice(0, 20),
          mapelId: String(item?.mapelId || "").trim().slice(0, 80),
          kodeMapel: String(item?.kodeMapel || "").trim().slice(0, 40),
          namaMapel: String(item?.namaMapel || "").trim().slice(0, 120),
          ...(Number.isFinite(Number(item?.kktp)) ? { kktp: Math.max(0, Math.min(100, Math.round(Number(item.kktp)))) } : {}),
          nilaiRapor: Number.isFinite(Number(item?.nilaiRapor)) ? Math.max(0, Math.min(100, Math.round(Number(item.nilaiRapor)))) : 0,
          predikat: String(item?.predikat || "-").trim().slice(0, 10),
          deskripsi: item?.deskripsi ? String(item.deskripsi).slice(0, 600) : undefined
        }));

    const pendingCountExisting = await store.countPendingAgentPushJobs(tenant.schoolId, tenant);
    if (pendingCountExisting >= 20) {
      return res.status(409).json({
        status: "error",
        message: "Antrean Sync Agent sudah mencapai batas 20 tugas menunggu. Jalankan Sync Agent atau batalkan antrean lama terlebih dahulu."
      });
    }

    const now = Date.now();
    const jobKind: "matev" | "nilai" = kind === "nilai" ? "nilai" : "matev";
    const defaultLabel = jobKind === "matev"
      ? `Matev Rapor (${sanitizedRows.length} mapel/rombel • Smt ${cleanSemesterId})`
      : `Nilai Rapor (${sanitizedRows.length} nilai • Smt ${cleanSemesterId})`;
    const job = {
      id: `job_${crypto.randomUUID()}`,
      schoolId: tenant.schoolId,
      kind: jobKind,
      semesterId: cleanSemesterId,
      status: "pending",
      label: String(label || defaultLabel).trim().slice(0, 180),
      rowCount: sanitizedRows.length,
      sentCount: 0,
      failedCount: 0,
      createdAt: now,
      createdBy: String(authUser?.nama || authUser?.username || "Admin").slice(0, 100),
      rows: sanitizedRows
    };

    await store.enqueueAgentPushJob(job);
    const pendingCount = await store.countPendingAgentPushJobs(tenant.schoolId);
    return res.json({
      status: "success",
      job: summarizeAgentPushJob(job),
      pendingCount,
      message: `${job.label} berhasil dimasukkan ke antrean Sync Agent. Jalankan "node raport-sync-agent.mjs --push-only" di PC operator Dapodik.`
    });
  });

  // API - Status & riwayat ringkas antrean Sync Agent (Admin only)
  app.get("/api/dapodik/agent/queue-status", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const jobs = await store.listAgentPushJobs(tenant.schoolId, {
      pendingOnly: false,
      includeRows: false,
      limit: 25,
      tenant
    });
    const pendingCount = jobs.filter((j: any) => j && j.status === "pending").length;
    return res.json({
      status: "success",
      pendingCount,
      jobs: jobs.map(summarizeAgentPushJob)
    });
  });

  // API - Hapus / batalkan tugas dari antrean Sync Agent (Admin only)
  app.delete("/api/dapodik/agent/queue/:jobId", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const targetId = String(req.params.jobId || "").trim();
    if (!targetId || !/^job_[0-9a-fA-F-]{8,64}$/.test(targetId)) {
      return res.status(400).json({ status: "error", message: "ID tugas antrean tidak valid." });
    }
    const deleted = await store.deleteAgentPushJob(tenant.schoolId, targetId, tenant);
    if (!deleted) {
      return res.status(404).json({ status: "error", message: "Tugas antrean tidak ditemukan." });
    }
    const pendingCount = await store.countPendingAgentPushJobs(tenant.schoolId);
    return res.json({
      status: "success",
      pendingCount,
      message: "Tugas antrean berhasil dihapus."
    });
  });

  // API - Reset status Kirim Matev, antrean Matev, dan cache Matev (Admin only)
  app.post("/api/dapodik/agent/reset-matev", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const rawSem = String(req.body?.semesterId || "").trim();
    const cleanSemesterId = /^\d{4,6}$/.test(rawSem) ? rawSem : "";

    const tenantDb = tenant.db;
    if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
      tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
    }
    if (!tenantDb.dapodikSyncState.matevSent || typeof tenantDb.dapodikSyncState.matevSent !== "object") {
      tenantDb.dapodikSyncState.matevSent = {};
    }

    let clearedSentCount = 0;
    const matevMap = tenantDb.dapodikSyncState.matevSent;
    for (const key of Object.keys(matevMap)) {
      if (!cleanSemesterId || key.startsWith(`${cleanSemesterId}_`)) {
        delete matevMap[key];
        clearedSentCount += 1;
      }
    }

    if (
      typeof tenantDb.dapodikSyncState.lastPushSummary === "string" &&
      tenantDb.dapodikSyncState.lastPushSummary.startsWith("Kirim Mata Evaluasi")
    ) {
      tenantDb.dapodikSyncState.lastPushSummary = "";
      tenantDb.dapodikSyncState.lastPushAt = 0;
    }

    const schoolPrefix = `${tenant.schoolId}:`;
    for (const cacheKey of Array.from(dapodikMatevCache.keys())) {
      if (!cacheKey.startsWith(schoolPrefix)) continue;
      if (!cleanSemesterId || cacheKey.endsWith(`:${cleanSemesterId}`)) {
        dapodikMatevCache.delete(cacheKey);
      }
    }

    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = Date.now();
    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenantDb);
    broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

    const clearedJobsCount = await store.deleteAgentPushJobsByKind(
      tenant.schoolId,
      "matev",
      cleanSemesterId || undefined,
      tenant
    );
    const pendingCount = await store.countPendingAgentPushJobs(tenant.schoolId);

    const semLabel = cleanSemesterId ? ` semester ${cleanSemesterId}` : "";
    return res.json({
      status: "success",
      clearedSentCount,
      clearedJobsCount,
      pendingCount,
      dapodikSyncState: tenantDb.dapodikSyncState,
      data: sanitized,
      message: `Reset Kirim Matev${semLabel} selesai: ${clearedSentCount} status terkirim dan ${clearedJobsCount} tugas antrean Matev dibersihkan.`
    });
  });

  // API - Endpoint Cloud untuk Sync Agent mengambil antrean kirim Matev / Nilai
  app.get("/api/dapodik/agent/push-queue", async (req, res) => {
    const authCheck = await authenticateSyncAgentRequest(req);
    if (!authCheck.ok || !authCheck.tenant) {
      return res.status(authCheck.status || 401).json({ status: "error", message: authCheck.message || "Token Sync Agent tidak valid." });
    }
    const tenant = authCheck.tenant;
    const pendingRows = await store.listAgentPushJobs(tenant.schoolId, {
      pendingOnly: true,
      includeRows: true,
      limit: 20,
      tenant
    });
    const pendingJobs = pendingRows.map((j: any) => ({
      id: String(j.id),
      kind: j.kind === "nilai" ? "nilai" : "matev",
      semesterId: String(j.semesterId),
      label: String(j.label || ""),
      rowCount: Number(j.rowCount || 0),
      createdAt: Number(j.createdAt || 0),
      rows: Array.isArray(j.rows) ? j.rows : []
    }));

    return res.json({
      status: "success",
      schoolId: tenant.schoolId,
      npsn: String(tenant.db?.sekolah?.npsn || tenant.schoolId || ""),
      isSd: normalizeJenjangServer(tenant.db?.sekolah?.jenjang) === "SD",
      jobs: pendingJobs
    });
  });

  const applyAgentPushReport = async (
    tenant: TenantContext,
    body: any
  ): Promise<{ ok: boolean; status: number; message?: string; alreadyProcessed?: boolean; job?: any; recordedCount?: number }> => {
    const tenantDb = tenant.db;
    const { jobId, status: reportedStatus, endpoint, succeededItems, failedCount, errorMessage, note } = body || {};

    const cleanJobId = String(jobId || "").trim();
    if (!cleanJobId || !/^job_[0-9a-fA-F-]{8,64}$/.test(cleanJobId)) {
      return { ok: false, status: 400, message: "ID tugas antrean tidak valid." };
    }

    const job = await store.getAgentPushJob(tenant.schoolId, cleanJobId, tenant);
    if (!job || String(job.schoolId || tenant.schoolId) !== tenant.schoolId) {
      return { ok: false, status: 404, message: "Tugas antrean tidak ditemukan untuk sekolah ini." };
    }
    if (job.status !== "pending") {
      return {
        ok: true,
        status: 200,
        alreadyProcessed: true,
        job: summarizeAgentPushJob(job),
        recordedCount: 0
      };
    }

    const validStatus = reportedStatus === "done" || reportedStatus === "partial" || reportedStatus === "error"
      ? reportedStatus
      : "error";
    const cleanEndpoint = String(endpoint || (job.kind === "nilai" ? "postNilai" : "postMatevRapor")).trim().slice(0, 80);
    const cleanNote = note ? String(note).trim().slice(0, 320) : undefined;
    const cleanError = errorMessage ? String(errorMessage).trim().slice(0, 320) : undefined;
    const sourceRows = Array.isArray(job.rows) ? job.rows : [];
    const sourceByKey = new Map<string, any>();
    for (const r of sourceRows) {
      if (r && r.key) sourceByKey.set(String(r.key), r);
    }

    const now = Date.now();
    if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
      tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
    }
    if (!tenantDb.dapodikSyncState.matevSent) tenantDb.dapodikSyncState.matevSent = {};
    if (!tenantDb.dapodikSyncState.nilaiSent) tenantDb.dapodikSyncState.nilaiSent = {};

    const items = Array.isArray(succeededItems) ? succeededItems.slice(0, 5000) : [];
    let recordedCount = 0;

    if (job.kind === "matev") {
      for (const item of items) {
        const key = String(item?.key || "").trim();
        const rec = sourceByKey.get(key);
        if (!rec) continue;
        const prevTargets = Array.isArray(tenantDb.dapodikSyncState.matevSent[key]?.sentTargets)
          ? tenantDb.dapodikSyncState.matevSent[key].sentTargets!
          : [];
        const incomingTargets = Array.isArray(item?.sentTargets)
          ? item.sentTargets.map((t: any) => String(t || "").trim()).filter(Boolean)
          : item?.targetNamaEvaluasi
          ? [String(item.targetNamaEvaluasi).trim()]
          : [];
        const mergedTargets = Array.from(new Set([...prevTargets, ...incomingTargets])).slice(0, 10);
        tenantDb.dapodikSyncState.matevSent[key] = {
          key,
          semesterId: rec.semesterId,
          kelas: rec.kelas,
          paralel: rec.paralel,
          mapelId: rec.mapelId,
          kodeMapel: rec.kodeMapel,
          namaMapel: rec.namaMapel,
          kktp: rec.kktp,
          rombonganBelajarId: item?.rombonganBelajarId
            ? String(item.rombonganBelajarId).trim().slice(0, 64)
            : rec.rombonganBelajarId,
          waliKelas: rec.waliKelas,
          sentAt: now,
          endpoint: `${cleanEndpoint} (Sync Agent)`,
          status: "sent",
          ...(mergedTargets.length > 0 ? { sentTargets: mergedTargets } : {})
        };
        recordedCount += 1;
      }
      if (recordedCount > 0) {
        tenantDb.dapodikSyncState.lastPushAt = now;
        tenantDb.dapodikSyncState.lastPushSummary = `Kirim Mata Evaluasi (${recordedCount}/${sourceRows.length} mapel/rombel) via Sync Agent (${cleanEndpoint})`;
      }
    } else {
      for (const item of items) {
        const key = typeof item === "string" ? item.trim() : String(item?.key || "").trim();
        const rec = sourceByKey.get(key);
        if (!rec) continue;
        tenantDb.dapodikSyncState.nilaiSent[key] = {
          key,
          semesterId: rec.semesterId,
          siswaId: rec.siswaId,
          siswaNama: rec.siswaNama,
          nisn: rec.nisn,
          kelas: rec.kelas,
          paralel: rec.paralel,
          mapelId: rec.mapelId,
          kodeMapel: rec.kodeMapel,
          namaMapel: rec.namaMapel,
          nilaiRapor: rec.nilaiRapor,
          predikat: rec.predikat,
          deskripsi: rec.deskripsi,
          sentAt: now,
          endpoint: `${cleanEndpoint} (Sync Agent)`
        };
        recordedCount += 1;
      }
      if (recordedCount > 0) {
        tenantDb.dapodikSyncState.lastPushAt = now;
        tenantDb.dapodikSyncState.lastPushSummary = `Kirim Nilai Rapor (${recordedCount}/${sourceRows.length} nilai) via Sync Agent (${cleanEndpoint})`;
      }
    }

    const computedFailedCount = Number.isFinite(Number(failedCount))
      ? Math.max(0, Math.round(Number(failedCount)))
      : Math.max(0, sourceRows.length - recordedCount);

    await store.finishAgentPushJob(tenant.schoolId, cleanJobId, {
      status: validStatus,
      finishedAt: now,
      endpoint: cleanEndpoint,
      sentCount: recordedCount,
      failedCount: computedFailedCount,
      note: cleanNote,
      errorMessage: cleanError
    });

    const updatedJob = {
      ...job,
      status: validStatus,
      finishedAt: now,
      endpoint: cleanEndpoint,
      sentCount: recordedCount,
      failedCount: computedFailedCount,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(cleanError ? { errorMessage: cleanError } : {})
    };

    return {
      ok: true,
      status: 200,
      job: summarizeAgentPushJob(updatedJob),
      recordedCount
    };
  };

  // API - Export Paket Antrean Matev / Nilai sebagai JSON offline (Admin only, untuk melewati cookie gate preview ais-dev/ais-pre)
  app.get("/api/dapodik/agent/queue-export", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const requestedJobId = String(req.query?.jobId || "").trim();
    let jobsToExport: any[] = [];

    if (requestedJobId) {
      if (!/^job_[0-9a-fA-F-]{8,64}$/.test(requestedJobId)) {
        return res.status(400).json({ status: "error", message: "ID tugas antrean tidak valid." });
      }
      const single = await store.getAgentPushJob(tenant.schoolId, requestedJobId, tenant);
      if (!single || String(single.schoolId || tenant.schoolId) !== tenant.schoolId) {
        return res.status(404).json({ status: "error", message: "Tugas antrean tidak ditemukan." });
      }
      if (single.status !== "pending") {
        return res.status(400).json({ status: "error", message: "Hanya tugas berstatus menunggu yang dapat diekspor." });
      }
      jobsToExport = [single];
    } else {
      jobsToExport = await store.listAgentPushJobs(tenant.schoolId, {
        pendingOnly: true,
        includeRows: true,
        limit: 20,
        tenant
      });
    }

    if (jobsToExport.length === 0) {
      return res.status(404).json({ status: "error", message: "Tidak ada antrean Matev atau Nilai yang menunggu untuk diunduh." });
    }

    const npsn = String(tenant.db?.sekolah?.npsn || tenant.schoolId || "sekolah").replace(/[^0-9A-Za-z_-]/g, "");
    const cachedRombelEntry = dapodikRombelCache.get(`${tenant.schoolId}:${npsn}`);
    const cachedRombel = Array.isArray(cachedRombelEntry?.rombelRows) ? cachedRombelEntry.rombelRows : [];
    const cachedMatevBySemester: Record<string, any[]> = {};
    for (const j of jobsToExport) {
      const sem = String(j.semesterId || "").trim();
      if (!sem || cachedMatevBySemester[sem]) continue;
      const mEntry = dapodikMatevCache.get(`${tenant.schoolId}:${npsn}:${sem}`);
      if (mEntry && Array.isArray((mEntry as any).matevRows) && (mEntry as any).matevRows.length > 0) {
        cachedMatevBySemester[sem] = (mEntry as any).matevRows;
      } else if (mEntry && Array.isArray((mEntry as any).rows) && (mEntry as any).rows.length > 0) {
        cachedMatevBySemester[sem] = (mEntry as any).rows;
      }
    }
    const payload = {
      format: "erapor-agent-push-v1",
      exportedAt: Date.now(),
      schoolId: tenant.schoolId,
      npsn,
      isSd: normalizeJenjangServer(tenant.db?.sekolah?.jenjang) === "SD",
      ...(cachedRombel.length > 0 ? { cachedRombel } : {}),
      ...(Object.keys(cachedMatevBySemester).length > 0 ? { cachedMatevBySemester } : {}),
      jobs: jobsToExport.map((j: any) => ({
        id: String(j.id),
        kind: j.kind === "nilai" ? "nilai" : "matev",
        semesterId: String(j.semesterId),
        label: String(j.label || ""),
        rowCount: Number(j.rowCount || 0),
        createdAt: Number(j.createdAt || 0),
        rows: Array.isArray(j.rows) ? j.rows : []
      }))
    };

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="antrean-dapodik-${npsn}.json"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send(JSON.stringify(payload));
  });

  // API - Impor File Laporan Hasil Kirim Sync Agent (Admin only, dari mode --file offline)
  app.post("/api/dapodik/agent/import-report", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const body = req.body || {};
    const reports = Array.isArray(body.reports)
      ? body.reports.slice(0, 30)
      : body.jobId
      ? [body]
      : [];

    if (reports.length === 0) {
      return res.status(400).json({ status: "error", message: "File laporan hasil kirim tidak berisi data tugas yang valid." });
    }

    if (body.npsn && String(body.npsn).trim()) {
      const targetNpsn = String(tenant.db?.sekolah?.npsn || tenant.schoolId || "").trim();
      if (targetNpsn && String(body.npsn).trim() !== targetNpsn) {
        return res.status(400).json({
          status: "error",
          message: `File laporan milik NPSN ${String(body.npsn).trim()}, tidak cocok dengan sekolah aktif (${targetNpsn}).`
        });
      }
    }

    let totalRecorded = 0;
    let processedCount = 0;
    const results: any[] = [];
    for (const r of reports) {
      const out = await applyAgentPushReport(tenant, r);
      if (out.ok) {
        processedCount += 1;
        totalRecorded += Number(out.recordedCount || 0);
        results.push({ jobId: r?.jobId, ok: true, alreadyProcessed: Boolean(out.alreadyProcessed), recordedCount: out.recordedCount || 0, job: out.job });
      } else {
        results.push({ jobId: r?.jobId, ok: false, message: out.message });
      }
    }

    if (processedCount === 0) {
      return res.status(400).json({
        status: "error",
        message: results[0]?.message || "Tidak ada laporan tugas yang cocok dengan antrean sekolah ini.",
        results
      });
    }

    tenant.db.revision = (tenant.db.revision || 1) + 1;
    tenant.db.updatedAt = Date.now();
    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });
    const pendingCount = await store.countPendingAgentPushJobs(tenant.schoolId);

    return res.json({
      status: "success",
      processedCount,
      totalRecorded,
      pendingCount,
      results,
      data: sanitized,
      message: `Laporan berhasil diimpor: ${processedCount} tugas diperbarui (${totalRecorded} baris ditandai terkirim).`
    });
  });

  // API - Simpan hasil kirim langsung dari Sync Agent Lokal mode --serve (Admin only, via sesi browser)
  app.post("/api/dapodik/agent/record-direct-result", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const { kind, semesterId, endpoint, totalSourceCount, succeededItems } = req.body || {};
    if (kind !== "matev" && kind !== "nilai") {
      return res.status(400).json({ status: "error", message: "Jenis laporan harus 'matev' atau 'nilai'." });
    }
    const cleanSemesterId = String(semesterId || "").trim();
    if (!/^\d{4,6}$/.test(cleanSemesterId)) {
      return res.status(400).json({ status: "error", message: "Semester ID tidak valid." });
    }
    const items = Array.isArray(succeededItems) ? succeededItems.slice(0, 5000) : [];
    const cleanEndpoint = String(endpoint || (kind === "nilai" ? "postNilai" : "postMatevRapor")).trim().slice(0, 80);
    const tenantDb = tenant.db;
    if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
      tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
    }
    if (!tenantDb.dapodikSyncState.matevSent) tenantDb.dapodikSyncState.matevSent = {};
    if (!tenantDb.dapodikSyncState.nilaiSent) tenantDb.dapodikSyncState.nilaiSent = {};

    const now = Date.now();
    let recordedCount = 0;

    if (kind === "matev") {
      for (const item of items) {
        const key = String(item?.key || "").trim().slice(0, 160);
        if (!key) continue;
        const prevTargets = Array.isArray(tenantDb.dapodikSyncState.matevSent[key]?.sentTargets)
          ? tenantDb.dapodikSyncState.matevSent[key].sentTargets!
          : [];
        const newTargets = Array.isArray(item?.sentTargets)
          ? item.sentTargets.map((t: any) => String(t || "").trim()).filter(Boolean)
          : [];
        const mergedTargets = Array.from(new Set([...prevTargets, ...newTargets]));
        tenantDb.dapodikSyncState.matevSent[key] = {
          semesterId: cleanSemesterId,
          rombonganBelajarId: item?.rombonganBelajarId ? String(item.rombonganBelajarId).trim().slice(0, 64) : undefined,
          sentAt: now,
          endpoint: cleanEndpoint,
          count: mergedTargets.length || 1,
          sentTargets: mergedTargets.length > 0 ? mergedTargets : undefined
        };
        recordedCount += 1;
      }
      if (recordedCount > 0) {
        tenantDb.dapodikSyncState.lastPushAt = now;
        const totalLabel = Number(totalSourceCount) > 0 ? `${recordedCount}/${Number(totalSourceCount)}` : String(recordedCount);
        tenantDb.dapodikSyncState.lastPushSummary = `Kirim Mata Evaluasi (${totalLabel} mapel/rombel) via Sync Agent Lokal (${cleanEndpoint})`;
      }
    } else {
      for (const item of items) {
        const key = String(item?.key || "").trim().slice(0, 160);
        if (!key) continue;
        tenantDb.dapodikSyncState.nilaiSent[key] = {
          semesterId: cleanSemesterId,
          nilaiRapor: Number.isFinite(Number(item?.nilaiRapor)) ? Math.max(0, Math.min(100, Math.round(Number(item.nilaiRapor)))) : 0,
          predikat: String(item?.predikat || "-").trim().slice(0, 10),
          sentAt: now,
          endpoint: cleanEndpoint
        };
        recordedCount += 1;
      }
      if (recordedCount > 0) {
        tenantDb.dapodikSyncState.lastPushAt = now;
        const totalLabel = Number(totalSourceCount) > 0 ? `${recordedCount}/${Number(totalSourceCount)}` : String(recordedCount);
        tenantDb.dapodikSyncState.lastPushSummary = `Kirim Nilai Rapor (${totalLabel} nilai) via Sync Agent Lokal (${cleanEndpoint})`;
      }
    }

    tenantDb.revision = (tenantDb.revision || 1) + 1;
    tenantDb.updatedAt = now;
    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenantDb);
    broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

    return res.json({
      status: "success",
      recordedCount,
      data: sanitized,
      message: `${recordedCount} baris berhasil disimpan ke status e-Rapor.`
    });
  });

  // API - Endpoint Cloud untuk Sync Agent melaporkan hasil kirim Matev / Nilai
  app.post("/api/dapodik/agent/report-push", async (req, res) => {
    const authCheck = await authenticateSyncAgentRequest(req);
    if (!authCheck.ok || !authCheck.tenant) {
      return res.status(authCheck.status || 401).json({ status: "error", message: authCheck.message || "Token Sync Agent tidak valid." });
    }
    const tenant = authCheck.tenant;
    const out = await applyAgentPushReport(tenant, req.body || {});
    if (!out.ok) {
      return res.status(out.status).json({ status: "error", message: out.message || "Gagal memproses laporan kirim." });
    }
    if (out.alreadyProcessed) {
      return res.json({
        status: "success",
        alreadyProcessed: true,
        job: out.job
      });
    }

    tenant.db.revision = (tenant.db.revision || 1) + 1;
    tenant.db.updatedAt = Date.now();
    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

    return res.json({
      status: "success",
      job: out.job,
      recordedCount: out.recordedCount || 0
    });
  });

  // API - Download Lightweight Sync Agent dua arah (.mjs tanpa dependency tambahan, tanpa secret tertanam)
  app.get("/api/dapodik/agent/script", requireAuth, requireAdmin, (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const origin = getPublicOriginForRequest(req);
    const ingestUrl = origin ? `${origin}/api/dapodik/ingest` : "https://DOMAIN-ERAPOR-ANDA/api/dapodik/ingest";
    const pushQueueUrl = origin ? `${origin}/api/dapodik/agent/push-queue` : "https://DOMAIN-ERAPOR-ANDA/api/dapodik/agent/push-queue";
    const reportPushUrl = origin ? `${origin}/api/dapodik/agent/report-push` : "https://DOMAIN-ERAPOR-ANDA/api/dapodik/agent/report-push";
    const npsn = String(tenant.db?.sekolah?.npsn || tenant.schoolId || "").trim();

    const scriptContent = [
      "// Lightweight Sync Agent Dua Arah e-Rapor <-> Dapodik Lokal (Zero Dependency, Node.js 18+)",
      "// Jalankan di PC operator tempat Dapodik aktif:",
      "//   Tarik data + kirim antrean Matev/Nilai (default):",
      `//     $env:DAPODIK_TOKEN="ISI_TOKEN_WS_DAPODIK"; $env:RAPORT_SYNC_TOKEN="ISI_TOKEN_SYNC_AGENT"; node raport-sync-agent.mjs`,
      "//   Hanya kirim antrean Matev / Nilai (lebih cepat):",
      "//     node raport-sync-agent.mjs --push-only",
      "//   Hanya tarik data master sekolah:",
      "//     node raport-sync-agent.mjs --pull-only",
      "//   Mode Bridge Lokal Tanpa Tunnel (1. Tes Koneksi, 2. Kirim Matev, 3. Kirim Nilai langsung dari browser):",
      `//     $env:DAPODIK_TOKEN="ISI_TOKEN_WS_DAPODIK"; node raport-sync-agent.mjs --serve`,
      "//   Mode File Offline (WAJIB bila memakai URL preview ais-dev / ais-pre tanpa --serve):",
      `//     $env:DAPODIK_TOKEN="ISI_TOKEN_WS_DAPODIK"; node raport-sync-agent.mjs --file antrean-dapodik-${npsn || "NPSN"}.json`,
      "//   Tambahkan --soft-deactivate untuk menandai siswa/guru yang hilang di Dapodik sebagai nonaktif/mutasi (tanpa menghapus nilai).",
      "",
      'import crypto from "node:crypto";',
      'import fs from "node:fs";',
      'import http from "node:http";',
      'import path from "node:path";',
      "",
      `const APP_ORIGIN = ${JSON.stringify(origin || "")};`,
      `const INGEST_URL = process.env.RAPORT_INGEST_URL || ${JSON.stringify(ingestUrl)};`,
      `const PUSH_QUEUE_URL = process.env.RAPORT_PUSH_QUEUE_URL || ${JSON.stringify(pushQueueUrl)};`,
      `const REPORT_PUSH_URL = process.env.RAPORT_REPORT_PUSH_URL || ${JSON.stringify(reportPushUrl)};`,
      `const DAPODIK_BASE = (process.env.DAPODIK_URL || "http://127.0.0.1:5774").replace(/\\/+$/, "");`,
      `const NPSN = process.env.DAPODIK_NPSN || ${JSON.stringify(npsn)};`,
      'const DAPODIK_TOKEN = (process.env.DAPODIK_TOKEN || "").trim();',
      'const SYNC_TOKEN = (process.env.RAPORT_SYNC_TOKEN || "").trim();',
      'const SOFT_DEACTIVATE = process.argv.includes("--soft-deactivate");',
      'const PUSH_ONLY = process.argv.includes("--push-only");',
      'const PULL_ONLY = process.argv.includes("--pull-only");',
      'const SERVE_MODE = process.argv.includes("--serve");',
      "const getArgValue = (name) => {",
      "  const args = process.argv.slice(2);",
      "  for (let i = 0; i < args.length; i++) {",
      "    if (args[i] === name && args[i + 1]) return args[i + 1];",
      '    if (args[i].startsWith(name + "=")) return args[i].slice(name.length + 1);',
      "  }",
      '  return "";',
      "};",
      'const FILE_PATH = getArgValue("--file").trim();',
      'const ROMBEL_FILE_ARG = getArgValue("--rombel").trim();',
      'const BRIDGE_PORT = Number(getArgValue("--port") || process.env.AGENT_BRIDGE_PORT || 5775) || 5775;',
      "",
      "if (!DAPODIK_TOKEN) {",
      '  console.error("ERROR: Variabel DAPODIK_TOKEN wajib diisi.");',
      "  process.exit(1);",
      "}",
      "if (!FILE_PATH && !SERVE_MODE && !SYNC_TOKEN) {",
      '  console.error("ERROR: Variabel RAPORT_SYNC_TOKEN wajib diisi untuk mode online (atau gunakan --serve / --file <antrean.json>).");',
      "  process.exit(1);",
      "}",
      "",
      'const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;',
      "const isUuid = (v) => UUID_RE.test(String(v || \"\").trim());",
      "const deterministicUuid = (seed) => {",
      '  const h = crypto.createHash("sha256").update(String(seed)).digest("hex");',
      '  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;',
      "};",
      "",
      "const extractRows = (json) => {",
      "  if (Array.isArray(json)) return json;",
      "  if (!json || typeof json !== \"object\") return [];",
      "  if (Array.isArray(json.rows)) return json.rows;",
      "  if (Array.isArray(json.data)) return json.data;",
      "  return [];",
      "};",
      "",
      "const checkDapodikLogicalError = (json) => {",
      "  if (!json || typeof json !== \"object\" || Array.isArray(json)) return null;",
      "  if (json.success === false || json.status === false || json.error === true) {",
      '    return String(json.message || json.msg || json.error_message || "Ditolak Dapodik").trim();',
      "  }",
      "  if (typeof json.status === \"string\" && /^(error|fail|failed)$/i.test(json.status)) {",
      '    return String(json.message || json.msg || json.error_message || "Ditolak Dapodik").trim();',
      "  }",
      "  return null;",
      "};",
      "",
      "const normText = (v) => String(v || \"\").toLowerCase().replace(/[^a-z0-9\\s]/g, \" \").replace(/\\s+/g, \" \").trim();",
      "const isIpasMapel = (kode, nama) => /\\bipas\\b|ilmu pengetahuan alam dan sosial/i.test(`${kode} ${nama}`);",
      "const isKodingMapel = (kode, nama) => /koding|coding|kecerdasan\\s*artifisial/i.test(`${kode} ${nama}`);",
      "const isDapodikIpaLabel = (label) => { const r = normText(label); return r.includes(\"ilmu pengetahuan alam\") && !r.includes(\"sosial\") || /^ipa(\\s|$)/.test(r); };",
      "const isDapodikIpsLabel = (label) => { const r = normText(label); return r.includes(\"ilmu pengetahuan sosial\") && !r.includes(\"alam\") || /^ips(\\s|$)/.test(r); };",
      "",
      "const mapelScore = (kode, nama, remoteLabel) => {",
      "  const c = normText(kode).replace(/\\s+/g, \"\");",
      "  const n = normText(nama);",
      "  const r = normText(remoteLabel);",
      "  if (!r) return 0;",
      "  if (r === c || r === n) return 100;",
      '  if (c === "dawet" || n.includes("dawet")) return r.includes("dawet") || r.includes("banjarnegara") ? 92 : r.includes("potensi daerah") ? 88 : 0;',
      '  if (c === "jawa" || c === "bjw" || n.includes("jawa")) return r.includes("jawa") ? 92 : r.includes("bahasa daerah") ? 88 : 0;',
      '  if (c === "bing" || c === "big" || n.includes("inggris")) return r.includes("inggris") ? 90 : 0;',
      '  if (isKodingMapel(kode, nama)) return r.includes("koding") || r.includes("artifisial") ? 90 : 0;',
      "  if (isIpasMapel(kode, nama)) {",
      '    if (r.includes("ipas") || (r.includes("alam") && r.includes("sosial"))) return 95;',
      "    if (isDapodikIpaLabel(remoteLabel) || isDapodikIpsLabel(remoteLabel)) return 75;",
      "    return 0;",
      "  }",
      '  if (c === "pp" || c === "ppkn") return r.includes("pancasila") || r.includes("kewarganegaraan") || r.includes("ppkn") ? 90 : 0;',
      '  if (c === "mtk" || c === "mat") return r.includes("matematika") ? 90 : 0;',
      '  if (c === "bindo" || c === "bin" || c === "bind") return r.includes("indonesia") ? 90 : 0;',
      '  if (c === "sbd" || c === "sbdp" || c === "seni") return r.includes("seni budaya") ? 92 : r.includes("seni") ? 86 : 0;',
      '  if (c === "pjok") return r.includes("jasmani") || r.includes("olahraga") || r.includes("pjok") ? 90 : 0;',
      '  if (c === "paibp" || c === "pabp" || c === "pai") return r.includes("agama") || r.includes("islam") ? 88 : 0;',
      "  if (n && (r.includes(n) || n.includes(r))) return 70;",
      "  return 0;",
      "};",
      "",
      'const ROMAN_TO_NUM = { I: "1", II: "2", III: "3", IV: "4", V: "5", VI: "6", VII: "7", VIII: "8", IX: "9", X: "10", XI: "11", XII: "12" };',
      'const NUM_TO_ROMAN = Object.fromEntries(Object.entries(ROMAN_TO_NUM).map(([r, n]) => [n, r]));',
      "const parseKelasAndParalel = (rawNama, rawTingkat) => {",
      "  const s = String(rawNama || \"\").trim().toUpperCase().replace(/^KELAS\\s+/, \"\");",
      '  const m = s.match(/^(XII|XI|X|IX|VIII|VII|VI|IV|V|III|II|I|1[0-2]|[1-9])\\s*[-._/]?\\s*([A-Z])?/);',
      "  let kelas = m ? (NUM_TO_ROMAN[m[1]] || m[1]) : \"\";",
      '  let paralel = (m && m[2]) ? m[2] : "A";',
      "  if (!kelas && rawTingkat) {",
      "    const t = String(rawTingkat).match(/\\d+/);",
      "    if (t && NUM_TO_ROMAN[t[0]]) kelas = NUM_TO_ROMAN[t[0]];",
      "  }",
      '  return { kelas: kelas || s || "I", paralel };',
      "};",
      "",
      "const VERIFIED_MAPEL_ID_FALLBACK = { paibp: 100011070, pabp: 100011070, pai: 100011070, pp: 200010000, ppkn: 200010000, bin: 300110000, bind: 300110000, bindo: 300110000, bing: 300210000, big: 300210000, jawa: 300311900, bjw: 300311900, mulok: 300311900, dawet: 300312900, mtk: 401000000, mat: 401000000, ipa: 401100000, ips: 401200000, ipas: 401900000, pjok: 500010000, sbd: 843020100, sbdp: 843020100, seni: 843020100, inf: 700106100, informatika: 700106100, tik: 802000300, prakarya: 600070000, pkwu: 600060000, biologi: 401110200, fisika: 401121000, kimia: 401130100, sejarah: 401230000, ekonomi: 401250100 };",
      "const getPembLabel = (p) => String(p?.nama_mata_pelajaran || p?.mata_pelajaran_id_str || p?.nama || \"\").trim();",
      "const isGuruKelasEntry = (p) => String(p?.mata_pelajaran_id ?? \"\").trim() === \"400200000\" || /guru\\s*kelas|sd\\/mi/i.test(getPembLabel(p));",
      "const extractPembList = (rb) => (Array.isArray(rb?.pembelajaran) ? rb.pembelajaran : []);",
      "",
      "const findAllMatchingMatevRows = (kode, nama, rombelId, existingRows, pembId) => {",
      "  if (!Array.isArray(existingRows) || existingRows.length === 0) return [];",
      "  const scoped = rombelId ? existingRows.filter((ex) => String(ex?.rombongan_belajar_id || \"\").trim() === rombelId) : existingRows;",
      "  const pool = scoped.length > 0 ? scoped : [];",
      "  if (pool.length === 0) return [];",
      "  if (pembId) {",
      "    const byPemb = pool.filter((ex) => String(ex?.pembelajaran_id || \"\").trim() === pembId);",
      "    if (byPemb.length > 0) return byPemb;",
      "  }",
      "  if (isIpasMapel(kode, nama)) {",
      "    const ipa = pool.find((ex) => isDapodikIpaLabel(ex?.nm_mata_evaluasi || \"\"));",
      "    const ips = pool.find((ex) => isDapodikIpsLabel(ex?.nm_mata_evaluasi || \"\"));",
      "    if (ipa && ips) return [ipa, ips];",
      "  }",
      "  let best = null; let bestScore = 0;",
      "  for (const ex of pool) {",
      "    const sc = mapelScore(kode, nama, ex?.nm_mata_evaluasi || \"\");",
      "    if (sc > bestScore) { bestScore = sc; best = ex; }",
      "  }",
      "  return best && bestScore >= 55 ? [best] : [];",
      "};",
      "",
      "const findBestPemb = (kode, nama, pembList) => {",
      "  let best = null; let bestScore = 0;",
      "  for (const p of pembList) {",
      "    const sc = mapelScore(kode, nama, getPembLabel(p));",
      "    if (sc > bestScore) { bestScore = sc; best = p; }",
      "  }",
      "  return best && bestScore >= 55 ? best : null;",
      "};",
      "",
      "const detectReligionTag = (raw) => {",
      '  const s = normText(raw);',
      '  if (!s) return "";',
      '  if (/\\b(islam|pai|paibp|pabp)\\b/.test(s)) return "islam";',
      '  if (/\\bkristen\\b|\\bprotestan\\b/.test(s)) return "kristen";',
      '  if (/\\bkatolik\\b|\\bkatholik\\b/.test(s)) return "katolik";',
      '  if (/\\bhindu\\b/.test(s)) return "hindu";',
      '  if (/\\bbuddha\\b|\\bbudha\\b/.test(s)) return "buddha";',
      '  if (/\\bkonghucu\\b|\\bkhonghucu\\b/.test(s)) return "konghucu";',
      '  if (/\\bkepercayaan\\b|\\btuhan yme\\b/.test(s)) return "kepercayaan";',
      '  return "";',
      "};",
      "const isReligionMismatch = (kode, nama, studentAgama) => {",
      "  const mapelRel = detectReligionTag(`${kode} ${nama}`);",
      "  if (!mapelRel) return false;",
      "  const stuRel = detectReligionTag(studentAgama);",
      "  if (!stuRel) return false;",
      "  return mapelRel !== stuRel;",
      "};",
      "const resolveAnggotaRombelId = (rb, pdId, nisn, pdObj) => {",
      "  const rbId = rb && isUuid(rb.rombongan_belajar_id) ? String(rb.rombongan_belajar_id).trim() : \"\";",
      "  const anggota = Array.isArray(rb?.anggota_rombel) ? rb.anggota_rombel : [];",
      "  if (anggota.length > 0) {",
      "    const cleanNisn = String(nisn || \"\").trim();",
      "    const hit = anggota.find((a) =>",
      "      (pdId && String(a?.peserta_didik_id || \"\").trim() === pdId) ||",
      "      (cleanNisn && String(a?.nisn || \"\").trim() === cleanNisn)",
      "    );",
      "    if (hit && isUuid(hit?.anggota_rombel_id)) return String(hit.anggota_rombel_id).trim();",
      "  }",
      "  if (pdObj && isUuid(pdObj?.anggota_rombel_id)) {",
      "    const pdRbId = String(pdObj?.rombongan_belajar_id || \"\").trim();",
      "    if (!rbId || !pdRbId || pdRbId === rbId) return String(pdObj.anggota_rombel_id).trim();",
      "  }",
      '  return "";',
      "};",
      "",
      "const formatNetError = (err) => {",
      "  const base = String(err?.message || err || \"network error\");",
      "  const cause = err?.cause;",
      "  const detail = cause ? String(cause.code || cause.message || cause).trim() : \"\";",
      "  return detail && !base.includes(detail) ? `${base} (${detail})` : base;",
      "};",
      "const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));",
      "const summarizeHttpErr = (status, text) => {",
      '  const raw = String(text || "").trim();',
      '  if (/^\\s*<!doctype|<html/i.test(raw)) return `HTTP ${status} (halaman HTML / endpoint tidak tersedia)`;',
      '  return `HTTP ${status}: ${raw.slice(0, 140)}`;',
      "};",
      "",
      "async function pullDapodik(endpoint, extraParams = {}, opts = {}) {",
      "  const qs = new URLSearchParams({ npsn: NPSN, ...extraParams }).toString();",
      "  const url = `${DAPODIK_BASE}/WebService/${endpoint}?${qs}`;",
      "  const maxAttempts = Number(opts.retries || 3);",
      "  const timeoutMs = Number(opts.timeoutMs || 60000);",
      "  let lastErr = null;",
      "  for (let attempt = 1; attempt <= maxAttempts; attempt++) {",
      "    try {",
      "      const res = await fetch(url, {",
      '        headers: { Authorization: `Bearer ${DAPODIK_TOKEN}`, Accept: "application/json", Connection: "close" },',
      "        signal: AbortSignal.timeout(timeoutMs)",
      "      });",
      "      const text = await res.text();",
      "      if (!res.ok) {",
      "        const err = new Error(`${endpoint} ${summarizeHttpErr(res.status, text)}`);",
      "        err.httpStatus = res.status;",
      "        if (res.status >= 500 && attempt < maxAttempts) { lastErr = err; await sleepMs(1500 * attempt); continue; }",
      "        throw err;",
      "      }",
      '      if (/^\\s*<!doctype|<html/i.test(text)) {',
      "        const err = new Error(`${endpoint} mengembalikan HTML bukan JSON (periksa URL/token Dapodik).`);",
      "        err.noRetry = true;",
      "        throw err;",
      "      }",
      "      try {",
      "        return JSON.parse(text);",
      "      } catch {",
      '        const snippet = String(text || "").replace(/\\s+/g, " ").trim().slice(0, 240);',
      "        const err = new Error(`${endpoint} mengembalikan teks bukan JSON: \"${snippet}\"`);",
      "        err.noRetry = true;",
      "        throw err;",
      "      }",
      "    } catch (e) {",
      "      lastErr = e;",
      "      if (e?.noRetry || (e?.httpStatus && e.httpStatus < 500)) throw e;",
      "      if (attempt < maxAttempts) {",
      "        console.warn(`  ${endpoint} percobaan ${attempt}/${maxAttempts} gagal (${formatNetError(e)}), mencoba ulang...`);",
      "        await sleepMs(2000 * attempt);",
      "        continue;",
      "      }",
      "      const msg = formatNetError(e);",
      "      throw new Error(msg.startsWith(endpoint) ? msg : `${endpoint} gagal: ${msg}`);",
      "    }",
      "  }",
      "  throw lastErr || new Error(`${endpoint} gagal`);",
      "}",
      "",
      'async function postDapodik(endpoint, semesterId, bodyObj, contentType = "json") {',
      "  const qs = new URLSearchParams({ npsn: NPSN, semester_id: semesterId }).toString();",
      "  const url = `${DAPODIK_BASE}/WebService/${endpoint}?${qs}`;",
      '  const headers = { Authorization: `Bearer ${DAPODIK_TOKEN}`, Accept: "application/json", Connection: "close" };',
      "  let body = \"\";",
      '  if (contentType === "form") {',
      '    headers["Content-Type"] = "application/x-www-form-urlencoded";',
      "    const params = new URLSearchParams();",
      "    for (const [k, v] of Object.entries(bodyObj)) {",
      "      if (v !== undefined && v !== null) params.append(k, typeof v === \"object\" ? JSON.stringify(v) : String(v));",
      "    }",
      "    body = params.toString();",
      "  } else {",
      '    headers["Content-Type"] = "application/json";',
      "    body = JSON.stringify(bodyObj);",
      "  }",
      "  for (let attempt = 1; attempt <= 2; attempt++) {",
      "    try {",
      '      const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(30000) });',
      "      const rawText = await res.text();",
      "      let json = null;",
      "      try { json = rawText ? JSON.parse(rawText) : null; } catch {}",
      "      let logicalError = json ? checkDapodikLogicalError(json) : null;",
      "      const trimmedRaw = String(rawText || \"\").trim();",
      "      const isHtmlRaw = /^\\s*<!doctype|<html/i.test(trimmedRaw);",
      "      if (!logicalError && res.ok && trimmedRaw && json === null) {",
      '        const snippet = isHtmlRaw ? summarizeHttpErr(res.status, rawText) : trimmedRaw.replace(/\\s+/g, " ").slice(0, 200);',
      "        logicalError = `Respons bukan JSON: ${snippet}`;",
      "      }",
      "      const cleanRaw = !res.ok && isHtmlRaw ? summarizeHttpErr(res.status, rawText) : rawText;",
      "      return { ok: res.ok && !logicalError, status: res.status, json, rawText: cleanRaw, logicalError: logicalError || (!res.ok && isHtmlRaw ? summarizeHttpErr(res.status, rawText) : null) };",
      "    } catch (e) {",
      "      if (attempt < 2) { await sleepMs(1500); continue; }",
      "      const msg = formatNetError(e);",
      "      return { ok: false, status: 0, json: null, rawText: msg, logicalError: msg };",
      "    }",
      "  }",
      "  return { ok: false, status: 0, json: null, rawText: \"network error\", logicalError: \"network error\" };",
      "}",
      "",
      "const isEmptyInsertErr = (t) => /insert\\s+into\\s+[a-z0-9_.\\\"']+\\s*\\(\\s*\\)\\s*values\\s*\\(\\s*\\)/i.test(String(t || \"\"));",
      "const extractMissingCol = (t) => {",
      "  const m = String(t || \"\").match(/column\\s+[\\\"']?([a-z0-9_]+)[\\\"']?(?:\\s+of\\s+relation\\s+[^\\s]+)?\\s+does\\s+not\\s+exist/i);",
      "  return m ? m[1] : null;",
      "};",
      "const stripKeys = (obj, stripped) => {",
      "  const out = {};",
      "  for (const [k, v] of Object.entries(obj)) {",
      "    if (!stripped.has(k) && v !== undefined && v !== null) out[k] = v;",
      "  }",
      "  return out;",
      "};",
      "",
      "async function parseCloudJson(res, label) {",
      '  const loc = res.headers.get("location") || "";',
      '  const ct = (res.headers.get("content-type") || "").toLowerCase();',
      "  if (res.status >= 300 && res.status < 400) {",
      "    if (loc.includes(\"__cookie_check\") || loc.includes(\"accounts.google\")) {",
      "      throw new Error(`${label} diblokir gerbang cookie preview AI Studio (HTTP ${res.status}). Pada URL ais-dev / ais-pre, gunakan mode file offline: unduh \"Paket Antrean (JSON)\" dari e-Rapor lalu jalankan: node raport-sync-agent.mjs --file <nama-file.json>`);",
      "    }",
      "    throw new Error(`${label} dialihkan (HTTP ${res.status} -> ${loc}).`);",
      "  }",
      "  const text = await res.text();",
      '  const isHtml = ct.includes("text/html") || /^\\s*</.test(text);',
      "  if (isHtml) {",
      "    throw new Error(`${label} mengembalikan halaman HTML bukan JSON (kemungkinan gerbang login/cookie preview ais-dev/ais-pre). Gunakan mode file offline: --file <nama-file.json>.`);",
      "  }",
      "  let json = {};",
      "  try { json = text ? JSON.parse(text) : {}; } catch {",
      "    throw new Error(`${label} mengembalikan respons bukan JSON valid (HTTP ${res.status}).`);",
      "  }",
      "  return json;",
      "}",
      "",
      "function writeReportFile(reports) {",
      "  if (!Array.isArray(reports) || reports.length === 0) return null;",
      '  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);',
      "  const outName = `hasil-kirim-dapodik-${stamp}.json`;",
      "  const outPath = path.resolve(process.cwd(), outName);",
      '  const payload = { format: "erapor-agent-report-v1", generatedAt: Date.now(), npsn: NPSN, reports };',
      '  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");',
      "  return outPath;",
      "}",
      "",
      "async function reportPush(payload, options = {}) {",
      "  if (Array.isArray(options.offlineReports)) {",
      "    options.offlineReports.push(payload);",
      "    return { status: \"saved_offline\" };",
      "  }",
      "  try {",
      "    const res = await fetch(REPORT_PUSH_URL, {",
      '      method: "POST",',
      '      redirect: "manual",',
      "      headers: {",
      '        "Content-Type": "application/json",',
      '        "Authorization": `Bearer ${SYNC_TOKEN}`,',
      '        "X-School-Id": NPSN',
      "      },",
      "      body: JSON.stringify(payload)",
      "    });",
      "    const out = await parseCloudJson(res, \"Laporan hasil kirim\");",
      '    if (!res.ok) throw new Error(out.message || `HTTP ${res.status}`);',
      "    return out;",
      "  } catch (e) {",
      "    console.warn(\"Peringatan: gagal melapor balik ke cloud:\", e?.message || e);",
      "    if (Array.isArray(options.fallbackReports)) options.fallbackReports.push(payload);",
      "    return { status: \"failed_report\" };",
      "  }",
      "}",
      "",
      "async function runPull() {",
      "  console.log(`[TARIK 1/5] Menarik getSekolah (${NPSN})...`);",
      '  const sekolah = await pullDapodik("getSekolah");',
      '  console.log("[TARIK 2/5] Menarik getGtk (fallback getPTK)...");',
      "  let gtk = null;",
      '  try { gtk = await pullDapodik("getGtk"); } catch { console.warn("getGtk gagal, mencoba getPTK..."); gtk = await pullDapodik("getPTK"); }',
      '  console.log("[TARIK 3/5] Menarik getRombonganBelajar...");',
      '  const rombel = await pullDapodik("getRombonganBelajar");',
      '  console.log("[TARIK 4/5] Menarik getPesertaDidik...");',
      '  const pesertaDidik = await pullDapodik("getPesertaDidik");',
      "  console.log(`[TARIK 5/5] Mengirim paket JSON ke Cloud e-Rapor (${INGEST_URL})...`);",
      "  const uploadRes = await fetch(INGEST_URL, {",
      '    method: "POST",',
      '    redirect: "manual",',
      "    headers: {",
      '      "Content-Type": "application/json",',
      '      "Authorization": `Bearer ${SYNC_TOKEN}`,',
      '      "X-School-Id": NPSN',
      "    },",
      "    body: JSON.stringify({ npsn: NPSN, softDeactivateMissing: SOFT_DEACTIVATE, sekolah, gtk, rombel, pesertaDidik })",
      "  });",
      '  const out = await parseCloudJson(uploadRes, "Upload data Dapodik");',
      "  if (!uploadRes.ok) throw new Error(out.message || `Ingest HTTP ${uploadRes.status}`);",
      '  console.log("TARIK BERHASIL:", out.summary?.summaryText || JSON.stringify(out));',
      "  return { rombelRows: extractRows(rombel), pdRows: extractRows(pesertaDidik) };",
      "}",
      "",
      "async function runPushQueue(cached = {}) {",
      "  let jobs = [];",
      "  let packetRombel = [];",
      "  let packetMatevBySem = {};",
      "  const offlineReports = FILE_PATH ? [] : null;",
      "  const fallbackReports = FILE_PATH ? null : [];",
      "  if (FILE_PATH) {",
      "    const resolved = path.resolve(process.cwd(), FILE_PATH);",
      "    if (!fs.existsSync(resolved)) throw new Error(`File antrean tidak ditemukan: ${resolved}`);",
      '    const parsed = JSON.parse(fs.readFileSync(resolved, "utf8"));',
      "    if (Array.isArray(parsed)) jobs = parsed;",
      "    else if (parsed && Array.isArray(parsed.jobs)) {",
      "      jobs = parsed.jobs;",
      "      if (Array.isArray(parsed.cachedRombel)) packetRombel = parsed.cachedRombel;",
      "      if (parsed.cachedMatevBySemester && typeof parsed.cachedMatevBySemester === \"object\") packetMatevBySem = parsed.cachedMatevBySemester;",
      "    }",
      "    else throw new Error(\"Format file antrean tidak valid (harus berisi array jobs).\");",
      "    console.log(`[MODE FILE] Membaca ${jobs.length} tugas dari ${resolved}...`);",
      "  } else {",
      "    console.log(`[KIRIM] Mengecek antrean Matev/Nilai di ${PUSH_QUEUE_URL} (NPSN: ${NPSN})...`);",
      "    const qRes = await fetch(PUSH_QUEUE_URL, {",
      '      method: "GET",',
      '      redirect: "manual",',
      '      headers: { "Authorization": `Bearer ${SYNC_TOKEN}`, "X-School-Id": NPSN }',
      "    });",
      '    const qJson = await parseCloudJson(qRes, "Cek antrean Matev/Nilai");',
      "    if (!qRes.ok) throw new Error(qJson.message || `Push queue HTTP ${qRes.status}`);",
      "    jobs = Array.isArray(qJson.jobs) ? qJson.jobs : [];",
      "  }",
      "  if (jobs.length === 0) {",
      '    console.log("[KIRIM] Tidak ada antrean Matev atau Nilai yang menunggu.");',
      "    return;",
      "  }",
      "  console.log(`[KIRIM] Ditemukan ${jobs.length} tugas menunggu.`);",
      "  const reportOpts = { offlineReports, fallbackReports };",
      "",
      "  let rombelRows = Array.isArray(cached.rombelRows) ? cached.rombelRows : null;",
      "  let pdRows = Array.isArray(cached.pdRows) ? cached.pdRows : null;",
      "  const matevBySem = new Map();",
      "",
      "  const loadLocalRombelFallback = () => {",
      '    const candidates = ROMBEL_FILE_ARG ? [ROMBEL_FILE_ARG] : ["getRombonganBelajar.json"];',
      "    for (const rel of candidates) {",
      "      const full = path.resolve(process.cwd(), rel);",
      "      if (!fs.existsSync(full)) continue;",
      "      try {",
      '        const rows = extractRows(JSON.parse(fs.readFileSync(full, "utf8")));',
      "        if (rows.length > 0) { console.log(`  Menggunakan fallback file rombel lokal: ${full} (${rows.length} rombel).`); return rows; }",
      "      } catch (fe) { console.warn(`  Gagal membaca ${full}:`, formatNetError(fe)); }",
      "    }",
      "    if (packetRombel.length > 0) { console.log(`  Menggunakan cache rombel dari file antrean (${packetRombel.length} rombel).`); return packetRombel; }",
      "    return [];",
      "  };",
      "",
      "  const ensureRombel = async () => {",
      "    if (rombelRows) return rombelRows;",
      "    if (ROMBEL_FILE_ARG) { rombelRows = loadLocalRombelFallback(); return rombelRows; }",
      '    try { rombelRows = extractRows(await pullDapodik("getRombonganBelajar", {}, { retries: 3, timeoutMs: 90000 })); } catch (e) {',
      "      console.warn(\"  \" + formatNetError(e));",
      "      rombelRows = loadLocalRombelFallback();",
      "    }",
      "    return rombelRows;",
      "  };",
      "  const ensurePd = async () => {",
      "    if (pdRows) return pdRows;",
      '    try { pdRows = extractRows(await pullDapodik("getPesertaDidik", {}, { retries: 3, timeoutMs: 90000 })); } catch (e) { console.warn("  " + formatNetError(e)); pdRows = []; }',
      "    return pdRows;",
      "  };",
      "  const ensureMatev = async (semId) => {",
      "    if (matevBySem.has(semId)) return matevBySem.get(semId);",
      "    let rows = [];",
      '    try { rows = extractRows(await pullDapodik("getMatevRapor", { semester_id: semId }, { retries: 2, timeoutMs: 30000 })); } catch (e) {',
      "      if (e?.httpStatus === 404) console.log(`  Info: getMatevRapor(${semId}) tidak tersedia (HTTP 404) — lanjut memakai getRombonganBelajar.`);",
      "      else console.warn(\"  \" + formatNetError(e));",
      "    }",
      "    if (rows.length === 0 && Array.isArray(packetMatevBySem[semId]) && packetMatevBySem[semId].length > 0) {",
      "      rows = packetMatevBySem[semId];",
      "      console.log(`  Menggunakan cache Matev dari file antrean (${rows.length} baris).`);",
      "    }",
      "    matevBySem.set(semId, rows);",
      "    return rows;",
      "  };",
      "",
      "  for (const job of jobs) {",
      "    console.log(`\\n[TUGAS] ${job.label || job.id} (${job.kind}, ${job.rowCount} baris)...`);",
      "    const rbs = await ensureRombel();",
      "    const existingMatev = await ensureMatev(job.semesterId);",
      "    console.log(`  Data lokal Dapodik: ${rbs.length} rombel, ${existingMatev.length} Matev existing.`);",
      "    const knownCols = existingMatev.length > 0 && typeof existingMatev[0] === \"object\" && existingMatev[0] ? new Set(Object.keys(existingMatev[0])) : null;",
      "",
      "    const rombelById = new Map();",
      "    const rombelByClassKey = new Map();",
      "    const allPemb = [];",
      "    for (const rb of rbs) {",
      "      const rbId = String(rb?.rombongan_belajar_id || \"\").trim();",
      "      if (isUuid(rbId)) rombelById.set(rbId, rb);",
      "      const kp = parseKelasAndParalel(rb?.nama || rb?.nama_rombel || \"\", rb?.tingkat_pendidikan_id_str || rb?.tingkat_pendidikan_id);",
      "      const ck = `${kp.kelas.toUpperCase()}::${String(kp.paralel || \"A\").toUpperCase()}`;",
      "      if (!rombelByClassKey.has(ck) || String(rb?.jenis_rombel) === \"1\") rombelByClassKey.set(ck, rb);",
      "      for (const p of extractPembList(rb)) allPemb.push(p);",
      "    }",
      "",
      '    if (job.kind === "matev") {',
      '      let usedEndpoint = "postMatevRapor";',
      '      let contentType = "json";',
      "      const stripped = new Set();",
      "      const sendable = [];",
      "      let skippedCount = 0;",
      "",
      "      for (const r of (job.rows || [])) {",
      "        const normK = parseKelasAndParalel(r.kelas, \"\").kelas.toUpperCase();",
      "        const rb = (r.rombonganBelajarId && rombelById.get(r.rombonganBelajarId)) || rombelByClassKey.get(`${normK}::${String(r.paralel || \"A\").toUpperCase()}`);",
      "        const realRbId = rb && isUuid(rb.rombongan_belajar_id) ? String(rb.rombongan_belajar_id).trim() : (isUuid(r.rombonganBelajarId) ? r.rombonganBelajarId : undefined);",
      "        const pembList = extractPembList(rb);",
      "        const matchedPemb = pembList.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, pembList) : null;",
      "        const matches = findAllMatchingMatevRows(r.kodeMapel, r.namaMapel, realRbId, existingMatev, matchedPemb?.pembelajaran_id);",
      "        const listToBuild = matches.length > 0 ? matches : [undefined];",
      "        for (const ex of listToBuild) {",
      "          const crossPemb = !matchedPemb && allPemb.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, allPemb) : null;",
      "          const kodeClean = String(r.kodeMapel || \"\").toLowerCase().replace(/[^a-z0-9]/g, \"\");",
      "          const candId = matchedPemb?.mata_pelajaran_id ?? ex?.mata_pelajaran_id ?? crossPemb?.mata_pelajaran_id ?? VERIFIED_MAPEL_ID_FALLBACK[kodeClean];",
      "          const mapelIdInt = /^\\d+$/.test(String(candId ?? \"\").trim()) ? Number(String(candId).trim()) : undefined;",
      "          if (!realRbId || mapelIdInt === undefined) { skippedCount += 1; continue; }",
      "          const realPembId = isUuid(matchedPemb?.pembelajaran_id) ? String(matchedPemb.pembelajaran_id).trim() : (isUuid(ex?.pembelajaran_id) ? String(ex.pembelajaran_id).trim() : undefined);",
      "          const homeroomPemb = !matchedPemb ? pembList.find(isGuruKelasEntry) : undefined;",
      "          const updaterId = [matchedPemb?.ptk_id, homeroomPemb?.ptk_id, rb?.ptk_id, r.ptkId].find((x) => isUuid(x));",
      "          const targetName = String(ex?.nm_mata_evaluasi || r.namaMapel).trim().slice(0, 100);",
      "          const idEval = isUuid(ex?.id_evaluasi) ? String(ex.id_evaluasi).trim() : deterministicUuid(`matev:${job.semesterId}:${realRbId}:${realPembId || mapelIdInt || targetName}`);",
      "          const rawRec = {",
      "            id_evaluasi: idEval,",
      "            nm_mata_evaluasi: targetName,",
      "            a_dari_template: ex?.a_dari_template !== undefined ? Number(ex.a_dari_template) : 0,",
      "            no_urut: ex?.no_urut !== undefined ? Number(ex.no_urut) : 1,",
      "            kkm_kognitif: r.kktp,",
      "            kkm_psikomotorik: r.kktp,",
      "            rombongan_belajar_id: realRbId,",
      "            mata_pelajaran_id: mapelIdInt,",
      "            ...(realPembId ? { pembelajaran_id: realPembId } : {}),",
      "            ...(updaterId ? { updater_id: String(updaterId).trim() } : {}),",
      "            soft_delete: 0",
      "          };",
      "          let finalPayload = rawRec;",
      "          if (knownCols && knownCols.size > 0) {",
      "            const filtered = {};",
      "            for (const [k, v] of Object.entries(rawRec)) {",
      '              if (knownCols.has(k) || k === "mata_pelajaran_id" || k === "pembelajaran_id") filtered[k] = v;',
      "            }",
      "            if (Object.keys(filtered).length > 0) finalPayload = filtered;",
      "          }",
      "          sendable.push({ key: r.key, rombonganBelajarId: realRbId, targetNamaEvaluasi: targetName, payload: finalPayload });",
      "        }",
      "      }",
      "",
      "      if (sendable.length === 0) {",
      '        console.warn("  Tidak ada Matev yang terpadankan dengan ID Dapodik.");',
      '        await reportPush({ jobId: job.id, status: "error", endpoint: usedEndpoint, succeededItems: [], failedCount: job.rowCount, errorMessage: "Tidak ada Matev yang terpadankan dengan rombel/pembelajaran Dapodik lokal." }, reportOpts);',
      "        continue;",
      "      }",
      "",
      "      const succeededByKey = new Map();",
      "      let failedItems = skippedCount;",
      "      let lastErr = \"\";",
      "      console.log(`  Mengirim ${sendable.length} baris Matev ke ${usedEndpoint} (${skippedCount} dilewati)...`);",
      "      for (let i = 0; i < sendable.length; i++) {",
      "        const item = sendable[i];",
      "        let ok = false;",
      "        for (let attempt = 0; attempt < 4; attempt++) {",
      "          const body = stripKeys(item.payload, stripped);",
      "          let res = await postDapodik(usedEndpoint, job.semesterId, body, contentType);",
      '          if (res.status === 404 && usedEndpoint === "postMatevRapor") {',
      '            console.log("  postMatevRapor HTTP 404, beralih ke postMatev...");',
      '            usedEndpoint = "postMatev";',
      "            res = await postDapodik(usedEndpoint, job.semesterId, body, contentType);",
      "          }",
      "          if (res.ok) { ok = true; break; }",
      "          const errText = `${res.logicalError || \"\"} ${res.rawText || \"\"}`;",
      '          if (contentType === "json" && isEmptyInsertErr(errText)) { contentType = "form"; continue; }',
      "          const missingCol = extractMissingCol(errText);",
      "          if (missingCol && body[missingCol] !== undefined) { stripped.add(missingCol); continue; }",
      "          lastErr = res.logicalError || `HTTP ${res.status}`;",
      "          break;",
      "        }",
      "        if (ok) {",
      "          const prev = succeededByKey.get(item.key) || { key: item.key, rombonganBelajarId: item.rombonganBelajarId, sentTargets: [] };",
      "          if (item.targetNamaEvaluasi && !prev.sentTargets.includes(item.targetNamaEvaluasi)) prev.sentTargets.push(item.targetNamaEvaluasi);",
      "          succeededByKey.set(item.key, prev);",
      "          if ((i + 1) % 25 === 0 || i === sendable.length - 1) console.log(`  Progres: ${i + 1}/${sendable.length} (${succeededByKey.size} mapel OK)`);",
      "        } else {",
      "          failedItems += 1;",
      "          if (i === 0) {",
      "            console.warn(`  Gagal pada baris pertama (${usedEndpoint}): ${lastErr}`);",
      "            break;",
      "          }",
      "        }",
      "      }",
      "      const succeededItems = Array.from(succeededByKey.values());",
      '      const status = succeededItems.length === 0 ? "error" : failedItems > 0 ? "partial" : "done";',
      "      console.log(`  Selesai (${status}): ${succeededItems.length} mapel terkirim, ${failedItems} gagal/dilewati via ${usedEndpoint}.`);",
      "      await reportPush({",
      "        jobId: job.id,",
      "        status,",
      "        endpoint: `${usedEndpoint} (${contentType})`,",
      "        succeededItems,",
      "        failedCount: failedItems,",
      "        ...(lastErr ? { errorMessage: lastErr } : {}),",
      "        note: `Diproses lokal via Sync Agent (${succeededItems.length} terkirim, ${failedItems} dilewati/gagal)`",
      "      }, reportOpts);",
      "    } else {",
      "      const pds = await ensurePd();",
      "      const pdByNisn = new Map();",
      "      const pdById = new Map();",
      "      for (const p of pds) {",
      "        const nisnKey = String(p?.nisn || \"\").trim();",
      "        const pid = String(p?.peserta_didik_id || \"\").trim();",
      "        if (nisnKey) pdByNisn.set(nisnKey, p);",
      "        if (isUuid(pid)) pdById.set(pid, p);",
      "      }",
      "      const dapodikRows = [];",
      "      const sentKeys = [];",
      "      let skippedKoding = 0;",
      "      let skippedAgama = 0;",
      "      let anggotaMatchedCount = 0;",
      "      for (const r of (job.rows || [])) {",
      "        const normK = parseKelasAndParalel(r.kelas, \"\").kelas.toUpperCase();",
      "        const rb = (r.rombonganBelajarId && rombelById.get(r.rombonganBelajarId)) || rombelByClassKey.get(`${normK}::${String(r.paralel || \"A\").toUpperCase()}`);",
      "        const rbId = isUuid(r.rombonganBelajarId) ? r.rombonganBelajarId : (rb && isUuid(rb.rombongan_belajar_id) ? String(rb.rombongan_belajar_id).trim() : undefined);",
      "        const pdObj = (isUuid(r.pesertaDidikId) && pdById.get(String(r.pesertaDidikId).trim())) || (r.nisn ? pdByNisn.get(String(r.nisn).trim()) : undefined);",
      "        const pdId = isUuid(r.pesertaDidikId) ? r.pesertaDidikId : (pdObj && isUuid(pdObj.peserta_didik_id) ? String(pdObj.peserta_didik_id).trim() : undefined);",
      "        if (isReligionMismatch(r.kodeMapel, r.namaMapel, r.agama || pdObj?.agama_id_str || pdObj?.agama)) { skippedAgama += 1; continue; }",
      "        const anggotaRombelId = resolveAnggotaRombelId(rb, pdId, r.nisn, pdObj);",
      "        if (anggotaRombelId) anggotaMatchedCount += 1;",
      "        const pembList = extractPembList(rb);",
      "        const matchedPemb = pembList.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, pembList) : null;",
      "        const matchedPembId = isUuid(matchedPemb?.pembelajaran_id) ? String(matchedPemb.pembelajaran_id).trim() : undefined;",
      "        const indukPembId = isUuid(matchedPemb?.induk_pembelajaran_id) ? String(matchedPemb.induk_pembelajaran_id).trim() : undefined;",
      "        const matches = findAllMatchingMatevRows(r.kodeMapel, r.namaMapel, rbId, existingMatev, matchedPembId);",
      "        if (matches.length > 0) {",
      "          for (const m of matches) {",
      "            const pembIdFinal = isUuid(m.pembelajaran_id) ? String(m.pembelajaran_id).trim() : matchedPembId;",
      "            dapodikRows.push({",
      "              semester_id: job.semesterId,",
      "              id_evaluasi: isUuid(m.id_evaluasi) ? String(m.id_evaluasi).trim() : undefined,",
      "              peserta_didik_id: pdId,",
      "              ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),",
      "              rombongan_belajar_id: rbId || `${r.kelas}-${r.paralel}`,",
      "              ...(pembIdFinal ? { pembelajaran_id: pembIdFinal } : {}),",
      "              ...(indukPembId ? { induk_pembelajaran_id: indukPembId } : {}),",
      "              nisn: r.nisn,",
      "              nama_siswa: r.siswaNama,",
      "              mata_pelajaran_id: m.mata_pelajaran_id ?? matchedPemb?.mata_pelajaran_id ?? r.kodeMapel,",
      "              nm_mata_evaluasi: String(m.nm_mata_evaluasi || r.namaMapel),",
      "              nilai_rapor: r.nilaiRapor,",
      "              nilai_akhir: r.nilaiRapor,",
      "              predikat: r.predikat,",
      "              deskripsi_kompetensi: r.deskripsi || \"\"",
      "            });",
      "          }",
      "          sentKeys.push({ key: r.key });",
      "        } else if (isKodingMapel(r.kodeMapel, r.namaMapel) && existingMatev.length > 0) {",
      "          skippedKoding += 1;",
      "        } else {",
      "          const kodeClean = String(r.kodeMapel || \"\").toLowerCase().replace(/[^a-z0-9]/g, \"\");",
      "          const fallbackMapelId = matchedPemb?.mata_pelajaran_id ?? VERIFIED_MAPEL_ID_FALLBACK[kodeClean] ?? r.kodeMapel;",
      "          dapodikRows.push({",
      "            semester_id: job.semesterId,",
      "            peserta_didik_id: pdId,",
      "            ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),",
      "            rombongan_belajar_id: rbId || `${r.kelas}-${r.paralel}`,",
      "            ...(matchedPembId ? { pembelajaran_id: matchedPembId } : {}),",
      "            ...(indukPembId ? { induk_pembelajaran_id: indukPembId } : {}),",
      "            nisn: r.nisn,",
      "            nama_siswa: r.siswaNama,",
      "            mata_pelajaran_id: fallbackMapelId,",
      "            nm_mata_evaluasi: r.namaMapel,",
      "            nilai_rapor: r.nilaiRapor,",
      "            nilai_akhir: r.nilaiRapor,",
      "            predikat: r.predikat,",
      "            deskripsi_kompetensi: r.deskripsi || \"\"",
      "          });",
      "          sentKeys.push({ key: r.key });",
      "        }",
      "      }",
      "      const body = { npsn: NPSN, semester_id: job.semesterId, nilai_rapor: dapodikRows, data: dapodikRows };",
      '      let usedEndpoint = "postNilai";',
      "      let res = await postDapodik(usedEndpoint, job.semesterId, body);",
      "      if (res.status === 404) {",
      '        usedEndpoint = "postNilaiRapor";',
      "        res = await postDapodik(usedEndpoint, job.semesterId, body);",
      "      }",
      "      if (!res.ok) {",
      '        const isBlocked = res.status === 403 || res.status === 404 || res.status === 405;',
      '        const errMsg = isBlocked ? `Endpoint POST nilai (${usedEndpoint}) tidak aktif/read-only (HTTP ${res.status}). Gunakan tombol Ekspor CSV di e-Rapor sebagai alternatif.` : (res.logicalError || `HTTP ${res.status}`);',
      "        console.warn(`  Gagal (${usedEndpoint}): ${errMsg}`);",
      '        await reportPush({ jobId: job.id, status: "error", endpoint: usedEndpoint, succeededItems: [], failedCount: job.rowCount, errorMessage: errMsg }, reportOpts);',
      "        continue;",
      "      }",
      "      console.log(`  Selesai: ${dapodikRows.length} baris nilai terkirim via ${usedEndpoint} (anggota_rombel_id cocok: ${anggotaMatchedCount}, Koding dilewati: ${skippedKoding}, Agama tidak cocok dilewati: ${skippedAgama}).`);",
      "      await reportPush({",
      "        jobId: job.id,",
      '        status: "done",',
      "        endpoint: usedEndpoint,",
      "        succeededItems: sentKeys,",
      "        failedCount: skippedKoding + skippedAgama,",
      "        note: `Berhasil kirim ${dapodikRows.length} baris Nilai Rapor via Sync Agent${skippedKoding ? ` (${skippedKoding} Koding dilewati)` : \"\"}${skippedAgama ? ` (${skippedAgama} agama tidak cocok dilewati)` : \"\"}`",
      "      }, reportOpts);",
      "    }",
      "  }",
      "  const toSave = offlineReports || (fallbackReports && fallbackReports.length > 0 ? fallbackReports : null);",
      "  if (toSave && toSave.length > 0) {",
      "    const savedPath = writeReportFile(toSave);",
      "    if (savedPath) console.log(`\\n[SELESAI] File laporan disimpan ke: ${savedPath}\\nSilakan unggah file tersebut lewat tombol \"Impor Hasil Kirim (.json)\" di e-Rapor.`);",
      "  }",
      "}",
      "",
      "async function startLocalBridge() {",
      '  const bridgeKey = (process.env.AGENT_PIN || crypto.randomBytes(3).toString("hex")).toUpperCase();',
      '  const siblingOrigin = /^https:\\/\\/ais-(dev|pre)-(.+)$/.test(APP_ORIGIN) ? APP_ORIGIN.replace(/^https:\\/\\/ais-(dev|pre)-/, (_, m) => `https://ais-${m === "dev" ? "pre" : "dev"}-`) : "";',
      "  const allowedOrigins = new Set([APP_ORIGIN, siblingOrigin, process.env.AGENT_ALLOWED_ORIGIN || \"\", \"http://127.0.0.1:3000\", \"http://localhost:3000\"].filter(Boolean));",
      "  const isOriginAllowed = (orig) => !orig || allowedOrigins.has(orig);",
      "  const cache = { rombelRows: null, pdRows: null, matevBySem: new Map() };",
      "  const getRombel = async (force = false) => {",
      "    if (!force && Array.isArray(cache.rombelRows) && cache.rombelRows.length > 0) return cache.rombelRows;",
      '    const rows = extractRows(await pullDapodik("getRombonganBelajar", {}, { retries: 2, timeoutMs: 60000 }));',
      "    cache.rombelRows = rows;",
      "    return rows;",
      "  };",
      "  const getPd = async (force = false) => {",
      "    if (!force && Array.isArray(cache.pdRows) && cache.pdRows.length > 0) return cache.pdRows;",
      '    const rows = extractRows(await pullDapodik("getPesertaDidik", {}, { retries: 2, timeoutMs: 60000 }));',
      "    cache.pdRows = rows;",
      "    return rows;",
      "  };",
      "  const getMatev = async (semId, force = false) => {",
      "    if (!force && cache.matevBySem.has(semId)) return cache.matevBySem.get(semId);",
      "    let rows = [];",
      '    try { rows = extractRows(await pullDapodik("getMatevRapor", { semester_id: semId }, { retries: 1, timeoutMs: 25000 })); } catch (e) {',
      "      if (e?.httpStatus !== 404) throw e;",
      "    }",
      "    cache.matevBySem.set(semId, rows);",
      "    return rows;",
      "  };",
      "  const buildRombelIndex = (rbs) => {",
      "    const rombelById = new Map();",
      "    const rombelByClassKey = new Map();",
      "    const allPemb = [];",
      "    for (const rb of rbs) {",
      "      const rbId = String(rb?.rombongan_belajar_id || \"\").trim();",
      "      if (isUuid(rbId)) rombelById.set(rbId, rb);",
      "      const kp = parseKelasAndParalel(rb?.nama || rb?.nama_rombel || \"\", rb?.tingkat_pendidikan_id_str || rb?.tingkat_pendidikan_id);",
      "      const ck = `${kp.kelas.toUpperCase()}::${String(kp.paralel || \"A\").toUpperCase()}`;",
      "      if (!rombelByClassKey.has(ck) || String(rb?.jenis_rombel) === \"1\") rombelByClassKey.set(ck, rb);",
      "      for (const p of extractPembList(rb)) allPemb.push(p);",
      "    }",
      "    return { rombelById, rombelByClassKey, allPemb };",
      "  };",
      "  const readJsonBody = (req) => new Promise((resolve, reject) => {",
      "    let data = \"\";",
      '    req.on("data", (chunk) => { data += chunk; if (data.length > 20 * 1024 * 1024) { reject(new Error("Payload terlalu besar")); req.destroy(); } });',
      '    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(new Error("JSON tidak valid")); } });',
      '    req.on("error", reject);',
      "  });",
      "  const sendJson = (req, res, statusCode, payload) => {",
      "    const orig = String(req.headers.origin || \"\");",
      '    if (orig && allowedOrigins.has(orig)) res.setHeader("Access-Control-Allow-Origin", orig);',
      '    res.setHeader("Vary", "Origin");',
      '    res.setHeader("Access-Control-Allow-Private-Network", "true");',
      '    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Agent-Key");',
      '    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");',
      '    res.setHeader("Access-Control-Max-Age", "600");',
      '    res.setHeader("Content-Type", "application/json; charset=utf-8");',
      "    res.writeHead(statusCode);",
      "    res.end(JSON.stringify(payload));",
      "  };",
      "  const server = http.createServer(async (req, res) => {",
      "    const orig = String(req.headers.origin || \"\");",
      '    const reqPath = new URL(req.url || "/", "http://127.0.0.1").pathname;',
      "    if (!isOriginAllowed(orig)) {",
      '      console.warn(`[BRIDGE] Ditolak origin: ${orig} (${req.method} ${reqPath})`);',
      '      res.writeHead(403, { "Content-Type": "application/json" });',
      '      res.end(JSON.stringify({ ok: false, message: "Origin tidak diizinkan." }));',
      "      return;",
      "    }",
      '    if (req.method === "OPTIONS") { console.log(`[BRIDGE] Preflight OK ${reqPath} (${orig || "tanpa origin"})`); sendJson(req, res, 204, {}); return; }',
      '    if (req.method === "GET" && reqPath === "/health") {',
      '      sendJson(req, res, 200, { ok: true, npsn: NPSN, mode: "local-bridge", dapodikUrl: DAPODIK_BASE, version: 2 });',
      "      return;",
      "    }",
      '    const providedKey = String(req.headers["x-agent-key"] || "").trim().toUpperCase();',
      "    if (providedKey !== bridgeKey) {",
      '      sendJson(req, res, 401, { ok: false, message: "Kode Pairing Sync Agent tidak cocok." });',
      "      return;",
      "    }",
      "    try {",
      '      if (req.method === "POST" && reqPath === "/test-nilai") {',
      "        const body = await readJsonBody(req);",
      '        const semId = String(body.semesterId || "").trim();',
      "        const started = Date.now();",
      '        const sekRows = extractRows(await pullDapodik("getSekolah", {}, { retries: 1, timeoutMs: 25000 }));',
      "        const rbs = await getRombel(true);",
      "        let matevAvailable = false;",
      "        let matevRowsCount = 0;",
      '        let matevNote = "getMatevRapor belum diperiksa.";',
      "        if (semId) {",
      "          try {",
      "            const mRows = await getMatev(semId, true);",
      "            matevAvailable = true;",
      "            matevRowsCount = mRows.length;",
      "            matevNote = `getMatevRapor(${semId}) aktif (${mRows.length} baris).`;",
      "          } catch (me) {",
      '            matevNote = `getMatevRapor tidak tersedia (${me?.message || "HTTP error"}) — tetap lanjut lewat getRombonganBelajar.`;',
      "          }",
      "        }",
      "        const schoolName = String(sekRows[0]?.nama || \"Sekolah Dapodik\");",
      "        const latencyMs = Date.now() - started;",
      "        console.log(`[BRIDGE] Tes Koneksi OK (${schoolName}, ${rbs.length} rombel, ${matevRowsCount} Matev, ${latencyMs} ms)`);",
      "        sendJson(req, res, 200, {",
      "          ok: true, schoolName, semesterId: semId, latencyMs, rombelCount: rbs.length,",
      "          matevAvailable, matevRowsCount, matevNote,",
      "          message: `Koneksi lokal ke ${schoolName} berhasil (${latencyMs} ms, ${rbs.length} rombel). ${matevNote}`",
      "        });",
      "        return;",
      "      }",
      '      if (req.method === "POST" && reqPath === "/push-matev") {',
      "        const body = await readJsonBody(req);",
      '        const semId = String(body.semesterId || "").trim();',
      "        const rows = Array.isArray(body.rows) ? body.rows : [];",
      "        if (!semId || rows.length === 0) { sendJson(req, res, 400, { ok: false, message: \"semesterId dan rows wajib diisi.\" }); return; }",
      "        const rbs = await getRombel(false);",
      "        let existingMatev = [];",
      "        try { existingMatev = await getMatev(semId, false); } catch {}",
      "        const knownCols = existingMatev.length > 0 && typeof existingMatev[0] === \"object\" && existingMatev[0] ? new Set(Object.keys(existingMatev[0])) : null;",
      "        const { rombelById, rombelByClassKey, allPemb } = buildRombelIndex(rbs);",
      '        let usedEndpoint = "postMatevRapor";',
      '        let contentType = "json";',
      "        const stripped = new Set();",
      "        const sendable = [];",
      "        let skippedCount = 0;",
      "        const skippedLabels = new Set();",
      "        for (const r of rows) {",
      '          const normK = parseKelasAndParalel(r.kelas, "").kelas.toUpperCase();',
      '          const rb = (r.rombonganBelajarId && rombelById.get(r.rombonganBelajarId)) || rombelByClassKey.get(`${normK}::${String(r.paralel || "A").toUpperCase()}`);',
      "          const realRbId = rb && isUuid(rb.rombongan_belajar_id) ? String(rb.rombongan_belajar_id).trim() : (isUuid(r.rombonganBelajarId) ? r.rombonganBelajarId : undefined);",
      "          const pembList = extractPembList(rb);",
      "          const matchedPemb = pembList.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, pembList) : null;",
      "          const matches = findAllMatchingMatevRows(r.kodeMapel, r.namaMapel, realRbId, existingMatev, matchedPemb?.pembelajaran_id);",
      "          const listToBuild = matches.length > 0 ? matches : [undefined];",
      "          for (const ex of listToBuild) {",
      "            const crossPemb = !matchedPemb && allPemb.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, allPemb) : null;",
      '            const kodeClean = String(r.kodeMapel || "").toLowerCase().replace(/[^a-z0-9]/g, "");',
      "            const candId = matchedPemb?.mata_pelajaran_id ?? ex?.mata_pelajaran_id ?? crossPemb?.mata_pelajaran_id ?? VERIFIED_MAPEL_ID_FALLBACK[kodeClean];",
      '            const mapelIdInt = /^\\d+$/.test(String(candId ?? "").trim()) ? Number(String(candId).trim()) : undefined;',
      "            if (!realRbId || mapelIdInt === undefined) { skippedCount += 1; skippedLabels.add(String(r.namaMapel || r.kodeMapel)); continue; }",
      "            const realPembId = isUuid(matchedPemb?.pembelajaran_id) ? String(matchedPemb.pembelajaran_id).trim() : (isUuid(ex?.pembelajaran_id) ? String(ex.pembelajaran_id).trim() : undefined);",
      "            const homeroomPemb = !matchedPemb ? pembList.find(isGuruKelasEntry) : undefined;",
      "            const updaterId = [matchedPemb?.ptk_id, homeroomPemb?.ptk_id, rb?.ptk_id, r.ptkId].find((x) => isUuid(x));",
      "            const targetName = String(ex?.nm_mata_evaluasi || r.namaMapel).trim().slice(0, 100);",
      "            const idEval = isUuid(ex?.id_evaluasi) ? String(ex.id_evaluasi).trim() : deterministicUuid(`matev:${semId}:${realRbId}:${realPembId || mapelIdInt || targetName}`);",
      "            const rawRec = {",
      "              id_evaluasi: idEval,",
      "              nm_mata_evaluasi: targetName,",
      "              a_dari_template: ex?.a_dari_template !== undefined ? Number(ex.a_dari_template) : 0,",
      "              no_urut: ex?.no_urut !== undefined ? Number(ex.no_urut) : 1,",
      "              kkm_kognitif: r.kktp,",
      "              kkm_psikomotorik: r.kktp,",
      "              rombongan_belajar_id: realRbId,",
      "              mata_pelajaran_id: mapelIdInt,",
      "              ...(realPembId ? { pembelajaran_id: realPembId } : {}),",
      "              ...(updaterId ? { updater_id: String(updaterId).trim() } : {}),",
      "              soft_delete: 0",
      "            };",
      "            let finalPayload = rawRec;",
      "            if (knownCols && knownCols.size > 0) {",
      "              const filtered = {};",
      "              for (const [k, v] of Object.entries(rawRec)) {",
      '                if (knownCols.has(k) || k === "mata_pelajaran_id" || k === "pembelajaran_id") filtered[k] = v;',
      "              }",
      "              if (Object.keys(filtered).length > 0) finalPayload = filtered;",
      "            }",
      "            sendable.push({ key: r.key, rombonganBelajarId: realRbId, targetNamaEvaluasi: targetName, payload: finalPayload });",
      "          }",
      "        }",
      "        if (sendable.length === 0) {",
      '          const skipMsg = skippedLabels.size > 0 ? `Tidak terpadankan dengan kode mapel Dapodik lokal: ${Array.from(skippedLabels).join(", ")}.` : "Tidak ada Matev yang terpadankan dengan rombel/pembelajaran Dapodik lokal.";',
      '          console.warn(`[BRIDGE] Dilewati: ${skipMsg}`);',
      '          sendJson(req, res, 200, { ok: false, endpoint: usedEndpoint, succeededItems: [], sentCount: 0, failedCount: rows.length, skippedCount, errorMessage: skipMsg });',
      "          return;",
      "        }",
      "        const succeededByKey = new Map();",
      "        let failedItems = skippedCount;",
      '        let lastErr = "";',
      "        for (let i = 0; i < sendable.length; i++) {",
      "          const item = sendable[i];",
      "          let ok = false;",
      "          for (let attempt = 0; attempt < 4; attempt++) {",
      "            const payload = stripKeys(item.payload, stripped);",
      "            let rOut = await postDapodik(usedEndpoint, semId, payload, contentType);",
      '            if (rOut.status === 404 && usedEndpoint === "postMatevRapor") {',
      '              usedEndpoint = "postMatev";',
      "              rOut = await postDapodik(usedEndpoint, semId, payload, contentType);",
      "            }",
      "            if (rOut.ok) { ok = true; break; }",
      '            const errText = `${rOut.logicalError || ""} ${rOut.rawText || ""}`;',
      '            if (contentType === "json" && isEmptyInsertErr(errText)) { contentType = "form"; continue; }',
      "            const missingCol = extractMissingCol(errText);",
      "            if (missingCol && payload[missingCol] !== undefined) { stripped.add(missingCol); continue; }",
      "            lastErr = rOut.logicalError || `HTTP ${rOut.status}`;",
      "            break;",
      "          }",
      "          if (ok) {",
      "            const prev = succeededByKey.get(item.key) || { key: item.key, rombonganBelajarId: item.rombonganBelajarId, sentTargets: [] };",
      "            if (item.targetNamaEvaluasi && !prev.sentTargets.includes(item.targetNamaEvaluasi)) prev.sentTargets.push(item.targetNamaEvaluasi);",
      "            succeededByKey.set(item.key, prev);",
      "          } else {",
      "            failedItems += 1;",
      "            if (i === 0) break;",
      "          }",
      "        }",
      "        const succeededItems = Array.from(succeededByKey.values());",
      "        if (succeededItems.length > 0) cache.matevBySem.delete(semId);",
      "        console.log(`[BRIDGE] Kirim Matev batch: ${succeededItems.length} OK, ${failedItems} gagal/dilewati via ${usedEndpoint}`);",
      "        sendJson(req, res, 200, {",
      "          ok: succeededItems.length > 0,",
      "          endpoint: `${usedEndpoint} (${contentType})`,",
      "          succeededItems,",
      "          sentCount: succeededItems.length,",
      "          failedCount: failedItems,",
      "          skippedCount,",
      "          ...(lastErr ? { errorMessage: lastErr } : {})",
      "        });",
      "        return;",
      "      }",
      '      if (req.method === "POST" && reqPath === "/push-nilai") {',
      "        const body = await readJsonBody(req);",
      '        const semId = String(body.semesterId || "").trim();',
      "        const rows = Array.isArray(body.rows) ? body.rows : [];",
      "        if (!semId || rows.length === 0) { sendJson(req, res, 400, { ok: false, message: \"semesterId dan rows wajib diisi.\" }); return; }",
      "        const rbs = await getRombel(false);",
      "        let existingMatev = [];",
      "        try { existingMatev = await getMatev(semId, false); } catch {}",
      "        let pds = [];",
      "        try { pds = await getPd(false); } catch {}",
      "        const { rombelById, rombelByClassKey } = buildRombelIndex(rbs);",
      "        const pdByNisn = new Map();",
      "        const pdById = new Map();",
      "        for (const p of pds) {",
      '          const nk = String(p?.nisn || "").trim();',
      '          const pid = String(p?.peserta_didik_id || "").trim();',
      "          if (nk) pdByNisn.set(nk, p);",
      "          if (isUuid(pid)) pdById.set(pid, p);",
      "        }",
      "        const dapodikRows = [];",
      "        const sentItems = [];",
      "        let skippedKoding = 0;",
      "        let skippedAgama = 0;",
      "        let anggotaMatchedCount = 0;",
      "        for (const r of rows) {",
      '          const normK = parseKelasAndParalel(r.kelas, "").kelas.toUpperCase();',
      '          const rb = (r.rombonganBelajarId && rombelById.get(r.rombonganBelajarId)) || rombelByClassKey.get(`${normK}::${String(r.paralel || "A").toUpperCase()}`);',
      "          const rbId = isUuid(r.rombonganBelajarId) ? r.rombonganBelajarId : (rb && isUuid(rb.rombongan_belajar_id) ? String(rb.rombongan_belajar_id).trim() : undefined);",
      "          const pdObj = (isUuid(r.pesertaDidikId) && pdById.get(String(r.pesertaDidikId).trim())) || (r.nisn ? pdByNisn.get(String(r.nisn).trim()) : undefined);",
      "          const pdId = isUuid(r.pesertaDidikId) ? r.pesertaDidikId : (pdObj && isUuid(pdObj.peserta_didik_id) ? String(pdObj.peserta_didik_id).trim() : undefined);",
      "          if (isReligionMismatch(r.kodeMapel, r.namaMapel, r.agama || pdObj?.agama_id_str || pdObj?.agama)) { skippedAgama += 1; continue; }",
      "          const anggotaRombelId = resolveAnggotaRombelId(rb, pdId, r.nisn, pdObj);",
      "          if (anggotaRombelId) anggotaMatchedCount += 1;",
      "          const pembList = extractPembList(rb);",
      "          const matchedPemb = pembList.length > 0 ? findBestPemb(r.kodeMapel, r.namaMapel, pembList) : null;",
      "          const matchedPembId = isUuid(matchedPemb?.pembelajaran_id) ? String(matchedPemb.pembelajaran_id).trim() : undefined;",
      "          const indukPembId = isUuid(matchedPemb?.induk_pembelajaran_id) ? String(matchedPemb.induk_pembelajaran_id).trim() : undefined;",
      "          const matches = findAllMatchingMatevRows(r.kodeMapel, r.namaMapel, rbId, existingMatev, matchedPembId);",
      "          if (matches.length > 0) {",
      "            for (const m of matches) {",
      "              const pembIdFinal = isUuid(m.pembelajaran_id) ? String(m.pembelajaran_id).trim() : matchedPembId;",
      "              dapodikRows.push({",
      "                semester_id: semId,",
      "                id_evaluasi: isUuid(m.id_evaluasi) ? String(m.id_evaluasi).trim() : undefined,",
      "                peserta_didik_id: pdId,",
      "                ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),",
      "                rombongan_belajar_id: rbId || `${r.kelas}-${r.paralel}`,",
      "                ...(pembIdFinal ? { pembelajaran_id: pembIdFinal } : {}),",
      "                ...(indukPembId ? { induk_pembelajaran_id: indukPembId } : {}),",
      "                nisn: r.nisn, nama_siswa: r.siswaNama,",
      "                mata_pelajaran_id: m.mata_pelajaran_id ?? matchedPemb?.mata_pelajaran_id ?? r.kodeMapel,",
      "                nm_mata_evaluasi: String(m.nm_mata_evaluasi || r.namaMapel),",
      "                nilai_rapor: r.nilaiRapor, nilai_akhir: r.nilaiRapor,",
      '                predikat: r.predikat, deskripsi_kompetensi: r.deskripsi || ""',
      "              });",
      "            }",
      "            sentItems.push({ key: r.key, nilaiRapor: r.nilaiRapor, predikat: r.predikat });",
      "          } else if (isKodingMapel(r.kodeMapel, r.namaMapel) && existingMatev.length > 0) {",
      "            skippedKoding += 1;",
      "          } else {",
      "            const kodeClean = String(r.kodeMapel || \"\").toLowerCase().replace(/[^a-z0-9]/g, \"\");",
      "            const fallbackMapelId = matchedPemb?.mata_pelajaran_id ?? VERIFIED_MAPEL_ID_FALLBACK[kodeClean] ?? r.kodeMapel;",
      "            dapodikRows.push({",
      "              semester_id: semId,",
      "              peserta_didik_id: pdId,",
      "              ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),",
      "              rombongan_belajar_id: rbId || `${r.kelas}-${r.paralel}`,",
      "              ...(matchedPembId ? { pembelajaran_id: matchedPembId } : {}),",
      "              ...(indukPembId ? { induk_pembelajaran_id: indukPembId } : {}),",
      "              nisn: r.nisn, nama_siswa: r.siswaNama,",
      "              mata_pelajaran_id: fallbackMapelId, nm_mata_evaluasi: r.namaMapel,",
      "              nilai_rapor: r.nilaiRapor, nilai_akhir: r.nilaiRapor,",
      '              predikat: r.predikat, deskripsi_kompetensi: r.deskripsi || ""',
      "            });",
      "            sentItems.push({ key: r.key, nilaiRapor: r.nilaiRapor, predikat: r.predikat });",
      "          }",
      "        }",
      "        const payload = { npsn: NPSN, semester_id: semId, nilai_rapor: dapodikRows, data: dapodikRows };",
      '        let usedEndpoint = "postNilai";',
      "        let rOut = await postDapodik(usedEndpoint, semId, payload);",
      "        if (rOut.status === 404) {",
      '          usedEndpoint = "postNilaiRapor";',
      "          rOut = await postDapodik(usedEndpoint, semId, payload);",
      "        }",
      "        if (!rOut.ok) {",
      '          const isBlocked = rOut.status === 403 || rOut.status === 404 || rOut.status === 405;',
      '          const errMsg = isBlocked ? `Endpoint POST nilai (${usedEndpoint}) tidak aktif/read-only (HTTP ${rOut.status}). Gunakan tombol Ekspor CSV di e-Rapor sebagai alternatif.` : (rOut.logicalError || `HTTP ${rOut.status}`);',
      "          console.warn(`[BRIDGE] Kirim Nilai gagal (${usedEndpoint}): ${errMsg}`);",
      "          sendJson(req, res, 200, { ok: false, endpoint: usedEndpoint, succeededItems: [], sentCount: 0, failedCount: rows.length, skippedAgama, skippedKoding, anggotaMatchedCount, errorMessage: errMsg });",
      "          return;",
      "        }",
      "        console.log(`[BRIDGE] Kirim Nilai batch: ${sentItems.length} OK (anggota_rombel_id cocok: ${anggotaMatchedCount}, Koding dilewati: ${skippedKoding}, Agama tidak cocok: ${skippedAgama}) via ${usedEndpoint}`);",
      "        sendJson(req, res, 200, { ok: true, endpoint: usedEndpoint, succeededItems: sentItems, sentCount: sentItems.length, failedCount: skippedKoding + skippedAgama, skippedAgama, skippedKoding, anggotaMatchedCount });",
      "        return;",
      "      }",
      '      sendJson(req, res, 404, { ok: false, message: "Endpoint bridge tidak ditemukan." });',
      "    } catch (err) {",
      '      sendJson(req, res, 500, { ok: false, message: formatNetError(err) });',
      "    }",
      "  });",
      '  server.listen(BRIDGE_PORT, "127.0.0.1", () => {',
      '    console.log("\\n[BRIDGE] Sync Agent Lokal siap tanpa tunnel!");',
      "    console.log(`  Alamat Lokal : http://127.0.0.1:${BRIDGE_PORT}`);",
      "    console.log(`  Target Dapo  : ${DAPODIK_BASE} (NPSN: ${NPSN})`);",
      "    console.log(`  Kode Pairing : ${bridgeKey}`);",
      '    console.log("  Origin Izin  : " + Array.from(allowedOrigins).join(", "));',
      '    console.log("\\nBiarkan jendela ini tetap terbuka lalu klik 1. Tes Koneksi / 2. Kirim Matev / 3. Kirim Nilai di e-Rapor.");',
      "  });",
      "}",
      "",
      "async function run() {",
      "  if (SERVE_MODE) { await startLocalBridge(); return; }",
      "  let cached = {};",
      "  if (!PUSH_ONLY && !FILE_PATH) cached = await runPull();",
      "  if (!PULL_ONLY || FILE_PATH) await runPushQueue(cached);",
      "}",
      "",
      'run().catch((err) => { console.error("GAGAL:", err.message || err); process.exit(1); });',
      ""
    ].join("\n");

    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="raport-sync-agent.mjs"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.send(scriptContent);
  });

  // API - Upload Dump JSON Dapodik secara manual (Admin only, memakai parser bersama)
  app.post("/api/dapodik/import-json", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const { sekolah, gtk, ptk, rombel, pesertaDidik, softDeactivateMissing, npsn } = req.body || {};

    if (!sekolah && !gtk && !ptk && !rombel && !pesertaDidik) {
      return res.status(400).json({
        status: "error",
        message: "Unggah minimal satu data JSON Dapodik (getSekolah, getGtk/getPTK, getRombonganBelajar, atau getPesertaDidik)."
      });
    }

    const parsed = parseDapodikPayloadBundle({
      sekolahJson: sekolah,
      gtkJson: gtk || ptk,
      rombelJson: rombel,
      pesertaDidikJson: pesertaDidik,
      cleanNpsn: String(npsn || tenant.db?.sekolah?.npsn || "").trim(),
      includeGuruUpdates: Boolean(gtk || ptk)
    });

    if (!parsed.sekolah && parsed.guru.length === 0 && parsed.rombel.length === 0 && parsed.siswa.length === 0) {
      return res.status(422).json({
        status: "error",
        message: "Format JSON tidak dikenali atau tidak berisi baris data Dapodik yang valid."
      });
    }

    const applied = await applyDapodikIngestToTenant(tenant, parsed, {
      source: "upload_json",
      softDeactivateMissing: Boolean(softDeactivateMissing),
      incomingNpsn: String(npsn || "").trim()
    });

    if (!applied.ok) {
      return res.status(applied.httpStatus).json({ status: "error", message: applied.message });
    }

    return res.json({
      status: "success",
      source: "upload_json",
      summary: applied.summary,
      warnings: applied.warnings
    });
  });

  // API - Endpoint Cloud penerima push dari Lightweight Sync Agent (terautentikasi Token Sync Agent sekolah)
  app.post("/api/dapodik/ingest", async (req, res) => {
    const authCheck = await authenticateSyncAgentRequest(req);
    if (!authCheck.ok || !authCheck.tenant || !authCheck.schoolId) {
      return res.status(authCheck.status || 401).json({ status: "error", message: authCheck.message || "Token Sync Agent tidak valid." });
    }
    const tenant = authCheck.tenant;
    const requestedSchoolId = authCheck.schoolId;

    const { sekolah, gtk, ptk, rombel, pesertaDidik, softDeactivateMissing, npsn } = req.body || {};
    if (!sekolah && !gtk && !ptk && !rombel && !pesertaDidik) {
      return res.status(400).json({
        status: "error",
        message: "Payload JSON Dapodik kosong."
      });
    }

    const parsed = parseDapodikPayloadBundle({
      sekolahJson: sekolah,
      gtkJson: gtk || ptk,
      rombelJson: rombel,
      pesertaDidikJson: pesertaDidik,
      cleanNpsn: String(npsn || tenant.db?.sekolah?.npsn || requestedSchoolId).trim(),
      includeGuruUpdates: Boolean(gtk || ptk)
    });

    const applied = await applyDapodikIngestToTenant(tenant, parsed, {
      source: "sync_agent",
      softDeactivateMissing: Boolean(softDeactivateMissing),
      incomingNpsn: String(npsn || "").trim()
    });

    if (!applied.ok) {
      return res.status(applied.httpStatus).json({ status: "error", message: applied.message });
    }

    return res.json({
      status: "success",
      source: "sync_agent",
      summary: applied.summary,
      warnings: applied.warnings
    });
  });

  // API - Tes Koneksi Pengiriman Nilai & Endpoint Mata Evaluasi Dapodik (Admin only)
  app.post("/api/dapodik/tunnel/test-nilai", requireAuth, requireAdmin, async (req, res) => {
    const check = validateDapodikNilaiConn(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    const tenant: TenantContext | undefined = (req as any).tenant;
    const verifyCacheKey = makeDapodikVerifyKey(tenant?.schoolId || "default", check.origin, check.cleanNpsn, check.cleanToken);
    const startedAt = Date.now();
    try {
      let schoolName = "";
      let reusedCachedVerify = false;

      const cachedVerify = dapodikSchoolVerifyCache.get(verifyCacheKey);
      if (cachedVerify && Date.now() - cachedVerify.verifiedAt < DAPODIK_VERIFY_CACHE_TTL_MS) {
        schoolName = cachedVerify.schoolName;
        reusedCachedVerify = true;
      } else {
        const sekolahRes = await fetchDapodikWithTransientRetry(check.origin, "getSekolah", check.cleanNpsn, check.cleanToken, 52000);
        if (!sekolahRes.ok) {
          const detailMsg = sekolahRes.logicalError
            ? `Dapodik menolak koneksi: ${sekolahRes.logicalError}`
            : formatDapodikHttpError(sekolahRes.status, sekolahRes.rawText, "getSekolah", sekolahRes.httpOk, check.origin);
          return res.status(422).json({
            status: "error",
            errorSource: "dapodik",
            upstreamStatus: sekolahRes.status,
            latencyMs: Date.now() - startedAt,
            message: detailMsg
          });
        }
        const sekolahRows = extractDapodikRows(sekolahRes.json);
        schoolName = sekolahRows[0]?.nama || sekolahRows[0]?.nama_sekolah || `NPSN ${check.cleanNpsn}`;
        dapodikSchoolVerifyCache.set(verifyCacheKey, {
          verifiedAt: Date.now(),
          schoolName,
          latencyMs: Date.now() - startedAt
        });
      }

      let matevAvailable = false;
      let matevRowsCount = 0;
      let matevNote = "";
      const remainingForMatev = 55000 - (Date.now() - startedAt);

      if (remainingForMatev < 10000) {
        matevNote = "Probe getMatevRapor dilewati karena respons awal Dapodik cukup lambat (>45 detik).";
      } else {
        try {
          const matevTimeoutMs = Math.min(25000, Math.max(8000, remainingForMatev - 2000));
          const matevRes = await fetchDapodikWebService(
            check.origin,
            "getMatevRapor",
            check.cleanNpsn,
            check.cleanToken,
            matevTimeoutMs,
            check.cleanSemesterId ? { semester_id: check.cleanSemesterId } : undefined
          );
          if (matevRes.ok) {
            const matevRows = extractDapodikRows(matevRes.json);
            matevAvailable = true;
            matevRowsCount = matevRows.length;
            if (check.cleanSemesterId) {
              const knownColumns =
                matevRows.length > 0 && typeof matevRows[0] === "object" && matevRows[0] !== null
                  ? new Set(Object.keys(matevRows[0]))
                  : null;
              dapodikMatevCache.set(
                `${tenant?.schoolId || "default"}:${check.cleanNpsn}:${check.cleanSemesterId}`,
                { fetchedAt: Date.now(), rows: matevRows, knownColumns }
              );
            }
            matevNote = `Endpoint getMatevRapor aktif (${matevRowsCount} mata evaluasi terbaca).`;
          } else if (matevRes.logicalError) {
            matevNote = `Catatan getMatevRapor: ${matevRes.logicalError}`;
          } else if (!matevRes.httpOk) {
            const matevDetail = extractDapodikErrorDetail(matevRes.rawText, 160);
            matevNote = `Catatan getMatevRapor mengembalikan HTTP ${matevRes.status}${matevDetail ? ` (${matevDetail})` : " (endpoint mungkin belum diaktifkan di versi Dapodik ini)"}.`;
          } else {
            const matevDetail = extractDapodikErrorDetail(matevRes.rawText, 140);
            matevNote = `Catatan getMatevRapor tidak mengembalikan JSON valid${matevDetail ? ` (${matevDetail})` : " (endpoint mungkin belum tersedia)"}.`;
          }
        } catch (err: any) {
          matevNote = err?.name === "AbortError"
            ? "Catatan probe getMatevRapor melewati batas waktu."
            : `Catatan probe getMatevRapor gagal (${err?.message || "network error"}).`;
        }
      }

      const latencyMs = Date.now() - startedAt;
      const cacheNote = reusedCachedVerify ? " (menggunakan verifikasi Uji Koneksi terakhir)" : "";
      return res.json({
        status: "success",
        latencyMs,
        schoolName,
        npsn: check.cleanNpsn,
        semesterId: check.cleanSemesterId || undefined,
        matevAvailable,
        matevRowsCount,
        matevNote,
        message: `Koneksi pengiriman nilai ke ${schoolName} berhasil (${latencyMs} ms)${cacheNote}. ${matevNote}`
      });
    } catch (err: any) {
      const stageNote = err?.dapodikStage ? ` (tahap: ${err.dapodikStage})` : "";
      const causeNote = err?.cause?.code ? ` [${err.cause.code}]` : "";
      return res.status(422).json({
        status: "error",
        latencyMs: Date.now() - startedAt,
        message: err?.name === "AbortError"
          ? `Koneksi ke ${detectTunnelProvider(check.origin) === "cloudflare" ? "Cloudflare Tunnel" : detectTunnelProvider(check.origin) === "ngrok" ? "tunnel ngrok" : "tunnel HTTPS"} timeout (>52 detik) saat mengakses getSekolah${stageNote}. Server Dapodik lokal atau tunnel sedang sangat lambat merespons.`
          : `Gagal menghubungi tunnel HTTPS Dapodik (${err?.message || "network error"}${causeNote})${stageNote}.`
      });
    }
  });

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const isUuidValue = (val: unknown): val is string =>
    typeof val === "string" && UUID_RE.test(val.trim());

  const deterministicUuid = (seed: string): string => {
    const hash = crypto.createHash("sha1").update(seed).digest("hex");
    const part3 = `5${hash.slice(13, 16)}`;
    const variantByte = (parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80;
    const part4 = `${variantByte.toString(16).padStart(2, "0")}${hash.slice(18, 20)}`;
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${part3}-${part4}-${hash.slice(20, 32)}`;
  };

  const isEmptyInsertSqlError = (text: string): boolean =>
    /\(\)\s*values\s*\(\)/i.test(text) || /syntax error at or near "\)"/i.test(text);

  const extractMissingPgColumn = (text: string): string | null => {
    const m = String(text || "").match(/column\s+"([a-zA-Z0-9_]+)"\s+(?:of relation|does not exist)/i);
    return m ? m[1] : null;
  };

  const normalizeMapelForMatch = (raw: string): string => {
    const clean = String(raw || "")
      .toLowerCase()
      .replace(/dan budi pekerti/g, "")
      .replace(/pendidikan pancasila dan kewarganegaraan/g, "ppkn pendidikan pancasila")
      .replace(/ilmu pengetahuan alam dan sosial/g, "ipas")
      .replace(/pendidikan jasmani.*kesehatan/g, "pjok")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return clean;
  };

  const MAPEL_ALIAS_TOKENS: Record<string, string[]> = {
    paibp: ["agama islam", "pend agama islam", "pendidikan agama islam", "pai", "agama"],
    pabp: ["agama islam", "pend agama islam", "pendidikan agama islam", "pai", "agama"],
    pai: ["agama islam", "pend agama islam", "pendidikan agama islam", "pai", "agama"],
    agama: ["agama islam", "agama"],
    pak: ["agama kristen", "kristen", "pak"],
    pakt: ["agama katolik", "katolik"],
    pah: ["agama hindu", "hindu"],
    pab: ["agama buddha", "buddha"],
    ppkn: ["ppkn", "pendidikan pancasila dan kewarganegaraan", "pendidikan pancasila", "pancasila", "kewarganegaraan"],
    pp: ["ppkn", "pendidikan pancasila dan kewarganegaraan", "pendidikan pancasila", "pancasila", "kewarganegaraan"],
    bin: ["bahasa indonesia", "bindo", "b indonesia"],
    bind: ["bahasa indonesia", "bindo", "b indonesia"],
    bindo: ["bahasa indonesia", "bindo", "b indonesia"],
    mtk: ["matematika umum", "matematika", "mtk", "mat"],
    mat: ["matematika umum", "matematika", "mtk", "mat"],
    ipas: ["ipas", "ilmu pengetahuan alam dan sosial", "ilmu pengetahuan alam", "ilmu pengetahuan sosial", "ipa", "ips"],
    pjok: ["pjok", "penjas", "jasmani", "olahraga"],
    sbdp: ["seni budaya dan keterampilan", "seni budaya dan prakarya", "sbdp", "sbk", "seni budaya", "seni rupa", "seni musik", "seni tari", "seni teater", "seni"],
    sbd: ["seni budaya dan keterampilan", "seni budaya dan prakarya", "seni budaya", "sbk", "sbdp", "seni rupa", "seni musik", "seni tari", "seni teater", "seni"],
    seni: ["seni budaya dan keterampilan", "seni budaya", "sbk", "sbdp", "seni rupa", "seni musik", "seni tari", "seni"],
    big: ["bahasa inggris", "bing", "b inggris", "inggris"],
    bing: ["bahasa inggris", "bing", "b inggris", "inggris"],
    jawa: ["bahasa jawa", "b jawa", "jawa"],
    bjw: ["bahasa jawa", "b jawa", "jawa"],
    mulok: ["muatan lokal", "mulok", "bahasa daerah"],
    dawet: ["dawet ayu banjarnegara", "dawet ayu", "dawet", "banjarnegara"],
    koding: ["koding dan kecerdasan artifisial", "koding", "coding", "kecerdasan artifisial", "informatika", "tik"],
    ka: ["koding dan kecerdasan artifisial", "koding", "kecerdasan artifisial", "informatika"],
    inf: ["informatika", "koding", "coding", "kecerdasan artifisial", "tik"]
  };

  const isIpasMapel = (kodeMapel: string, namaMapel: string): boolean => {
    const code = String(kodeMapel || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = normalizeMapelForMatch(namaMapel);
    return code === "ipas" || name.includes("ilmu pengetahuan alam dan sosial") || /\bipas\b/.test(name);
  };

  const isKodingMapel = (kodeMapel: string, namaMapel: string): boolean => {
    const code = String(kodeMapel || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = normalizeMapelForMatch(namaMapel);
    return (
      code === "koding" ||
      code === "coding" ||
      code === "ka" ||
      code === "kka" ||
      name.includes("koding") ||
      name.includes("kecerdasan artifisial")
    );
  };

  const isDapodikIpaLabel = (rawLabel: string): boolean => {
    const norm = normalizeMapelForMatch(rawLabel);
    if (!norm || norm.includes("sosial") || /\bips\b/.test(norm) || /\bipas\b/.test(norm)) return false;
    return norm.includes("ilmu pengetahuan alam") || /\bipa\b/.test(norm);
  };

  const isDapodikIpsLabel = (rawLabel: string): boolean => {
    const norm = normalizeMapelForMatch(rawLabel);
    if (!norm || norm.includes("ilmu pengetahuan alam") || /\bipa\b/.test(norm) || /\bipas\b/.test(norm)) return false;
    return norm.includes("ilmu pengetahuan sosial") || /\bips\b/.test(norm);
  };

  const DISTINCTIVE_MAPEL_KEYWORDS = new Set([
    "agama",
    "islam",
    "kristen",
    "katolik",
    "hindu",
    "buddha",
    "pancasila",
    "kewarganegaraan",
    "indonesia",
    "matematika",
    "ipas",
    "jasmani",
    "olahraga",
    "seni",
    "inggris",
    "jawa",
    "sunda",
    "koding",
    "artifisial",
    "informatika",
    "dawet",
    "banjarnegara"
  ]);

  const mapelMatchesPembelajaran = (kodeMapel: string, namaMapel: string, pembNameRaw: string): number => {
    const targetName = normalizeMapelForMatch(namaMapel);
    const targetCode = String(kodeMapel || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const pembName = normalizeMapelForMatch(pembNameRaw);
    if (!pembName) return 0;

    // Guard Mulok collisions: Dawet Ayu must never accidentally match Bahasa Jawa / Bahasa Inggris
    if ((targetCode === "dawet" || targetName.includes("dawet")) && !pembName.includes("dawet") && !pembName.includes("banjarnegara") && !pembName.includes("potensi daerah")) {
      return 0;
    }
    if ((targetCode === "jawa" || targetCode === "bjw" || targetName.includes("jawa")) && !pembName.includes("jawa") && !pembName.includes("bahasa daerah")) {
      return 0;
    }
    if ((targetCode === "bing" || targetCode === "big" || targetName.includes("inggris")) && !pembName.includes("inggris")) {
      return 0;
    }
    // Guard Koding vs generic words
    if (isKodingMapel(kodeMapel, namaMapel) && !/koding|coding|artifisial|informatika|\btik\b/.test(pembName)) {
      return 0;
    }
    // IPAS matches exact IPAS, or split IPA / IPS rows in Dapodik SD
    if (isIpasMapel(kodeMapel, namaMapel)) {
      if (pembName.includes("ipas") || pembName.includes("ilmu pengetahuan alam dan sosial")) return 100;
      if (isDapodikIpaLabel(pembNameRaw)) return 88;
      if (isDapodikIpsLabel(pembNameRaw)) return 86;
      return 0;
    }

    // Exact match
    if (targetName && pembName === targetName) return 100;

    // Substring match (prefer Islam when generic "Pendidikan Agama" doesn't specify a religion)
    if (targetName && (pembName.includes(targetName) || targetName.includes(pembName))) {
      const targetHasReligion = /islam|kristen|katolik|hindu|buddha|konghucu/.test(targetName);
      if (!targetHasReligion && targetName.includes("agama")) {
        return pembName.includes("islam") ? 95 : 70;
      }
      return 90;
    }

    // Alias token match from kodeMapel
    const aliases = MAPEL_ALIAS_TOKENS[targetCode] || [];
    for (let i = 0; i < aliases.length; i++) {
      const alias = aliases[i];
      if (pembName.includes(alias)) {
        if (alias === "agama" && pembName.includes("islam")) return 85;
        return Math.max(55, 80 - i * 2);
      }
    }

    // Check distinctive keywords overlap (e.g. "agama", "pancasila", "seni", "jawa", "koding")
    const tWords = targetName.split(" ").filter(w => w.length >= 4 && w !== "bahasa" && w !== "pendidikan");
    const pWords = new Set(pembName.split(" "));
    if (tWords.some(w => pWords.has(w) && DISTINCTIVE_MAPEL_KEYWORDS.has(w))) {
      if (tWords.includes("agama") && pembName.includes("islam")) return 75;
      return 60;
    }
    if (tWords.some(w => pWords.has(w) && w.length >= 6)) return 50;
    const hitCount = tWords.filter(w => pWords.has(w)).length;
    return hitCount >= 2 ? 45 : 0;
  };

  const findAllMatchingMatevRows = (
    kodeMapel: string,
    namaMapel: string,
    rombelId: string | undefined,
    existingRows: any[],
    matchedPembId?: string
  ): any[] => {
    if (!rombelId || existingRows.length === 0) return [];
    const rombelMatev = existingRows.filter((ex: any) => String(ex.rombongan_belajar_id || "").trim() === rombelId);
    if (rombelMatev.length === 0) return [];

    if (isIpasMapel(kodeMapel, namaMapel)) {
      const exactIpas = rombelMatev.filter((ex: any) => {
        const lbl = normalizeMapelForMatch(String(ex.nm_mata_evaluasi || ""));
        return lbl.includes("ipas") || lbl.includes("ilmu pengetahuan alam dan sosial");
      });
      if (exactIpas.length > 0) return exactIpas;
      const ipaRow = rombelMatev.find((ex: any) => isDapodikIpaLabel(String(ex.nm_mata_evaluasi || "")));
      const ipsRow = rombelMatev.find((ex: any) => isDapodikIpsLabel(String(ex.nm_mata_evaluasi || "")));
      return [ipaRow, ipsRow].filter(Boolean);
    }

    const byPemb = matchedPembId
      ? rombelMatev.find((ex: any) => String(ex.pembelajaran_id || "").trim() === matchedPembId)
      : undefined;
    if (byPemb) return [byPemb];

    let best: any = null;
    let bestScore = 0;
    for (const ex of rombelMatev) {
      const score = mapelMatchesPembelajaran(kodeMapel, namaMapel, String(ex.nm_mata_evaluasi || ""));
      if (score > bestScore) {
        bestScore = score;
        best = ex;
      }
    }
    return best && bestScore >= 55 ? [best] : [];
  };

  const extractPembelajaranList = (rb: any): any[] => {
    if (!rb || typeof rb !== "object") return [];
    if (Array.isArray(rb.pembelajaran)) return rb.pembelajaran;
    if (Array.isArray(rb.pembelajarans)) return rb.pembelajarans;
    if (typeof rb.pembelajaran === "string" && rb.pembelajaran.trim().startsWith("[")) {
      try {
        const parsed = JSON.parse(rb.pembelajaran);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        return [];
      }
    }
    return [];
  };

  const getPembelajaranLabel = (p: any): string =>
    String(
      p?.nama_mata_pelajaran ||
        p?.mata_pelajaran_id_str ||
        p?.nm_mata_pelajaran ||
        p?.nama_mapel ||
        p?.nm_mapel ||
        p?.nama ||
        p?.mapel ||
        ""
    ).trim();

  const findBestPembMatch = (kodeMapel: string, namaMapel: string, list: any[]): any => {
    let best: any = null;
    let bestScore = 0;
    for (const p of list) {
      const label = getPembelajaranLabel(p);
      const score = mapelMatchesPembelajaran(kodeMapel, namaMapel, label);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  };

  // API - Kirim Mata Evaluasi (postMatevRapor) ke Dapodik (Admin only)
  app.post("/api/dapodik/tunnel/send-matev", requireAuth, requireAdmin, async (req, res) => {
    const check = validateDapodikNilaiConn(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    const { matevList, prepareOnly, skipDiscovery, includeExistingMatev } = req.body || {};
    const isPrepareOnly = Boolean(prepareOnly);
    const isSkipDiscovery = Boolean(skipDiscovery);
    const shouldProbeExistingMatev = Boolean(includeExistingMatev);
    if (!Array.isArray(matevList) || matevList.length === 0) {
      return res.status(400).json({ status: "error", message: "Daftar Mata Evaluasi yang akan dikirim tidak boleh kosong." });
    }
    if (!check.cleanSemesterId) {
      return res.status(400).json({ status: "error", message: "Semester ID Dapodik wajib diisi (contoh: 20252)." });
    }

    const cleanRows = matevList.slice(0, 500).map((item: any) => ({
      key: String(item.key || `${check.cleanSemesterId}_${item.kelas}_${item.paralel}_${item.mapelId}`),
      semesterId: check.cleanSemesterId,
      kelas: String(item.kelas || "").trim(),
      paralel: String(item.paralel || "A").trim(),
      mapelId: String(item.mapelId || "").trim(),
      kodeMapel: String(item.kodeMapel || "").trim(),
      namaMapel: String(item.namaMapel || "").trim(),
      kktp: Number.isFinite(Number(item.kktp)) ? Math.max(0, Math.min(100, Math.round(Number(item.kktp)))) : 75,
      noUrut: Number.isFinite(Number(item.noUrut)) && Number(item.noUrut) > 0
        ? Math.min(999, Math.round(Number(item.noUrut)))
        : undefined,
      rombonganBelajarId: item.rombonganBelajarId ? String(item.rombonganBelajarId).trim() : undefined,
      ptkId: item.ptkId ? String(item.ptkId).trim() : undefined,
      waliKelas: item.waliKelas ? String(item.waliKelas).trim() : undefined,
      dapodikMatevOverride: item.dapodikMatevOverride && typeof item.dapodikMatevOverride === "object"
        ? {
            idEvaluasi: item.dapodikMatevOverride.idEvaluasi ? String(item.dapodikMatevOverride.idEvaluasi).trim() : undefined,
            mataPelajaranId: /^\d+$/.test(String(item.dapodikMatevOverride.mataPelajaranId ?? "").trim())
              ? Number(String(item.dapodikMatevOverride.mataPelajaranId).trim())
              : undefined,
            pembelajaranId: item.dapodikMatevOverride.pembelajaranId ? String(item.dapodikMatevOverride.pembelajaranId).trim() : undefined,
            nmMataEvaluasi: item.dapodikMatevOverride.nmMataEvaluasi ? String(item.dapodikMatevOverride.nmMataEvaluasi).trim() : undefined,
            noUrut: Number.isFinite(Number(item.dapodikMatevOverride.noUrut)) ? Number(item.dapodikMatevOverride.noUrut) : undefined
          }
        : undefined
    }));

    const startedAt = Date.now();
    const REQUEST_BUDGET_MS = 56000;
    const tenantForCache: TenantContext = (req as any).tenant;
    const schoolCachePrefix = tenantForCache?.schoolId || "default";
    const rombelCacheKey = `${schoolCachePrefix}:${check.cleanNpsn}`;
    const matevCacheKey = `${schoolCachePrefix}:${check.cleanNpsn}:${check.cleanSemesterId}`;
    const negCacheKey = `${schoolCachePrefix}:${check.origin}:${check.cleanNpsn}`;
    let lastAttemptTimeoutSec = 55;
    try {
      // 1. Enrich with real Dapodik UUIDs (rombongan_belajar_id, pembelajaran_id, numeric mata_pelajaran_id)
      const rombelByClassKey = new Map<string, any>();
      const rombelById = new Map<string, any>();
      const allPembEntries: any[] = [];
      let rombelFetchNote = "";
      let rombelRows: any[] = [];

      const cachedRombel = dapodikRombelCache.get(rombelCacheKey);
      if (cachedRombel && Date.now() - cachedRombel.fetchedAt < DAPODIK_ROMBEL_CACHE_TTL_MS && cachedRombel.rombelRows.length > 0) {
        rombelRows = cachedRombel.rombelRows;
      } else if (!isSkipDiscovery) {
        lastAttemptTimeoutSec = isPrepareOnly ? 50 : 45;
        try {
          const rombelRes = await fetchDapodikWithTransientRetry(
            check.origin,
            "getRombonganBelajar",
            check.cleanNpsn,
            check.cleanToken,
            lastAttemptTimeoutSec * 1000
          );
          if (rombelRes.ok) {
            rombelRows = extractDapodikRows(rombelRes.json);
            if (rombelRows.length > 0) {
              dapodikRombelCache.set(rombelCacheKey, { fetchedAt: Date.now(), rombelRows });
              const harvested = harvestMasterMapelFromRombelRows(rombelRows, tenantForCache?.db?.sekolah?.jenjang);
              if (harvested.length > 0) {
                void store.upsertMasterMapel(harvested).catch(() => {});
              }
            }
          } else if (rombelRes.logicalError) {
            rombelFetchNote = `getRombonganBelajar HTTP ${rombelRes.status} (${rombelRes.logicalError})`;
          } else if (rombelRes.httpOk && rombelRes.json === null) {
            const detail = extractDapodikErrorDetail(rombelRes.rawText, 180);
            rombelFetchNote = !detail
              ? `getRombonganBelajar HTTP ${rombelRes.status} (respons kosong)`
              : `getRombonganBelajar HTTP ${rombelRes.status} (bukan JSON): ${detail}`;
          } else {
            const detail = extractDapodikErrorDetail(rombelRes.rawText, 160);
            rombelFetchNote = `getRombonganBelajar HTTP ${rombelRes.status}${detail ? ` (${detail})` : ""}`;
          }
        } catch (rbErr: any) {
          const stageNote = rbErr?.dapodikStage ? ` - tahap: ${rbErr.dapodikStage}` : "";
          rombelFetchNote = rbErr?.name === "AbortError"
            ? `getRombonganBelajar timeout (>${lastAttemptTimeoutSec} detik${stageNote})`
            : `getRombonganBelajar gagal (${rbErr?.message || "network error"}${stageNote})`;
        }
      } else {
        rombelFetchNote = "cache rombel belum tersedia";
      }

      if (rombelRows.length > 0) {
        for (const rb of rombelRows) {
          const rbId = String(rb.rombongan_belajar_id || "").trim();
          if (isUuidValue(rbId)) {
            rombelById.set(rbId, rb);
          }
          const parsedKp = parseKelasAndParalel(rb.nama || rb.nama_rombel || "", rb.tingkat_pendidikan_id_str || rb.tingkat_pendidikan_id);
          const ck = `${parsedKp.kelas}::${String(parsedKp.paralel || "A").toUpperCase()}`;
          if (!rombelByClassKey.has(ck) || String(rb.jenis_rombel) === "1") {
            rombelByClassKey.set(ck, rb);
          }
          for (const p of extractPembelajaranList(rb)) {
            allPembEntries.push(p);
          }
        }
        rombelFetchNote = `${rombelRows.length} rombel, ${allPembEntries.length} pembelajaran`;
      }

      // 2. Reuse cached getMatevRapor rows if non-empty; otherwise auto-fetch during prepareOnly
      // (essential for SD schools where getRombonganBelajar only lists "Guru Kelas SD/MI/SLB (400200000)").
      let existingMatevRows: any[] = [];
      let knownColumns: Set<string> | null = null;
      let matevFetchNote = "";
      const cachedMatev = dapodikMatevCache.get(matevCacheKey);
      if (cachedMatev && cachedMatev.rows.length > 0 && Date.now() - cachedMatev.fetchedAt < DAPODIK_MATEV_CACHE_TTL_MS) {
        existingMatevRows = cachedMatev.rows;
        knownColumns = cachedMatev.knownColumns;
        matevFetchNote = `${existingMatevRows.length} Matev (cache)`;
      } else if ((shouldProbeExistingMatev || isPrepareOnly) && !isSkipDiscovery) {
        const remainingBeforeMatev = REQUEST_BUDGET_MS - (Date.now() - startedAt);
        if (remainingBeforeMatev > 10000) {
          try {
            const matevProbeTimeout = Math.min(isPrepareOnly ? 25000 : 12000, Math.max(8000, remainingBeforeMatev - 3000));
            const matevGetRes = await fetchDapodikWebService(
              check.origin,
              "getMatevRapor",
              check.cleanNpsn,
              check.cleanToken,
              matevProbeTimeout,
              { semester_id: check.cleanSemesterId }
            );
            if (matevGetRes.ok) {
              existingMatevRows = extractDapodikRows(matevGetRes.json);
              if (existingMatevRows.length > 0 && typeof existingMatevRows[0] === "object" && existingMatevRows[0] !== null) {
                knownColumns = new Set(Object.keys(existingMatevRows[0]));
                dapodikMatevCache.set(matevCacheKey, {
                  fetchedAt: Date.now(),
                  rows: existingMatevRows,
                  knownColumns
                });
              }
              matevFetchNote = `${existingMatevRows.length} Matev dari getMatevRapor`;
            } else if (matevGetRes.logicalError) {
              matevFetchNote = `getMatevRapor: ${matevGetRes.logicalError}`;
            } else {
              const detail = extractDapodikErrorDetail(matevGetRes.rawText, 120);
              matevFetchNote = `getMatevRapor HTTP ${matevGetRes.status}${detail ? ` (${detail})` : ""}`;
            }
          } catch (mvErr: any) {
            matevFetchNote = mvErr?.name === "AbortError"
              ? "getMatevRapor timeout"
              : `getMatevRapor gagal (${mvErr?.message || "network error"})`;
          }
        } else {
          matevFetchNote = "getMatevRapor dilewati (sisa waktu <10 dtk)";
        }
      }

      const isGuruKelasEntry = (p: any): boolean => {
        const lbl = getPembelajaranLabel(p);
        const idStr = String(p?.mata_pelajaran_id ?? "").trim();
        return idStr === "400200000" || /guru\s*kelas|sd\/mi/i.test(lbl);
      };

      const VERIFIED_MAPEL_ID_FALLBACK: Record<string, number> = {
        paibp: 100011070,
        pabp: 100011070,
        pai: 100011070,
        pp: 200010000,
        ppkn: 200010000,
        bin: 300110000,
        bind: 300110000,
        bindo: 300110000,
        bing: 300210000,
        big: 300210000,
        jawa: 300311900,
        bjw: 300311900,
        mulok: 300311900,
        dawet: 300312900,
        mtk: 401000000,
        mat: 401000000,
        ipas: 401900000,
        pjok: 500010000,
        ipa: 401100000,
        ips: 401200000,
        sbd: 843020100,
        sbdp: 843020100,
        seni: 843020100,
        inf: 700106100,
        informatika: 700106100,
        tik: 802000300,
        prakarya: 600070000,
        pkwu: 600060000,
        biologi: 401110200,
        fisika: 401121000,
        kimia: 401130100,
        sejarah: 401230000,
        ekonomi: 401250100
      };

      const rombelOrderCounters = new Map<string, number>();
      const buildPreparedItem = (r: (typeof cleanRows)[number], matchedRombel: any, realRombelId: string | undefined, pembList: any[], matchedPemb: any, existingMatch: any) => {
        const normalizedKelas = parseKelasAndParalel(r.kelas, "").kelas;
        const override = r.dapodikMatevOverride;

        // Priority 3: Fallback integer mata_pelajaran_id from any other rombel's pembelajaran[]
        const crossRombelPemb = !override?.mataPelajaranId && !matchedPemb && allPembEntries.length > 0
          ? findBestPembMatch(r.kodeMapel, r.namaMapel, allPembEntries)
          : null;

        // Priority 4: Fallback integer mata_pelajaran_id from any existing matev_rapor row
        const crossRombelMatev = !override?.mataPelajaranId && !matchedPemb && !existingMatch && !crossRombelPemb && existingMatevRows.length > 0
          ? existingMatevRows.find((ex: any) =>
              /^\d+$/.test(String(ex.mata_pelajaran_id || "").trim()) &&
              mapelMatchesPembelajaran(r.kodeMapel, r.namaMapel, String(ex.nm_mata_evaluasi || "")) >= 55
            )
          : undefined;

        const realPembelajaranId =
          override?.pembelajaranId && isUuidValue(override.pembelajaranId)
            ? override.pembelajaranId
            : matchedPemb && isUuidValue(String(matchedPemb.pembelajaran_id || ""))
            ? String(matchedPemb.pembelajaran_id).trim()
            : existingMatch && isUuidValue(String(existingMatch.pembelajaran_id || ""))
            ? String(existingMatch.pembelajaran_id).trim()
            : undefined;

        const cleanKodeKey = String(r.kodeMapel || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const fallbackNationalId = VERIFIED_MAPEL_ID_FALLBACK[cleanKodeKey];

        const rawMapelIdCandidate =
          override?.mataPelajaranId ??
          matchedPemb?.mata_pelajaran_id ??
          existingMatch?.mata_pelajaran_id ??
          crossRombelPemb?.mata_pelajaran_id ??
          crossRombelMatev?.mata_pelajaran_id ??
          fallbackNationalId ??
          r.kodeMapel;
        const realMapelIdInt = /^\d+$/.test(String(rawMapelIdCandidate ?? "").trim())
          ? Number(String(rawMapelIdCandidate).trim())
          : undefined;

        const homeroomPemb = !matchedPemb ? pembList.find(isGuruKelasEntry) : undefined;
        const realUpdaterId = isUuidValue(String(matchedPemb?.ptk_id || ""))
          ? String(matchedPemb.ptk_id).trim()
          : isUuidValue(String(homeroomPemb?.ptk_id || ""))
          ? String(homeroomPemb.ptk_id).trim()
          : isUuidValue(String(matchedRombel?.ptk_id || ""))
          ? String(matchedRombel.ptk_id).trim()
          : isUuidValue(r.ptkId)
          ? r.ptkId
          : undefined;

        const counterKey = realRombelId || `${normalizedKelas}::${r.paralel}`;
        const nextOrder = (rombelOrderCounters.get(counterKey) || 0) + 1;
        rombelOrderCounters.set(counterKey, nextOrder);
        const computedNoUrut =
          override?.noUrut !== undefined
            ? override.noUrut
            : existingMatch?.no_urut !== undefined
            ? Number(existingMatch.no_urut)
            : r.noUrut !== undefined
            ? r.noUrut
            : nextOrder;

        const targetNamaEvaluasi = String(
          override?.nmMataEvaluasi || existingMatch?.nm_mata_evaluasi || r.namaMapel
        ).trim();

        const idEvaluasi =
          override?.idEvaluasi && isUuidValue(override.idEvaluasi)
            ? override.idEvaluasi
            : existingMatch && isUuidValue(String(existingMatch.id_evaluasi || ""))
            ? String(existingMatch.id_evaluasi).trim()
            : deterministicUuid(`matev:${check.cleanSemesterId}:${realRombelId || counterKey}:${realPembelajaranId || realMapelIdInt || targetNamaEvaluasi}`);

        const rawRecord: Record<string, any> = {
          id_evaluasi: idEvaluasi,
          nm_mata_evaluasi: targetNamaEvaluasi.slice(0, 100),
          a_dari_template: existingMatch?.a_dari_template !== undefined ? Number(existingMatch.a_dari_template) : 0,
          no_urut: computedNoUrut,
          kkm_kognitif: r.kktp,
          kkm_psikomotorik: r.kktp
        };
        if (realRombelId) rawRecord.rombongan_belajar_id = realRombelId;
        if (realMapelIdInt !== undefined) rawRecord.mata_pelajaran_id = realMapelIdInt;
        if (realPembelajaranId) rawRecord.pembelajaran_id = realPembelajaranId;
        if (realUpdaterId) rawRecord.updater_id = realUpdaterId;
        rawRecord.soft_delete = 0;

        let finalPayload = rawRecord;
        if (knownColumns && knownColumns.size > 0) {
          const filtered: Record<string, any> = {};
          for (const [k, v] of Object.entries(rawRecord)) {
            if (knownColumns.has(k) || k === "mata_pelajaran_id" || k === "pembelajaran_id") {
              filtered[k] = v;
            }
          }
          if (Object.keys(filtered).length > 0) {
            finalPayload = filtered;
          }
        }

        const isNotInDapodik =
          isKodingMapel(r.kodeMapel, r.namaMapel) &&
          !existingMatch &&
          !override?.idEvaluasi &&
          realMapelIdInt === undefined;

        const isExpandedSplit = Boolean(
          existingMatch && isIpasMapel(r.kodeMapel, r.namaMapel) && (isDapodikIpaLabel(targetNamaEvaluasi) || isDapodikIpsLabel(targetNamaEvaluasi))
        );

        return {
          row: { ...r, rombonganBelajarId: realRombelId || r.rombonganBelajarId },
          payload: finalPayload,
          noUrut: computedNoUrut,
          targetNamaEvaluasi,
          isAlreadyInDapodik: Boolean(existingMatch && isUuidValue(String(existingMatch.id_evaluasi || ""))),
          isExpandedSplit,
          isNotInDapodik,
          hasRealRombelUuid: Boolean(realRombelId),
          hasRealPembelajaranUuid: Boolean(realPembelajaranId),
          hasRealMapelInt: realMapelIdInt !== undefined,
          dapodikMatevOverride: {
            idEvaluasi: idEvaluasi,
            mataPelajaranId: realMapelIdInt,
            pembelajaranId: realPembelajaranId,
            nmMataEvaluasi: targetNamaEvaluasi,
            noUrut: computedNoUrut
          }
        };
      };

      const preparedItems: Array<ReturnType<typeof buildPreparedItem>> = [];
      for (const r of cleanRows) {
        const normalizedKelas = parseKelasAndParalel(r.kelas, "").kelas;
        const classKey = `${normalizedKelas.toUpperCase()}::${r.paralel.toUpperCase()}`;
        const matchedRombel =
          (r.rombonganBelajarId && rombelById.get(r.rombonganBelajarId)) ||
          rombelByClassKey.get(classKey) ||
          rombelByClassKey.get(`${String(r.kelas).trim().toUpperCase()}::${r.paralel.toUpperCase()}`);

        const realRombelId = matchedRombel && isUuidValue(String(matchedRombel.rombongan_belajar_id || ""))
          ? String(matchedRombel.rombongan_belajar_id).trim()
          : (isUuidValue(r.rombonganBelajarId) ? r.rombonganBelajarId : undefined);

        const pembList = extractPembelajaranList(matchedRombel);
        const matchedPemb = pembList.length > 0
          ? findBestPembMatch(r.kodeMapel, r.namaMapel, pembList)
          : null;

        const existingMatches = r.dapodikMatevOverride
          ? [undefined]
          : findAllMatchingMatevRows(
              r.kodeMapel,
              r.namaMapel,
              realRombelId,
              existingMatevRows,
              matchedPemb && isUuidValue(String(matchedPemb.pembelajaran_id || ""))
                ? String(matchedPemb.pembelajaran_id).trim()
                : undefined
            );

        if (existingMatches.length > 1) {
          // e.g. eRapor IPAS expands into Dapodik IPA + IPS separately
          for (const exMatch of existingMatches) {
            preparedItems.push(buildPreparedItem(r, matchedRombel, realRombelId, pembList, matchedPemb, exMatch));
          }
        } else {
          preparedItems.push(buildPreparedItem(r, matchedRombel, realRombelId, pembList, matchedPemb, existingMatches[0]));
        }
      }

      const samplePembLabels = Array.from(
        new Set(
          (existingMatevRows.length > 0
            ? existingMatevRows.slice(0, 12).map(ex => {
                const lbl = String(ex?.nm_mata_evaluasi || "").trim();
                const id = ex?.mata_pelajaran_id;
                return lbl ? `${lbl}${id ? ` (${id})` : ""}` : "";
              })
            : allPembEntries.map(p => {
                const lbl = getPembelajaranLabel(p);
                const id = p?.mata_pelajaran_id;
                return lbl ? `${lbl}${id ? ` (${id})` : ""}` : id ? `ID:${id}` : "";
              })
          ).filter(Boolean)
        )
      ).slice(0, 12);

      const sendableItems = preparedItems
        .filter(it => it.hasRealMapelInt && it.hasRealRombelUuid)
        .sort((a, b) => Number(b.hasRealPembelajaranUuid) - Number(a.hasRealPembelajaranUuid));
      const unmatchedItems = preparedItems.filter(it => !(it.hasRealMapelInt && it.hasRealRombelUuid));

      const hasHomeroomGuruKelas = allPembEntries.some(isGuruKelasEntry);
      const alreadyExistingCount = sendableItems.filter(it => it.isAlreadyInDapodik).length;
      const ipasExpandedCount = sendableItems.filter(it => it.isExpandedSplit).length;
      const kodingSkippedCount = unmatchedItems.filter(it => it.isNotInDapodik).length;
      const isSdTenant = normalizeJenjangServer((req as any)?.tenant?.db?.sekolah?.jenjang) === "SD";
      const matevNoteSuffix = matevFetchNote ? ` [Status getMatevRapor: ${matevFetchNote}]` : "";
      const homeroomGuidance =
        isSdTenant && hasHomeroomGuruKelas && unmatchedItems.some(it => it.hasRealRombelUuid && !it.hasRealMapelInt && !it.isNotInDapodik)
          ? `Pada Dapodik SD, mapel kelas (PPKn, B. Indonesia, Matematika, IPA, IPS, SBK, B. Inggris, B. Jawa, Dawet Ayu) tergabung di 'Guru Kelas SD/MI/SLB (400200000)' pada getRombonganBelajar.${matevNoteSuffix} Pastikan daftar Mata Evaluasi Rapor sudah tampil di Dapodik (menu Nilai → Rapor), atau jalankan tombol 1. Tes Koneksi Kirim Nilai / Cek Nilai.`
          : "";

      // Preparation phase only: fetch & cache rombel + getMatevRapor, compute matching & order, return immediately without POSTing.
      if (isPrepareOnly) {
        const orderByKey: Record<string, number> = {};
        for (const it of preparedItems) {
          orderByKey[it.row.key] = it.noUrut;
        }
        return res.json({
          status: "success",
          prepareOnly: true,
          rombelCount: rombelRows.length,
          pembCount: allPembEntries.length,
          existingMatevCount: existingMatevRows.length,
          matevFetchNote,
          alreadyExistingCount,
          ipasExpandedCount,
          kodingSkippedCount,
          rombelFetchNote,
          hasCachedRombel: rombelRows.length > 0,
          hasHomeroomGuruKelas,
          homeroomGuidance,
          matchedKeys: sendableItems.map(it => it.row.key),
          matchedTargets: sendableItems.map(it => ({
            key: it.row.key,
            targetNamaEvaluasi: it.targetNamaEvaluasi,
            noUrut: it.noUrut,
            isAlreadyInDapodik: it.isAlreadyInDapodik,
            isExpandedSplit: it.isExpandedSplit,
            dapodikMatevOverride: it.dapodikMatevOverride
          })),
          orderByKey,
          unmatchedItems: unmatchedItems.map(it => ({
            key: it.row.key,
            kelas: it.row.kelas,
            paralel: it.row.paralel,
            kodeMapel: it.row.kodeMapel,
            namaMapel: it.row.namaMapel,
            reason: it.isNotInDapodik ? "not_in_dapodik" : !it.hasRealRombelUuid ? "rombel_uuid" : "mapel_id"
          })),
          samplePembLabels
        });
      }

      if (sendableItems.length === 0) {
        const sampleUnmatched = Array.from(
          new Set(unmatchedItems.filter(it => !it.isNotInDapodik).map(it => `${it.row.kodeMapel}:${it.row.namaMapel}`))
        ).slice(0, 5);
        const missingReason = !preparedItems.some(it => it.hasRealRombelUuid)
          ? "ID rombel UUID belum terpadankan — jalankan Tarik Data Dapodik (Rombel) terlebih dahulu."
          : sampleUnmatched.length === 0 && kodingSkippedCount > 0
          ? "Mapel yang dipilih (Koding dan Kecerdasan Artifisial) tidak tersedia di Matev Rapor Dapodik."
          : `mata_pelajaran_id angka dari Dapodik belum ditemukan untuk: ${sampleUnmatched.join(", ")}.`;
        const pembInfo = samplePembLabels.length > 0
          ? ` Contoh Matev/pembelajaran di Dapodik: ${samplePembLabels.join(", ")}.`
          : ` (${rombelFetchNote}; existing matev: ${existingMatevRows.length}).`;
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          message: `Tidak ada Mata Evaluasi yang siap dikirim karena ${missingReason}${pembInfo}${homeroomGuidance ? ` ${homeroomGuidance}` : ""}`
        });
      }

      const stripKeys = (obj: Record<string, any>, stripped: Set<string>): Record<string, any> => {
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(obj)) {
          if (!stripped.has(k) && v !== undefined && v !== null) {
            out[k] = v;
          }
        }
        return out;
      };

      // 3. Send flat single nilai.matev_rapor records (matching Dapodik's PostgreSQL INSERT handler).
      // Reuse any previously negotiated winning endpoint/contentType/strippedColumns so slow tunnels don't re-negotiate.
      const cachedNeg = dapodikMatevNegotiationCache.get(negCacheKey);
      const hasFreshNeg = Boolean(cachedNeg && Date.now() - cachedNeg.updatedAt < DAPODIK_NEGOTIATION_CACHE_TTL_MS);
      let usedEndpoint = hasFreshNeg && cachedNeg ? cachedNeg.endpoint : "postMatevRapor";
      let winningContentType: "json" | "form" = hasFreshNeg && cachedNeg ? cachedNeg.contentType : "json";
      const strippedColumns = new Set<string>(hasFreshNeg && cachedNeg ? cachedNeg.strippedColumns : []);
      const queryParams = { semester_id: check.cleanSemesterId };

      const computePostTimeoutMs = () => {
        const remaining = REQUEST_BUDGET_MS - (Date.now() - startedAt);
        const target = isSkipDiscovery ? 55000 : 45000;
        const clamped = Math.max(10000, Math.min(target, remaining));
        lastAttemptTimeoutSec = Math.round(clamped / 1000);
        return clamped;
      };

      const sendSingleWithNegotiation = async (payloadObj: Record<string, any>) => {
        let lastRes: any = null;
        for (let stripAttempt = 0; stripAttempt < 4; stripAttempt++) {
          const cleanBody = stripKeys(payloadObj, strippedColumns);
          lastRes = await postDapodikWebService(
            check.origin,
            usedEndpoint,
            check.cleanNpsn,
            check.cleanToken,
            cleanBody,
            queryParams,
            computePostTimeoutMs(),
            winningContentType
          );

          if (lastRes.status === 404 && usedEndpoint === "postMatevRapor") {
            usedEndpoint = "postMatev";
            lastRes = await postDapodikWebService(
              check.origin,
              usedEndpoint,
              check.cleanNpsn,
              check.cleanToken,
              cleanBody,
              queryParams,
              computePostTimeoutMs(),
              winningContentType
            );
          }

          if (lastRes.ok) return lastRes;

          const errText = `${lastRes.logicalError || ""} ${lastRes.rawText || ""}`;
          // If Dapodik reads $_POST form fields instead of JSON body, it throws INSERT INTO ... () VALUES ()
          if (winningContentType === "json" && isEmptyInsertSqlError(errText)) {
            winningContentType = "form";
            lastRes = await postDapodikWebService(
              check.origin,
              usedEndpoint,
              check.cleanNpsn,
              check.cleanToken,
              cleanBody,
              queryParams,
              computePostTimeoutMs(),
              "form"
            );
            if (lastRes.ok) return lastRes;
            const formErrText = `${lastRes.logicalError || ""} ${lastRes.rawText || ""}`;
            const missingColAfterForm = extractMissingPgColumn(formErrText);
            if (missingColAfterForm && cleanBody[missingColAfterForm] !== undefined) {
              strippedColumns.add(missingColAfterForm);
              continue;
            }
            return lastRes;
          }

          const missingCol = extractMissingPgColumn(errText);
          if (missingCol && cleanBody[missingCol] !== undefined) {
            strippedColumns.add(missingCol);
            continue;
          }
          return lastRes;
        }
        return lastRes;
      };

      const formatDapodikGatewayMessage = (status: number, rawText: string, endpointName: string): string | null => {
        const isCloudflareError = /developers\.cloudflare\.com|cloudflare-5xx-errors|error-502|error-503|error-504|error-52\d/i.test(rawText);
        if (status === 502) {
          return `${isCloudflareError ? "Cloudflare Tunnel" : "Tunnel"} gagal terhubung ke Dapodik lokal (HTTP 502 Bad Gateway) saat mengakses ${endpointName}. Pastikan aplikasi Dapodik aktif di http://localhost:5774, tidak sedang sibuk/restart, dan tunnel mengarah ke port yang benar.`;
        }
        if (status === 503) {
          return `Dapodik lokal atau tunnel sedang tidak tersedia sementara (HTTP 503) saat mengakses ${endpointName}.`;
        }
        if (status === 504 || status === 524) {
          return `${isCloudflareError ? "Cloudflare Tunnel" : "Tunnel"} timeout menunggu respons Dapodik (HTTP ${status}) saat mengakses ${endpointName}. Pastikan Dapodik tidak sedang sibuk.`;
        }
        if (status >= 520 && status <= 523) {
          return `Cloudflare Tunnel tidak dapat menjangkau server Dapodik lokal (HTTP ${status}) saat mengakses ${endpointName}. Periksa layanan Dapodik di http://localhost:5774 dan koneksi tunnel.`;
        }
        return null;
      };

      const firstItem = sendableItems[0];
      const firstRes = await sendSingleWithNegotiation(firstItem.payload);
      if (!firstRes || !firstRes.ok) {
        const upStatus = firstRes?.status || 0;
        const gatewayMsg = formatDapodikGatewayMessage(upStatus, String(firstRes?.rawText || ""), usedEndpoint);
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          isGatewayError: Boolean(gatewayMsg),
          upstreamStatus: upStatus,
          endpoint: firstRes?.url,
          httpStatus: upStatus,
          message: gatewayMsg
            ? gatewayMsg
            : firstRes?.logicalError
            ? `Dapodik (${usedEndpoint}) menolak: ${firstRes.logicalError}`
            : formatDapodikHttpError(upStatus, String(firstRes?.rawText || ""), usedEndpoint, Boolean(firstRes?.httpOk), check.origin)
        });
      }

      dapodikMatevNegotiationCache.set(negCacheKey, {
        updatedAt: Date.now(),
        endpoint: usedEndpoint,
        contentType: winningContentType,
        strippedColumns: Array.from(strippedColumns)
      });

      const succeededItems = [firstItem];
      const failedNotes: string[] = [];
      let truncatedByBudget = false;
      const MAX_BATCH_MS = 45000;

      for (let i = 1; i < sendableItems.length; i++) {
        if (Date.now() - startedAt > MAX_BATCH_MS) {
          truncatedByBudget = true;
          break;
        }
        const item = sendableItems[i];
        try {
          const cleanBody = stripKeys(item.payload, strippedColumns);
          const itemRes = await postDapodikWebService(
            check.origin,
            usedEndpoint,
            check.cleanNpsn,
            check.cleanToken,
            cleanBody,
            queryParams,
            Math.min(40000, Math.max(10000, REQUEST_BUDGET_MS - (Date.now() - startedAt))),
            winningContentType
          );
          if (itemRes.ok) {
            succeededItems.push(item);
          } else if (failedNotes.length < 3) {
            failedNotes.push(`${item.row.kelas}${item.row.paralel} ${item.row.namaMapel}: ${itemRes.logicalError || `HTTP ${itemRes.status}`}`);
          }
        } catch (rowErr: any) {
          if (failedNotes.length < 3) {
            const stageNote = rowErr?.dapodikStage ? ` - tahap: ${rowErr.dapodikStage}` : "";
            failedNotes.push(`${item.row.kelas}${item.row.paralel} ${item.row.namaMapel}: ${rowErr?.name === "AbortError" ? `timeout${stageNote}` : (rowErr?.message || "timeout")}`);
          }
        }
      }

      if (unmatchedItems.length > 0 && failedNotes.length < 3) {
        const skippedNames = Array.from(new Set(unmatchedItems.map(it => it.row.namaMapel))).slice(0, 4);
        const pembHint = samplePembLabels.length > 0
          ? ` | Pembelajaran Dapodik: ${samplePembLabels.slice(0, 8).join(", ")}`
          : "";
        failedNotes.push(`Belum terpadankan (${unmatchedItems.length}): ${skippedNames.join(", ")}${pembHint}`);
      }

      const tenant: TenantContext = (req as any).tenant;
      const tenantDb = tenant.db;
      const now = Date.now();
      if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
        tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
      }
      if (!tenantDb.dapodikSyncState.matevSent) {
        tenantDb.dapodikSyncState.matevSent = {};
      }
      for (const item of succeededItems) {
        const rec = item.row;
        const prevTargets = Array.isArray(tenantDb.dapodikSyncState.matevSent[rec.key]?.sentTargets)
          ? tenantDb.dapodikSyncState.matevSent[rec.key].sentTargets!
          : [];
        const targetLabel = String(item.targetNamaEvaluasi || "").trim();
        const mergedTargets = targetLabel && !prevTargets.includes(targetLabel)
          ? [...prevTargets, targetLabel]
          : prevTargets;
        tenantDb.dapodikSyncState.matevSent[rec.key] = {
          key: rec.key,
          semesterId: rec.semesterId,
          kelas: rec.kelas,
          paralel: rec.paralel,
          mapelId: rec.mapelId,
          kodeMapel: rec.kodeMapel,
          namaMapel: rec.namaMapel,
          kktp: rec.kktp,
          rombonganBelajarId: rec.rombonganBelajarId,
          waliKelas: rec.waliKelas,
          sentAt: now,
          endpoint: usedEndpoint,
          status: "sent",
          ...(mergedTargets.length > 0 ? { sentTargets: mergedTargets } : {})
        };
      }
      tenantDb.dapodikSyncState.lastPushAt = now;
      tenantDb.dapodikSyncState.lastPushSummary = `Kirim Mata Evaluasi (${succeededItems.length}/${cleanRows.length} mapel/rombel) via ${usedEndpoint}`;
      tenantDb.revision = (tenantDb.revision || 1) + 1;
      tenantDb.updatedAt = now;

      store.schedulePersist(tenant);
      const sanitized = buildSanitizedDbPayload(tenantDb);
      broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

      const partialNote = truncatedByBudget
        ? ` Pengiriman dijeda karena batas waktu; filter per kelas untuk mengirim sisa ${cleanRows.length - succeededItems.length} data.`
        : failedNotes.length > 0
        ? ` (${cleanRows.length - succeededItems.length} gagal, contoh: ${failedNotes.join("; ")})`
        : "";

      return res.json({
        status: "success",
        sentCount: succeededItems.length,
        totalRequested: cleanRows.length,
        failedCount: cleanRows.length - succeededItems.length,
        endpoint: `${usedEndpoint} (${winningContentType})`,
        dapodikResponse: firstRes.json,
        dapodikSyncState: sanitized.dapodikSyncState,
        data: sanitized,
        message: `Berhasil mengirim ${succeededItems.length} dari ${cleanRows.length} Mata Evaluasi ke Dapodik (${usedEndpoint}).${partialNote}`
      });
    } catch (err: any) {
      const stageNote = err?.dapodikStage ? ` (tahap: ${err.dapodikStage})` : "";
      const isTimeout = err?.name === "AbortError";
      return res.status(422).json({
        status: "error",
        errorSource: "dapodik",
        isGatewayError: true,
        message: isTimeout
          ? `Pengiriman Mata Evaluasi ke Dapodik timeout (>${lastAttemptTimeoutSec} detik)${stageNote}. Pastikan Cloudflare Tunnel / ngrok aktif dan Dapodik lokal (http://localhost:5774) tidak sedang sibuk. Tutup sementara tab browser Dapodik saat mengirim agar server lokal tidak sibuk.`
          : `Gagal mengirim Mata Evaluasi ke Dapodik (${err?.message || "network error"})${stageNote}.`
      });
    }
  });

  // API - Kirim Nilai Rapor (postNilai / postNilaiRapor) ke Dapodik (Admin only)
  app.post("/api/dapodik/tunnel/send-nilai", requireAuth, requireAdmin, async (req, res) => {
    const check = validateDapodikNilaiConn(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    const { nilaiList } = req.body || {};
    if (!Array.isArray(nilaiList) || nilaiList.length === 0) {
      return res.status(400).json({ status: "error", message: "Daftar Nilai Rapor yang akan dikirim tidak boleh kosong." });
    }
    if (!check.cleanSemesterId) {
      return res.status(400).json({ status: "error", message: "Semester ID Dapodik wajib diisi (contoh: 20252)." });
    }

    const cleanRecords = nilaiList.slice(0, 5000).map((item: any) => ({
      key: String(item.key || `${check.cleanSemesterId}_${item.siswaId}_${item.mapelId}`),
      semesterId: check.cleanSemesterId,
      siswaId: String(item.siswaId || "").trim(),
      siswaNama: String(item.siswaNama || "").trim(),
      agama: item.agama ? String(item.agama).trim() : undefined,
      nisn: String(item.nisn || "").trim(),
      pesertaDidikId: item.pesertaDidikId ? String(item.pesertaDidikId) : undefined,
      rombonganBelajarId: item.rombonganBelajarId ? String(item.rombonganBelajarId) : undefined,
      kelas: String(item.kelas || "").trim(),
      paralel: String(item.paralel || "A").trim(),
      mapelId: String(item.mapelId || "").trim(),
      kodeMapel: String(item.kodeMapel || "").trim(),
      namaMapel: String(item.namaMapel || "").trim(),
      nilaiRapor: Number.isFinite(Number(item.nilaiRapor)) ? Math.round(Number(item.nilaiRapor)) : 0,
      predikat: String(item.predikat || "-").trim(),
      deskripsi: item.deskripsi ? String(item.deskripsi).slice(0, 600) : undefined
    }));

    const detectRelTag = (raw: string): string => {
      const s = String(raw || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
      if (/\b(islam|pai|paibp|pabp)\b/.test(s)) return "islam";
      if (/\bkristen\b|\bprotestan\b/.test(s)) return "kristen";
      if (/\bkatolik\b|\bkatholik\b/.test(s)) return "katolik";
      if (/\bhindu\b/.test(s)) return "hindu";
      if (/\bbuddha\b|\bbudha\b/.test(s)) return "buddha";
      if (/\bkonghucu\b|\bkhonghucu\b/.test(s)) return "konghucu";
      if (/\bkepercayaan\b|\btuhan yme\b/.test(s)) return "kepercayaan";
      return "";
    };

    const tenantForNilai: TenantContext | undefined = (req as any).tenant;
    const schoolPrefixForNilai = tenantForNilai?.schoolId || "default";
    const cachedRombelForNilai = dapodikRombelCache.get(`${schoolPrefixForNilai}:${check.cleanNpsn}`);
    const rombelByClassKeyNilai = new Map<string, string>();
    const rombelObjByIdNilai = new Map<string, any>();
    if (cachedRombelForNilai && Date.now() - cachedRombelForNilai.fetchedAt < DAPODIK_ROMBEL_CACHE_TTL_MS) {
      for (const rb of cachedRombelForNilai.rombelRows) {
        const rbId = String(rb.rombongan_belajar_id || "").trim();
        if (!isUuidValue(rbId)) continue;
        rombelObjByIdNilai.set(rbId, rb);
        const parsedKp = parseKelasAndParalel(rb.nama || rb.nama_rombel || "", rb.tingkat_pendidikan_id_str || rb.tingkat_pendidikan_id);
        rombelByClassKeyNilai.set(`${parsedKp.kelas.toUpperCase()}::${String(parsedKp.paralel || "A").toUpperCase()}`, rbId);
      }
    }
    const cachedMatevForNilai = dapodikMatevCache.get(`${schoolPrefixForNilai}:${check.cleanNpsn}:${check.cleanSemesterId}`);
    const matevRowsForNilai =
      cachedMatevForNilai && Date.now() - cachedMatevForNilai.fetchedAt < DAPODIK_MATEV_CACHE_TTL_MS
        ? cachedMatevForNilai.rows
        : [];

    const dapodikNilaiRows: Array<Record<string, any>> = [];
    let ipasSplitRowsCount = 0;
    let skippedKodingNilaiCount = 0;
    let skippedAgamaNilaiCount = 0;
    for (const r of cleanRecords) {
      const mRel = detectRelTag(`${r.kodeMapel} ${r.namaMapel}`);
      const sRel = r.agama ? detectRelTag(r.agama) : "";
      if (mRel && sRel && mRel !== sRel) {
        skippedAgamaNilaiCount += 1;
        continue;
      }
      const normK = parseKelasAndParalel(r.kelas, "").kelas.toUpperCase();
      const rbId = isUuidValue(r.rombonganBelajarId)
        ? r.rombonganBelajarId
        : rombelByClassKeyNilai.get(`${normK}::${r.paralel.toUpperCase()}`);
      const rbObj = rbId ? rombelObjByIdNilai.get(rbId) : undefined;
      const anggotaHit = Array.isArray(rbObj?.anggota_rombel)
        ? rbObj.anggota_rombel.find((a: any) =>
            (r.pesertaDidikId && String(a?.peserta_didik_id || "").trim() === r.pesertaDidikId) ||
            (r.nisn && String(a?.nisn || "").trim() === r.nisn)
          )
        : undefined;
      const anggotaRombelId = anggotaHit && isUuidValue(String(anggotaHit.anggota_rombel_id || ""))
        ? String(anggotaHit.anggota_rombel_id).trim()
        : undefined;
      const matevMatches = findAllMatchingMatevRows(r.kodeMapel, r.namaMapel, rbId, matevRowsForNilai);

      if (matevMatches.length > 0) {
        if (matevMatches.length > 1 && isIpasMapel(r.kodeMapel, r.namaMapel)) {
          ipasSplitRowsCount += matevMatches.length - 1;
        }
        for (const mRow of matevMatches) {
          dapodikNilaiRows.push({
            semester_id: check.cleanSemesterId,
            id_evaluasi: isUuidValue(String(mRow.id_evaluasi || "")) ? String(mRow.id_evaluasi).trim() : undefined,
            peserta_didik_id: r.pesertaDidikId || undefined,
            ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),
            rombongan_belajar_id: rbId || r.rombonganBelajarId || `${r.kelas}-${r.paralel}`,
            pembelajaran_id: isUuidValue(String(mRow.pembelajaran_id || "")) ? String(mRow.pembelajaran_id).trim() : undefined,
            nisn: r.nisn,
            nama_siswa: r.siswaNama,
            mata_pelajaran_id: mRow.mata_pelajaran_id ?? r.kodeMapel,
            nm_mata_evaluasi: String(mRow.nm_mata_evaluasi || r.namaMapel),
            nilai_rapor: r.nilaiRapor,
            nilai_akhir: r.nilaiRapor,
            predikat: r.predikat,
            deskripsi_kompetensi: r.deskripsi || ""
          });
        }
      } else if (isKodingMapel(r.kodeMapel, r.namaMapel) && matevRowsForNilai.length > 0) {
        // Koding & KA does not exist in Dapodik SD Matev Rapor — skip cleanly instead of polluting payload
        skippedKodingNilaiCount += 1;
      } else {
        dapodikNilaiRows.push({
          semester_id: check.cleanSemesterId,
          peserta_didik_id: r.pesertaDidikId || undefined,
          ...(anggotaRombelId ? { anggota_rombel_id: anggotaRombelId } : {}),
          rombongan_belajar_id: rbId || r.rombonganBelajarId || `${r.kelas}-${r.paralel}`,
          nisn: r.nisn,
          nama_siswa: r.siswaNama,
          mata_pelajaran_id: r.kodeMapel,
          nm_mata_evaluasi: r.namaMapel,
          nilai_rapor: r.nilaiRapor,
          nilai_akhir: r.nilaiRapor,
          predikat: r.predikat,
          deskripsi_kompetensi: r.deskripsi || ""
        });
      }
    }
    void skippedAgamaNilaiCount;

    const requestBody = {
      npsn: check.cleanNpsn,
      semester_id: check.cleanSemesterId,
      nilai_rapor: dapodikNilaiRows,
      data: dapodikNilaiRows
    };

    try {
      let usedEndpoint = "postNilai";
      let pushRes = await postDapodikWebService(
        check.origin,
        usedEndpoint,
        check.cleanNpsn,
        check.cleanToken,
        requestBody,
        { semester_id: check.cleanSemesterId },
        90000
      );

      if (pushRes.status === 404) {
        usedEndpoint = "postNilaiRapor";
        pushRes = await postDapodikWebService(
          check.origin,
          usedEndpoint,
          check.cleanNpsn,
          check.cleanToken,
          requestBody,
          { semester_id: check.cleanSemesterId },
          90000
        );
      }

      if (!pushRes.ok) {
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          upstreamStatus: pushRes.status,
          endpoint: pushRes.url,
          httpStatus: pushRes.status,
          message: pushRes.logicalError
            ? `Dapodik (${usedEndpoint}) menolak: ${pushRes.logicalError}`
            : formatDapodikHttpError(pushRes.status, pushRes.rawText, usedEndpoint, pushRes.httpOk, check.origin)
        });
      }

      const tenant: TenantContext = (req as any).tenant;
      const tenantDb = tenant.db;
      const now = Date.now();
      if (!tenantDb.dapodikSyncState || typeof tenantDb.dapodikSyncState !== "object") {
        tenantDb.dapodikSyncState = { matevSent: {}, nilaiSent: {} };
      }
      if (!tenantDb.dapodikSyncState.nilaiSent) {
        tenantDb.dapodikSyncState.nilaiSent = {};
      }
      for (const rec of cleanRecords) {
        tenantDb.dapodikSyncState.nilaiSent[rec.key] = {
          key: rec.key,
          semesterId: rec.semesterId,
          siswaId: rec.siswaId,
          siswaNama: rec.siswaNama,
          nisn: rec.nisn,
          kelas: rec.kelas,
          paralel: rec.paralel,
          mapelId: rec.mapelId,
          kodeMapel: rec.kodeMapel,
          namaMapel: rec.namaMapel,
          nilaiRapor: rec.nilaiRapor,
          predikat: rec.predikat,
          deskripsi: rec.deskripsi,
          sentAt: now,
          endpoint: usedEndpoint
        };
      }
      tenantDb.dapodikSyncState.lastPushAt = now;
      tenantDb.dapodikSyncState.lastPushSummary = `Kirim Nilai Rapor (${cleanRecords.length} nilai) via ${usedEndpoint}`;
      tenantDb.revision = (tenantDb.revision || 1) + 1;
      tenantDb.updatedAt = now;

      store.schedulePersist(tenant);
      const sanitized = buildSanitizedDbPayload(tenantDb);
      broadcastMessage(tenant.schoolId, { type: "full_sync", data: sanitized });

      const mappingParts: string[] = [];
      if (ipasSplitRowsCount > 0) mappingParts.push(`IPAS dipetakan ke IPA & IPS (+${ipasSplitRowsCount} baris)`);
      if (skippedKodingNilaiCount > 0) mappingParts.push(`${skippedKodingNilaiCount} nilai Koding & KA dilewati`);
      const mappingNote = mappingParts.length > 0 ? ` [${mappingParts.join(" • ")}]` : "";

      return res.json({
        status: "success",
        sentCount: dapodikNilaiRows.length,
        sourceCount: cleanRecords.length,
        ipasSplitRowsCount,
        skippedKodingNilaiCount,
        endpoint: usedEndpoint,
        dapodikResponse: pushRes.json,
        dapodikSyncState: sanitized.dapodikSyncState,
        data: sanitized,
        message: `Berhasil mengirim ${dapodikNilaiRows.length} baris Nilai Rapor ke Dapodik (${usedEndpoint}).${mappingNote}`
      });
    } catch (err: any) {
      return res.status(422).json({
        status: "error",
        message: err?.name === "AbortError"
          ? "Pengiriman Nilai Rapor ke Dapodik timeout (>90 detik)."
          : `Gagal mengirim Nilai Rapor ke Dapodik (${err?.message || "network error"}).`
      });
    }
  });

  // API - Cek Nilai Rapor & Mata Evaluasi yang Terkirim ke Dapodik (Admin only)
  app.post("/api/dapodik/tunnel/check-nilai", requireAuth, requireAdmin, async (req, res) => {
    const check = validateDapodikNilaiConn(req.body);
    if (!check.ok) {
      return res.status(check.status).json({ status: "error", message: check.message });
    }
    const queryParams = check.cleanSemesterId ? { semester_id: check.cleanSemesterId } : undefined;
    try {
      const matevRes = await fetchDapodikWebService(
        check.origin,
        "getMatevRapor",
        check.cleanNpsn,
        check.cleanToken,
        25000,
        queryParams
      );

      if (matevRes.ok && check.cleanSemesterId) {
        const matevRowsForCache = extractDapodikRows(matevRes.json);
        const knownColumnsForCache =
          matevRowsForCache.length > 0 && typeof matevRowsForCache[0] === "object" && matevRowsForCache[0] !== null
            ? new Set(Object.keys(matevRowsForCache[0]))
            : null;
        const tenantForCheck: TenantContext | undefined = (req as any).tenant;
        dapodikMatevCache.set(
          `${tenantForCheck?.schoolId || "default"}:${check.cleanNpsn}:${check.cleanSemesterId}`,
          { fetchedAt: Date.now(), rows: matevRowsForCache, knownColumns: knownColumnsForCache }
        );
      }

      if (matevRes.status === 401 || matevRes.status === 403) {
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          upstreamStatus: matevRes.status,
          message: "Access Token atau NPSN ditolak oleh Web Service Dapodik."
        });
      }

      let nilaiEndpointUsed = "getNilai";
      let nilaiRes = await fetchDapodikWebService(
        check.origin,
        nilaiEndpointUsed,
        check.cleanNpsn,
        check.cleanToken,
        30000,
        queryParams
      );
      if (nilaiRes.status === 404) {
        nilaiEndpointUsed = "getNilaiRapor";
        nilaiRes = await fetchDapodikWebService(
          check.origin,
          nilaiEndpointUsed,
          check.cleanNpsn,
          check.cleanToken,
          30000,
          queryParams
        );
      }

      if (nilaiRes.status === 401 || nilaiRes.status === 403) {
        return res.status(422).json({
          status: "error",
          errorSource: "dapodik",
          upstreamStatus: nilaiRes.status,
          message: "Access Token atau NPSN ditolak oleh Web Service Dapodik."
        });
      }

      const dapodikMatevRows = matevRes.ok ? extractDapodikRows(matevRes.json) : [];
      const dapodikNilaiRows = nilaiRes.ok ? extractDapodikRows(nilaiRes.json) : [];

      return res.json({
        status: "success",
        semesterId: check.cleanSemesterId || "",
        matevCheck: {
          ok: matevRes.ok,
          httpStatus: matevRes.status,
          count: dapodikMatevRows.length,
          note: matevRes.ok
            ? `Berhasil membaca ${dapodikMatevRows.length} Mata Evaluasi dari Dapodik.`
            : matevRes.logicalError || `getMatevRapor HTTP ${matevRes.status}`
        },
        nilaiCheck: {
          ok: nilaiRes.ok,
          endpoint: nilaiEndpointUsed,
          httpStatus: nilaiRes.status,
          count: dapodikNilaiRows.length,
          note: nilaiRes.ok
            ? `Berhasil membaca ${dapodikNilaiRows.length} Nilai Rapor dari Dapodik (${nilaiEndpointUsed}).`
            : nilaiRes.logicalError || `${nilaiEndpointUsed} HTTP ${nilaiRes.status}`
        },
        dapodikMatevRows,
        dapodikNilaiRows,
        localSyncState: ((req as any).tenant as TenantContext).db?.dapodikSyncState || { matevSent: {}, nilaiSent: {} },
        message: `Pemeriksaan Dapodik selesai (${dapodikMatevRows.length} Matev, ${dapodikNilaiRows.length} Nilai terbaca langsung).`
      });
    } catch (err: any) {
      return res.status(422).json({
        status: "error",
        message: err?.name === "AbortError"
          ? "Pemeriksaan nilai Dapodik timeout (>60 detik)."
          : `Gagal memeriksa data ke Dapodik (${err?.message || "network error"}).`
      });
    }
  });

  // =========================================================================
  // Backup & Restore Database APIs (Admin only, isolated per schoolId)
  // =========================================================================
  const validateBackupDatabasePayload = (rawPayload: any, targetSchoolId?: string): { valid: true; data: any } | { valid: false; error: string } => {
    if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
      return { valid: false, error: "Format file backup bukan objek JSON yang valid." };
    }
    const candidate = rawPayload.data && typeof rawPayload.data === "object" && !Array.isArray(rawPayload.data)
      ? rawPayload.data
      : rawPayload;

    if (!candidate.sekolah || typeof candidate.sekolah !== "object" || Array.isArray(candidate.sekolah)) {
      return { valid: false, error: "File backup tidak memiliki data Profil Sekolah yang valid." };
    }
    if (targetSchoolId) {
      const bundleSchoolId = rawPayload.schoolId ? normalizeSchoolId(rawPayload.schoolId) : "";
      const payloadNpsn = candidate.sekolah.npsn ? normalizeSchoolId(candidate.sekolah.npsn) : "";
      if (bundleSchoolId && bundleSchoolId !== targetSchoolId) {
        return {
          valid: false,
          error: `File backup ini milik sekolah ${bundleSchoolId} dan tidak dapat dipulihkan ke sekolah ${targetSchoolId}.`
        };
      }
      if (targetSchoolId !== store.defaultSchoolId && payloadNpsn && payloadNpsn !== "DEFAULT" && payloadNpsn !== targetSchoolId) {
        return {
          valid: false,
          error: `NPSN pada file backup (${payloadNpsn}) tidak sesuai dengan NPSN sekolah aktif (${targetSchoolId}).`
        };
      }
    }
    if (!Array.isArray(candidate.guru) || !Array.isArray(candidate.siswa) || !Array.isArray(candidate.mapel) || !Array.isArray(candidate.tp)) {
      return { valid: false, error: "Struktur array guru/siswa/mapel/tp pada file backup tidak lengkap." };
    }
    if (!candidate.nilai || typeof candidate.nilai !== "object" || Array.isArray(candidate.nilai)) {
      return { valid: false, error: "Struktur data nilai pada file backup tidak valid." };
    }
    if (!candidate.absen || typeof candidate.absen !== "object" || Array.isArray(candidate.absen)) {
      return { valid: false, error: "Struktur data absensi pada file backup tidak valid." };
    }
    if (!Array.isArray(candidate.ekstra) || !candidate.siswaEkstra || typeof candidate.siswaEkstra !== "object" || Array.isArray(candidate.siswaEkstra)) {
      return { valid: false, error: "Struktur data ekstrakurikuler pada file backup tidak valid." };
    }
    if (candidate.academicArchives && (typeof candidate.academicArchives !== "object" || Array.isArray(candidate.academicArchives))) {
      return { valid: false, error: "Struktur arsip semester pada file backup tidak valid." };
    }
    return { valid: true, data: buildSanitizedDbPayload(candidate) };
  };

  const applyRestoredDatabaseState = async (tenant: TenantContext, validatedData: any) => {
    const nextRevision = (tenant.db.revision || 1) + 1;
    const lockedSekolah = {
      ...(validatedData.sekolah || {}),
      npsn: tenant.schoolId === store.defaultSchoolId ? (validatedData.sekolah?.npsn || "") : tenant.schoolId
    };
    tenant.db = {
      ...validatedData,
      sekolah: lockedSekolah,
      auth: tenant.db.auth,
      revision: nextRevision,
      updatedAt: Date.now()
    };
    tenant.changeLog.length = 0;
    await store.flushTenant(tenant);
    const sanitized = buildSanitizedDbPayload(tenant.db);
    broadcastMessage(tenant.schoolId, {
      type: "full_sync",
      data: sanitized
    });
    return sanitized;
  };

  app.get("/api/backup/export", requireAuth, requireAdmin, (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const sanitizedData = buildSanitizedDbPayload(tenant.db);
    const now = Date.now();
    const dateSlug = new Date(now).toISOString().slice(0, 10);
    const cleanNpsn = String(sanitizedData.sekolah?.npsn || tenant.schoolId || "sekolah").replace(/[^a-zA-Z0-9_-]/g, "");
    const bundle = {
      backupVersion: 1,
      schoolId: tenant.schoolId,
      exportedAt: now,
      exportedBy: authUser.nama || authUser.username,
      summary: buildBackupSummary(sanitizedData),
      data: sanitizedData
    };
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="Backup_Raport_${cleanNpsn}_${dateSlug}.json"`);
    res.send(JSON.stringify(bundle, null, 2));
  });

  app.get("/api/backup/list", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    try {
      const snapshots = await store.listBackups(tenant.schoolId);
      res.json({ status: "success", snapshots });
    } catch (err: any) {
      res.status(500).json({ status: "error", message: `Gagal memuat daftar backup (${err?.message || "IO error"}).` });
    }
  });

  app.post("/api/backup/create", requireAuth, requireAdmin, async (req, res) => {
    try {
      const authUser: ServerAuthUser = (req as any).authUser;
      const tenant: TenantContext = (req as any).tenant;
      const rawLabel = String(req.body?.label || "").trim();
      const defaultLabel = `Cadangan Manual (${new Date().toLocaleDateString("id-ID")})`;
      const sanitizedData = buildSanitizedDbPayload(tenant.db);
      const snapshot = await store.saveBackup(
        tenant.schoolId,
        sanitizedData,
        rawLabel || defaultLabel,
        authUser.nama || authUser.username,
        "manual"
      );
      res.json({ status: "success", snapshot, message: `Snapshot "${snapshot.label}" berhasil disimpan di server.` });
    } catch (err: any) {
      res.status(500).json({ status: "error", message: `Gagal membuat snapshot backup (${err?.message || "IO error"}).` });
    }
  });

  app.get("/api/backup/download/:id", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const id = String(req.params.id || "");
    if (!SAFE_BACKUP_ID_RE.test(id)) {
      return res.status(400).json({ status: "error", message: "ID snapshot backup tidak valid." });
    }
    try {
      const found = await store.getBackupPayload(tenant.schoolId, id);
      if (!found) {
        return res.status(404).json({ status: "error", message: "Snapshot backup tidak ditemukan." });
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${id}.json"`);
      return res.send(found.rawText);
    } catch (err: any) {
      return res.status(500).json({ status: "error", message: `Gagal mengunduh snapshot (${err?.message || "error"}).` });
    }
  });

  app.post("/api/backup/restore/:id", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const id = String(req.params.id || "");
    if (!SAFE_BACKUP_ID_RE.test(id)) {
      return res.status(400).json({ status: "error", message: "ID snapshot backup tidak valid." });
    }
    try {
      const found = await store.getBackupPayload(tenant.schoolId, id);
      if (!found) {
        return res.status(404).json({ status: "error", message: "Snapshot backup tidak ditemukan." });
      }
      const authUser: ServerAuthUser = (req as any).authUser;
      const parsed = found.parsed;
      const validation = validateBackupDatabasePayload(parsed, tenant.schoolId);
      if (validation.valid === false) {
        return res.status(400).json({ status: "error", message: validation.error });
      }
      const safetyBackup = await store.saveBackup(
        tenant.schoolId,
        buildSanitizedDbPayload(tenant.db),
        `Auto Backup Sebelum Restore (${parsed.label || id})`,
        authUser.nama || authUser.username,
        "auto"
      );
      const restored = await applyRestoredDatabaseState(tenant, validation.data);
      return res.json({
        status: "success",
        data: restored,
        safetyBackup,
        message: `Database berhasil dipulihkan dari snapshot "${parsed.label || id}".`
      });
    } catch (err: any) {
      return res.status(500).json({ status: "error", message: `Gagal memulihkan snapshot backup (${err?.message || "error"}).` });
    }
  });

  app.post("/api/backup/restore-file", requireAuth, requireAdmin, async (req, res) => {
    try {
      const authUser: ServerAuthUser = (req as any).authUser;
      const tenant: TenantContext = (req as any).tenant;
      const validation = validateBackupDatabasePayload(req.body?.backup ?? req.body, tenant.schoolId);
      if (validation.valid === false) {
        return res.status(400).json({ status: "error", message: validation.error });
      }
      const safetyBackup = await store.saveBackup(
        tenant.schoolId,
        buildSanitizedDbPayload(tenant.db),
        "Auto Backup Sebelum Restore File JSON",
        authUser.nama || authUser.username,
        "auto"
      );
      const restored = await applyRestoredDatabaseState(tenant, validation.data);
      return res.json({
        status: "success",
        data: restored,
        safetyBackup,
        message: "Database berhasil dipulihkan dari file backup JSON."
      });
    } catch (err: any) {
      return res.status(500).json({ status: "error", message: `Gagal memulihkan database dari file (${err?.message || "error"}).` });
    }
  });

  app.delete("/api/backup/:id", requireAuth, requireAdmin, async (req, res) => {
    const tenant: TenantContext = (req as any).tenant;
    const id = String(req.params.id || "");
    if (!SAFE_BACKUP_ID_RE.test(id)) {
      return res.status(400).json({ status: "error", message: "ID snapshot backup tidak valid." });
    }
    try {
      const deleted = await store.deleteBackup(tenant.schoolId, id);
      if (!deleted) {
        return res.status(404).json({ status: "error", message: "Snapshot backup tidak ditemukan." });
      }
      return res.json({ status: "success", message: "Snapshot backup telah dihapus." });
    } catch (err: any) {
      return res.status(500).json({ status: "error", message: `Gagal menghapus snapshot (${err?.message || "IO error"}).` });
    }
  });

  // API - Isi Data Uji Realistis (Nilai Sumatif & SAS, Kokurikuler, Absensi) untuk seluruh kelas aktif (Admin only)
  app.post("/api/admin/fill-test-data", requireAuth, requireAdmin, async (req, res) => {
    const authUser: ServerAuthUser = (req as any).authUser;
    const tenant: TenantContext = (req as any).tenant;
    const mode: "empty_only" | "overwrite" = req.body?.mode === "overwrite" ? "overwrite" : "empty_only";

    try {
      const dbState = tenant.db;
      const allSiswa: any[] = Array.isArray(dbState.siswa) ? dbState.siswa : [];
      const activeSiswa = allSiswa.filter(
        (s) => s && s.id && normalizeKelasRomanServer(s.kelas) !== "LULUS"
      );

      if (activeSiswa.length === 0) {
        return res.status(400).json({
          status: "error",
          message: "Belum ada data siswa aktif di database. Tambahkan atau tarik data siswa dari Dapodik terlebih dahulu."
        });
      }

      const safetyBackup = await store.saveBackup(
        tenant.schoolId,
        buildSanitizedDbPayload(dbState),
        `Auto Backup Sebelum Isi Data Uji (${mode === "overwrite" ? "Timpa Semua" : "Isi Kosong"})`,
        authUser.nama || authUser.username,
        "auto"
      );

      const hashPickInt = (seed: string, min: number, max: number): number => {
        const digest = crypto.createHash("sha256").update(seed).digest();
        const span = max - min + 1;
        return min + (digest.readUInt32BE(0) % span);
      };

      const normSemesterDigit = (sem?: string): "1" | "2" => {
        const raw = String(sem || "").toLowerCase();
        return raw.includes("2") || raw.includes("genap") ? "2" : "1";
      };

      const activeSem = normSemesterDigit(dbState.sekolah?.semester);
      const allMapel: any[] = Array.isArray(dbState.mapel) ? dbState.mapel : [];
      const allTp: any[] = Array.isArray(dbState.tp) ? dbState.tp : [];
      const activeTps = allTp.filter((t) => t && normSemesterDigit(t.semester || "1") === activeSem);

      const testTenantJenjang = normalizeJenjangServer(dbState?.sekolah?.jenjang);
      const getMapelsForClass = (kelasNorm: string) =>
        allMapel.filter((m) => {
          if (!m || !m.id) return false;
          const kode = String(m.kode || "").toUpperCase();
          if (testTenantJenjang === "SD" && kode === "IPS") return false;
          if (Array.isArray(m.excludedKelas) && m.excludedKelas.some((k: string) => normalizeKelasRomanServer(k) === kelasNorm)) {
            return false;
          }
          if (testTenantJenjang === "SD") {
            if (kode === "IPAS" || kode === "BING") return ["III", "IV", "V", "VI"].includes(kelasNorm);
            if (kode === "KODING" || String(m.nama || "").toLowerCase().includes("koding")) {
              return ["V", "VI"].includes(kelasNorm);
            }
          }
          if (testTenantJenjang === "PKBM") {
            const isPaketA = ["I", "II", "III", "IV", "V", "VI"].includes(kelasNorm);
            const isPaketB = ["VII", "VIII", "IX"].includes(kelasNorm);
            const isPaketC = ["X", "XI", "XII"].includes(kelasNorm);
            if (isPaketA) {
              if (kode === "IPA" || kode === "IPS" || kode === "SEJ") return false;
              if (kode === "IPAS" || kode === "BING") return ["III", "IV", "V", "VI"].includes(kelasNorm);
            } else if (isPaketB) {
              if (kode === "IPAS" || kode === "SEJ") return false;
            } else if (isPaketC) {
              if (kode === "IPAS") return false;
            }
          }
          if (testTenantJenjang === "SLB") {
            const isSdlb = ["I", "II", "III", "IV", "V", "VI"].includes(kelasNorm);
            if (isSdlb) {
              if (kode === "IPA" || kode === "IPS" || kode === "KTR_SLB") return false;
              if (kode === "IPAS" || kode === "BING") return ["III", "IV", "V", "VI"].includes(kelasNorm);
            } else {
              if (kode === "IPAS") return false;
            }
          }
          return true;
        });

      const isMapelForStudent = (m: any, student: any): boolean => {
        if (m.tipe !== "Agama") return true;
        const agama = String(student.agama || "Islam").trim().toLowerCase();
        const match =
          allMapel.find((cand) => {
            if (cand.tipe !== "Agama") return false;
            if (agama.includes("islam") && String(cand.kode || "").toUpperCase() === "PAIBP") return true;
            if (!agama.includes("islam") && String(cand.nama || "").toLowerCase().includes(agama)) return true;
            return false;
          }) || allMapel.find((cand) => String(cand.kode || "").toUpperCase() === "PAIBP");
        return Boolean(match && match.id === m.id);
      };

      if (!dbState.nilai || typeof dbState.nilai !== "object") dbState.nilai = {};
      if (!dbState.absen || typeof dbState.absen !== "object") dbState.absen = {};
      if (!dbState.siswaEkstra || typeof dbState.siswaEkstra !== "object") dbState.siswaEkstra = {};
      if (!dbState.kokurikuler || typeof dbState.kokurikuler !== "object") {
        dbState.kokurikuler = { dimsByKelas: {}, kaihByKelas: {} };
      }
      const koku = dbState.kokurikuler;
      if (!koku.dimsByKelas || typeof koku.dimsByKelas !== "object") koku.dimsByKelas = {};
      if (!koku.kaihByKelas || typeof koku.kaihByKelas !== "object") koku.kaihByKelas = {};
      if (!koku.caraByKelas || typeof koku.caraByKelas !== "object") koku.caraByKelas = {};
      if (!koku.selectedTemaIdsByKelas || typeof koku.selectedTemaIdsByKelas !== "object") koku.selectedTemaIdsByKelas = {};
      if (!koku.selectedTemaG7ByKelas || typeof koku.selectedTemaG7ByKelas !== "object") koku.selectedTemaG7ByKelas = {};
      if (!koku.temaDimensiByKelas || typeof koku.temaDimensiByKelas !== "object") koku.temaDimensiByKelas = {};

      // Kokurikuler reference catalogs matching src/components/Kokurikuler.tsx
      const DIM_LIST = [
        { id: "dim_0", short: "Keimanan", isKaih: false },
        { id: "dim_1", short: "Kewargaan", isKaih: false },
        { id: "dim_2", short: "Penalaran Kritis", isKaih: false },
        { id: "dim_3", short: "Kreativitas", isKaih: false },
        { id: "dim_4", short: "Kolaborasi", isKaih: false },
        { id: "dim_5", short: "Kemandirian", isKaih: false },
        { id: "dim_6", short: "Kesehatan", isKaih: false },
        { id: "dim_7", short: "Komunikasi", isKaih: false }
      ];
      const KAIH_LIST = [
        { id: "kaih_0", short: "Bangun pagi", isKaih: true },
        { id: "kaih_1", short: "Beribadah", isKaih: true },
        { id: "kaih_2", short: "Berolahraga", isKaih: true },
        { id: "kaih_3", short: "Makan sehat dan bergizi", isKaih: true },
        { id: "kaih_4", short: "Gemar belajar", isKaih: true },
        { id: "kaih_5", short: "Bermasyarakat", isKaih: true },
        { id: "kaih_6", short: "Tidur cepat", isKaih: true }
      ];

      const DEFAULT_KOLAB_TEMAS: Record<string, { tema: string; dimIds: string[] }> = {
        tema_ghb: { tema: "Gaya Hidup Berkelanjutan", dimIds: ["dim_1", "dim_5"] },
        tema_kl: { tema: "Kearifan Lokal", dimIds: ["dim_1", "dim_3"] },
        tema_bti: { tema: "Bhinneka Tunggal Ika", dimIds: ["dim_1", "dim_7"] },
        tema_bjr: { tema: "Bangunlah Jiwa dan Raga", dimIds: ["dim_6", "dim_5"] },
        tema_sd: { tema: "Suara Demokrasi", dimIds: ["dim_1", "dim_7"] },
        tema_rt: { tema: "Rekayasa dan Teknologi", dimIds: ["dim_2", "dim_3"] },
        tema_kwu: { tema: "Kewirausahaan", dimIds: ["dim_3", "dim_5"] }
      };
      const DEFAULT_G7_TEMAS: Record<string, { tema: string; dimIds: string[] }> = {
        g7_bangun_pagi: { tema: "Bangun pagi", dimIds: ["kaih_0"] },
        g7_beribadah: { tema: "Beribadah", dimIds: ["kaih_1"] },
        g7_berolahraga: { tema: "Berolahraga", dimIds: ["kaih_2"] },
        g7_makan_sehat: { tema: "Makan sehat dan bergizi", dimIds: ["kaih_3"] },
        g7_gemar_belajar: { tema: "Gemar belajar", dimIds: ["kaih_4"] },
        g7_bermasyarakat: { tema: "Bermasyarakat", dimIds: ["kaih_5"] },
        g7_tidur_cepat: { tema: "Tidur cepat", dimIds: ["kaih_6"] }
      };

      const joinDan = (items: string[]): string => {
        if (items.length === 0) return "";
        if (items.length === 1) return items[0];
        if (items.length === 2) return `${items[0]} dan ${items[1]}`;
        return `${items.slice(0, -1).join(", ")}, serta ${items[items.length - 1]}`;
      };

      const buildGradeParts = (items: Array<{ id: string; short: string; isKaih: boolean }>, scores: Record<string, string>, isLower: boolean): string[] => {
        const grouped: Record<string, string[]> = { SAB: [], BSH: [], SB: [], MB: [], B: [], C: [], PB: [] };
        for (const it of items) {
          const val = scores[it.id];
          if (val && grouped[val]) {
            grouped[val].push(it.isKaih ? `kebiasaan ${it.short.toLowerCase()}` : `dimensi ${it.short.toLowerCase()}`);
          }
        }
        const parts: string[] = [];
        if (isLower) {
          if (grouped.SAB.length) parts.push(`sangat berkembang dalam ${joinDan(grouped.SAB)}`);
          if (grouped.BSH.length) parts.push(`berkembang sesuai harapan dalam ${joinDan(grouped.BSH)}`);
          if (grouped.SB.length) parts.push(`sedang berkembang dalam ${joinDan(grouped.SB)}`);
          if (grouped.MB.length) parts.push(`mulai berkembang dalam ${joinDan(grouped.MB)}`);
        } else {
          if (grouped.SB.length) parts.push(`menunjukkan perkembangan yang sangat baik dalam ${joinDan(grouped.SB)}`);
          if (grouped.B.length) parts.push(`berkembang sesuai harapan dalam ${joinDan(grouped.B)}`);
          if (grouped.C.length) parts.push(`cukup dalam ${joinDan(grouped.C)}`);
          if (grouped.PB.length) parts.push(`perlu bimbingan dalam ${joinDan(grouped.PB)}`);
        }
        return parts;
      };

      const CATATAN_TINGGI = [
        "Pertahankan semangat belajar, kedisiplinan, dan sikap santun yang sudah ditunjukkan selama semester ini.",
        "Prestasi belajar sangat baik dan konsisten. Terus kembangkan rasa ingin tahu serta kepedulian terhadap teman.",
        "Ananda aktif berpartisipasi dalam pembelajaran dan menyelesaikan tugas dengan sangat baik. Pertahankan!",
        "Perkembangan akademik dan karakter ananda sangat membanggakan. Tetap rendah hati dan gemar membaca."
      ];
      const CATATAN_BAIK = [
        "Menunjukkan perkembangan belajar yang baik pada semester ini. Tingkatkan ketelitian saat mengerjakan latihan.",
        "Ananda mengikuti pembelajaran dengan tertib dan antusias. Terus berlatih secara rutin di rumah agar hasil lebih optimal.",
        "Kerja sama dengan teman dan sikap tanggung jawab ananda sudah baik. Pertahankan kehadiran dan semangat belajarnya.",
        "Capaian belajar sudah sesuai harapan. Diharapkan lebih percaya diri saat menyampaikan pendapat di kelas."
      ];
      const CATATAN_CUKUP = [
        "Terus tingkatkan fokus dan kebiasaan belajar mandiri di rumah agar capaian semester berikutnya semakin meningkat.",
        "Ananda memiliki potensi yang baik. Mohon dukungan orang tua dalam mendampingi belajar rutin di rumah.",
        "Semangat belajar perlu lebih ditingkatkan lagi. Jangan ragu bertanya kepada guru bila menemui kesulitan."
      ];

      let tpScoresFilled = 0;
      let sasScoresFilled = 0;
      let kokuValuesFilled = 0;
      let kokuDescFilled = 0;
      let absenFilled = 0;
      const missingTpSet = new Set<string>();
      const touchedClasses = new Set<string>();

      // Ensure Kokurikuler config exists for every class present in active students
      const uniqueClassKeys = Array.from(
        new Set(activeSiswa.map((s) => normalizeKelasRomanServer(s.kelas)).filter(Boolean))
      ).sort();

      const classKokuMeta = new Map<
        string,
        {
          isLower: boolean;
          activeItems: Array<{ id: string; short: string; isKaih: boolean }>;
          themes: Array<{ tema: string; dimIds: string[] }>;
        }
      >();

      for (const kelasNorm of uniqueClassKeys) {
        touchedClasses.add(kelasNorm);
        const isLower = ["KB", "A", "B", "I", "II", "III"].includes(kelasNorm);

        let cara: string = koku.caraByKelas[kelasNorm] || "";
        if (!cara) {
          cara = "Pembelajaran Kolaboratif Lintas Disiplin Ilmu";
          koku.caraByKelas[kelasNorm] = cara;
        }

        const isG7 = cara === "Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH)";
        const isLainnya = cara === "Cara Lainnya";

        let dims: string[] = Array.isArray(koku.dimsByKelas[kelasNorm]) ? koku.dimsByKelas[kelasNorm] : [];
        let kaih: string[] = Array.isArray(koku.kaihByKelas[kelasNorm]) ? koku.kaihByKelas[kelasNorm] : [];

        const temaDimOverride: Record<string, string[]> =
          koku.temaDimensiByKelas?.[kelasNorm] && typeof koku.temaDimensiByKelas[kelasNorm] === "object"
            ? koku.temaDimensiByKelas[kelasNorm]
            : {};

        let themes: Array<{ tema: string; dimIds: string[] }> = [];
        let activeItems: Array<{ id: string; short: string; isKaih: boolean }> = [];

        if (isG7) {
          let g7Ids: string[] = Array.isArray(koku.selectedTemaG7ByKelas[kelasNorm])
            ? koku.selectedTemaG7ByKelas[kelasNorm]
            : [];
          if (g7Ids.length === 0) {
            g7Ids = ["g7_bangun_pagi", "g7_beribadah", "g7_berolahraga", "g7_gemar_belajar"];
            koku.selectedTemaG7ByKelas[kelasNorm] = g7Ids;
          }
          if (kaih.length === 0) {
            kaih = Array.from(
              new Set(
                g7Ids.flatMap((id) => DEFAULT_G7_TEMAS[id]?.dimIds || [])
              )
            );
            koku.kaihByKelas[kelasNorm] = kaih;
          }
          activeItems = KAIH_LIST.filter((it) => kaih.includes(it.id));
          themes = g7Ids
            .map((id) => {
              const def = DEFAULT_G7_TEMAS[id];
              if (!def) return null;
              const eff = Array.isArray(temaDimOverride[id]) && temaDimOverride[id].length > 0 ? temaDimOverride[id] : def.dimIds;
              return { tema: def.tema, dimIds: eff };
            })
            .filter((x): x is { tema: string; dimIds: string[] } => Boolean(x));
        } else if (isLainnya) {
          if (dims.length === 0 && kaih.length === 0) {
            dims = ["dim_1", "dim_3", "dim_5"];
            koku.dimsByKelas[kelasNorm] = dims;
          }
          activeItems = [
            ...DIM_LIST.filter((it) => dims.includes(it.id)),
            ...KAIH_LIST.filter((it) => kaih.includes(it.id))
          ];
          const customLainnya: any[] = Array.isArray(koku.caraLainnyaTemasByKelas?.[kelasNorm])
            ? koku.caraLainnyaTemasByKelas[kelasNorm]
            : [];
          themes = customLainnya
            .filter((t) => t && String(t.tema || "").trim())
            .map((t) => ({
              tema: String(t.tema).trim(),
              dimIds:
                Array.isArray(temaDimOverride[t.id]) && temaDimOverride[t.id].length > 0
                  ? temaDimOverride[t.id]
                  : [...dims, ...kaih]
            }));
        } else {
          // Kolaboratif Lintas Disiplin Ilmu
          if (dims.length === 0) {
            dims = ["dim_1", "dim_3", "dim_5"];
            koku.dimsByKelas[kelasNorm] = dims;
          }
          let temaIds: string[] = Array.isArray(koku.selectedTemaIdsByKelas[kelasNorm])
            ? koku.selectedTemaIdsByKelas[kelasNorm]
            : [];
          if (temaIds.length === 0) {
            temaIds = ["tema_ghb", "tema_kl"];
            koku.selectedTemaIdsByKelas[kelasNorm] = temaIds;
          }
          activeItems = DIM_LIST.filter((it) => dims.includes(it.id));
          const customKolab: any[] = Array.isArray(koku.customTemasByKelas?.[kelasNorm])
            ? koku.customTemasByKelas[kelasNorm]
            : [];
          const customMap = new Map(customKolab.map((t) => [t.id, t]));
          themes = temaIds
            .map((id) => {
              const def = DEFAULT_KOLAB_TEMAS[id];
              const cust = customMap.get(id);
              const label = def?.tema || (cust ? String(cust.tema || "").trim() : "");
              if (!label) return null;
              let eff: string[];
              if (Array.isArray(temaDimOverride[id]) && temaDimOverride[id].length > 0) {
                eff = temaDimOverride[id];
              } else if (def) {
                const overlap = def.dimIds.filter((d) => dims.includes(d));
                eff = overlap.length > 0 ? overlap : dims;
              } else {
                eff = dims;
              }
              return { tema: label, dimIds: eff };
            })
            .filter((x): x is { tema: string; dimIds: string[] } => Boolean(x));
        }

        if (activeItems.length === 0) {
          activeItems = [DIM_LIST[1], DIM_LIST[3], DIM_LIST[5]];
          koku.dimsByKelas[kelasNorm] = activeItems.map((it) => it.id);
        }

        classKokuMeta.set(kelasNorm, { isLower, activeItems, themes });
      }

      // Populate Nilai Sumatif & SAS, Kokurikuler, and Absensi for every active student
      for (const siswa of activeSiswa) {
        const kelasNorm = normalizeKelasRomanServer(siswa.kelas);
        const classMapels = getMapelsForClass(kelasNorm);
        const baseAbility = hashPickInt(`ability:${siswa.id}`, 76, 92);

        // 1. Nilai Sumatif (TP) & SAS (Non-Tes, Tes)
        for (const mapel of classMapels) {
          if (!isMapelForStudent(mapel, siswa)) continue;
          const mapelOffset = hashPickInt(`mapel:${siswa.id}:${mapel.id}`, -4, 4);
          const subjectTps = activeTps.filter(
            (t) => normalizeKelasRomanServer(t.kelas) === kelasNorm && t.mapelId === mapel.id
          );

          if (subjectTps.length === 0) {
            missingTpSet.add(`Kelas ${kelasNorm} - ${mapel.kode}`);
          } else {
            for (const tp of subjectTps) {
              const tpKey = `${siswa.id}_${mapel.id}_${tp.id}`;
              const hasVal = typeof dbState.nilai[tpKey] === "number" && Number.isFinite(dbState.nilai[tpKey]);
              if (mode === "overwrite" || !hasVal) {
                const jitter = hashPickInt(`tp:${tpKey}`, -3, 3);
                dbState.nilai[tpKey] = Math.max(70, Math.min(98, baseAbility + mapelOffset + jitter));
                tpScoresFilled++;
              }
            }
          }

          const nonTesKey = `${siswa.id}_${mapel.id}_NONTES`;
          const tesKey = `${siswa.id}_${mapel.id}_TES`;
          if (mode === "overwrite" || typeof dbState.nilai[nonTesKey] !== "number") {
            const j = hashPickInt(`nontes:${nonTesKey}`, -3, 3);
            dbState.nilai[nonTesKey] = Math.max(70, Math.min(98, baseAbility + mapelOffset + j));
            sasScoresFilled++;
          }
          if (mode === "overwrite" || typeof dbState.nilai[tesKey] !== "number") {
            const j = hashPickInt(`tes:${tesKey}`, -4, 3);
            dbState.nilai[tesKey] = Math.max(70, Math.min(98, baseAbility + mapelOffset + j));
            sasScoresFilled++;
          }
        }

        // 2. Nilai Kokurikuler & Deskripsi
        const meta = classKokuMeta.get(kelasNorm);
        if (meta) {
          const scoresForDesc: Record<string, string> = {};
          let anyKokuChanged = false;
          for (const item of meta.activeItems) {
            const kKey = `${siswa.id}_KOKUR_VAL_${item.id}`;
            const existing = dbState.siswaEkstra[kKey];
            if (mode === "overwrite" || !existing) {
              const valScore = baseAbility + hashPickInt(`koku:${kKey}`, -4, 5);
              let predikat: string;
              if (meta.isLower) {
                predikat = valScore >= 89 ? "SAB" : valScore >= 79 ? "BSH" : "SB";
              } else {
                predikat = valScore >= 89 ? "SB" : valScore >= 79 ? "B" : "C";
              }
              dbState.siswaEkstra[kKey] = predikat;
              scoresForDesc[item.id] = predikat;
              kokuValuesFilled++;
              anyKokuChanged = true;
            } else {
              scoresForDesc[item.id] = existing;
            }
          }

          const descKey = `${siswa.id}_P5_DESC`;
          if (mode === "overwrite" || anyKokuChanged || !String(dbState.siswaEkstra[descKey] || "").trim()) {
            const sentences: string[] = [];
            const covered = new Set<string>();
            if (meta.themes.length > 0) {
              for (const theme of meta.themes) {
                const matched = meta.activeItems.filter((it) => theme.dimIds.includes(it.id));
                const parts = buildGradeParts(matched, scoresForDesc, meta.isLower);
                if (parts.length > 0) {
                  matched.forEach((it) => {
                    if (scoresForDesc[it.id]) covered.add(it.id);
                  });
                  sentences.push(`Pada tema ${theme.tema}, ${joinDan(parts)}.`);
                }
              }
              const rem = meta.activeItems.filter((it) => scoresForDesc[it.id] && !covered.has(it.id));
              const remParts = buildGradeParts(rem, scoresForDesc, meta.isLower);
              if (remParts.length > 0) {
                const r = `${remParts.join(". ")}.`;
                sentences.push(r.charAt(0).toUpperCase() + r.slice(1));
              }
            }
            if (sentences.length === 0) {
              const parts = buildGradeParts(meta.activeItems, scoresForDesc, meta.isLower);
              if (parts.length > 0) {
                const r = `${parts.join(". ")}.`;
                sentences.push(r.charAt(0).toUpperCase() + r.slice(1));
              } else {
                sentences.push("Menunjukkan partisipasi aktif dalam kegiatan kokurikuler semester ini.");
              }
            }
            dbState.siswaEkstra[descKey] = sentences.join(" ");
            kokuDescFilled++;
          }
        }

        // 3. Absensi & Catatan Wali Kelas
        const existingAbs = dbState.absen[siswa.id];
        const isAbsEmpty =
          !existingAbs ||
          ((Number(existingAbs.sakit) || 0) === 0 &&
            (Number(existingAbs.izin) || 0) === 0 &&
            (Number(existingAbs.alfa) || 0) === 0 &&
            !String(existingAbs.catatan || "").trim());

        if (mode === "overwrite" || isAbsEmpty) {
          const sRoll = hashPickInt(`sakit:${siswa.id}`, 0, 9);
          const iRoll = hashPickInt(`izin:${siswa.id}`, 0, 9);
          const aRoll = hashPickInt(`alfa:${siswa.id}`, 0, 9);
          const sakit = sRoll <= 4 ? 0 : sRoll <= 7 ? 1 : sRoll === 8 ? 2 : 3;
          const izin = iRoll <= 5 ? 0 : iRoll <= 8 ? 1 : 2;
          const alfa = aRoll === 9 ? 1 : 0;
          const pool = baseAbility >= 88 ? CATATAN_TINGGI : baseAbility >= 80 ? CATATAN_BAIK : CATATAN_CUKUP;
          const catatan = pool[hashPickInt(`catatan:${siswa.id}`, 0, pool.length - 1)];
          dbState.absen[siswa.id] = { sakit, izin, alfa, catatan };
          absenFilled++;
        }
      }

      dbState.revision = (dbState.revision || 1) + 1;
      dbState.updatedAt = Date.now();
      tenant.changeLog.length = 0;
      await store.flushTenant(tenant);

      const sanitized = buildSanitizedDbPayload(dbState);
      broadcastMessage(tenant.schoolId, {
        type: "full_sync",
        data: sanitized
      });

      const missingNote =
        missingTpSet.size > 0
          ? ` Catatan: ${missingTpSet.size} kombinasi kelas-mapel belum memiliki TP di semester aktif (nilai SAS tetap diisi).`
          : "";

      return res.json({
        status: "success",
        data: sanitized,
        safetyBackup,
        stats: {
          studentsCount: activeSiswa.length,
          classesCount: touchedClasses.size,
          tpScoresFilled,
          sasScoresFilled,
          kokuValuesFilled,
          kokuDescFilled,
          absenFilled,
          missingTpCount: missingTpSet.size
        },
        message: `Berhasil mengisi data uji untuk ${activeSiswa.length} siswa (${touchedClasses.size} kelas): ${tpScoresFilled} nilai TP, ${sasScoresFilled} nilai SAS, ${kokuValuesFilled} predikat kokurikuler (${kokuDescFilled} deskripsi), dan ${absenFilled} data absensi.${missingNote}`
      });
    } catch (err: any) {
      console.error("Fill test data error:", err);
      return res.status(500).json({
        status: "error",
        message: `Gagal mengisi data uji otomatis (${err?.message || "database error"}).`
      });
    }
  });

  // Global API error middleware (ensures malformed JSON & unhandled API errors return clean JSON without HTML stack traces)
  app.use("/api", (err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) return next();
    if (err instanceof SyntaxError && (err as any).type === "entity.parse.failed") {
      return res.status(400).json({ status: "error", message: "Format JSON pada body permintaan tidak valid." });
    }
    if ((err as any).type === "entity.too.large") {
      return res.status(413).json({ status: "error", message: "Ukuran payload melebihi batas maksimal server." });
    }
    console.error("API Error:", err);
    return res.status(err.status || 500).json({
      status: "error",
      message: err.status && err.status < 500 ? (err.message || "Permintaan tidak valid.") : "Terjadi kesalahan internal pada server."
    });
  });

  // Detect compiled production server (.cjs) or NODE_ENV=production even if NODE_ENV wasn't explicitly set by host
  const isDevTsxRuntime = process.argv.some((arg) => arg.endsWith("server.ts"));
  const candidateDistPaths = [
    path.join(process.cwd(), "dist"),
    ...(typeof __dirname !== "undefined" ? [__dirname] : [])
  ];
  const resolvedDistPath =
    candidateDistPaths.find((dir) => fs.existsSync(path.join(dir, "index.html"))) ||
    path.join(process.cwd(), "dist");
  const useProductionStatic = process.env.NODE_ENV === "production" || !isDevTsxRuntime;

  if (!useProductionStatic) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use('/assets', express.static(path.join(resolvedDistPath, 'assets'), {
      maxAge: '7d',
      immutable: true
    }));
    app.use('/assets', (_req, res) => {
      res.status(404).type('text/plain').send('Asset not found');
    });
    app.use(express.static(resolvedDistPath, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ status: 'error', message: 'Endpoint API tidak ditemukan.' });
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(resolvedDistPath, 'index.html'));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

