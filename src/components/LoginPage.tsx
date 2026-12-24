import React, { useEffect, useState } from "react";
import { AuthRole, AuthSession } from "../types";
import { buildThemeStyleCss, getAppTheme, resolveValidThemeId } from "../utils/themes";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  PlusCircle,
  School,
  ShieldCheck,
  UserCheck
} from "lucide-react";

interface LoginPageProps {
  onLoginSuccess: (session: AuthSession) => void;
  isDarkMode?: boolean;
  selectedTheme?: string;
}

interface SchoolLookupInfo {
  schoolId: string;
  namaSekolah: string;
  jenisSekolah?: "Negeri" | "Swasta";
}

const LAST_NPSN_STORAGE_KEY = "raport_last_npsn";

const sanitizeSchoolCode = (raw: string): string =>
  raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");

export default function LoginPage({ onLoginSuccess, isDarkMode = false, selectedTheme }: LoginPageProps) {
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const resolvedThemeId = resolveValidThemeId(
    selectedTheme ||
      (() => {
        try {
          return localStorage.getItem("raport_theme");
        } catch {
          return null;
        }
      })()
  );
  const themeStyleCss = buildThemeStyleCss(getAppTheme(resolvedThemeId));

  // Login state
  const [schoolCode, setSchoolCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LAST_NPSN_STORAGE_KEY);
      return saved ? sanitizeSchoolCode(saved) : "";
    } catch {
      return "";
    }
  });
  const [lookupStatus, setLookupStatus] = useState<"idle" | "loading" | "found" | "not_found">("idle");
  const [lookedUpSchool, setLookedUpSchool] = useState<SchoolLookupInfo | null>(null);
  const [role, setRole] = useState<AuthRole>("admin");
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // School registration state
  const [regNpsn, setRegNpsn] = useState<string>("");
  const [regNamaSekolah, setRegNamaSekolah] = useState<string>("");
  const [regJenisSekolah, setRegJenisSekolah] = useState<"Negeri" | "Swasta">("Negeri");
  const [regEmail, setRegEmail] = useState<string>("");
  const [regAdminPass, setRegAdminPass] = useState<string>("");
  const [regConfirmPass, setRegConfirmPass] = useState<string>("");
  const [showRegPassword, setShowRegPassword] = useState<boolean>(false);

  // First-run DEFAULT Admin bootstrap state
  const [defaultSetupRequired, setDefaultSetupRequired] = useState<boolean>(false);
  const [showBootstrapForm, setShowBootstrapForm] = useState<boolean>(false);
  const [bootstrapPass, setBootstrapPass] = useState<string>("");
  const [bootstrapConfirmPass, setBootstrapConfirmPass] = useState<string>("");
  const [showBootstrapPass, setShowBootstrapPass] = useState<boolean>(false);

  const checkDefaultSetupStatus = async (npsnCandidate?: string) => {
    try {
      const q = npsnCandidate ? `?npsn=${encodeURIComponent(npsnCandidate)}` : "";
      const res = await fetch(`/api/auth/setup-status${q}`);
      const data = await res.json().catch(() => null);
      const needed = Boolean(data?.defaultSetupRequired);
      setDefaultSetupRequired(needed);
      if (needed && sanitizeSchoolCode(npsnCandidate || schoolCode) === "DEFAULT") {
        setShowBootstrapForm(true);
      }
    } catch {
      // Ignore setup status check failure
    }
  };

  const performSchoolLookup = async (rawCode: string) => {
    const clean = sanitizeSchoolCode(rawCode);
    if (clean.length < 4) {
      setLookupStatus("idle");
      setLookedUpSchool(null);
      return;
    }
    setLookupStatus("loading");
    try {
      const res = await fetch(`/api/schools/lookup?npsn=${encodeURIComponent(clean)}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status === "success" && data?.school) {
        setLookedUpSchool(data.school);
        setLookupStatus("found");
        if (clean === "DEFAULT") {
          void checkDefaultSetupStatus("DEFAULT");
        }
      } else {
        setLookedUpSchool(null);
        setLookupStatus("not_found");
      }
    } catch {
      setLookedUpSchool(null);
      setLookupStatus("idle");
    }
  };

  useEffect(() => {
    if (authMode === "login") {
      void checkDefaultSetupStatus(schoolCode || "DEFAULT");
      if (schoolCode.length >= 4) {
        void performSchoolLookup(schoolCode);
      }
    }
    // Run initial lookup on mount or when returning to login mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authMode]);

  const handleModeSwitch = (nextMode: "login" | "register") => {
    setAuthMode(nextMode);
    setShowBootstrapForm(false);
    setErrorMsg(null);
  };

  const handleRoleSwitch = (nextRole: AuthRole) => {
    setRole(nextRole);
    setUsername("");
    setPassword("");
    setShowBootstrapForm(false);
    setErrorMsg(null);
  };

  const persistLastSchoolCode = (code: string) => {
    try {
      if (code) localStorage.setItem(LAST_NPSN_STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSchool = sanitizeSchoolCode(schoolCode);
    if (cleanSchool.length < 4) {
      setErrorMsg("NPSN / Kode Sekolah wajib diisi (minimal 4 karakter). Klik 'Gunakan DEFAULT' jika menggunakan ruang utama.");
      return;
    }
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMsg(
        role === "admin"
          ? "Masukkan username Admin dan kata sandi terlebih dahulu."
          : role === "murid"
          ? "Masukkan NISN sebagai username dan kata sandi terlebih dahulu."
          : "Masukkan NIP / NUPTK / NIK dan kata sandi terlebih dahulu."
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolId: cleanSchool,
          role,
          username: cleanUser,
          password
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status !== "success" || !data?.token || !data?.user) {
        if (data?.code === "ADMIN_SETUP_REQUIRED") {
          setDefaultSetupRequired(true);
          setShowBootstrapForm(true);
        }
        setErrorMsg(data?.message || `Gagal masuk (HTTP ${res.status}). Periksa kembali data login Anda.`);
        return;
      }
      persistLastSchoolCode(data.user.schoolId || cleanSchool);
      onLoginSuccess({ token: data.token, user: data.user });
    } catch {
      setErrorMsg("Tidak dapat terhubung ke server aplikasi. Periksa koneksi jaringan Anda.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBootstrapAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPass = bootstrapPass.trim();
    if (cleanPass.length < 6) {
      setErrorMsg("Kata sandi Admin awal minimal 6 karakter.");
      return;
    }
    if (cleanPass !== bootstrapConfirmPass.trim()) {
      setErrorMsg("Konfirmasi kata sandi Admin awal tidak cocok.");
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/bootstrap-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolId: "DEFAULT",
          adminPassword: cleanPass
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status !== "success" || !data?.token || !data?.user) {
        setErrorMsg(data?.message || `Gagal menyimpan kata sandi Admin awal (HTTP ${res.status}).`);
        return;
      }
      setDefaultSetupRequired(false);
      setShowBootstrapForm(false);
      persistLastSchoolCode(data.user.schoolId || "DEFAULT");
      onLoginSuccess({ token: data.token, user: data.user });
    } catch {
      setErrorMsg("Tidak dapat terhubung ke server untuk membuat kata sandi Admin awal.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    const cleanSchool = sanitizeSchoolCode(schoolCode);
    setIsGoogleLoading(true);
    setErrorMsg(null);
    try {
      const { googleAppSignIn } = await import("../googleAuth");
      const { idToken } = await googleAppSignIn();
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          schoolId: cleanSchool.length >= 4 ? cleanSchool : undefined
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status !== "success" || !data?.token || !data?.user) {
        setErrorMsg(
          data?.message ||
            "Akun Google tidak dapat diverifikasi atau belum terdaftar pada Profil Sekolah / Data Guru."
        );
        return;
      }
      if (data.user.schoolId) {
        persistLastSchoolCode(data.user.schoolId);
      }
      onLoginSuccess({ token: data.token, user: data.user });
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user") {
        setErrorMsg("Jendela masuk Google ditutup sebelum selesai.");
      } else if (code === "auth/popup-blocked") {
        setErrorMsg("Browser memblokir popup masuk Google. Izinkan popup untuk melanjutkan.");
      } else {
        setErrorMsg(err?.message || "Gagal masuk melalui akun Google.");
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNpsn = sanitizeSchoolCode(regNpsn);
    const cleanNama = regNamaSekolah.trim().toUpperCase();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPass = regAdminPass.trim();

    if (cleanNpsn.length < 4 || cleanNpsn.length > 24) {
      setErrorMsg("NPSN / Kode Sekolah harus 4–24 karakter huruf atau angka tanpa spasi.");
      return;
    }
    if (cleanNama.length < 3) {
      setErrorMsg("Nama Sekolah minimal 3 karakter.");
      return;
    }
    if (/[<>]/.test(cleanNama)) {
      setErrorMsg("Nama Sekolah tidak boleh mengandung karakter < atau >.");
      return;
    }
    if (cleanPass.length < 6) {
      setErrorMsg("Kata sandi Admin sekolah minimal 6 karakter.");
      return;
    }
    if (cleanPass !== regConfirmPass.trim()) {
      setErrorMsg("Konfirmasi kata sandi Admin tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/schools/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          npsn: cleanNpsn,
          namaSekolah: cleanNama,
          jenisSekolah: regJenisSekolah,
          email: cleanEmail,
          adminPassword: cleanPass
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status !== "success" || !data?.token || !data?.user) {
        setErrorMsg(data?.message || `Gagal mendaftarkan sekolah (HTTP ${res.status}).`);
        return;
      }
      persistLastSchoolCode(data.user.schoolId || cleanNpsn);
      onLoginSuccess({ token: data.token, user: data.user });
    } catch {
      setErrorMsg("Tidak dapat terhubung ke server untuk mendaftarkan sekolah.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBusy = isSubmitting || isGoogleLoading;

  return (
    <div
      className={`min-h-screen w-full flex items-center justify-center p-4 sm:p-6 font-sans app-themed-canvas ${
        isDarkMode ? "dark bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      <style>{themeStyleCss}</style>
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="h-1.5 w-full app-themed-accent-bar" />
        <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Institutional Context Panel */}
        <div className="lg:col-span-5 app-themed-sidebar text-slate-100 p-7 sm:p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/70">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg app-themed-logo flex items-center justify-center text-white font-display font-extrabold text-lg shadow-sm">
                R
              </div>
              <div>
                <h1 className="font-display font-bold text-base text-white tracking-tight">
                  RaportMerdeka SD
                </h1>
                <p className="text-[11px] font-mono text-indigo-300 uppercase tracking-wider">
                  Platform Multi-Sekolah
                </p>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <h2 className="font-display font-bold text-xl leading-snug text-white">
                Portal Pengolahan Nilai &amp; Cetak Rapor Sekolah Dasar
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Setiap sekolah memiliki ruang data terpisah berdasarkan NPSN / Kode Sekolah. Masuk dengan kode sekolah Anda atau daftarkan sekolah baru dalam hitungan detik.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-200">Akses Administrator Sekolah</p>
                <p className="text-[11px] text-slate-400">
                  Pengaturan profil sekolah, data guru, manajemen rombel, dan sinkronisasi Dapodik.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <GraduationCap className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-200">Akses Guru &amp; Wali Kelas</p>
                <p className="text-[11px] text-slate-400">
                  Masuk menggunakan NPSN sekolah beserta NIP, NUPTK, atau NIK untuk input nilai &amp; cetak rapor.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-200">Akses Murid</p>
                <p className="text-[11px] text-slate-400">
                  Masuk menggunakan NPSN sekolah dan NISN untuk melihat Raport, Leger Nilai, dan Kelulusan &amp; Ijazah (Kelas VI).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Login / Registration Panel */}
        <div className="lg:col-span-7 p-4 sm:p-9 flex flex-col justify-center bg-white">
          {/* Top Mode Switcher: Masuk Sekolah vs Daftarkan Sekolah Baru */}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-slate-100 border border-slate-200 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => handleModeSwitch("login")}
              disabled={isBusy}
              className={`min-w-0 flex items-center justify-center gap-1.5 py-1.5 sm:py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                authMode === "login"
                  ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <School className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="flex flex-col sm:flex-row sm:gap-1 leading-[1.15] text-left sm:text-center">
                <span>Masuk</span>
                <span>Sekolah</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("register")}
              disabled={isBusy}
              className={`min-w-0 flex items-center justify-center gap-1.5 py-1.5 sm:py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                authMode === "register"
                  ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="flex flex-col sm:flex-row sm:gap-1 leading-[1.15] text-left sm:text-center">
                <span>Daftarkan</span>
                <span>Sekolah Baru</span>
              </span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed font-medium">{errorMsg}</span>
            </div>
          )}

          {authMode === "login" ? (
            <>
              <div className="mb-4">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Masuk ke Aplikasi Sekolah
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {role === "murid"
                    ? "Masukkan NPSN sekolah dan NISN Anda untuk melihat hasil belajar."
                    : "Masukkan NPSN sekolah, pilih peran akun, lalu masukkan kredensial Anda."}
                </p>
              </div>

              {/* Role Switcher */}
              <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg mb-4">
                <button
                  type="button"
                  onClick={() => handleRoleSwitch("admin")}
                  disabled={isBusy}
                  className={`min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                    role === "admin"
                      ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="flex flex-col sm:flex-row sm:gap-1 leading-[1.15] text-left sm:text-center">
                    <span>Login</span>
                    <span>Admin</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleSwitch("guru")}
                  disabled={isBusy}
                  className={`min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                    role === "guru"
                      ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="flex flex-col sm:flex-row sm:gap-1 leading-[1.15] text-left sm:text-center">
                    <span>Login</span>
                    <span>Guru</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleSwitch("murid")}
                  disabled={isBusy}
                  className={`min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-2 px-1.5 sm:px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                    role === "murid"
                      ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="flex flex-col sm:flex-row sm:gap-1 leading-[1.15] text-left sm:text-center">
                    <span>Login</span>
                    <span>Murid</span>
                  </span>
                </button>
              </div>

              {showBootstrapForm ? (
                <form onSubmit={handleBootstrapAdminSubmit} className="space-y-3.5 p-4 rounded-xl bg-amber-50/70 border border-amber-200 mb-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold text-amber-950 uppercase tracking-wider">
                        Pengaturan Awal Admin Sekolah Utama (DEFAULT)
                      </h3>
                      <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                        Kata sandi Admin awal belum dikonfigurasi. Buat kata sandi Administrator baru (minimal 6 karakter) untuk mengaktifkan ruang <strong className="font-mono">DEFAULT</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBootstrapForm(false);
                        setErrorMsg(null);
                      }}
                      className="text-[11px] font-semibold text-amber-700 hover:underline shrink-0 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                        Kata Sandi Admin Baru *
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showBootstrapPass ? "text" : "password"}
                          required
                          minLength={6}
                          disabled={isBusy}
                          value={bootstrapPass}
                          onChange={(e) => setBootstrapPass(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-9 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-amber-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBootstrapPass((p) => !p)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                          aria-label={showBootstrapPass ? "Sembunyikan sandi" : "Tampilkan sandi"}
                        >
                          {showBootstrapPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                        Konfirmasi Kata Sandi *
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showBootstrapPass ? "text" : "password"}
                          required
                          minLength={6}
                          disabled={isBusy}
                          value={bootstrapConfirmPass}
                          onChange={(e) => setBootstrapConfirmPass(e.target.value)}
                          placeholder="Ulangi kata sandi"
                          className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-amber-600"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Menyimpan Kata Sandi Awal...
                      </>
                    ) : (
                      <>Simpan Kata Sandi &amp; Masuk sebagai Admin</>
                    )}
                  </button>
                </form>
              ) : (
              <form onSubmit={handleCredentialSubmit} className="space-y-3.5">
                {/* School NPSN / Kode Sekolah Field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="login-npsn"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      NPSN / Kode Sekolah *
                    </label>
                    {lookupStatus === "loading" && (
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Memeriksa...
                      </span>
                    )}
                    {lookupStatus === "found" && lookedUpSchool && (
                      <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 truncate max-w-[230px]">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        {lookedUpSchool.namaSekolah}
                      </span>
                    )}
                    {lookupStatus === "not_found" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegNpsn(schoolCode);
                          handleModeSwitch("register");
                        }}
                        className="text-[11px] text-amber-700 hover:underline font-semibold cursor-pointer"
                      >
                        Belum terdaftar? Daftarkan sekolah
                      </button>
                    )}
                  </div>
                  <div className="flex items-stretch gap-1.5 sm:gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-npsn"
                        type="text"
                        required
                        disabled={isBusy}
                        value={schoolCode}
                        onChange={(e) => {
                          const next = sanitizeSchoolCode(e.target.value);
                          setSchoolCode(next);
                          if (lookupStatus !== "idle") {
                            setLookupStatus("idle");
                            setLookedUpSchool(null);
                          }
                        }}
                        onBlur={() => {
                          void performSchoolLookup(schoolCode);
                        }}
                        placeholder="Masukkan NPSN atau kode DEFAULT"
                        className="w-full h-full pl-8 sm:pl-9 pr-2 sm:pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 font-mono uppercase"
                      />
                    </div>
                    {schoolCode !== "DEFAULT" && (
                      <button
                        id="login-use-default-btn"
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setSchoolCode("DEFAULT");
                          void performSchoolLookup("DEFAULT");
                        }}
                        className="px-2 sm:px-2.5 py-1 sm:py-2 text-[10px] sm:text-[11px] leading-[1.1] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg shrink-0 cursor-pointer flex flex-col sm:flex-row items-center justify-center sm:gap-1 text-center"
                        title="Isi kode sekolah utama DEFAULT"
                      >
                        <span>Gunakan</span>
                        <span>DEFAULT</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy || schoolCode.length < 4}
                      onClick={() => void performSchoolLookup(schoolCode)}
                      className="px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cek
                    </button>
                  </div>
                  {defaultSetupRequired && role === "admin" && schoolCode === "DEFAULT" && (
                    <button
                      type="button"
                      onClick={() => setShowBootstrapForm(true)}
                      className="mt-1.5 text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                    >
                      Admin sekolah utama belum memiliki sandi. Klik di sini untuk mengatur kata sandi awal →
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                  >
                    {role === "admin" ? "Username Admin" : role === "murid" ? "NISN Murid" : "NIP / NUPTK / NIK Guru"}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      required
                      disabled={isBusy}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={
                        role === "admin"
                          ? "Admin"
                          : role === "murid"
                          ? "Masukkan NISN Anda"
                          : "Masukkan NIP, NUPTK, atau NIK Anda"
                      }
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 font-mono"
                    />
                  </div>
                  {role === "guru" && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Guru non-Dapodik dapat masuk menggunakan <strong className="text-slate-700">NIK</strong> yang tercatat di Data Guru sekolah.
                    </p>
                  )}
                  {role === "murid" && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Username menggunakan <strong className="text-slate-700">NISN</strong> masing-masing murid.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      disabled={isBusy}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full pl-9 pr-10 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={isBusy}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Memverifikasi Akun...
                    </>
                  ) : (
                    <>Masuk sebagai {role === "admin" ? "Admin" : role === "murid" ? "Murid" : "Guru"}</>
                  )}
                </button>
              </form>
              )}

              {role !== "murid" && (
                <>
                  <div className="relative my-4">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-[11px] uppercase tracking-wider font-semibold">
                      <span className="bg-white px-3 text-slate-400">atau masuk melalui</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isBusy}
                    className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 disabled:bg-slate-100 text-slate-700 font-bold text-xs rounded-lg border border-slate-300 transition-colors flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isGoogleLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                        Menghubungkan ke Google...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                          />
                        </svg>
                        Masuk dengan Akun Google
                      </>
                    )}
                  </button>

                  <p className="mt-3 text-[11px] text-slate-400 text-center leading-relaxed">
                    Login Google hanya berlaku untuk email yang terdaftar pada <strong className="text-slate-600">Profil Sekolah</strong> atau <strong className="text-slate-600">Data Guru</strong> sekolah terkait.
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              <div className="mb-4">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Daftarkan Sekolah Baru
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Buat ruang kerja terpisah khusus untuk sekolah Anda menggunakan NPSN.
                </p>
              </div>

              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-npsn"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      NPSN / Kode Sekolah *
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-npsn"
                        type="text"
                        required
                        disabled={isBusy}
                        value={regNpsn}
                        onChange={(e) => setRegNpsn(sanitizeSchoolCode(e.target.value))}
                        placeholder="Misal: 20309999"
                        className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 font-mono uppercase"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-jenis"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Status Sekolah
                    </label>
                    <select
                      id="reg-jenis"
                      disabled={isBusy}
                      value={regJenisSekolah}
                      onChange={(e) => setRegJenisSekolah(e.target.value === "Swasta" ? "Swasta" : "Negeri")}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    >
                      <option value="Negeri">SD Negeri</option>
                      <option value="Swasta">SD Swasta</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-nama"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                  >
                    Nama Sekolah *
                  </label>
                  <div className="relative">
                    <School className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-nama"
                      type="text"
                      required
                      disabled={isBusy}
                      value={regNamaSekolah}
                      onChange={(e) => setRegNamaSekolah(e.target.value)}
                      placeholder="Contoh: SD NEGERI 1 NUSANTARA"
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                  >
                    Email Sekolah (Opsional)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-email"
                      type="email"
                      disabled={isBusy}
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="sekolah@contoh.sch.id (untuk Login Google Admin)"
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-pass"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Kata Sandi Admin *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-pass"
                        type={showRegPassword ? "text" : "password"}
                        required
                        minLength={6}
                        disabled={isBusy}
                        value={regAdminPass}
                        onChange={(e) => setRegAdminPass(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-9 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        disabled={isBusy}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                        aria-label={showRegPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-pass"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Konfirmasi Sandi *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-confirm-pass"
                        type={showRegPassword ? "text" : "password"}
                        required
                        minLength={6}
                        disabled={isBusy}
                        value={regConfirmPass}
                        onChange={(e) => setRegConfirmPass(e.target.value)}
                        placeholder="Ulangi kata sandi"
                        className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                  Setelah terdaftar, Admin dapat langsung masuk dengan username <strong className="font-mono text-slate-800">Admin</strong> dan kata sandi di atas, lalu melakukan sinkronisasi Dapodik atau menambah guru &amp; murid.
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Mendaftarkan Sekolah...
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-4 h-4" />
                      Daftarkan Sekolah &amp; Masuk
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
