import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Pool, PoolConfig } from "pg";
import { formatNamaGuru } from "../src/utils/nameFormatter.ts";

export { formatNamaGuru };

export interface ChangeEvent {
  revision: number;
  delta: any;
  senderId?: string;
  actor?: string;
  updatedAt: number;
}

export interface TenantContext {
  schoolId: string;
  db: any;
  changeLog: ChangeEvent[];
  persistTimer: NodeJS.Timeout | null;
  isPersisting: boolean;
  persistQueued: boolean;
}

export interface PublicSchoolInfo {
  schoolId: string;
  namaSekolah: string;
  jenisSekolah?: string;
}

export interface NewSchoolRegistrationInput {
  schoolId: string;
  namaSekolah: string;
  jenisSekolah: "Negeri" | "Swasta";
  email?: string;
  adminPasswordHash: {
    salt: string;
    hashHex: string;
    updatedAt: number;
  };
}

export interface HarvestedMasterMapelInput {
  mataPelajaranId: number;
  namaMapel: string;
  kurikulumIdStr?: string;
  jenjang?: string;
  kelompokMapel?: string;
  urutanRapor?: number | null;
  isP5?: boolean;
  isMulok?: boolean;
}

export interface MasterMapelRecord {
  mataPelajaranId: number;
  namaMapel: string;
  kurikulumIdStr: string;
  jenjang: string;
  kelompokMapel: string;
  urutanRapor: number | null;
  isP5: boolean;
  isMulok: boolean;
  updatedAt: number;
}

