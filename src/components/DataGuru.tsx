import React, { useState } from "react";
import { Guru, JenjangSekolah, Mapel, formatKelasLabel, getKelasListForJenjang, normalizeJenjang, normalizeKelasCode } from "../types";
import { Users, Plus, Edit2, Trash2, Check, X, Upload, Download, FileText, Server, RefreshCw, Play, CheckCircle, Database, AlertCircle, KeyRound, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import { showAlert, showConfirm } from "../utils/uiFeedback";
import { formatNamaGuru } from "../utils/nameFormatter";

interface DataGuruProps {
  guruList: Guru[];
  mapelList?: Mapel[];
  jenjang?: JenjangSekolah;
  onAdd: (guru: Omit<Guru, "id">) => void;
  onEdit: (guru: Guru) => void;
  onDelete: (id: string) => void;
  onBulkAdd?: (guru: Omit<Guru, "id">[]) => void;
  onResetAll?: () => void;
  onResetPassword?: (guru: Guru, customPassword?: string) => Promise<{ ok: boolean; message: string }>;
  isViewingArchive?: boolean;
}

export default function DataGuru({ guruList, mapelList = [], jenjang, onAdd, onEdit, onDelete, onBulkAdd, onResetAll, onResetPassword, isViewingArchive = false }: DataGuruProps) {
  const effectiveJenjang = normalizeJenjang(jenjang);
  const KELAS_OPTIONS = getKelasListForJenjang(effectiveJenjang);
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetTargetGuru, setResetTargetGuru] = useState<Guru | null>(null);
  const [customResetPassword, setCustomResetPassword] = useState<string>("");
  const [isResettingPass, setIsResettingPass] = useState<boolean>(false);
  const [resetModalError, setResetModalError] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [form, setForm] = useState<Omit<Guru, "id">>({
    nama: "",
    nip: "",
    nuptk: "",
    nik: "",
    email: "",
    jabatan: "Guru Kelas V",
    kelas: "V",
    paralel: "A",
    assignedKelasList: [],
    assignedMapelIds: []
  });

  const [editForm, setEditForm] = useState<Guru>({
    id: "",
    nama: "",
    nip: "",
    nuptk: "",
    nik: "",
    email: "",
    jabatan: "",
    kelas: "",
    paralel: "A",
    assignedKelasList: [],
    assignedMapelIds: []
  });

  const toggleKelasInList = (current: string[] | undefined, cls: string): string[] => {
    const set = new Set((current || []).map((c) => normalizeKelasCode(c)));
    if (set.has(cls)) {
      set.delete(cls);
    } else {
      set.add(cls);
    }
    return KELAS_OPTIONS.filter((c) => set.has(c));
  };

  const toggleMapelInList = (current: string[] | undefined, mapelId: string): string[] => {
    const set = new Set(current || []);
    if (set.has(mapelId)) {
      set.delete(mapelId);
    } else {
      set.add(mapelId);
    }
    return Array.from(set);
  };

  const downloadTemplate = () => {
    const header = ["Nama Lengkap", "NIP", "NUPTK", "NIK", "Email Google", "Jabatan", "Kelas", "Paralel", "Kelas Ampuan", "Mapel Ampuan"];
    const sample = [
      ["BUDI SANTOSO, S.Pd.", "198805122015031004", "4844766667130122", "3304011205880001", "budi.santoso@sekolah.id", "Guru Kelas I", "I", "A", "", ""],
      ["SITI AMINAH, S.Pd.", "-", "", "3304015506950002", "", "Guru PJOK Lintas Kelas", "-", "-", "I,II,III,IV,V,VI", "PJOK"]
    ];
    
    const ws = XLSX.utils.aoa_to_sheet([header, ...sample]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template Guru");
    XLSX.writeFile(wb, "Template_Data_Guru.xlsx");
  };

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewingArchive) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onerror = () => {
      showAlert("Gagal membaca file Excel. Pastikan file tidak rusak atau sedang dikunci aplikasi lain.", "error");
      e.target.value = "";
    };
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<any>(sheet);

        if (jsonData.length === 0) {
          showAlert("File Excel kosong atau format kolom tidak sesuai.", "warning");
          return;
        }

        const mappedGuruList: Omit<Guru, "id">[] = [];
        let skippedEmptyCount = 0;
        let skippedDupCount = 0;

        const normalizeGuruKelas = (val: string) => {
          const clean = val.trim().toUpperCase();
          if (clean === "-") return "-";
          const mapped = normalizeKelasCode(clean);
          return [...KELAS_OPTIONS, "-"].includes(mapped) ? mapped : "";
        };

        const seenNip = new Set(guruList.map(g => g.nip.trim()).filter(v => v && v !== "-"));
        const seenNuptk = new Set(guruList.map(g => (g.nuptk || "").trim()).filter(Boolean));
        const seenNik = new Set(guruList.map(g => (g.nik || "").trim()).filter(Boolean));

        jsonData.forEach((row: any) => {
          const namaGuruRaw = row["Nama Lengkap"] || row["Nama PTK"] || row["Nama"] || row["nama"] || "";
          const namaGuru = String(namaGuruRaw).trim();
          if (!namaGuru) {
            skippedEmptyCount++;
            return;
          }

          const rawJabatan = String(row["Jabatan"] || row["Jenis PTK"] || row["Tugas Tambahan"] || "Guru Kelas").trim() || "Guru Kelas";
          
          let kelas = "-";
          const paralelRaw = String(row["Paralel"] || row["paralel"] || "A").trim().toUpperCase();
          const paralel = ["A", "B", "C", "D", "-"].includes(paralelRaw) ? paralelRaw : "A";
          const explicitKelas = normalizeGuruKelas(String(row["Kelas"] || row["kelas"] || ""));
          if (explicitKelas) {
            kelas = explicitKelas;
          } else {
            const upperJabatan = rawJabatan.toUpperCase();
            // Match multi-jenjang Arabic numbers (1-12), TK/KB, or Roman numerals (I-XII)
            const numMatch = upperJabatan.match(/\b(1[0-2]|[1-9])\b/);
            if (numMatch) {
              const candidate = normalizeKelasCode(numMatch[1]);
              if (KELAS_OPTIONS.includes(candidate)) kelas = candidate;
            } else if (/\bTK\s*A\b/.test(upperJabatan) && KELAS_OPTIONS.includes("A")) {
              kelas = "A";
            } else if (/\bTK\s*B\b/.test(upperJabatan) && KELAS_OPTIONS.includes("B")) {
              kelas = "B";
            } else if (/\b(KB|PAUD|PLAYGROUP)\b/.test(upperJabatan) && KELAS_OPTIONS.includes("KB")) {
              kelas = "KB";
            } else {
              const romanMatch = upperJabatan.match(/\b(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/);
              if (romanMatch && KELAS_OPTIONS.includes(romanMatch[1])) {
                kelas = romanMatch[1];
              }
            }
          }

          const nipVal = String(row["NIP"] || row["nip"] || row["Nisn / Nip"] || "-").trim() || "-";
          const nuptkVal = String(row["NUPTK"] || row["nuptk"] || "").trim();
          const nikVal = String(row["NIK"] || row["nik"] || "").trim();

          if (
            (nipVal !== "-" && seenNip.has(nipVal)) ||
            (nuptkVal && seenNuptk.has(nuptkVal)) ||
            (nikVal && seenNik.has(nikVal))
          ) {
            skippedDupCount++;
            return;
          }
          if (nipVal !== "-") seenNip.add(nipVal);
          if (nuptkVal) seenNuptk.add(nuptkVal);
          if (nikVal) seenNik.add(nikVal);

          const rawAssignedKelas = String(row["Kelas Ampuan"] || row["kelas_ampuan"] || "").trim();
          const parsedAssignedKelas = rawAssignedKelas
            ? rawAssignedKelas
                .split(/[,;/]+/)
                .map((s) => normalizeGuruKelas(s))
                .filter((c) => c && c !== "-")
            : [];

          const rawAssignedMapel = String(row["Mapel Ampuan"] || row["mapel_ampuan"] || "").trim();
          const parsedAssignedMapelIds: string[] = [];
          if (rawAssignedMapel && mapelList.length > 0) {
            rawAssignedMapel
              .split(/[,;/]+/)
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean)
              .forEach((token) => {
                const matched = mapelList.find(
                  (m) =>
                    m.id.toLowerCase() === token ||
                    m.kode.toLowerCase() === token ||
                    m.nama.toLowerCase() === token
                );
                if (matched && !parsedAssignedMapelIds.includes(matched.id)) {
                  parsedAssignedMapelIds.push(matched.id);
                }
              });
          }

          const mapped: Omit<Guru, "id"> = {
            nama: formatNamaGuru(namaGuru),
            nip: nipVal,
            nuptk: nuptkVal,
            nik: nikVal,
            email: String(row["Email Google"] || row["Email"] || row["email"] || "").trim(),
            jabatan: rawJabatan,
            kelas,
            paralel,
            ...(parsedAssignedKelas.length > 0 ? { assignedKelasList: Array.from(new Set(parsedAssignedKelas)) } : {}),
            ...(parsedAssignedMapelIds.length > 0 ? { assignedMapelIds: parsedAssignedMapelIds } : {})
          };

          mappedGuruList.push(mapped);
        });

        if (mappedGuruList.length === 0) {
          showAlert(`Tidak ada data baru yang dapat diimpor (${skippedDupCount} duplikat, ${skippedEmptyCount} baris kosong).`, "warning");
          return;
        }

        if (onBulkAdd) {
          onBulkAdd(mappedGuruList);
        } else {
          mappedGuruList.forEach(g => onAdd(g));
        }

        const extraNotes: string[] = [];
        if (skippedDupCount > 0) extraNotes.push(`${skippedDupCount} duplikat dilewati`);
        if (skippedEmptyCount > 0) extraNotes.push(`${skippedEmptyCount} baris tanpa nama dilewati`);
        showAlert(
          `Berhasil memproses ${mappedGuruList.length} data guru/PTK dari file Excel` +
          (extraNotes.length > 0 ? ` (${extraNotes.join(", ")}).` : "!"),
          "success"
        );
      } catch (err) {
        console.error("error importing excel", err);
        showAlert("Terjadi kesalahan saat mengurai file Excel.", "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanNip = form.nip.trim();
    const cleanNuptk = (form.nuptk || "").trim();
    const cleanNik = (form.nik || "").trim();
    const cleanEmail = (form.email || "").trim();

    if ((!cleanNip || cleanNip === "-") && !cleanNuptk && !cleanNik) {
      showAlert("Isi minimal salah satu identitas: NIP, NUPTK, atau NIK (bagi guru yang belum terdaftar di Dapodik).", "warning");
      return;
    }

    if (cleanNip && cleanNip !== "-") {
      const dup = guruList.find(g => g.nip.trim() === cleanNip);
      if (dup) {
        showAlert(`NIP "${cleanNip}" sudah terdaftar atas nama ${dup.nama}.`, "warning");
        return;
      }
    }
    if (cleanNuptk) {
      const dup = guruList.find(g => (g.nuptk || "").trim() === cleanNuptk);
      if (dup) {
        showAlert(`NUPTK "${cleanNuptk}" sudah terdaftar atas nama ${dup.nama}.`, "warning");
        return;
      }
    }
    if (cleanNik) {
      const dup = guruList.find(g => (g.nik || "").trim() === cleanNik);
      if (dup) {
        showAlert(`NIK "${cleanNik}" sudah terdaftar atas nama ${dup.nama}.`, "warning");
        return;
      }
    }
    onAdd({
      ...form,
      nama: formatNamaGuru(form.nama),
      nip: cleanNip || "-",
      nuptk: cleanNuptk,
      nik: cleanNik,
      email: cleanEmail,
      assignedKelasList: form.assignedKelasList && form.assignedKelasList.length > 0 ? form.assignedKelasList : undefined,
      assignedMapelIds: form.assignedMapelIds && form.assignedMapelIds.length > 0 ? form.assignedMapelIds : undefined
    });
    setForm({ nama: "", nip: "", nuptk: "", nik: "", email: "", jabatan: "Guru Kelas V", kelas: "V", paralel: "A", assignedKelasList: [], assignedMapelIds: [] });
    setIsAdding(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanNip = editForm.nip.trim();
    const cleanNuptk = (editForm.nuptk || "").trim();
    const cleanNik = (editForm.nik || "").trim();
    const cleanEmail = (editForm.email || "").trim();

    if ((!cleanNip || cleanNip === "-") && !cleanNuptk && !cleanNik) {
      showAlert("Isi minimal salah satu identitas: NIP, NUPTK, atau NIK.", "warning");
      return;
    }

    if (cleanNip && cleanNip !== "-") {
      const dup = guruList.find(g => g.id !== editForm.id && g.nip.trim() === cleanNip);
      if (dup) {
        showAlert(`NIP "${cleanNip}" sudah digunakan oleh ${dup.nama}.`, "warning");
        return;
      }
    }
    if (cleanNuptk) {
      const dup = guruList.find(g => g.id !== editForm.id && (g.nuptk || "").trim() === cleanNuptk);
      if (dup) {
        showAlert(`NUPTK "${cleanNuptk}" sudah digunakan oleh ${dup.nama}.`, "warning");
        return;
      }
    }
    if (cleanNik) {
      const dup = guruList.find(g => g.id !== editForm.id && (g.nik || "").trim() === cleanNik);
      if (dup) {
        showAlert(`NIK "${cleanNik}" sudah digunakan oleh ${dup.nama}.`, "warning");
        return;
      }
    }
    onEdit({
      ...editForm,
      nama: formatNamaGuru(editForm.nama),
      nip: cleanNip || "-",
      nuptk: cleanNuptk,
      nik: cleanNik,
      email: cleanEmail,
      assignedKelasList: editForm.assignedKelasList && editForm.assignedKelasList.length > 0 ? editForm.assignedKelasList : undefined,
      assignedMapelIds: editForm.assignedMapelIds && editForm.assignedMapelIds.length > 0 ? editForm.assignedMapelIds : undefined
    });
    setEditingId(null);
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive || !resetTargetGuru || !onResetPassword) return;
    const trimmedCustom = customResetPassword.trim();
    if (trimmedCustom && trimmedCustom.length < 6) {
      setResetModalError("Kata sandi sementara minimal 6 karakter (atau kosongkan untuk mereset ke sandi default sekolah).");
      return;
    }
    setIsResettingPass(true);
    setResetModalError(null);
    try {
      const result = await onResetPassword(resetTargetGuru, trimmedCustom || undefined);
      if (!result.ok) {
        setResetModalError(result.message);
        return;
      }
      setResetFeedback({ type: "success", message: result.message });
      setResetTargetGuru(null);
      setCustomResetPassword("");
    } catch {
      setResetModalError("Terjadi kesalahan saat mereset kata sandi akun guru.");
    } finally {
      setIsResettingPass(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Reset Password Guru Modal (Admin) */}
      {resetTargetGuru && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <form onSubmit={handleConfirmResetPassword} className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-amber-100 animate-fade-in text-slate-800 text-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 text-amber-700">
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center">
                  <KeyRound className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider font-display">Reset Password Akun Guru</h3>
                  <p className="text-[10px] text-slate-500 font-semibold">{resetTargetGuru.nama}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResettingPass}
                onClick={() => {
                  setResetTargetGuru(null);
                  setCustomResetPassword("");
                  setResetModalError(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-1">
              <div><strong className="text-slate-700">NIP/NUPTK/NIK:</strong> <span className="font-mono">{resetTargetGuru.nip !== "-" ? resetTargetGuru.nip : resetTargetGuru.nuptk || resetTargetGuru.nik || "-"}</span></div>
              <div><strong className="text-slate-700">Tugas:</strong> {resetTargetGuru.jabatan} {resetTargetGuru.kelas && resetTargetGuru.kelas !== "-" ? `(Kelas ${resetTargetGuru.kelas}${resetTargetGuru.paralel && resetTargetGuru.paralel !== "-" ? `-${resetTargetGuru.paralel}` : ""})` : ""}</div>
            </div>

            {resetModalError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-[11px] font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{resetModalError}</span>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                Password Baru (Opsional)
              </label>
              <input
                type="text"
                placeholder="Minimal 6 karakter (disarankan)"
                value={customResetPassword}
                onChange={e => setCustomResetPassword(e.target.value)}
                disabled={isResettingPass}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono bg-white outline-none focus:border-amber-500"
              />
              <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                Masukkan minimal 6 karakter untuk menetapkan kata sandi sementara guru, atau kosongkan untuk mereset ke sandi default sekolah.
              </p>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                disabled={isResettingPass}
                onClick={() => {
                  setResetTargetGuru(null);
                  setCustomResetPassword("");
                  setResetModalError(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isResettingPass}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-extrabold rounded-lg text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {isResettingPass ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset Password
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {confirmReset && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-rose-100 animate-fade-in text-slate-800 text-xs">
            <div className="flex items-center gap-3 text-rose-600 mb-4">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <h3 className="text-sm font-black uppercase tracking-wider font-display">Konfirmasi Reset Seluruh Data Guru</h3>
            </div>
            
            <p className="text-xs text-slate-600 leading-relaxed font-semibold">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-extrabold">seluruh data PTK / Guru Wali Kelas ({guruList.length} guru)</strong> secara permanen?
            </p>
            
            <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-[10px] text-rose-900 leading-normal font-sans">
              <strong>PENTING:</strong> Tindakan ini akan mengosongkan penugasan wali kelas dari semua rombongan belajar. Tindakan ini tidak dapat dibatalkan!
            </div>

            <div className="flex gap-2 justify-end mt-5 font-sans">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-all cursor-pointer"
              >
                Batalkan
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onResetAll) onResetAll();
                  setConfirmReset(false);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-lg text-xs shadow-md transition-all cursor-pointer"
              >
                Ya, Hapus Semua !
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Importer Panel */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4 no-print">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 pb-3 gap-2">
          <div>
            <div className="flex items-center gap-2 text-emerald-600">
              <Upload className="w-5 h-5" />
              <span className="text-[10px] uppercase font-bold tracking-widest bg-emerald-50 px-2 py-0.5 rounded text-emerald-700 font-mono">Impor Data PTK / Wali Kelas</span>
            </div>
            <h3 className="text-sm font-bold text-slate-800 font-display mt-1">Unggah PTK Spreadsheet Unduhan Dapodik</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">Unggah lembar kerja Excel (.XLS / .XLSX) yang diekspor dari aplikasi Dapodik PTK Sekolah Anda.</p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="text-slate-500 hover:text-slate-800 font-bold px-3 py-1.5 rounded text-[10px] flex items-center gap-1.5 border border-slate-200 hover:border-slate-300 bg-slate-50 transition-all cursor-pointer shadow-xs whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Unduh Templat Excel
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-8">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Sistem akan mendeteksi otomatis kolom <strong className="text-slate-700">Nama Lengkap, NIP, Jabatan, Kelas dsb</strong> dan memetakannya dengan aman ke database lokal. Wali/Guru kelas yang belum terdaftar di Dapodik dapat ditambahkan atau diubah secara manual di tabel di bawah.
            </p>
          </div>
          <div className="md:col-span-4">
            {isViewingArchive ? (
              <div className="w-full bg-amber-50 border border-amber-200 text-amber-800 font-bold px-3 py-2.5 rounded text-xs text-center">
                Impor Dinonaktifkan (Mode Baca Arsip)
              </div>
            ) : (
              <label className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-3 py-2.5 rounded text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm">
                <Upload className="w-4 h-4 text-white" /> Pilih Berkas Excel PTK
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={handleExcelImport}
                />
              </label>
            )}
          </div>
        </div>
      </div>

      <div id="data-guru" className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50/50">
          <div>
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2 font-display">
              <Users className="w-4 h-4 text-indigo-600" />
              Manajemen Data Pendidik (Guru)
            </h2>
            <p className="text-[10px] text-slate-500">Daftar Pendidik, Kepala Sekolah, Guru Mapel &amp; Wali Kelas Aktif</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            {!isViewingArchive && onResetAll && guruList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all border border-rose-200 hover:border-rose-300 uppercase tracking-wider text-[10px]"
                title="Hapus Seluruh Data PTK"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" /> Kosongkan Data
              </button>
            )}

            {/* Excel Download Template Button */}
            <button
              onClick={downloadTemplate}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all border border-slate-200 hover:border-slate-300"
              title="Unduh Template Excel"
            >
              <Download className="w-3.5 h-3.5" /> Unduh Template
            </button>

            {/* Excel Upload File Input Box */}
            {!isViewingArchive && (
              <label className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-black px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all border border-indigo-200 hover:border-indigo-300">
                <Upload className="w-3.5 h-3.5" /> Impor Excel
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={handleExcelImport}
                />
              </label>
            )}

            {!isViewingArchive && !isAdding && (
              <button
                id="add-guru-btn"
                onClick={() => setIsAdding(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer transition-all uppercase tracking-wider text-[10px]"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Guru
              </button>
            )}
          </div>
        </div>

      <div className="p-4 space-y-4">
        {isViewingArchive && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Sedang melihat arsip periode lalu (Mode Baca). Penambahan, pengeditan, penghapusan, dan reset kata sandi guru dinonaktifkan.</span>
          </div>
        )}
        {resetFeedback && (
          <div className={`p-3 rounded-lg border flex items-center justify-between gap-2 text-xs font-semibold ${
            resetFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}>
            <div className="flex items-center gap-2">
              {resetFeedback.type === "success" ? <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />}
              <span>{resetFeedback.message}</span>
            </div>
            <button type="button" onClick={() => setResetFeedback(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {/* Form Tambah Guru */}
        {isAdding && (
          <form id="add-guru-form" onSubmit={handleAddSubmit} className="bg-indigo-50/50 rounded-xl p-4 border border-indigo-100/70 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-indigo-900 text-[11px] uppercase tracking-wider">Tambah Guru Baru</span>
              <button type="button" onClick={() => setIsAdding(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Lengkap &amp; Gelar</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ALIF HABIBU, S.Pd."
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                    value={form.nama}
                    onChange={e => setForm({ ...form, nama: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">NIP (Opsional jika non-ASN)</label>
                  <input
                    type="text"
                    placeholder="e.g. 199408122020121002"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500 font-mono"
                    value={form.nip}
                    onChange={e => setForm({ ...form, nip: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">NUPTK</label>
                  <input
                    type="text"
                    placeholder="16 digit NUPTK (opsional)"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500 font-mono"
                    value={form.nuptk || ""}
                    onChange={e => setForm({ ...form, nuptk: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">NIK (Login Non-Dapodik)</label>
                  <input
                    type="text"
                    placeholder="16 digit NIK KTP"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500 font-mono"
                    value={form.nik || ""}
                    onChange={e => setForm({ ...form, nik: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Email Akun Google</label>
                  <input
                    type="email"
                    placeholder="guru@sekolah.id (opsional)"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                    value={form.email || ""}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jabatan Tugas</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Guru Kelas V"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                    value={form.jabatan}
                    onChange={e => setForm({ ...form, jabatan: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kelas Diampu</label>
                  <select
                    className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                    value={form.kelas}
                    onChange={e => setForm({ ...form, kelas: e.target.value })}
                  >
                    <option value="-">Tidak Ada (Mapel/Kepsek)</option>
                    {KELAS_OPTIONS.map(k => (
                      <option key={k} value={k}>{formatKelasLabel(k, effectiveJenjang)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kelas Paralel</label>
                  <select
                    className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-indigo-500"
                    value={form.paralel || "A"}
                    onChange={e => setForm({ ...form, paralel: e.target.value })}
                  >
                    {["A", "B", "C", "D", "-"].map(p => (
                      <option key={p} value={p}>{p === "-" ? "Tidak Ada / All" : `Paralel ${p}`}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Multi-Kelas & Multi-Mapel Assignment for Guru Mapel (PJOK / PAI / B.Inggris) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-indigo-100">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-bold text-slate-600 uppercase">
                      Kelas Ampuan Lintas Jenjang (Opsional — Guru Mapel)
                    </label>
                    {(form.assignedKelasList?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, assignedKelasList: [] })}
                        className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {KELAS_OPTIONS.map((k) => {
                      const active = (form.assignedKelasList || []).includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() =>
                            setForm({ ...form, assignedKelasList: toggleKelasInList(form.assignedKelasList, k) })
                          }
                          className={`px-2.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                            active
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300"
                          }`}
                        >
                          Kelas {k}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {mapelList.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-slate-600 uppercase">
                        Mapel Ampuan Spesifik (Kosong = Semua Mapel)
                      </label>
                      {(form.assignedMapelIds?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, assignedMapelIds: [] })}
                          className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                        >
                          Semua Mapel
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {mapelList.map((m) => {
                        const active = (form.assignedMapelIds || []).includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setForm({ ...form, assignedMapelIds: toggleMapelInList(form.assignedMapelIds, m.id) })
                            }
                            className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                              active
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300"
                            }`}
                            title={m.nama}
                          >
                            {m.kode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

            <div className="flex justify-end gap-2">
              <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-1.5 rounded cursor-pointer">
                Simpan Guru
              </button>
            </div>
          </form>
        )}

        {/* Tabel List Guru */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Nama Guru</th>
                <th className="px-4 py-2.5 font-mono">NIP / NUPTK / NIK</th>
                <th className="px-4 py-2.5">Jabatan</th>
                <th className="px-4 py-2.5 text-center">Kelas</th>
                <th className="px-4 py-2.5 text-right pr-6">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {guruList.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data pendidik/guru. Klik <span className="font-bold text-slate-600">Tambah Guru</span> atau impor melalui Excel / Sinkronisasi Dapodik.
                  </td>
                </tr>
              )}
              {guruList.map(guru => (
                <tr key={guru.id} className="hover:bg-slate-50/50 transition-all">
                  {editingId === guru.id ? (
                    <td colSpan={5} className="p-3 bg-amber-50/40">
                      <form onSubmit={handleEditSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                        <div className="col-span-1">
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">Nama</label>
                          <input
                            type="text"
                            required
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                            value={editForm.nama}
                            onChange={e => setEditForm({ ...editForm, nama: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">NIP</label>
                          <input
                            type="text"
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs font-mono"
                            value={editForm.nip}
                            onChange={e => setEditForm({ ...editForm, nip: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">NUPTK</label>
                          <input
                            type="text"
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs font-mono"
                            value={editForm.nuptk || ""}
                            onChange={e => setEditForm({ ...editForm, nuptk: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">NIK</label>
                          <input
                            type="text"
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs font-mono"
                            value={editForm.nik || ""}
                            onChange={e => setEditForm({ ...editForm, nik: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">Email Google</label>
                          <input
                            type="email"
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                            value={editForm.email || ""}
                            onChange={e => setEditForm({ ...editForm, email: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">Jabatan</label>
                          <input
                            type="text"
                            required
                            className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                            value={editForm.jabatan}
                            onChange={e => setEditForm({ ...editForm, jabatan: e.target.value })}
                          />
                        </div>
                        <div className="flex gap-2 items-center col-span-1 md:col-span-2">
                          <div className="flex-1">
                            <label className="block text-[10px] font-bold text-slate-500 uppercase">Kelas</label>
                            <select
                              className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                              value={editForm.kelas}
                              onChange={e => setEditForm({ ...editForm, kelas: e.target.value })}
                            >
                              <option value="-">Tidak Ada (Mapel/Kepsek)</option>
                              {KELAS_OPTIONS.map(k => (
                                <option key={k} value={k}>{formatKelasLabel(k, effectiveJenjang)}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex-1">
                            <label className="block text-[10px] font-bold text-slate-500 uppercase">Paralel</label>
                            <select
                              className="w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                              value={editForm.paralel || "A"}
                              onChange={e => setEditForm({ ...editForm, paralel: e.target.value })}
                            >
                              {["A", "B", "C", "D", "-"].map(p => (
                                <option key={p} value={p}>{p === "-" ? "Tidak Ada" : `Paralel ${p}`}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex gap-1 pt-4">
                            <button type="submit" className="bg-emerald-600 text-white p-1.5 rounded hover:bg-emerald-700 cursor-pointer" title="Simpan">
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => setEditingId(null)} className="bg-slate-500 text-white p-1.5 rounded hover:bg-slate-600 cursor-pointer" title="Batal">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="col-span-1 md:col-span-4 grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-amber-200/70">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-bold text-slate-600 uppercase">Kelas Ampuan Lintas Jenjang</span>
                              {(editForm.assignedKelasList?.length || 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setEditForm({ ...editForm, assignedKelasList: [] })}
                                  className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                                >
                                  Kosongkan
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {KELAS_OPTIONS.map((k) => {
                                const active = (editForm.assignedKelasList || []).includes(k);
                                return (
                                  <button
                                    key={k}
                                    type="button"
                                    onClick={() =>
                                      setEditForm({
                                        ...editForm,
                                        assignedKelasList: toggleKelasInList(editForm.assignedKelasList, k)
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                      active
                                        ? "bg-indigo-600 text-white border-indigo-600"
                                        : "bg-white text-slate-600 border-slate-300"
                                    }`}
                                  >
                                    Kls {k}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          {mapelList.length > 0 && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[10px] font-bold text-slate-600 uppercase">Mapel Ampuan Spesifik</span>
                                {(editForm.assignedMapelIds?.length || 0) > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setEditForm({ ...editForm, assignedMapelIds: [] })}
                                    className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                                  >
                                    Semua Mapel
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {mapelList.map((m) => {
                                  const active = (editForm.assignedMapelIds || []).includes(m.id);
                                  return (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() =>
                                        setEditForm({
                                          ...editForm,
                                          assignedMapelIds: toggleMapelInList(editForm.assignedMapelIds, m.id)
                                        })
                                      }
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                        active
                                          ? "bg-emerald-600 text-white border-emerald-600"
                                          : "bg-white text-slate-600 border-slate-300"
                                      }`}
                                      title={m.nama}
                                    >
                                      {m.kode}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </form>
                    </td>
                  ) : (
                    <>
                      <td className="px-4 py-3 text-slate-800 font-bold">
                        <div>{formatNamaGuru(guru.nama)}</div>
                        {guru.email && (
                          <div className="text-[10px] font-normal text-indigo-600 font-mono">{guru.email}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 space-y-0.5">
                        <div>NIP: {guru.nip || "-"}</div>
                        {guru.nuptk && <div className="text-[10px] text-slate-500">NUPTK: {guru.nuptk}</div>}
                        {guru.nik && <div className="text-[10px] text-emerald-700">NIK: {guru.nik}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{guru.jabatan}</td>
                      <td className="px-4 py-3 text-center space-y-1">
                        <div>
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-semibold rounded text-[10px]">
                            Kelas {guru.kelas}{guru.paralel && guru.paralel !== "-" ? `-${guru.paralel}` : ""}
                          </span>
                        </div>
                        {guru.assignedKelasList && guru.assignedKelasList.length > 0 && (
                          <div className="text-[10px] font-semibold text-indigo-700">
                            Lintas: {guru.assignedKelasList.join(", ")}
                          </div>
                        )}
                        {guru.assignedMapelIds && guru.assignedMapelIds.length > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            Mapel: {guru.assignedMapelIds.map((id) => mapelList.find((m) => m.id === id)?.kode || id).join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right pr-6 whitespace-nowrap">
                        {isViewingArchive ? (
                          <span className="inline-flex px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            Mode Baca
                          </span>
                        ) : (
                          <div className="inline-flex flex-col items-end space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditForm({
                                  nuptk: "",
                                  nik: "",
                                  email: "",
                                  assignedKelasList: [],
                                  assignedMapelIds: [],
                                  ...guru
                                });
                                setEditingId(guru.id);
                              }}
                              className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer inline-flex items-center hover:underline"
                            >
                              <Edit2 className="w-3 h-3 mr-1" /> Edit
                            </button>
                            {onResetPassword && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTargetGuru(guru);
                                  setCustomResetPassword("");
                                  setResetModalError(null);
                                }}
                                className="text-amber-600 hover:text-amber-800 font-bold cursor-pointer inline-flex items-center hover:underline"
                                title="Reset kata sandi login akun guru ini"
                              >
                                <KeyRound className="w-3 h-3 mr-1" /> Reset Password
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                if (await showConfirm(`Hapus guru ${guru.nama}?`, { title: "Hapus Data Guru", confirmLabel: "Hapus", danger: true })) {
                                  onDelete(guru.id);
                                }
                              }}
                              className="text-red-600 hover:text-red-800 font-bold cursor-pointer inline-flex items-center hover:underline"
                            >
                              <Trash2 className="w-3 h-3 mr-1" /> Hapus
                            </button>
                          </div>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
);
}