export const SAFE_SCHOOL_ID_RE = /^[a-zA-Z0-9_-]{4,24}$/;
export const SAFE_BACKUP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export function normalizeSchoolId(raw: unknown): string {
  return String(raw || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

export function createInitialServerDb(overrides?: {
  npsn?: string;
  namaSekolah?: string;
  jenisSekolah?: "Negeri" | "Swasta";
  email?: string;
}) {
  const npsn = overrides?.npsn && overrides.npsn !== "DEFAULT" ? String(overrides.npsn).trim() : "";
  const namaSekolah = overrides?.namaSekolah ? String(overrides.namaSekolah).trim().toUpperCase() : "";
  const jenisSekolah = overrides?.jenisSekolah === "Swasta" ? "Swasta" : "Negeri";
  const email = overrides?.email ? String(overrides.email).trim().toLowerCase() : "";

  return {
    sekolah: {
      namaSekolah,
      npsn,
      nss: "",
      alamatSekolah: "",
      kodePos: "",
      desaKelurahan: "",
      kecamatan: "",
      kabupatenKota: "",
      provinsi: "",
      website: "",
      email,
      namaKepalaSekolah: "",
      nipKepalaSekolah: "",
      tahunPelajaran: "2025/2026",
      semester: "1 (Ganjil)",
      selectedSeniBudaya: "Seni Rupa",
      jenisSekolah
    },
    guru: [],
    siswa: [],
    mapel: [
      { id: "m1", kode: "PAIBP", nama: "Pendidikan Agama dan Budi Pekerti", tipe: "Agama" },
      { id: "m2", kode: "PP", nama: "Pendidikan Pancasila", tipe: "Umum" },
      { id: "m3", kode: "BINDO", nama: "Bahasa Indonesia", tipe: "Umum" },
      { id: "m4", kode: "MTK", nama: "Matematika", tipe: "Umum" },
      { id: "m5", kode: "IPAS", nama: "Ilmu Pengetahuan Alam dan Sosial (IPAS)", tipe: "Umum" },
      { id: "m7", kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", tipe: "Umum" },
      { id: "m9", kode: "SBD", nama: "Seni dan Budaya", tipe: "Umum" },
      { id: "m8", kode: "BING", nama: "Bahasa Inggris", tipe: "Muatan Lokal" },
      { id: "m10", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Muatan Lokal" }
    ],
    tp: [],
    nilai: {},
    absen: {},
    ekstra: [
      { id: "ek1", nama: "Pramuka" },
      { id: "ek_btq", nama: "BTQ" },
      { id: "ek2", nama: "UKS" },
      { id: "ek3", nama: "Paskibra" }
    ],
    siswaEkstra: {},
    kokurikuler: {
      dimsByKelas: {},
      kaihByKelas: {}
    },
    bobotRapor: {
      bobotSumatif: 50,
      bobotSas: 50
    },
    gradSettings: {
      bobotRapor: 70,
      bobotAsaj: 30,
      tglSertifikatKarakter: "12 Juni 2026",
      tglKelulusan: "15 Juni 2026",
      tglIjazah: "16 Juni 2026"
    },
    gradMetadata: {},
    raporSettings: {
      tanggalCetak: "2026-06-19",
      tempatCetak: "",
      customLogoUrl: "",
      keputusanBySiswa: {},
      catatanOverrides: {},
      kokurikulerOverrides: {}
    },
    dapodikSyncState: {
      matevSent: {},
      nilaiSent: {}
    },
    academicArchives: {} as Record<string, any>,
    lastAcademicPromotion: undefined as any,
    auth: {
      adminEmails: email ? [email] : [],
      adminPasswordHash: undefined as { salt: string; hashHex: string; updatedAt: number; mustChange?: boolean } | undefined,
      guruPasswords: {} as Record<string, any>,
      muridPasswords: {} as Record<string, any>,
      adminAuthChangedAt: 0,
      guruAuthChangedAt: {} as Record<string, number>,
      muridAuthChangedAt: {} as Record<string, number>
    },
    revision: 1,
    updatedAt: Date.now()
  };
}

export function migrateSchoolState(parsed: any, schoolId: string): any {
  const base = createInitialServerDb({ npsn: schoolId });
  if (!parsed || typeof parsed !== "object") return base;

  const state: any = {
    ...base,
    ...parsed,
    sekolah: {
      ...base.sekolah,
      ...(parsed.sekolah && typeof parsed.sekolah === "object" ? parsed.sekolah : {})
    },
    dapodikSyncState:
      parsed.dapodikSyncState && typeof parsed.dapodikSyncState === "object"
        ? {
            matevSent: parsed.dapodikSyncState.matevSent || {},
            nilaiSent: parsed.dapodikSyncState.nilaiSent || {},
            lastPushAt: parsed.dapodikSyncState.lastPushAt,
            lastPushSummary: parsed.dapodikSyncState.lastPushSummary,
            lastPullAt: parsed.dapodikSyncState.lastPullAt,
            lastPullSource: parsed.dapodikSyncState.lastPullSource,
            lastPullSummary: parsed.dapodikSyncState.lastPullSummary
          }
        : { matevSent: {}, nilaiSent: {} },
    academicArchives:
      parsed.academicArchives && typeof parsed.academicArchives === "object" && !Array.isArray(parsed.academicArchives)
        ? parsed.academicArchives
        : {},
    lastAcademicPromotion:
      parsed.lastAcademicPromotion && typeof parsed.lastAcademicPromotion === "object" && !Array.isArray(parsed.lastAcademicPromotion)
        ? parsed.lastAcademicPromotion
        : undefined,
    auth:
      parsed.auth && typeof parsed.auth === "object"
        ? {
            adminEmails: Array.isArray(parsed.auth.adminEmails) ? parsed.auth.adminEmails : [],
            adminPasswordHash: parsed.auth.adminPasswordHash,
            guruPasswords:
              parsed.auth.guruPasswords && typeof parsed.auth.guruPasswords === "object"
                ? parsed.auth.guruPasswords
                : {},
            muridPasswords:
              parsed.auth.muridPasswords && typeof parsed.auth.muridPasswords === "object"
                ? parsed.auth.muridPasswords
                : {},
            adminAuthChangedAt: typeof parsed.auth.adminAuthChangedAt === "number" ? parsed.auth.adminAuthChangedAt : 0,
            guruAuthChangedAt:
              parsed.auth.guruAuthChangedAt && typeof parsed.auth.guruAuthChangedAt === "object"
                ? parsed.auth.guruAuthChangedAt
                : {},
            muridAuthChangedAt:
              parsed.auth.muridAuthChangedAt && typeof parsed.auth.muridAuthChangedAt === "object"
                ? parsed.auth.muridAuthChangedAt
                : {},
            ...(parsed.auth.dapodikAgentTokenHash ? { dapodikAgentTokenHash: String(parsed.auth.dapodikAgentTokenHash) } : {}),
            ...(parsed.auth.dapodikAgentTokenSuffix ? { dapodikAgentTokenSuffix: String(parsed.auth.dapodikAgentTokenSuffix) } : {}),
            ...(typeof parsed.auth.dapodikAgentTokenCreatedAt === "number" ? { dapodikAgentTokenCreatedAt: parsed.auth.dapodikAgentTokenCreatedAt } : {})
          }
        : base.auth,
    revision: typeof parsed.revision === "number" ? parsed.revision : 1,
    updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now()
  };

  if (!state.sekolah.npsn && schoolId !== "DEFAULT") {
    state.sekolah.npsn = schoolId;
  }

  // Safe migration for legacy seed artifact (m6 IPS + t10 on m6 + missing m10/m11/m12)
  const hasLegacyM6Ips = Array.isArray(state.mapel) && state.mapel.some((m: any) => m.id === "m6" && m.kode === "IPS");
  if (hasLegacyM6Ips && Array.isArray(state.tp)) {
    const legacyT10 = state.tp.find((t: any) => t.id === "t10" && t.mapelId === "m6");
    if (legacyT10) {
      state.tp = state.tp.map((t: any) =>
        t.id === "t10" && t.mapelId === "m6"
          ? { ...t, mapelId: "m5", kode: t.kode === "TP1" ? "TP2" : t.kode }
          : t
      );
      if (state.nilai && typeof state.nilai === "object") {
        const migratedNilai: Record<string, any> = {};
        for (const [k, v] of Object.entries(state.nilai)) {
          if (k.endsWith("_m6_t10")) {
            const newKey = k.replace(/_m6_t10$/, "_m5_t10");
            if (!(newKey in state.nilai)) {
              migratedNilai[newKey] = v;
            }
          } else {
            migratedNilai[k] = v;
          }
        }
        state.nilai = migratedNilai;
      }
    }
    const hasOtherM6Tp = state.tp.some((t: any) => t.mapelId === "m6");
    if (!hasOtherM6Tp) {
      state.mapel = state.mapel.filter((m: any) => !(m.id === "m6" && m.kode === "IPS"));
    }
    const missingDefaults = [
      { id: "m10", kode: "KODING", nama: "Koding dan Kecerdasan Artifisial", tipe: "Muatan Lokal" },
      { id: "m11", kode: "JAWA", nama: "Bahasa Jawa (Mulok Provinsi)", tipe: "Muatan Lokal" },
      { id: "m12", kode: "DAWET", nama: "Dawet Ayu Banjarnegara (Mulok Kabupaten)", tipe: "Muatan Lokal" }
    ];
    for (const defMapel of missingDefaults) {
      if (!state.mapel.some((m: any) => m.id === defMapel.id || m.kode === defMapel.kode)) {
        state.mapel.push(defMapel);
      }
    }
  }

  if (state.sekolah && typeof state.sekolah.namaKepalaSekolah === "string" && state.sekolah.namaKepalaSekolah.trim()) {
    state.sekolah.namaKepalaSekolah = formatNamaGuru(state.sekolah.namaKepalaSekolah);
  }
  if (Array.isArray(state.guru)) {
    state.guru = state.guru.map((g: any) =>
      g && typeof g === "object" && typeof g.nama === "string" && g.nama.trim()
        ? { ...g, nama: formatNamaGuru(g.nama) }
        : g
    );
  }

  return state;
}

export function buildBackupSummary(data: any) {
  return {
    namaSekolah: String(data?.sekolah?.namaSekolah || "-"),
    tahunPelajaran: String(data?.sekolah?.tahunPelajaran || "-"),
    semester: String(data?.sekolah?.semester || "-"),
    guruCount: Array.isArray(data?.guru) ? data.guru.length : 0,
    siswaCount: Array.isArray(data?.siswa) ? data.siswa.length : 0,
    mapelCount: Array.isArray(data?.mapel) ? data.mapel.length : 0,
    tpCount: Array.isArray(data?.tp) ? data.tp.length : 0,
    nilaiCount: data?.nilai && typeof data.nilai === "object" ? Object.keys(data.nilai).length : 0,
    archiveCount: data?.academicArchives && typeof data.academicArchives === "object" ? Object.keys(data.academicArchives).length : 0
  };
}

export class MultiTenantStore {
  public readonly dataDir: string;
  public readonly legacyBackupsDir: string;
  public readonly tenantsDir: string;
  public readonly tenantBackupsDir: string;
  public readonly legacyDbFilePath: string;
  public readonly defaultSchoolId: string;
  public readonly isPostgres: boolean;

  private pool: Pool | null = null;
  private localMasterMapel = new Map<number, MasterMapelRecord>();
  private schemaInitPromise: Promise<void> | null = null;
  private readonly tenants = new Map<string, TenantContext>();
  private readonly localRevokedJtis = new Map<string, number>();
  private readonly localDapodikJobs = new Map<string, any>();
  private readonly localAgentPushQueue = new Map<string, any>();
  private legacySeedDb: any = null;

  constructor() {
    this.dataDir = path.join(process.cwd(), "data");
    this.legacyBackupsDir = path.join(this.dataDir, "backups");
    this.tenantsDir = path.join(this.dataDir, "tenants");
    this.tenantBackupsDir = path.join(this.dataDir, "tenant_backups");
    this.legacyDbFilePath = path.join(this.dataDir, "server_db.json");

    if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
    if (!fs.existsSync(this.legacyBackupsDir)) fs.mkdirSync(this.legacyBackupsDir, { recursive: true });
    if (!fs.existsSync(this.tenantsDir)) fs.mkdirSync(this.tenantsDir, { recursive: true });
    if (!fs.existsSync(this.tenantBackupsDir)) fs.mkdirSync(this.tenantBackupsDir, { recursive: true });

    const databaseUrl = (process.env.DATABASE_URL || "").trim();
    this.isPostgres = Boolean(databaseUrl);

    let detectedDefaultId = "DEFAULT";
    if (fs.existsSync(this.legacyDbFilePath)) {
      try {
        const raw = fs.readFileSync(this.legacyDbFilePath, "utf-8");
        const parsed = JSON.parse(raw);
        const npsnCandidate = normalizeSchoolId(parsed?.sekolah?.npsn);
        if (SAFE_SCHOOL_ID_RE.test(npsnCandidate)) {
          detectedDefaultId = npsnCandidate;
        }
        const migrated = migrateSchoolState(parsed, detectedDefaultId);
        if (this.isPostgres) {
          this.legacySeedDb = migrated;
        } else {
          this.tenants.set(detectedDefaultId, {
            schoolId: detectedDefaultId,
            db: migrated,
            changeLog: [],
            persistTimer: null,
            isPersisting: false,
            persistQueued: false
          });
        }
      } catch (err) {
        console.error("Failed reading legacy server_db.json:", err);
      }
    }
    this.defaultSchoolId = detectedDefaultId;

    if (this.isPostgres) {
      let useSsl: PoolConfig["ssl"] = { rejectUnauthorized: true };
      try {
        const parsedUrl = new URL(databaseUrl);
        const host = (parsedUrl.hostname || "").toLowerCase();
        const sslMode = (parsedUrl.searchParams.get("sslmode") || "").toLowerCase();
        const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
        if (isLocal && sslMode !== "require") {
          useSsl = false;
        } else if (process.env.PGSSL_REJECT_UNAUTHORIZED === "false") {
          useSsl = { rejectUnauthorized: false };
        }
      } catch {
        useSsl = { rejectUnauthorized: true };
      }

      this.pool = new Pool({
        connectionString: databaseUrl,
        ssl: useSsl,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000
      });

      this.pool.on("error", (err) => {
        console.error("PostgreSQL pool idle error (handled):", err?.message || err);
      });
    } else if (!this.tenants.has(this.defaultSchoolId)) {
      const seeded: TenantContext = {
        schoolId: this.defaultSchoolId,
        db: createInitialServerDb({ npsn: this.defaultSchoolId }),
        changeLog: [],
        persistTimer: null,
        isPersisting: false,
        persistQueued: false
      };
      this.tenants.set(this.defaultSchoolId, seeded);
    }
  }

  private async ensurePostgresReady(): Promise<Pool> {
    if (!this.pool) {
      throw new Error("PostgreSQL pool is not initialized.");
    }
    if (!this.schemaInitPromise) {
      this.schemaInitPromise = (async () => {
        const pool = this.pool!;
        await pool.query(`
          CREATE TABLE IF NOT EXISTS schools (
            school_id TEXT PRIMARY KEY,
            nama_sekolah TEXT NOT NULL,
            state_json JSONB NOT NULL,
            revision INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS school_backups (
            id TEXT NOT NULL,
            school_id TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
            label TEXT NOT NULL,
            backup_type TEXT NOT NULL,
            created_by TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            summary_json JSONB NOT NULL,
            payload_json JSONB NOT NULL,
            created_at BIGINT NOT NULL,
            PRIMARY KEY (school_id, id)
          );
        `);
        await pool.query(`
          CREATE INDEX IF NOT EXISTS idx_school_backups_school_created
          ON school_backups (school_id, created_at DESC);
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS app_kv (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS revoked_tokens (
            jti TEXT PRIMARY KEY,
            expires_at BIGINT NOT NULL
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS dapodik_jobs (
            id TEXT PRIMARY KEY,
            school_id TEXT NOT NULL,
            owner_username TEXT NOT NULL,
            status TEXT NOT NULL,
            phase TEXT NOT NULL,
            http_status INTEGER,
            result_json JSONB,
            started_at BIGINT NOT NULL,
            finished_at BIGINT
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS dapodik_agent_queue (
            id TEXT PRIMARY KEY,
            school_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            semester_id TEXT NOT NULL,
            status TEXT NOT NULL,
            label TEXT NOT NULL,
            row_count INTEGER NOT NULL DEFAULT 0,
            sent_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            endpoint TEXT,
            note TEXT,
            error_message TEXT,
            created_by TEXT,
            rows_json JSONB,
            created_at BIGINT NOT NULL,
            finished_at BIGINT
          );
        `);
        await pool.query(`
          CREATE INDEX IF NOT EXISTS idx_dapodik_agent_queue_school_status
          ON dapodik_agent_queue (school_id, status, created_at DESC);
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS master_mapel (
            mata_pelajaran_id BIGINT PRIMARY KEY,
            nama_mapel TEXT NOT NULL,
            kurikulum_id_str TEXT,
            jenjang TEXT,
            kelompok_mapel TEXT,
            urutan_rapor INTEGER,
            is_p5 BOOLEAN NOT NULL DEFAULT FALSE,
            is_mulok BOOLEAN NOT NULL DEFAULT FALSE,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await pool.query(`
          CREATE INDEX IF NOT EXISTS idx_master_mapel_jenjang_urutan
          ON master_mapel (jenjang, urutan_rapor, mata_pelajaran_id);
        `);

        // Migrate existing local default school state once if PostgreSQL schools table is still empty
        const countRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM schools");
        const count = countRes.rows[0]?.cnt || 0;
        if (count === 0) {
          const initialDb =
            this.legacySeedDb ||
            createInitialServerDb({ npsn: this.defaultSchoolId });
          await pool.query(
            `INSERT INTO schools (school_id, nama_sekolah, state_json, revision)
             VALUES ($1, $2, $3::jsonb, $4)
             ON CONFLICT (school_id) DO NOTHING`,
            [
              this.defaultSchoolId,
              String(initialDb?.sekolah?.namaSekolah || ""),
              JSON.stringify(initialDb),
              typeof initialDb.revision === "number" ? initialDb.revision : 1
            ]
          );

          // Import legacy backups if any exist
          if (fs.existsSync(this.legacyBackupsDir)) {
            const files = await fs.promises.readdir(this.legacyBackupsDir);
            for (const name of files) {
              if (!name.endsWith(".json")) continue;
              try {
                const raw = await fs.promises.readFile(path.join(this.legacyBackupsDir, name), "utf-8");
                const parsed = JSON.parse(raw);
                const id = String(parsed.id || name.replace(/\.json$/i, ""));
                if (!SAFE_BACKUP_ID_RE.test(id)) continue;
                await pool.query(
                  `INSERT INTO school_backups (id, school_id, label, backup_type, created_by, size_bytes, summary_json, payload_json, created_at)
                   VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
                   ON CONFLICT (school_id, id) DO NOTHING`,
                  [
                    id,
                    this.defaultSchoolId,
                    String(parsed.label || id).slice(0, 120),
                    parsed.type === "auto" ? "auto" : "manual",
                    String(parsed.createdBy || "Admin").slice(0, 120),
                    Buffer.byteLength(raw, "utf-8"),
                    JSON.stringify(parsed.summary || buildBackupSummary(parsed.data || parsed)),
                    JSON.stringify(parsed),
                    typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now()
                  ]
                );
              } catch {
                // Skip invalid legacy backup file
              }
            }
          }
        }
      })().catch((err) => {
        this.schemaInitPromise = null;
        throw err;
      });
    }
    await this.schemaInitPromise;
    return this.pool;
  }

  public async getOrInitSessionSecret(): Promise<string> {
    const envSecret = (process.env.SESSION_SECRET || "").trim();
    if (envSecret.length >= 32) return envSecret;

    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        const existing = await pool.query("SELECT value FROM app_kv WHERE key = $1", ["session_signing_secret"]);
        if (existing.rows[0]?.value && String(existing.rows[0].value).length >= 32) {
          return String(existing.rows[0].value);
        }
        const generated = crypto.randomBytes(32).toString("hex");
        const inserted = await pool.query(
          `INSERT INTO app_kv (key, value) VALUES ($1, $2)
           ON CONFLICT (key) DO NOTHING RETURNING value`,
          ["session_signing_secret", generated]
        );
        if (inserted.rows[0]?.value) {
          return String(inserted.rows[0].value);
        }
        const reread = await pool.query("SELECT value FROM app_kv WHERE key = $1", ["session_signing_secret"]);
        if (reread.rows[0]?.value) return String(reread.rows[0].value);
      } catch (err) {
        console.warn("Falling back to local session secret:", (err as any)?.message || err);
      }
    }

    const secretPath = path.join(this.dataDir, ".session_secret");
    try {
      if (fs.existsSync(secretPath)) {
        const stored = fs.readFileSync(secretPath, "utf-8").trim();
        if (stored.length >= 32) return stored;
      }
      const generated = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(secretPath, generated, { encoding: "utf-8", mode: 0o600 });
      return generated;
    } catch {
      return crypto.randomBytes(32).toString("hex");
    }
  }

  private getLocalTenantFilePath(schoolId: string): string {
    if (schoolId === this.defaultSchoolId) {
      return this.legacyDbFilePath;
    }
    const resolved = path.resolve(this.tenantsDir, `${schoolId}.json`);
    if (!resolved.startsWith(path.resolve(this.tenantsDir) + path.sep)) {
      throw new Error("Invalid school path");
    }
    return resolved;
  }

  private getLocalBackupDir(schoolId: string): string {
    if (schoolId === this.defaultSchoolId) {
      return this.legacyBackupsDir;
    }
    const dir = path.resolve(this.tenantBackupsDir, schoolId);
    if (!dir.startsWith(path.resolve(this.tenantBackupsDir) + path.sep)) {
      throw new Error("Invalid backup directory");
    }
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  public async getTenant(rawSchoolId?: string): Promise<TenantContext | null> {
    const schoolId = rawSchoolId ? normalizeSchoolId(rawSchoolId) : this.defaultSchoolId;
    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) return null;

    const cached = this.tenants.get(schoolId);
    if (cached) {
      if (!this.isPostgres) return cached;
      // Ensure Postgres version takes precedence on first access if loaded from legacy file before PG check
      return cached;
    }

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query("SELECT state_json FROM schools WHERE school_id = $1", [schoolId]);
      if (res.rows.length === 0) {
        if (schoolId === this.defaultSchoolId) {
          await this.preloadDefaultIfPostgres();
          return this.tenants.get(schoolId) || null;
        }
        return null;
      }
      const ctx: TenantContext = {
        schoolId,
        db: migrateSchoolState(res.rows[0].state_json, schoolId),
        changeLog: [],
        persistTimer: null,
        isPersisting: false,
        persistQueued: false
      };
      this.tenants.set(schoolId, ctx);
      return ctx;
    }

    const filePath = this.getLocalTenantFilePath(schoolId);
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = await fs.promises.readFile(filePath, "utf-8");
      const parsed = JSON.parse(raw);
      const ctx: TenantContext = {
        schoolId,
        db: migrateSchoolState(parsed, schoolId),
        changeLog: [],
        persistTimer: null,
        isPersisting: false,
        persistQueued: false
      };
      this.tenants.set(schoolId, ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  public async preloadDefaultIfPostgres(): Promise<void> {
    if (!this.isPostgres) return;
    const pool = await this.ensurePostgresReady();
    let res = await pool.query("SELECT state_json FROM schools WHERE school_id = $1", [this.defaultSchoolId]);
    if (res.rows.length === 0) {
      const initialDb =
        this.legacySeedDb ||
        createInitialServerDb({ npsn: this.defaultSchoolId });
      await pool.query(
        `INSERT INTO schools (school_id, nama_sekolah, state_json, revision)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (school_id) DO NOTHING`,
        [
          this.defaultSchoolId,
          String(initialDb?.sekolah?.namaSekolah || ""),
          JSON.stringify(initialDb),
          typeof initialDb.revision === "number" ? initialDb.revision : 1
        ]
      );
      res = await pool.query("SELECT state_json FROM schools WHERE school_id = $1", [this.defaultSchoolId]);
    }
    if (res.rows.length > 0) {
      const existing = this.tenants.get(this.defaultSchoolId);
      const loadedDb = migrateSchoolState(res.rows[0].state_json, this.defaultSchoolId);
      if (existing) {
        existing.db = loadedDb;
      } else {
        this.tenants.set(this.defaultSchoolId, {
          schoolId: this.defaultSchoolId,
          db: loadedDb,
          changeLog: [],
          persistTimer: null,
          isPersisting: false,
          persistQueued: false
        });
      }
    }
  }

  public async lookupSchoolPublic(rawSchoolId: string): Promise<PublicSchoolInfo | null> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) return null;

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        "SELECT school_id, nama_sekolah, state_json->'sekolah'->>'jenisSekolah' AS jenis_sekolah FROM schools WHERE school_id = $1",
        [schoolId]
      );
      if (res.rows.length === 0) return null;
      return {
        schoolId: String(res.rows[0].school_id),
        namaSekolah: String(res.rows[0].nama_sekolah || "Sekolah Belum Sinkron Dapodik"),
        jenisSekolah: res.rows[0].jenis_sekolah ? String(res.rows[0].jenis_sekolah) : undefined
      };
    }

    const ctx = await this.getTenant(schoolId);
    if (!ctx) return null;
    return {
      schoolId: ctx.schoolId,
      namaSekolah: String(ctx.db?.sekolah?.namaSekolah || "Sekolah Belum Sinkron Dapodik"),
      jenisSekolah: ctx.db?.sekolah?.jenisSekolah
    };
  }

  public async registerSchool(input: NewSchoolRegistrationInput): Promise<{ created: true; ctx: TenantContext } | { created: false; error: string }> {
    const schoolId = normalizeSchoolId(input.schoolId);
    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) {
      return { created: false, error: "NPSN / Kode Sekolah harus 4–24 karakter huruf atau angka tanpa spasi." };
    }
    const namaSekolah = String(input.namaSekolah || "").trim().toUpperCase().slice(0, 120);
    if (namaSekolah.length < 3) {
      return { created: false, error: "Nama sekolah wajib diisi minimal 3 karakter." };
    }
    const cleanEmail = String(input.email || "").trim().toLowerCase().slice(0, 120);
    const newDb = createInitialServerDb({
      npsn: schoolId,
      namaSekolah,
      jenisSekolah: input.jenisSekolah,
      email: cleanEmail
    });
    newDb.auth.adminPasswordHash = input.adminPasswordHash;

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        `INSERT INTO schools (school_id, nama_sekolah, state_json, revision)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (school_id) DO NOTHING
         RETURNING school_id`,
        [schoolId, namaSekolah, JSON.stringify(newDb), 1]
      );
      if (res.rows.length === 0) {
        return { created: false, error: `NPSN / Kode Sekolah "${schoolId}" sudah terdaftar. Silakan masuk melalui form Login.` };
      }
      const ctx: TenantContext = {
        schoolId,
        db: newDb,
        changeLog: [],
        persistTimer: null,
        isPersisting: false,
        persistQueued: false
      };
      this.tenants.set(schoolId, ctx);
      return { created: true, ctx };
    }

    const existing = await this.getTenant(schoolId);
    if (existing) {
      return { created: false, error: `NPSN / Kode Sekolah "${schoolId}" sudah terdaftar. Silakan masuk melalui form Login.` };
    }
    const filePath = this.getLocalTenantFilePath(schoolId);
    try {
      await fs.promises.writeFile(filePath, JSON.stringify(newDb), { encoding: "utf-8", flag: "wx" });
    } catch (err: any) {
      if (err?.code === "EEXIST") {
        return { created: false, error: `NPSN / Kode Sekolah "${schoolId}" sudah terdaftar.` };
      }
      throw err;
    }
    const ctx: TenantContext = {
      schoolId,
      db: newDb,
      changeLog: [],
      persistTimer: null,
      isPersisting: false,
      persistQueued: false
    };
    this.tenants.set(schoolId, ctx);
    return { created: true, ctx };
  }

  public async listAllTenants(): Promise<TenantContext[]> {
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query("SELECT school_id FROM schools ORDER BY created_at ASC");
      const list: TenantContext[] = [];
      for (const row of res.rows) {
        const ctx = await this.getTenant(String(row.school_id));
        if (ctx) list.push(ctx);
      }
      return list;
    }

    const ids = new Set<string>(this.tenants.keys());
    ids.add(this.defaultSchoolId);
    if (fs.existsSync(this.tenantsDir)) {
      const files = await fs.promises.readdir(this.tenantsDir);
      for (const f of files) {
        if (f.endsWith(".json")) {
          ids.add(normalizeSchoolId(f.replace(/\.json$/i, "")));
        }
      }
    }
    const list: TenantContext[] = [];
    for (const id of ids) {
      const ctx = await this.getTenant(id);
      if (ctx) list.push(ctx);
    }
    return list;
  }

  public async flushTenant(ctx: TenantContext): Promise<void> {
    if (ctx.isPersisting) {
      ctx.persistQueued = true;
      return;
    }
    ctx.isPersisting = true;
    try {
      if (this.isPostgres) {
        const pool = await this.ensurePostgresReady();
        const namaSekolah = String(ctx.db?.sekolah?.namaSekolah || "").slice(0, 150);
        const rev = typeof ctx.db?.revision === "number" ? ctx.db.revision : 1;
        await pool.query(
          `INSERT INTO schools (school_id, nama_sekolah, state_json, revision, updated_at)
           VALUES ($1, $2, $3::jsonb, $4, NOW())
           ON CONFLICT (school_id) DO UPDATE
           SET nama_sekolah = EXCLUDED.nama_sekolah,
               state_json = EXCLUDED.state_json,
               revision = EXCLUDED.revision,
               updated_at = NOW()`,
          [ctx.schoolId, namaSekolah, JSON.stringify(ctx.db), rev]
        );
      } else {
        const filePath = this.getLocalTenantFilePath(ctx.schoolId);
        const tmpPath = `${filePath}.tmp`;
        await fs.promises.writeFile(tmpPath, JSON.stringify(ctx.db), "utf-8");
        await fs.promises.rename(tmpPath, filePath);
      }
    } catch (err) {
      console.error(`Failed persisting tenant [${ctx.schoolId}]:`, err);
    } finally {
      ctx.isPersisting = false;
      if (ctx.persistQueued) {
        ctx.persistQueued = false;
        void this.flushTenant(ctx);
      }
    }
  }

  public schedulePersist(ctx: TenantContext): void {
    if (ctx.persistTimer) clearTimeout(ctx.persistTimer);
    ctx.persistTimer = setTimeout(() => {
      void this.flushTenant(ctx);
    }, 250);
  }

  // Backup persistence (isolated strictly per schoolId)
  public async listBackups(schoolId: string): Promise<any[]> {
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        `SELECT id, label, backup_type, created_by, size_bytes, summary_json, created_at
         FROM school_backups
         WHERE school_id = $1
         ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        label: String(r.label),
        createdAt: Number(r.created_at),
        createdBy: String(r.created_by || "Admin"),
        type: r.backup_type === "auto" ? "auto" : "manual",
        sizeBytes: Number(r.size_bytes || 0),
        summary: r.summary_json
      }));
    }

    const dir = this.getLocalBackupDir(schoolId);
    const entries = await fs.promises.readdir(dir);
    const snapshots: any[] = [];
    for (const name of entries) {
      if (!name.endsWith(".json")) continue;
      const fullPath = path.join(dir, name);
      try {
        const stat = await fs.promises.stat(fullPath);
        const raw = await fs.promises.readFile(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        const id = String(parsed.id || name.replace(/\.json$/i, ""));
        if (!SAFE_BACKUP_ID_RE.test(id)) continue;
        snapshots.push({
          id,
          label: String(parsed.label || id),
          createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : stat.mtimeMs,
          createdBy: String(parsed.createdBy || "Admin"),
          type: parsed.type === "auto" ? "auto" : "manual",
          sizeBytes: stat.size,
          summary: parsed.summary || buildBackupSummary(parsed.data || parsed)
        });
      } catch {
        // Skip unreadable snapshot
      }
    }
    snapshots.sort((a, b) => b.createdAt - a.createdAt);
    return snapshots;
  }

  public async saveBackup(
    schoolId: string,
    sanitizedData: any,
    label: string,
    createdBy: string,
    type: "manual" | "auto"
  ) {
    const now = Date.now();
    const cleanSlug = new Date(now).toISOString().replace(/[:.TZ-]/g, "").slice(0, 14);
    const id = `bkp_${cleanSlug}_${crypto.randomBytes(3).toString("hex")}`;
    const summary = buildBackupSummary(sanitizedData);
    const cleanLabel = String(label || "Snapshot Cadangan").trim().slice(0, 120);
    const filePayload = {
      backupVersion: 1,
      id,
      schoolId,
      label: cleanLabel,
      type,
      createdAt: now,
      createdBy,
      summary,
      data: sanitizedData
    };
    const serialized = JSON.stringify(filePayload, null, 2);
    const sizeBytes = Buffer.byteLength(serialized, "utf-8");

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      await pool.query(
        `INSERT INTO school_backups (id, school_id, label, backup_type, created_by, size_bytes, summary_json, payload_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
        [
          id,
          schoolId,
          cleanLabel,
          type,
          String(createdBy || "Admin").slice(0, 120),
          sizeBytes,
          JSON.stringify(summary),
          JSON.stringify(filePayload),
          now
        ]
      );
    } else {
      const dir = this.getLocalBackupDir(schoolId);
      const filePath = path.resolve(dir, `${id}.json`);
      if (!filePath.startsWith(path.resolve(dir) + path.sep)) {
        throw new Error("Invalid backup path");
      }
      const tmpPath = `${filePath}.tmp`;
      await fs.promises.writeFile(tmpPath, serialized, "utf-8");
      await fs.promises.rename(tmpPath, filePath);
    }

    return {
      id,
      label: cleanLabel,
      createdAt: now,
      createdBy,
      type,
      sizeBytes,
      summary
    };
  }

  public async getBackupPayload(schoolId: string, id: string): Promise<{ rawText: string; parsed: any } | null> {
    if (!SAFE_BACKUP_ID_RE.test(id)) return null;

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        "SELECT payload_json FROM school_backups WHERE school_id = $1 AND id = $2",
        [schoolId, id]
      );
      if (res.rows.length === 0) return null;
      const parsed = res.rows[0].payload_json;
      return { rawText: JSON.stringify(parsed, null, 2), parsed };
    }

    const dir = this.getLocalBackupDir(schoolId);
    const filePath = path.resolve(dir, `${id}.json`);
    if (!filePath.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(filePath)) {
      return null;
    }
    const rawText = await fs.promises.readFile(filePath, "utf-8");
    const parsed = JSON.parse(rawText);
    return { rawText, parsed };
  }

  public async deleteBackup(schoolId: string, id: string): Promise<boolean> {
    if (!SAFE_BACKUP_ID_RE.test(id)) return false;

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        "DELETE FROM school_backups WHERE school_id = $1 AND id = $2",
        [schoolId, id]
      );
      return (res.rowCount || 0) > 0;
    }

    const dir = this.getLocalBackupDir(schoolId);
    const filePath = path.resolve(dir, `${id}.json`);
    if (!filePath.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(filePath)) {
      return false;
    }
    await fs.promises.unlink(filePath);
    return true;
  }

  public async preloadRevokedTokens(): Promise<Array<{ jti: string; expiresAt: number }>> {
    const now = Date.now();
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      await pool.query("DELETE FROM revoked_tokens WHERE expires_at < $1", [now]);
      const res = await pool.query("SELECT jti, expires_at FROM revoked_tokens WHERE expires_at >= $1", [now]);
      const items = res.rows.map((r) => ({ jti: String(r.jti), expiresAt: Number(r.expires_at) }));
      for (const item of items) {
        this.localRevokedJtis.set(item.jti, item.expiresAt);
      }
      return items;
    }
    return Array.from(this.localRevokedJtis.entries())
      .filter(([, exp]) => exp >= now)
      .map(([jti, expiresAt]) => ({ jti, expiresAt }));
  }

  public async revokeTokenJti(jti: string, expiresAt: number): Promise<void> {
    if (!jti) return;
    this.localRevokedJtis.set(jti, expiresAt);
    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        await pool.query(
          `INSERT INTO revoked_tokens (jti, expires_at)
           VALUES ($1, $2)
           ON CONFLICT (jti) DO UPDATE SET expires_at = GREATEST(revoked_tokens.expires_at, EXCLUDED.expires_at)`,
          [jti, Math.round(expiresAt)]
        );
      } catch (err) {
        console.warn("Failed persisting revoked token:", (err as any)?.message || err);
      }
    }
  }

  public async isTokenJtiRevoked(jti: string): Promise<boolean> {
    if (!jti) return false;
    const cachedExp = this.localRevokedJtis.get(jti);
    if (cachedExp !== undefined) {
      if (cachedExp >= Date.now()) return true;
      this.localRevokedJtis.delete(jti);
    }
    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        const res = await pool.query("SELECT expires_at FROM revoked_tokens WHERE jti = $1", [jti]);
        if (res.rows.length > 0) {
          const exp = Number(res.rows[0].expires_at);
          if (exp >= Date.now()) {
            this.localRevokedJtis.set(jti, exp);
            return true;
          }
        }
      } catch {
        // Fallback to local map
      }
    }
    return false;
  }

  public async upsertDapodikJob(job: {
    id: string;
    schoolId: string;
    ownerUsername: string;
    status: "running" | "done" | "error";
    phase: string;
    httpStatus?: number;
    result?: any;
    startedAt: number;
    finishedAt?: number;
  }): Promise<void> {
    this.localDapodikJobs.set(job.id, { ...job });
    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        await pool.query(
          `INSERT INTO dapodik_jobs (id, school_id, owner_username, status, phase, http_status, result_json, started_at, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
           ON CONFLICT (id) DO UPDATE
           SET status = EXCLUDED.status,
               phase = EXCLUDED.phase,
               http_status = EXCLUDED.http_status,
               result_json = EXCLUDED.result_json,
               finished_at = EXCLUDED.finished_at`,
          [
            job.id,
            job.schoolId,
            job.ownerUsername,
            job.status,
            job.phase,
            job.httpStatus ?? null,
            job.result !== undefined ? JSON.stringify(job.result) : null,
            job.startedAt,
            job.finishedAt ?? null
          ]
        );
      } catch (err) {
        console.warn("Failed persisting dapodik job:", (err as any)?.message || err);
      }
    }
  }

  public async getDapodikJob(jobId: string): Promise<any | null> {
    const local = this.localDapodikJobs.get(jobId);
    if (local) return local;
    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        const res = await pool.query("SELECT * FROM dapodik_jobs WHERE id = $1", [jobId]);
        if (res.rows.length > 0) {
          const r = res.rows[0];
          const mapped = {
            id: String(r.id),
            schoolId: String(r.school_id),
            ownerUsername: String(r.owner_username),
            status: r.status,
            phase: String(r.phase || ""),
            httpStatus: r.http_status ?? undefined,
            result: r.result_json ?? undefined,
            startedAt: Number(r.started_at),
            finishedAt: r.finished_at ? Number(r.finished_at) : undefined
          };
          this.localDapodikJobs.set(jobId, mapped);
          return mapped;
        }
      } catch {
        // Fallback to local
      }
    }
    return null;
  }

  public async pruneOldDapodikJobs(maxAgeMs = 30 * 60 * 1000): Promise<void> {
    const cutoff = Date.now() - maxAgeMs;
    for (const [id, job] of this.localDapodikJobs.entries()) {
      const refTime = job.finishedAt || job.startedAt;
      if (refTime < cutoff) {
        this.localDapodikJobs.delete(id);
      }
    }
    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        await pool.query("DELETE FROM dapodik_jobs WHERE COALESCE(finished_at, started_at) < $1", [cutoff]);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  public async getSyncAgentTokenHashFresh(rawSchoolId: string): Promise<{ tenant: TenantContext; hash: string } | null> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (!SAFE_SCHOOL_ID_RE.test(schoolId)) return null;
    const tenant = await this.getTenant(schoolId);
    if (!tenant) return null;

    if (this.isPostgres) {
      try {
        const pool = await this.ensurePostgresReady();
        const res = await pool.query(
          `SELECT state_json->'auth'->>'dapodikAgentTokenHash' AS token_hash,
                  state_json->'auth'->>'dapodikAgentTokenSuffix' AS token_suffix,
                  state_json->'auth'->>'dapodikAgentTokenCreatedAt' AS token_created_at
           FROM schools WHERE school_id = $1`,
          [schoolId]
        );
        if (res.rows.length > 0) {
          const freshHash = String(res.rows[0].token_hash || "").trim();
          const freshSuffix = String(res.rows[0].token_suffix || "").trim();
          const freshCreatedAt = Number(res.rows[0].token_created_at || 0);
          if (!tenant.db.auth || typeof tenant.db.auth !== "object") {
            tenant.db.auth = { adminEmails: [], guruPasswords: {}, muridPasswords: {}, adminAuthChangedAt: 0, guruAuthChangedAt: {}, muridAuthChangedAt: {} };
          }
          if (freshHash) {
            tenant.db.auth.dapodikAgentTokenHash = freshHash;
            tenant.db.auth.dapodikAgentTokenSuffix = freshSuffix;
            tenant.db.auth.dapodikAgentTokenCreatedAt = freshCreatedAt;
          } else {
            delete tenant.db.auth.dapodikAgentTokenHash;
            delete tenant.db.auth.dapodikAgentTokenSuffix;
            delete tenant.db.auth.dapodikAgentTokenCreatedAt;
          }
          return { tenant, hash: freshHash };
        }
      } catch (err) {
        console.warn("Failed reading fresh Sync Agent token hash:", (err as any)?.message || err);
      }
    }

    return { tenant, hash: String(tenant.db?.auth?.dapodikAgentTokenHash || "").trim() };
  }

  public async migrateLegacyAgentQueueToTable(tenant: TenantContext): Promise<void> {
    if (!this.isPostgres) return;
    const legacyList = Array.isArray(tenant.db?.dapodikAgentQueue) ? tenant.db.dapodikAgentQueue : [];
    if (legacyList.length === 0) return;

    const pool = await this.ensurePostgresReady();
    let migratedAny = false;
    for (const j of legacyList) {
      if (!j || !j.id) continue;
      const status = String(j.status || "pending");
      try {
        await pool.query(
          `INSERT INTO dapodik_agent_queue
            (id, school_id, kind, semester_id, status, label, row_count, sent_count, failed_count, endpoint, note, error_message, created_by, rows_json, created_at, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16)
           ON CONFLICT (id) DO NOTHING`,
          [
            String(j.id),
            tenant.schoolId,
            j.kind === "nilai" ? "nilai" : "matev",
            String(j.semesterId || ""),
            status,
            String(j.label || ""),
            Number(j.rowCount || 0),
            Number(j.sentCount || 0),
            Number(j.failedCount || 0),
            j.endpoint ? String(j.endpoint) : null,
            j.note ? String(j.note) : null,
            j.errorMessage ? String(j.errorMessage) : null,
            j.createdBy ? String(j.createdBy) : null,
            status === "pending" && Array.isArray(j.rows) ? JSON.stringify(j.rows) : null,
            Number(j.createdAt || Date.now()),
            j.finishedAt ? Number(j.finishedAt) : null
          ]
        );
        migratedAny = true;
      } catch {
        // Skip invalid legacy row
      }
    }
    if (migratedAny) {
      delete tenant.db.dapodikAgentQueue;
      void this.flushTenant(tenant);
    }
  }

  private mapAgentQueueRow(r: any, includeRows: boolean) {
    return {
      id: String(r.id),
      schoolId: String(r.school_id),
      kind: r.kind === "nilai" ? "nilai" : "matev",
      semesterId: String(r.semester_id || ""),
      status: String(r.status || "pending"),
      label: String(r.label || ""),
      rowCount: Number(r.row_count || 0),
      sentCount: Number(r.sent_count || 0),
      failedCount: Number(r.failed_count || 0),
      endpoint: r.endpoint ? String(r.endpoint) : undefined,
      note: r.note ? String(r.note) : undefined,
      errorMessage: r.error_message ? String(r.error_message) : undefined,
      createdBy: r.created_by ? String(r.created_by) : undefined,
      createdAt: Number(r.created_at || 0),
      finishedAt: r.finished_at ? Number(r.finished_at) : undefined,
      ...(includeRows ? { rows: Array.isArray(r.rows_json) ? r.rows_json : [] } : {})
    };
  }

  public async enqueueAgentPushJob(job: {
    id: string;
    schoolId: string;
    kind: "matev" | "nilai";
    semesterId: string;
    status: string;
    label: string;
    rowCount: number;
    createdAt: number;
    createdBy?: string;
    rows: any[];
  }): Promise<void> {
    const schoolId = normalizeSchoolId(job.schoolId);
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      await pool.query(
        `INSERT INTO dapodik_agent_queue
          (id, school_id, kind, semester_id, status, label, row_count, sent_count, failed_count, created_by, rows_json, created_at)
         VALUES ($1, $2, $3, $4, 'pending', $5, $6, 0, 0, $7, $8::jsonb, $9)`,
        [
          job.id,
          schoolId,
          job.kind,
          job.semesterId,
          job.label,
          job.rowCount,
          job.createdBy || null,
          JSON.stringify(job.rows),
          job.createdAt
        ]
      );
      // Keep finished history bounded (max 15 most recent per school)
      await pool.query(
        `DELETE FROM dapodik_agent_queue
         WHERE school_id = $1 AND status <> 'pending' AND id NOT IN (
           SELECT id FROM dapodik_agent_queue
           WHERE school_id = $1 AND status <> 'pending'
           ORDER BY COALESCE(finished_at, created_at) DESC
           LIMIT 15
         )`,
        [schoolId]
      );
      return;
    }
    this.localAgentPushQueue.set(job.id, { ...job, schoolId, sentCount: 0, failedCount: 0 });
  }

  public async countPendingAgentPushJobs(rawSchoolId: string, tenant?: TenantContext | null): Promise<number> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (this.isPostgres) {
      if (tenant) await this.migrateLegacyAgentQueueToTable(tenant);
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        "SELECT COUNT(*)::int AS cnt FROM dapodik_agent_queue WHERE school_id = $1 AND status = 'pending'",
        [schoolId]
      );
      return Number(res.rows[0]?.cnt || 0);
    }
    let count = 0;
    for (const j of this.localAgentPushQueue.values()) {
      if (j.schoolId === schoolId && j.status === "pending") count += 1;
    }
    return count;
  }

  public async listAgentPushJobs(
    rawSchoolId: string,
    options?: { pendingOnly?: boolean; includeRows?: boolean; limit?: number; tenant?: TenantContext | null }
  ): Promise<any[]> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    const pendingOnly = Boolean(options?.pendingOnly);
    const includeRows = Boolean(options?.includeRows);
    const limit = Math.max(1, Math.min(50, Number(options?.limit || 25)));

    if (this.isPostgres) {
      if (options?.tenant) {
        await this.migrateLegacyAgentQueueToTable(options.tenant);
      }
      const pool = await this.ensurePostgresReady();
      const selectCols = includeRows
        ? "id, school_id, kind, semester_id, status, label, row_count, sent_count, failed_count, endpoint, note, error_message, created_by, rows_json, created_at, finished_at"
        : "id, school_id, kind, semester_id, status, label, row_count, sent_count, failed_count, endpoint, note, error_message, created_by, created_at, finished_at";
      const whereClause = pendingOnly ? "WHERE school_id = $1 AND status = 'pending'" : "WHERE school_id = $1";
      const orderClause = pendingOnly
        ? "ORDER BY created_at ASC"
        : "ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END ASC, created_at DESC";
      const res = await pool.query(
        `SELECT ${selectCols} FROM dapodik_agent_queue ${whereClause} ${orderClause} LIMIT $2`,
        [schoolId, limit]
      );
      return res.rows.map((r) => this.mapAgentQueueRow(r, includeRows));
    }

    const items = Array.from(this.localAgentPushQueue.values())
      .filter((j) => j.schoolId === schoolId && (!pendingOnly || j.status === "pending"))
      .sort((a, b) => {
        if (pendingOnly) return Number(a.createdAt || 0) - Number(b.createdAt || 0);
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (a.status !== "pending" && b.status === "pending") return 1;
        return Number(b.createdAt || 0) - Number(a.createdAt || 0);
      })
      .slice(0, limit);
    return items.map((j) => (includeRows ? { ...j } : { ...j, rows: undefined }));
  }

  public async getAgentPushJob(rawSchoolId: string, jobId: string, tenant?: TenantContext | null): Promise<any | null> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (this.isPostgres) {
      if (tenant) await this.migrateLegacyAgentQueueToTable(tenant);
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        `SELECT id, school_id, kind, semester_id, status, label, row_count, sent_count, failed_count, endpoint, note, error_message, created_by, rows_json, created_at, finished_at
         FROM dapodik_agent_queue
         WHERE school_id = $1 AND id = $2`,
        [schoolId, jobId]
      );
      if (res.rows.length === 0) return null;
      return this.mapAgentQueueRow(res.rows[0], true);
    }
    const job = this.localAgentPushQueue.get(jobId);
    if (!job || job.schoolId !== schoolId) return null;
    return { ...job };
  }

  public async finishAgentPushJob(
    rawSchoolId: string,
    jobId: string,
    update: {
      status: "done" | "partial" | "error";
      finishedAt: number;
      endpoint: string;
      sentCount: number;
      failedCount: number;
      note?: string;
      errorMessage?: string;
    }
  ): Promise<void> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      await pool.query(
        `UPDATE dapodik_agent_queue
         SET status = $3,
             finished_at = $4,
             endpoint = $5,
             sent_count = $6,
             failed_count = $7,
             note = $8,
             error_message = $9,
             rows_json = NULL
         WHERE school_id = $1 AND id = $2`,
        [
          schoolId,
          jobId,
          update.status,
          update.finishedAt,
          update.endpoint,
          update.sentCount,
          update.failedCount,
          update.note || null,
          update.errorMessage || null
        ]
      );
      return;
    }
    const existing = this.localAgentPushQueue.get(jobId);
    if (existing && existing.schoolId === schoolId) {
      this.localAgentPushQueue.set(jobId, {
        ...existing,
        ...update,
        rows: undefined
      });
    }
  }

  public async deleteAgentPushJob(rawSchoolId: string, jobId: string, tenant?: TenantContext | null): Promise<boolean> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    if (this.isPostgres) {
      if (tenant) await this.migrateLegacyAgentQueueToTable(tenant);
      const pool = await this.ensurePostgresReady();
      const res = await pool.query(
        "DELETE FROM dapodik_agent_queue WHERE school_id = $1 AND id = $2",
        [schoolId, jobId]
      );
      return (res.rowCount || 0) > 0;
    }
    const existing = this.localAgentPushQueue.get(jobId);
    if (!existing || existing.schoolId !== schoolId) return false;
    this.localAgentPushQueue.delete(jobId);
    return true;
  }

  public async deleteAgentPushJobsByKind(
    rawSchoolId: string,
    kind: "matev" | "nilai",
    semesterId?: string,
    tenant?: TenantContext | null
  ): Promise<number> {
    const schoolId = normalizeSchoolId(rawSchoolId);
    const cleanSem = String(semesterId || "").trim();
    if (this.isPostgres) {
      if (tenant) await this.migrateLegacyAgentQueueToTable(tenant);
      const pool = await this.ensurePostgresReady();
      const res = cleanSem
        ? await pool.query(
            "DELETE FROM dapodik_agent_queue WHERE school_id = $1 AND kind = $2 AND semester_id = $3",
            [schoolId, kind, cleanSem]
          )
        : await pool.query(
            "DELETE FROM dapodik_agent_queue WHERE school_id = $1 AND kind = $2",
            [schoolId, kind]
          );
      return res.rowCount || 0;
    }
    let deleted = 0;
    for (const [id, entry] of this.localAgentPushQueue.entries()) {
      if (entry.schoolId !== schoolId || entry.kind !== kind) continue;
      if (cleanSem && String(entry.semesterId || "").trim() !== cleanSem) continue;
      this.localAgentPushQueue.delete(id);
      deleted += 1;
    }
    return deleted;
  }

  public async upsertMasterMapel(entries: HarvestedMasterMapelInput[]): Promise<number> {
    if (!Array.isArray(entries) || entries.length === 0) return 0;
    const dedup = new Map<number, HarvestedMasterMapelInput>();
    for (const raw of entries) {
      const id = Number(raw?.mataPelajaranId);
      const nama = String(raw?.namaMapel || "").trim();
      if (!Number.isSafeInteger(id) || id <= 0 || !nama) continue;
      const existing = dedup.get(id);
      dedup.set(id, {
        mataPelajaranId: id,
        namaMapel: nama,
        kurikulumIdStr: String(raw?.kurikulumIdStr || existing?.kurikulumIdStr || "").trim(),
        jenjang: String(raw?.jenjang || existing?.jenjang || "").trim(),
        kelompokMapel: String(raw?.kelompokMapel || existing?.kelompokMapel || "").trim(),
        urutanRapor:
          typeof raw?.urutanRapor === "number" && Number.isFinite(raw.urutanRapor)
            ? Math.round(raw.urutanRapor)
            : (existing?.urutanRapor ?? null),
        isP5: Boolean(raw?.isP5 || existing?.isP5),
        isMulok: Boolean(raw?.isMulok || existing?.isMulok)
      });
    }
    if (dedup.size === 0) return 0;
    const list = Array.from(dedup.values());

    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const ids = list.map(e => e.mataPelajaranId);
      const namas = list.map(e => e.namaMapel);
      const kurikulums = list.map(e => e.kurikulumIdStr || null);
      const jenjangs = list.map(e => e.jenjang || null);
      const kelompoks = list.map(e => e.kelompokMapel || null);
      const urutans = list.map(e => e.urutanRapor ?? null);
      const isP5s = list.map(e => Boolean(e.isP5));
      const isMuloks = list.map(e => Boolean(e.isMulok));

      await pool.query(
        `
        INSERT INTO master_mapel (
          mata_pelajaran_id,
          nama_mapel,
          kurikulum_id_str,
          jenjang,
          kelompok_mapel,
          urutan_rapor,
          is_p5,
          is_mulok,
          updated_at
        )
        SELECT * FROM UNNEST(
          $1::bigint[],
          $2::text[],
          $3::text[],
          $4::text[],
          $5::text[],
          $6::int[],
          $7::boolean[],
          $8::boolean[]
        ) AS t(mata_pelajaran_id, nama_mapel, kurikulum_id_str, jenjang, kelompok_mapel, urutan_rapor, is_p5, is_mulok),
        LATERAL (SELECT NOW()) AS ts(updated_at)
        ON CONFLICT (mata_pelajaran_id) DO UPDATE SET
          nama_mapel = EXCLUDED.nama_mapel,
          kurikulum_id_str = COALESCE(NULLIF(EXCLUDED.kurikulum_id_str, ''), master_mapel.kurikulum_id_str),
          jenjang = COALESCE(NULLIF(EXCLUDED.jenjang, ''), master_mapel.jenjang),
          kelompok_mapel = COALESCE(NULLIF(master_mapel.kelompok_mapel, ''), EXCLUDED.kelompok_mapel),
          urutan_rapor = COALESCE(master_mapel.urutan_rapor, EXCLUDED.urutan_rapor),
          is_p5 = master_mapel.is_p5 OR EXCLUDED.is_p5,
          is_mulok = master_mapel.is_mulok OR EXCLUDED.is_mulok,
          updated_at = NOW()
        `,
        [ids, namas, kurikulums, jenjangs, kelompoks, urutans, isP5s, isMuloks]
      );
      return list.length;
    }

    const now = Date.now();
    for (const e of list) {
      const prev = this.localMasterMapel.get(e.mataPelajaranId);
      this.localMasterMapel.set(e.mataPelajaranId, {
        mataPelajaranId: e.mataPelajaranId,
        namaMapel: e.namaMapel,
        kurikulumIdStr: e.kurikulumIdStr || prev?.kurikulumIdStr || "",
        jenjang: e.jenjang || prev?.jenjang || "",
        kelompokMapel: prev?.kelompokMapel || e.kelompokMapel || "",
        urutanRapor: prev?.urutanRapor ?? e.urutanRapor ?? null,
        isP5: Boolean(prev?.isP5 || e.isP5),
        isMulok: Boolean(prev?.isMulok || e.isMulok),
        updatedAt: now
      });
    }
    return list.length;
  }

  public async listMasterMapel(jenjang?: string): Promise<MasterMapelRecord[]> {
    const cleanJenjang = String(jenjang || "").trim();
    if (this.isPostgres) {
      const pool = await this.ensurePostgresReady();
      const res = cleanJenjang
        ? await pool.query(
            `SELECT mata_pelajaran_id, nama_mapel, kurikulum_id_str, jenjang, kelompok_mapel, urutan_rapor, is_p5, is_mulok, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_at_ms
             FROM master_mapel
             WHERE UPPER(COALESCE(jenjang, '')) = UPPER($1)
             ORDER BY COALESCE(urutan_rapor, 9999), mata_pelajaran_id ASC`,
            [cleanJenjang]
          )
        : await pool.query(
            `SELECT mata_pelajaran_id, nama_mapel, kurikulum_id_str, jenjang, kelompok_mapel, urutan_rapor, is_p5, is_mulok, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_at_ms
             FROM master_mapel
             ORDER BY COALESCE(urutan_rapor, 9999), mata_pelajaran_id ASC`
          );
      return res.rows.map((r: any) => ({
        mataPelajaranId: Number(r.mata_pelajaran_id),
        namaMapel: String(r.nama_mapel || ""),
        kurikulumIdStr: String(r.kurikulum_id_str || ""),
        jenjang: String(r.jenjang || ""),
        kelompokMapel: String(r.kelompok_mapel || ""),
        urutanRapor: r.urutan_rapor !== null && r.urutan_rapor !== undefined ? Number(r.urutan_rapor) : null,
        isP5: Boolean(r.is_p5),
        isMulok: Boolean(r.is_mulok),
        updatedAt: Number(r.updated_at_ms || Date.now())
      }));
    }
    const items = Array.from(this.localMasterMapel.values()).filter(
      item => !cleanJenjang || item.jenjang.toUpperCase() === cleanJenjang.toUpperCase()
    );
    items.sort((a, b) => (a.urutanRapor ?? 9999) - (b.urutanRapor ?? 9999) || a.mataPelajaranId - b.mataPelajaranId);
    return items;
  }
}
