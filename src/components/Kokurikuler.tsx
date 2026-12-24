import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Siswa,
  SiswaEkstraMap,
  KokurikulerConfig,
  KokurikulerCaraPelaksanaan,
  KokurikulerTemaItem,
  sortSiswaByName
} from "../types";
import {
  Award,
  Sparkles,
  AlertTriangle,
  Flame,
  CheckCircle2,
  BookmarkCheck,
  Plus,
  Trash2,
  Edit2,
  X,
  Check,
  Eye,
  ListChecks,
  ChevronDown
} from "lucide-react";
import { showAlert, showConfirm } from "../utils/uiFeedback";

type KokurikulerConfigKey =
  | "dimsByKelas"
  | "kaihByKelas"
  | "caraByKelas"
  | "selectedTemaIdsByKelas"
  | "selectedTemaG7ByKelas"
  | "customTemasByKelas"
  | "caraLainnyaTemasByKelas"
  | "temaDimensiByKelas";

interface KokurikulerProps {
  siswaList: Siswa[];
  siswaEkstra: SiswaEkstraMap;
  kokurikulerConfig?: KokurikulerConfig;
  onUpdateKokurikulerConfig?: (kelasKey: string, type: KokurikulerConfigKey, values: any) => void;
  onUpdateSiswaEkstra: (keyOrObject: any, value?: string) => void;
  selectedClassAndParalel: { kelas: string; paralel: string };
  isViewingArchive?: boolean;
}

export const CARA_PELAKSANAAN_OPTIONS: KokurikulerCaraPelaksanaan[] = [
  "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
  "Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH)",
  "Cara Lainnya"
];

// 8 Dimensi Profil Lulusan (Standar Kelulusan)
export const DIMENSI_ITEMS = [
  { id: "dim_0", label: "Keimanan dan ketakwaan terhadap Tuhan Yang Maha Esa", short: "Keimanan" },
  { id: "dim_1", label: "Kewargaan", short: "Kewargaan" },
  { id: "dim_2", label: "Penalaran kritis", short: "Penalaran Kritis" },
  { id: "dim_3", label: "Kreativitas", short: "Kreativitas" },
  { id: "dim_4", label: "Kolaborasi", short: "Kolaborasi" },
  { id: "dim_5", label: "Kemandirian", short: "Kemandirian" },
  { id: "dim_6", label: "Kesehatan", short: "Kesehatan" },
  { id: "dim_7", label: "Komunikasi", short: "Komunikasi" }
];

// 7KAIH (7 Kebiasaan Anak Indonesia Hebat)
export const KAIH_ITEMS = [
  { id: "kaih_0", label: "Bangun pagi", short: "Bangun Pagi" },
  { id: "kaih_1", label: "Beribadah", short: "Beribadah" },
  { id: "kaih_2", label: "Berolahraga", short: "Berolahraga" },
  { id: "kaih_3", label: "Makan sehat dan bergizi", short: "Makan Sehat" },
  { id: "kaih_4", label: "Gemar belajar", short: "Gemar Belajar" },
  { id: "kaih_5", label: "Bermasyarakat", short: "Bermasyarakat" },
  { id: "kaih_6", label: "Tidur cepat", short: "Tidur Cepat" }
];

// Default Tema Kokurikuler — Pembelajaran Kolaboratif Lintas Disiplin Ilmu
export const DEFAULT_TEMA_KOLABORATIF: KokurikulerTemaItem[] = [
  {
    id: "tema_ghb",
    tema: "Gaya Hidup Berkelanjutan",
    penjabaran: "melatih siswa peduli lingkungan lewat kebiasaan sehari-hari yang sederhana",
    contohKegiatan: "pemilahan sampah organik, kebun sekolah, ketahanan pangan, atau daur ulang barang bekas",
    dimensiLabel: "Kewargaan, Kemandirian"
  },
  {
    id: "tema_kl",
    tema: "Kearifan Lokal",
    penjabaran: "menumbuhkan rasa bangga terhadap budaya daerah sejak dini",
    contohKegiatan: "eksplorasi permainan tradisional, kuliner daerah, cerita rakyat, atau adat sekitar (misalnya konteks Jawa/Banyumasan)",
    dimensiLabel: "Kewargaan, Kreativitas"
  },
  {
    id: "tema_bti",
    tema: "Bhinneka Tunggal Ika",
    penjabaran: "mengajarkan toleransi dan penghargaan atas keberagaman",
    contohKegiatan: "toleransi, empati, inklusi teman berkebutuhan khusus, dan pengenalan keberagaman budaya",
    dimensiLabel: "Kewargaan, Komunikasi"
  },
  {
    id: "tema_bjr",
    tema: "Bangunlah Jiwa dan Raga",
    penjabaran: "fokus pada kesehatan fisik dan mental siswa",
    contohKegiatan: "kesehatan fisik dan mental, anti-perundungan, serta pola hidup bersih",
    dimensiLabel: "Kesehatan, Kemandirian"
  },
  {
    id: "tema_sd",
    tema: "Suara Demokrasi",
    penjabaran: "mengenalkan proses bermusyawarah dan pengambilan keputusan bersama",
    contohKegiatan: "simulasi musyawarah kelas, pemilihan ketua kelas/pengurus cilik, dan aturan bersama",
    dimensiLabel: "Kewargaan, Komunikasi"
  },
  {
    id: "tema_rt",
    tema: "Rekayasa dan Teknologi",
    penjabaran: "melatih penalaran kritis dan kreativitas lewat eksplorasi sains dan teknologi sederhana",
    contohKegiatan: "literasi digital, etika memakai gawai, atau alat bantu sederhana dari bahan bekas",
    dimensiLabel: "Penalaran Kritis, Kreativitas"
  },
  {
    id: "tema_kwu",
    tema: "Kewirausahaan",
    penjabaran: "menumbuhkan jiwa mandiri dan kreatif lewat pengalaman berwirausaha sederhana",
    contohKegiatan: "market day sederhana, kantin sehat versi siswa, atau kerajinan bernilai guna",
    dimensiLabel: "Kreativitas, Kemandirian"
  }
];

// Default Tema Kokurikuler/G7KAIH
export const DEFAULT_TEMA_G7KAIH: KokurikulerTemaItem[] = [
  {
    id: "g7_bangun_pagi",
    tema: "Bangun pagi",
    penjabaran: "melatih disiplin dan kesiapan harian (sering diarahkan di rentang 04.00-06.00)",
    contohKegiatan: "jurnal bergambar “jam bangunku” yang diisi siswa setiap pekan",
    dimensiLabel: "Bangun pagi"
  },
  {
    id: "g7_beribadah",
    tema: "Beribadah",
    penjabaran: "menguatkan nilai spiritual dan rasa syukur",
    contohKegiatan: "pojok refleksi spiritual singkat sebelum pelajaran dimulai",
    dimensiLabel: "Beribadah"
  },
  {
    id: "g7_berolahraga",
    tema: "Berolahraga",
    penjabaran: "menjaga kebugaran fisik dan kesehatan mental",
    contohKegiatan: "Senam Anak Indonesia Hebat setiap pagi sebelum masuk kelas",
    dimensiLabel: "Berolahraga"
  },
  {
    id: "g7_makan_sehat",
    tema: "Makan sehat dan bergizi",
    penjabaran: "mendukung tumbuh kembang dan daya tahan tubuh",
    contohKegiatan: "kelas gizi mini - mengenal makanan bergizi lewat kartu bergambar",
    dimensiLabel: "Makan sehat dan bergizi"
  },
  {
    id: "g7_gemar_belajar",
    tema: "Gemar belajar",
    penjabaran: "menumbuhkan rasa ingin tahu lewat membaca, bertanya, dan eksplorasi",
    contohKegiatan: "pojok baca kelas dengan tantangan membaca mingguan",
    dimensiLabel: "Gemar belajar"
  },
  {
    id: "g7_bermasyarakat",
    tema: "Bermasyarakat",
    penjabaran: "membangun empati, gotong royong, dan kepedulian sosial",
    contohKegiatan: "kunjungan singkat ke lingkungan sekitar sekolah, seperti Posyandu atau Balai Desa",
    dimensiLabel: "Bermasyarakat"
  },
  {
    id: "g7_tidur_cepat",
    tema: "Tidur cepat",
    penjabaran: "memastikan pemulihan tubuh dan otak optimal",
    contohKegiatan: "kampanye “malam tanpa gadget” lewat poster buatan siswa",
    dimensiLabel: "Tidur cepat"
  }
];

const G7_THEME_TO_KAIH_ID: Record<string, string> = {
  g7_bangun_pagi: "kaih_0",
  g7_beribadah: "kaih_1",
  g7_berolahraga: "kaih_2",
  g7_makan_sehat: "kaih_3",
  g7_gemar_belajar: "kaih_4",
  g7_bermasyarakat: "kaih_5",
  g7_tidur_cepat: "kaih_6"
};

const ALL_INDICATOR_ITEMS = [
  ...DIMENSI_ITEMS.map(d => ({ ...d, isKaih: false })),
  ...KAIH_ITEMS.map(k => ({ ...k, isKaih: true }))
];

const findIndicatorIdByLabel = (rawLabel: string): string | null => {
  const norm = rawLabel.trim().toLowerCase();
  if (!norm) return null;
  for (const d of DIMENSI_ITEMS) {
    if (d.id === norm || d.short.toLowerCase() === norm || d.label.toLowerCase() === norm) {
      return d.id;
    }
    if (norm.includes("keiman") && d.id === "dim_0") return d.id;
    if (norm.includes("kewarg") && d.id === "dim_1") return d.id;
    if (norm.includes("penalaran") && d.id === "dim_2") return d.id;
    if (norm.includes("kreativ") && d.id === "dim_3") return d.id;
    if (norm.includes("kolabor") && d.id === "dim_4") return d.id;
    if (norm.includes("kemandir") && d.id === "dim_5") return d.id;
    if (norm.includes("kesehat") && d.id === "dim_6") return d.id;
    if (norm.includes("komunik") && d.id === "dim_7") return d.id;
  }
  for (const k of KAIH_ITEMS) {
    if (k.id === norm || k.short.toLowerCase() === norm || k.label.toLowerCase() === norm) {
      return k.id;
    }
  }
  return null;
};

const parseLabelToItemIds = (dimensiLabel?: string): string[] => {
  const parts = String(dimensiLabel || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  const ids: string[] = [];
  for (const p of parts) {
    const id = findIndicatorIdByLabel(p);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
};

const formatItemIdsToLabels = (ids: string[]): string => {
  const labels: string[] = [];
  for (const id of ids) {
    const dim = DIMENSI_ITEMS.find(d => d.id === id);
    if (dim) {
      labels.push(dim.short);
      continue;
    }
    const kaih = KAIH_ITEMS.find(k => k.id === id);
    if (kaih) labels.push(kaih.label);
  }
  return labels.join(", ");
};

const joinWithDan = (items: string[]) => {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, serta ${items[items.length - 1]}`;
};

const safeReadStoredJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const safeWriteStoredJson = (key: string, value: any) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

const inferInitialCara = (
  kelasKey: string,
  config?: KokurikulerConfig
): KokurikulerCaraPelaksanaan => {
  const saved = config?.caraByKelas?.[kelasKey];
  if (saved && CARA_PELAKSANAAN_OPTIONS.includes(saved)) return saved;
  const stored = safeReadStoredJson<string | null>(`kokur_cara_${kelasKey}`, null);
  if (stored && CARA_PELAKSANAAN_OPTIONS.includes(stored as KokurikulerCaraPelaksanaan)) {
    return stored as KokurikulerCaraPelaksanaan;
  }
  const hasDims = Array.isArray(config?.dimsByKelas?.[kelasKey]) && (config?.dimsByKelas?.[kelasKey]?.length || 0) > 0;
  const hasKaih = Array.isArray(config?.kaihByKelas?.[kelasKey]) && (config?.kaihByKelas?.[kelasKey]?.length || 0) > 0;
  if (hasDims && hasKaih) return "Cara Lainnya";
  if (hasKaih && !hasDims) return "Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH)";
  return "Pembelajaran Kolaboratif Lintas Disiplin Ilmu";
};

interface ChecklistOption {
  value: string;
  label: string;
  short?: string;
  group?: string;
}

interface ChecklistDropdownProps {
  placeholder: string;
  options: ChecklistOption[];
  selectedValues: string[];
  onToggle: (value: string) => void;
  onSelectAll?: () => void;
  onClear?: () => void;
  accent?: "emerald" | "amber";
  disabled?: boolean;
  compact?: boolean;
  showChips?: boolean;
}

function ChecklistDropdown({
  placeholder,
  options,
  selectedValues,
  onToggle,
  onSelectAll,
  onClear,
  accent = "emerald",
  disabled = false,
  compact = false,
  showChips = true
}: ChecklistDropdownProps) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);
  const selectedOptions = useMemo(
    () => options.filter(o => selectedSet.has(o.value)),
    [options, selectedSet]
  );

  const groupedOptions = useMemo(() => {
    const groups: Array<{ group: string | null; items: ChecklistOption[] }> = [];
    options.forEach(opt => {
      const g = opt.group || null;
      const existing = groups.find(x => x.group === g);
      if (existing) existing.items.push(opt);
      else groups.push({ group: g, items: [opt] });
    });
    return groups;
  }, [options]);

  const updateMenuPosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const minW = Math.max(rect.width, compact ? 260 : 280);
    const maxW = Math.min(window.innerWidth - 16, Math.max(minW, 340));
    let left = rect.left;
    if (left + maxW > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - maxW - 8);
    }
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(180, Math.min(320, openUp ? spaceAbove : spaceBelow));

    setMenuStyle(
      openUp
        ? {
            position: "fixed",
            left,
            bottom: window.innerHeight - rect.top + 4,
            width: maxW,
            maxHeight,
            zIndex: 80
          }
        : {
            position: "fixed",
            left,
            top: rect.bottom + 4,
            width: maxW,
            maxHeight,
            zIndex: 80
          }
    );
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleReposition = () => updateMenuPosition();

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, compact]);

  const accentClasses =
    accent === "amber"
      ? {
          ring: "focus:border-amber-500 focus:ring-amber-100",
          openBorder: "border-amber-500 ring-2 ring-amber-100",
          chip: "bg-amber-50 text-amber-900 border-amber-200",
          check: "accent-amber-600",
          rowActive: "bg-amber-50/70 text-amber-950",
          countBadge: "bg-amber-100 text-amber-800"
        }
      : {
          ring: "focus:border-emerald-500 focus:ring-emerald-100",
          openBorder: "border-emerald-500 ring-2 ring-emerald-100",
          chip: "bg-emerald-50 text-emerald-900 border-emerald-200",
          check: "accent-emerald-600",
          rowActive: "bg-emerald-50/70 text-emerald-950",
          countBadge: "bg-emerald-100 text-emerald-800"
        };

  const summaryLabel =
    selectedOptions.length === 0
      ? placeholder
      : selectedOptions.length <= 2
      ? selectedOptions.map(o => o.short || o.label).join(", ")
      : `${selectedOptions.length} item dipilih (${selectedOptions.slice(0, 2).map(o => o.short || o.label).join(", ")}...)`;

  return (
    <div className="space-y-1.5">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border bg-white text-left transition-all outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${
          compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2.5 text-xs"
        } ${
          open ? accentClasses.openBorder : `border-slate-300 hover:border-slate-400 ${accentClasses.ring}`
        } ${disabled ? "" : "cursor-pointer"}`}
      >
        <span
          className={`truncate font-semibold ${
            selectedOptions.length === 0 ? "text-slate-400" : "text-slate-800"
          }`}
          title={selectedOptions.map(o => o.label).join(", ") || placeholder}
        >
          {summaryLabel}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {selectedOptions.length > 0 && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${accentClasses.countBadge}`}>
              {selectedOptions.length}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {showChips && selectedOptions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedOptions.map(opt => (
            <span
              key={opt.value}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${accentClasses.chip}`}
            >
              <span>{opt.short || opt.label}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onToggle(opt.value)}
                  className="hover:opacity-70 cursor-pointer"
                  title={`Hapus ${opt.label}`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {open && !disabled && (
        <div
          ref={menuRef}
          style={menuStyle}
          className="bg-white rounded-xl border border-slate-200 shadow-2xl overflow-y-auto flex flex-col"
        >
          {(onSelectAll || onClear) && (
            <div className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex items-center justify-between text-[10px] font-bold">
              <span className="text-slate-500">
                Terpilih: {selectedOptions.length}/{options.length}
              </span>
              <div className="flex items-center gap-2">
                {onSelectAll && (
                  <button
                    type="button"
                    onClick={onSelectAll}
                    className="text-emerald-700 hover:underline cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                )}
                {onClear && (
                  <button
                    type="button"
                    onClick={onClear}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="p-1.5 space-y-1">
            {groupedOptions.map((grp, gIdx) => (
              <div key={grp.group || `g-${gIdx}`} className="space-y-0.5">
                {grp.group && (
                  <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {grp.group}
                  </div>
                )}
                {grp.items.map(opt => {
                  const checked = selectedSet.has(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        checked ? accentClasses.rowActive : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggle(opt.value)}
                        className={`w-4 h-4 mt-0.5 shrink-0 rounded cursor-pointer ${accentClasses.check}`}
                      />
                      <span className="leading-snug font-semibold">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-3 py-1.5 flex justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-bold cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Kokurikuler({
  siswaList,
  siswaEkstra,
  kokurikulerConfig,
  onUpdateKokurikulerConfig,
  onUpdateSiswaEkstra,
  selectedClassAndParalel,
  isViewingArchive = false
}: KokurikulerProps) {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const kelasKey = selectedClassAndParalel.kelas;

  // Lower Class (Kelas I, II, III) vs Upper Class (Kelas IV, V, VI)
  const isLowerClass = ["I", "II", "III", "1", "2", "3"].includes(kelasKey);

  const [caraPelaksanaan, setCaraPelaksanaan] = useState<KokurikulerCaraPelaksanaan>(() =>
    inferInitialCara(kelasKey, kokurikulerConfig)
  );

  const [selectedDims, setSelectedDims] = useState<string[]>(() => {
    const serverDims = kokurikulerConfig?.dimsByKelas?.[kelasKey];
    if (Array.isArray(serverDims)) return serverDims;
    const stored = safeReadStoredJson<string[]>(`kokur_selected_dims_${kelasKey}`, ["dim_0", "dim_2", "dim_5"]);
    return Array.isArray(stored) ? stored : ["dim_0", "dim_2", "dim_5"];
  });

  const [selectedKaih, setSelectedKaih] = useState<string[]>(() => {
    const serverKaih = kokurikulerConfig?.kaihByKelas?.[kelasKey];
    if (Array.isArray(serverKaih)) return serverKaih;
    const stored = safeReadStoredJson<string[]>(`kokur_selected_kaih_${kelasKey}`, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [selectedTemaIds, setSelectedTemaIds] = useState<string[]>(() => {
    const serverIds = kokurikulerConfig?.selectedTemaIdsByKelas?.[kelasKey];
    if (Array.isArray(serverIds)) return serverIds;
    const stored = safeReadStoredJson<string[]>(`kokur_selected_tema_ids_${kelasKey}`, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [selectedTemaG7Ids, setSelectedTemaG7Ids] = useState<string[]>(() => {
    const serverIds = kokurikulerConfig?.selectedTemaG7ByKelas?.[kelasKey];
    if (Array.isArray(serverIds)) return serverIds;
    const stored = safeReadStoredJson<string[]>(`kokur_selected_tema_g7_${kelasKey}`, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [customTemas, setCustomTemas] = useState<KokurikulerTemaItem[]>(() => {
    const serverTemas = kokurikulerConfig?.customTemasByKelas?.[kelasKey];
    if (Array.isArray(serverTemas)) return serverTemas;
    const stored = safeReadStoredJson<KokurikulerTemaItem[]>(`kokur_custom_temas_${kelasKey}`, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [caraLainnyaTemas, setCaraLainnyaTemas] = useState<KokurikulerTemaItem[]>(() => {
    const serverTemas = kokurikulerConfig?.caraLainnyaTemasByKelas?.[kelasKey];
    if (Array.isArray(serverTemas)) return serverTemas;
    const stored = safeReadStoredJson<KokurikulerTemaItem[]>(`kokur_lainnya_temas_${kelasKey}`, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [temaDimensiMap, setTemaDimensiMap] = useState<Record<string, string[]>>(() => {
    const serverMap = kokurikulerConfig?.temaDimensiByKelas?.[kelasKey];
    if (serverMap && typeof serverMap === "object") return serverMap;
    const stored = safeReadStoredJson<Record<string, string[]>>(`kokur_tema_dims_${kelasKey}`, {});
    return stored && typeof stored === "object" ? stored : {};
  });

  // UI view state: show only checked themes vs full checklist catalog
  const [showAllKolaboratifThemes, setShowAllKolaboratifThemes] = useState<boolean>(() => selectedTemaIds.length === 0);
  const [showAllG7Themes, setShowAllG7Themes] = useState<boolean>(() => selectedTemaG7Ids.length === 0);

  // Modal state for "Tambah Kokurikuler" (used in Kolaboratif & Cara Lainnya)
  const [isTemaModalOpen, setIsTemaModalOpen] = useState(false);
  const [editingTemaId, setEditingTemaId] = useState<string | null>(null);
  const [temaForm, setTemaForm] = useState({
    tema: "",
    penjabaran: "",
    contohKegiatan: "",
    dimensiLabel: ""
  });

  // Sync cleanly when switching active class or receiving remote updates
  useEffect(() => {
    const targetCara = inferInitialCara(kelasKey, kokurikulerConfig);
    setCaraPelaksanaan(prev => (prev === targetCara ? prev : targetCara));

    const serverDims = kokurikulerConfig?.dimsByKelas?.[kelasKey];
    const targetDims = Array.isArray(serverDims)
      ? serverDims
      : safeReadStoredJson<string[]>(`kokur_selected_dims_${kelasKey}`, ["dim_0", "dim_2", "dim_5"]);
    setSelectedDims(prev => (JSON.stringify(prev) === JSON.stringify(targetDims) ? prev : targetDims));

    const serverKaih = kokurikulerConfig?.kaihByKelas?.[kelasKey];
    const targetKaih = Array.isArray(serverKaih)
      ? serverKaih
      : safeReadStoredJson<string[]>(`kokur_selected_kaih_${kelasKey}`, []);
    setSelectedKaih(prev => (JSON.stringify(prev) === JSON.stringify(targetKaih) ? prev : targetKaih));

    const serverTemaIds = kokurikulerConfig?.selectedTemaIdsByKelas?.[kelasKey];
    const targetTemaIds = Array.isArray(serverTemaIds)
      ? serverTemaIds
      : safeReadStoredJson<string[]>(`kokur_selected_tema_ids_${kelasKey}`, []);
    setSelectedTemaIds(prev => (JSON.stringify(prev) === JSON.stringify(targetTemaIds) ? prev : targetTemaIds));

    const serverTemaG7Ids = kokurikulerConfig?.selectedTemaG7ByKelas?.[kelasKey];
    const targetTemaG7Ids = Array.isArray(serverTemaG7Ids)
      ? serverTemaG7Ids
      : safeReadStoredJson<string[]>(`kokur_selected_tema_g7_${kelasKey}`, []);
    setSelectedTemaG7Ids(prev => (JSON.stringify(prev) === JSON.stringify(targetTemaG7Ids) ? prev : targetTemaG7Ids));

    const serverCustomTemas = kokurikulerConfig?.customTemasByKelas?.[kelasKey];
    const targetCustomTemas = Array.isArray(serverCustomTemas)
      ? serverCustomTemas
      : safeReadStoredJson<KokurikulerTemaItem[]>(`kokur_custom_temas_${kelasKey}`, []);
    setCustomTemas(prev => (JSON.stringify(prev) === JSON.stringify(targetCustomTemas) ? prev : targetCustomTemas));

    const serverLainnyaTemas = kokurikulerConfig?.caraLainnyaTemasByKelas?.[kelasKey];
    const targetLainnyaTemas = Array.isArray(serverLainnyaTemas)
      ? serverLainnyaTemas
      : safeReadStoredJson<KokurikulerTemaItem[]>(`kokur_lainnya_temas_${kelasKey}`, []);
    setCaraLainnyaTemas(prev => (JSON.stringify(prev) === JSON.stringify(targetLainnyaTemas) ? prev : targetLainnyaTemas));

    const serverTemaDims = kokurikulerConfig?.temaDimensiByKelas?.[kelasKey];
    const targetTemaDims = serverTemaDims && typeof serverTemaDims === "object"
      ? serverTemaDims
      : safeReadStoredJson<Record<string, string[]>>(`kokur_tema_dims_${kelasKey}`, {});
    setTemaDimensiMap(prev => (JSON.stringify(prev) === JSON.stringify(targetTemaDims) ? prev : targetTemaDims));
  }, [kelasKey, kokurikulerConfig]);

  // Reset theme table filter smoothly on class change
  useEffect(() => {
    const serverTemaIds = kokurikulerConfig?.selectedTemaIdsByKelas?.[kelasKey];
    const initKolabIds = Array.isArray(serverTemaIds)
      ? serverTemaIds
      : safeReadStoredJson<string[]>(`kokur_selected_tema_ids_${kelasKey}`, []);
    setShowAllKolaboratifThemes(initKolabIds.length === 0);

    const serverTemaG7Ids = kokurikulerConfig?.selectedTemaG7ByKelas?.[kelasKey];
    const initG7Ids = Array.isArray(serverTemaG7Ids)
      ? serverTemaG7Ids
      : safeReadStoredJson<string[]>(`kokur_selected_tema_g7_${kelasKey}`, []);
    setShowAllG7Themes(initG7Ids.length === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kelasKey]);

  const isModeKolaboratif = caraPelaksanaan === "Pembelajaran Kolaboratif Lintas Disiplin Ilmu";
  const isModeG7Kaih = caraPelaksanaan === "Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH)";
  const isModeLainnya = caraPelaksanaan === "Cara Lainnya";

  const showDimensiChecklist = isModeKolaboratif || isModeLainnya;
  const showKaihChecklist = isModeG7Kaih || isModeLainnya;

  // All kolaboratif themes (default + custom)
  const allKolaboratifThemes = useMemo(
    () => [...DEFAULT_TEMA_KOLABORATIF, ...customTemas],
    [customTemas]
  );

  // Checked themes for active mode (used for filtered display & auto-description)
  const checkedKolaboratifThemes = useMemo(
    () => allKolaboratifThemes.filter(t => selectedTemaIds.includes(t.id)),
    [allKolaboratifThemes, selectedTemaIds]
  );

  const checkedG7Themes = useMemo(
    () => DEFAULT_TEMA_G7KAIH.filter(t => selectedTemaG7Ids.includes(t.id)),
    [selectedTemaG7Ids]
  );

  const visibleKolaboratifThemes = showAllKolaboratifThemes
    ? allKolaboratifThemes
    : checkedKolaboratifThemes;

  const visibleG7Themes = showAllG7Themes
    ? DEFAULT_TEMA_G7KAIH
    : checkedG7Themes;

  const activeCheckedThemesForMode = isModeKolaboratif
    ? checkedKolaboratifThemes
    : isModeG7Kaih
    ? checkedG7Themes
    : caraLainnyaTemas.filter(t => t.tema.trim() !== "");

  // Active grading indicators depend on chosen Cara Pelaksanaan
  const activeItems = useMemo(() => {
    const items: Array<{ id: string; label: string; short: string; isKaih: boolean }> = [];
    if (showDimensiChecklist) {
      DIMENSI_ITEMS.filter(d => selectedDims.includes(d.id)).forEach(d =>
        items.push({ ...d, isKaih: false })
      );
    }
    if (showKaihChecklist) {
      KAIH_ITEMS.filter(k => selectedKaih.includes(k.id)).forEach(k =>
        items.push({ ...k, isKaih: true })
      );
    }
    return items;
  }, [showDimensiChecklist, showKaihChecklist, selectedDims, selectedKaih]);

  // Helper to fetch score with fallback to old P5 key
  const getSiswaScore = (siswaId: string, itemId: string) => {
    const newKey = `${siswaId}_KOKUR_VAL_${itemId}`;
    if (siswaEkstra[newKey] !== undefined) {
      return siswaEkstra[newKey];
    }
    if (itemId.startsWith("dim_")) {
      const idx = itemId.replace("dim_", "");
      const oldKey = `${siswaId}_P5_D${idx}`;
      if (siswaEkstra[oldKey] !== undefined) {
        return siswaEkstra[oldKey];
      }
    }
    return "";
  };

  // Resolve effective Profil Lulusan / 7KAIH item IDs for a given theme
  const getEffectiveTemaItemIds = (item: KokurikulerTemaItem): string[] => {
    const savedOverride = temaDimensiMap[item.id];
    if (Array.isArray(savedOverride)) {
      return savedOverride;
    }
    if (isModeG7Kaih) {
      const mapped = G7_THEME_TO_KAIH_ID[item.id];
      if (mapped) return [mapped];
      return parseLabelToItemIds(item.dimensiLabel);
    }
    const parsedFromLabel = parseLabelToItemIds(item.dimensiLabel);
    if (isModeLainnya) {
      if (parsedFromLabel.length > 0) return parsedFromLabel;
      return [...selectedDims, ...selectedKaih];
    }
    // Kolaboratif: otomatis gunakan irisan dimensi bawaan tema dengan Profil Lulusan semester ini;
    // jika belum ada irisan, otomatis isi dari Profil Lulusan yang dipilih semester ini
    if (selectedDims.length > 0) {
      const overlap = parsedFromLabel.filter(id => selectedDims.includes(id));
      if (overlap.length > 0) return overlap;
      return [...selectedDims];
    }
    return parsedFromLabel;
  };

  // Build dropdown options prioritizing semester-selected Profil Lulusan / 7KAIH
  const getTemaDropdownOptions = (mode: "kolaboratif" | "g7" | "lainnya"): ChecklistOption[] => {
    if (mode === "g7") {
      const activeSet = new Set(selectedKaih);
      const primary = KAIH_ITEMS.filter(k => activeSet.has(k.id)).map(k => ({
        value: k.id,
        label: k.label,
        short: k.label,
        group: "7KAIH Dipilih Semester Ini"
      }));
      const rest = KAIH_ITEMS.filter(k => !activeSet.has(k.id)).map(k => ({
        value: k.id,
        label: k.label,
        short: k.label,
        group: primary.length > 0 ? "7KAIH Lainnya" : "7 Kebiasaan Utama (7KAIH)"
      }));
      return [...primary, ...rest];
    }
    if (mode === "kolaboratif") {
      const activeSet = new Set(selectedDims);
      const primary = DIMENSI_ITEMS.filter(d => activeSet.has(d.id)).map(d => ({
        value: d.id,
        label: d.label,
        short: d.short,
        group: "Profil Lulusan Semester Ini"
      }));
      const rest = DIMENSI_ITEMS.filter(d => !activeSet.has(d.id)).map(d => ({
        value: d.id,
        label: d.label,
        short: d.short,
        group: primary.length > 0 ? "Dimensi Lainnya" : "Standar Kelulusan"
      }));
      return [...primary, ...rest];
    }
    // Mode Cara Lainnya: gabungan Dimensi Kelulusan & 7KAIH (prioritas yang dipilih semester ini)
    const activeSet = new Set([...selectedDims, ...selectedKaih]);
    const primary = ALL_INDICATOR_ITEMS.filter(it => activeSet.has(it.id)).map(it => ({
      value: it.id,
      label: it.label,
      short: it.isKaih ? it.label : it.short,
      group: "Profil Lulusan & 7KAIH Semester Ini"
    }));
    const restDims = DIMENSI_ITEMS.filter(d => !activeSet.has(d.id)).map(d => ({
      value: d.id,
      label: d.label,
      short: d.short,
      group: "Dimensi Kelulusan Lainnya"
    }));
    const restKaih = KAIH_ITEMS.filter(k => !activeSet.has(k.id)).map(k => ({
      value: k.id,
      label: k.label,
      short: k.label,
      group: "7KAIH Lainnya"
    }));
    return [...primary, ...restDims, ...restKaih];
  };

  // Helper to format grade-grouped sentences for a list of indicators
  const buildGradeSentencesForItems = (
    items: Array<{ id: string; label: string; short: string; isKaih: boolean }>,
    scores: Record<string, string>
  ): string[] => {
    const itemByGrade: Record<string, string[]> = {
      SAB: [], BSH: [], SB: [], MB: [],
      B: [], C: [], PB: []
    };

    items.forEach(item => {
      const val = scores[item.id] || "";
      if (val && itemByGrade[val]) {
        const itemText = item.isKaih
          ? `kebiasaan ${item.label.toLowerCase()}`
          : `dimensi ${item.short.toLowerCase()}`;
        itemByGrade[val].push(itemText);
      }
    });

    const parts: string[] = [];
    if (isLowerClass) {
      if (itemByGrade["SAB"].length > 0) {
        parts.push(`sangat berkembang dalam ${joinWithDan(itemByGrade["SAB"])}`);
      }
      if (itemByGrade["BSH"].length > 0) {
        parts.push(`berkembang sesuai harapan dalam ${joinWithDan(itemByGrade["BSH"])}`);
      }
      if (itemByGrade["SB"].length > 0) {
        parts.push(`sedang berkembang dalam ${joinWithDan(itemByGrade["SB"])}`);
      }
      if (itemByGrade["MB"].length > 0) {
        parts.push(`mulai berkembang dalam ${joinWithDan(itemByGrade["MB"])}`);
      }
    } else {
      if (itemByGrade["SB"].length > 0) {
        parts.push(`menunjukkan perkembangan yang sangat baik dalam ${joinWithDan(itemByGrade["SB"])}`);
      }
      if (itemByGrade["B"].length > 0) {
        parts.push(`berkembang sesuai harapan dalam ${joinWithDan(itemByGrade["B"])}`);
      }
      if (itemByGrade["C"].length > 0) {
        parts.push(`cukup dalam ${joinWithDan(itemByGrade["C"])}`);
      }
      if (itemByGrade["PB"].length > 0) {
        parts.push(`perlu bimbingan dalam ${joinWithDan(itemByGrade["PB"])}`);
      }
    }
    return parts;
  };

  // Build natural auto description matched per Theme AND its own Profil Lulusan / 7KAIH
  const buildAutoDescription = (nama: string, scores: Record<string, string>) => {
    const activeThemes = activeCheckedThemesForMode.filter(t => t.tema.trim() !== "");
    const sentences: string[] = [];
    const coveredItemIds = new Set<string>();

    if (activeThemes.length > 0) {
      activeThemes.forEach(theme => {
        const themeIds = getEffectiveTemaItemIds(theme);
        const matchedItems = activeItems.filter(it => themeIds.includes(it.id));
        const gradeParts = buildGradeSentencesForItems(matchedItems, scores);
        if (gradeParts.length > 0) {
          matchedItems.forEach(it => {
            if (scores[it.id]) coveredItemIds.add(it.id);
          });
          sentences.push(`Pada tema ${theme.tema.trim()}, ${joinWithDan(gradeParts)}.`);
        }
      });

      // Sertakan indikator bernilai yang belum tertaut ke tema mana pun agar tidak ada nilai yang terlewat
      const remainingItems = activeItems.filter(it => scores[it.id] && !coveredItemIds.has(it.id));
      const remainingParts = buildGradeSentencesForItems(remainingItems, scores);
      if (remainingParts.length > 0) {
        const joinedRem = remainingParts.join(". ");
        const capRem = joinedRem.charAt(0).toUpperCase() + joinedRem.slice(1);
        sentences.push(`${capRem}.`);
      }

      if (sentences.length === 0) {
        const themeSummaries = activeThemes.map(theme => {
          const themeIds = getEffectiveTemaItemIds(theme);
          const names = ALL_INDICATOR_ITEMS.filter(it => themeIds.includes(it.id)).map(it =>
            it.isKaih ? `kebiasaan ${it.label.toLowerCase()}` : `dimensi ${it.short.toLowerCase()}`
          );
          if (names.length > 0) {
            return `${theme.tema.trim()} (penguatan ${joinWithDan(names)})`;
          }
          return theme.tema.trim();
        });
        return `Mengikuti kegiatan kokurikuler bertema ${joinWithDan(themeSummaries)} dengan baik pada semester ini.`;
      }

      return sentences.join(" ");
    }

    // Fallback bila belum ada tema yang diceklis
    const parts = buildGradeSentencesForItems(activeItems, scores);
    if (parts.length === 0) {
      return `Menunjukkan partisipasi aktif dalam kegiatan kokurikuler semester ini.`;
    }
    const joined = parts.join(". ");
    const sentence = `${joined}.`;
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  };

  const triggerSuccessLog = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  // Config mutators (persist locally + sync cloud delta)
  const handleCaraChange = (nextCara: KokurikulerCaraPelaksanaan) => {
    if (isViewingArchive) return;
    setCaraPelaksanaan(nextCara);
    safeWriteStoredJson(`kokur_cara_${kelasKey}`, nextCara);
    onUpdateKokurikulerConfig?.(kelasKey, "caraByKelas", nextCara);
    triggerSuccessLog(`Cara Pelaksanaan diubah ke: ${nextCara}`);
  };

  const toggleDimensi = (id: string) => {
    if (isViewingArchive) return;
    const next = selectedDims.includes(id)
      ? selectedDims.filter(x => x !== id)
      : [...selectedDims, id];
    setSelectedDims(next);
    safeWriteStoredJson(`kokur_selected_dims_${kelasKey}`, next);
    onUpdateKokurikulerConfig?.(kelasKey, "dimsByKelas", next);
  };

  const setAllDimensi = (ids: string[]) => {
    if (isViewingArchive) return;
    setSelectedDims(ids);
    safeWriteStoredJson(`kokur_selected_dims_${kelasKey}`, ids);
    onUpdateKokurikulerConfig?.(kelasKey, "dimsByKelas", ids);
  };

  const toggleKaih = (id: string) => {
    if (isViewingArchive) return;
    const next = selectedKaih.includes(id)
      ? selectedKaih.filter(x => x !== id)
      : [...selectedKaih, id];
    setSelectedKaih(next);
    safeWriteStoredJson(`kokur_selected_kaih_${kelasKey}`, next);
    onUpdateKokurikulerConfig?.(kelasKey, "kaihByKelas", next);
  };

  const setAllKaih = (ids: string[]) => {
    if (isViewingArchive) return;
    setSelectedKaih(ids);
    safeWriteStoredJson(`kokur_selected_kaih_${kelasKey}`, ids);
    onUpdateKokurikulerConfig?.(kelasKey, "kaihByKelas", ids);
  };

  const toggleKolaboratifTema = (id: string) => {
    if (isViewingArchive) return;
    const next = selectedTemaIds.includes(id)
      ? selectedTemaIds.filter(x => x !== id)
      : [...selectedTemaIds, id];
    setSelectedTemaIds(next);
    safeWriteStoredJson(`kokur_selected_tema_ids_${kelasKey}`, next);
    onUpdateKokurikulerConfig?.(kelasKey, "selectedTemaIdsByKelas", next);
  };

  const saveTemaDimensiMap = (nextMap: Record<string, string[]>) => {
    setTemaDimensiMap(nextMap);
    safeWriteStoredJson(`kokur_tema_dims_${kelasKey}`, nextMap);
    onUpdateKokurikulerConfig?.(kelasKey, "temaDimensiByKelas", nextMap);
  };

  const ensureIndicatorSelectedInSemester = (itemId: string) => {
    if (itemId.startsWith("dim_") && !selectedDims.includes(itemId)) {
      const nextDims = [...selectedDims, itemId];
      setSelectedDims(nextDims);
      safeWriteStoredJson(`kokur_selected_dims_${kelasKey}`, nextDims);
      onUpdateKokurikulerConfig?.(kelasKey, "dimsByKelas", nextDims);
    } else if (itemId.startsWith("kaih_") && !selectedKaih.includes(itemId)) {
      const nextKaih = [...selectedKaih, itemId];
      setSelectedKaih(nextKaih);
      safeWriteStoredJson(`kokur_selected_kaih_${kelasKey}`, nextKaih);
      onUpdateKokurikulerConfig?.(kelasKey, "kaihByKelas", nextKaih);
    }
  };

  const handleToggleTemaDimensi = (item: KokurikulerTemaItem, indicatorId: string) => {
    if (isViewingArchive) return;
    const currentIds = getEffectiveTemaItemIds(item);
    const exists = currentIds.includes(indicatorId);
    const nextIds = exists
      ? currentIds.filter(x => x !== indicatorId)
      : [...currentIds, indicatorId];
    saveTemaDimensiMap({ ...temaDimensiMap, [item.id]: nextIds });
    if (!exists) {
      ensureIndicatorSelectedInSemester(indicatorId);
    }
    if (isModeLainnya) {
      handleInlineLainnyaChange(item.id, "dimensiLabel", formatItemIdsToLabels(nextIds));
    }
  };

  const handleSetTemaDimensiIds = (item: KokurikulerTemaItem, ids: string[]) => {
    if (isViewingArchive) return;
    saveTemaDimensiMap({ ...temaDimensiMap, [item.id]: ids });
    ids.forEach(id => ensureIndicatorSelectedInSemester(id));
    if (isModeLainnya) {
      handleInlineLainnyaChange(item.id, "dimensiLabel", formatItemIdsToLabels(ids));
    }
  };

  const handleResetTemaDimensi = (item: KokurikulerTemaItem) => {
    if (isViewingArchive) return;
    const nextMap = { ...temaDimensiMap };
    delete nextMap[item.id];
    saveTemaDimensiMap(nextMap);
    triggerSuccessLog(`Profil Lulusan tema "${item.tema}" dikembalikan ke otomatis.`);
  };

  const toggleG7Tema = (id: string) => {
    if (isViewingArchive) return;
    const isChecking = !selectedTemaG7Ids.includes(id);
    const next = isChecking
      ? [...selectedTemaG7Ids, id]
      : selectedTemaG7Ids.filter(x => x !== id);
    setSelectedTemaG7Ids(next);
    safeWriteStoredJson(`kokur_selected_tema_g7_${kelasKey}`, next);
    onUpdateKokurikulerConfig?.(kelasKey, "selectedTemaG7ByKelas", next);

    // Otomatis masukkan 7KAIH yang sesuai tema ke pilihan 7 Kebiasaan Utama (7KAIH) semester ini
    if (isChecking) {
      const matchedKaihId = G7_THEME_TO_KAIH_ID[id];
      if (matchedKaihId && !selectedKaih.includes(matchedKaihId)) {
        const nextKaih = [...selectedKaih, matchedKaihId];
        setSelectedKaih(nextKaih);
        safeWriteStoredJson(`kokur_selected_kaih_${kelasKey}`, nextKaih);
        onUpdateKokurikulerConfig?.(kelasKey, "kaihByKelas", nextKaih);
      }
    }
  };

  // Modal handlers for "Tambah Kokurikuler" / Edit Tema
  const openAddTemaModal = () => {
    if (isViewingArchive) return;
    setEditingTemaId(null);
    setTemaForm({ tema: "", penjabaran: "", contohKegiatan: "", dimensiLabel: "" });
    setIsTemaModalOpen(true);
  };

  const openEditTemaModal = (item: KokurikulerTemaItem) => {
    if (isViewingArchive) return;
    setEditingTemaId(item.id);
    setTemaForm({
      tema: item.tema,
      penjabaran: item.penjabaran,
      contohKegiatan: item.contohKegiatan,
      dimensiLabel: item.dimensiLabel
    });
    setIsTemaModalOpen(true);
  };

  const toggleDimensiChipInForm = (chipLabel: string) => {
    const current = temaForm.dimensiLabel
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);
    const exists = current.some(s => s.toLowerCase() === chipLabel.toLowerCase());
    const next = exists
      ? current.filter(s => s.toLowerCase() !== chipLabel.toLowerCase())
      : [...current, chipLabel];
    setTemaForm(prev => ({ ...prev, dimensiLabel: next.join(", ") }));
  };

  const handleSaveTemaModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanTema = temaForm.tema.trim();
    if (!cleanTema) {
      showAlert("Nama Tema Kokurikuler wajib diisi.", "warning");
      return;
    }

    if (isModeLainnya) {
      if (editingTemaId) {
        const nextList = caraLainnyaTemas.map(t =>
          t.id === editingTemaId
            ? {
                ...t,
                tema: cleanTema,
                penjabaran: temaForm.penjabaran.trim(),
                contohKegiatan: temaForm.contohKegiatan.trim(),
                dimensiLabel: temaForm.dimensiLabel.trim()
              }
            : t
        );
        setCaraLainnyaTemas(nextList);
        safeWriteStoredJson(`kokur_lainnya_temas_${kelasKey}`, nextList);
        onUpdateKokurikulerConfig?.(kelasKey, "caraLainnyaTemasByKelas", nextList);
        triggerSuccessLog("Tema Kokurikuler berhasil diperbarui.");
      } else {
        const newItem: KokurikulerTemaItem = {
          id: `lainnya_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tema: cleanTema,
          penjabaran: temaForm.penjabaran.trim(),
          contohKegiatan: temaForm.contohKegiatan.trim(),
          dimensiLabel: temaForm.dimensiLabel.trim(),
          isCustom: true
        };
        const nextList = [...caraLainnyaTemas, newItem];
        setCaraLainnyaTemas(nextList);
        safeWriteStoredJson(`kokur_lainnya_temas_${kelasKey}`, nextList);
        onUpdateKokurikulerConfig?.(kelasKey, "caraLainnyaTemasByKelas", nextList);
        triggerSuccessLog("Tema Kokurikuler baru berhasil ditambahkan.");
      }
    } else {
      // Pembelajaran Kolaboratif Lintas Disiplin Ilmu custom theme
      if (editingTemaId) {
        const nextList = customTemas.map(t =>
          t.id === editingTemaId
            ? {
                ...t,
                tema: cleanTema,
                penjabaran: temaForm.penjabaran.trim(),
                contohKegiatan: temaForm.contohKegiatan.trim(),
                dimensiLabel: temaForm.dimensiLabel.trim()
              }
            : t
        );
        setCustomTemas(nextList);
        safeWriteStoredJson(`kokur_custom_temas_${kelasKey}`, nextList);
        onUpdateKokurikulerConfig?.(kelasKey, "customTemasByKelas", nextList);
        triggerSuccessLog("Tema Kokurikuler tambahan berhasil diperbarui.");
      } else {
        const newItem: KokurikulerTemaItem = {
          id: `tema_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tema: cleanTema,
          penjabaran: temaForm.penjabaran.trim(),
          contohKegiatan: temaForm.contohKegiatan.trim(),
          dimensiLabel: temaForm.dimensiLabel.trim(),
          isCustom: true
        };
        const nextCustom = [...customTemas, newItem];
        setCustomTemas(nextCustom);
        safeWriteStoredJson(`kokur_custom_temas_${kelasKey}`, nextCustom);
        onUpdateKokurikulerConfig?.(kelasKey, "customTemasByKelas", nextCustom);

        // Auto-check the newly added custom theme
        const nextSelectedIds = [...selectedTemaIds, newItem.id];
        setSelectedTemaIds(nextSelectedIds);
        safeWriteStoredJson(`kokur_selected_tema_ids_${kelasKey}`, nextSelectedIds);
        onUpdateKokurikulerConfig?.(kelasKey, "selectedTemaIdsByKelas", nextSelectedIds);
        triggerSuccessLog("Tema Kokurikuler baru berhasil ditambahkan dan diceklis.");
      }
    }

    setIsTemaModalOpen(false);
    setEditingTemaId(null);
  };

  const handleDeleteCustomTema = async (item: KokurikulerTemaItem) => {
    if (isViewingArchive) return;
    const confirmed = await showConfirm(`Hapus tema kokurikuler "${item.tema}"?`, {
      title: "Hapus Tema Kokurikuler",
      confirmLabel: "Hapus",
      danger: true
    });
    if (!confirmed) return;

    if (isModeLainnya) {
      const nextList = caraLainnyaTemas.filter(t => t.id !== item.id);
      setCaraLainnyaTemas(nextList);
      safeWriteStoredJson(`kokur_lainnya_temas_${kelasKey}`, nextList);
      onUpdateKokurikulerConfig?.(kelasKey, "caraLainnyaTemasByKelas", nextList);
    } else {
      const nextList = customTemas.filter(t => t.id !== item.id);
      setCustomTemas(nextList);
      safeWriteStoredJson(`kokur_custom_temas_${kelasKey}`, nextList);
      onUpdateKokurikulerConfig?.(kelasKey, "customTemasByKelas", nextList);

      if (selectedTemaIds.includes(item.id)) {
        const nextIds = selectedTemaIds.filter(x => x !== item.id);
        setSelectedTemaIds(nextIds);
        safeWriteStoredJson(`kokur_selected_tema_ids_${kelasKey}`, nextIds);
        onUpdateKokurikulerConfig?.(kelasKey, "selectedTemaIdsByKelas", nextIds);
      }
    }
    triggerSuccessLog(`Tema "${item.tema}" berhasil dihapus.`);
  };

  const handleInlineLainnyaChange = (
    id: string,
    field: "tema" | "penjabaran" | "contohKegiatan" | "dimensiLabel",
    value: string
  ) => {
    if (isViewingArchive) return;
    const nextList = caraLainnyaTemas.map(t => (t.id === id ? { ...t, [field]: value } : t));
    setCaraLainnyaTemas(nextList);
    safeWriteStoredJson(`kokur_lainnya_temas_${kelasKey}`, nextList);
    onUpdateKokurikulerConfig?.(kelasKey, "caraLainnyaTemasByKelas", nextList);
  };

  const handleAddEmptyLainnyaRow = () => {
    if (isViewingArchive) return;
    const newItem: KokurikulerTemaItem = {
      id: `lainnya_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tema: "",
      penjabaran: "",
      contohKegiatan: "",
      dimensiLabel: "",
      isCustom: true
    };
    const nextList = [...caraLainnyaTemas, newItem];
    setCaraLainnyaTemas(nextList);
    safeWriteStoredJson(`kokur_lainnya_temas_${kelasKey}`, nextList);
    onUpdateKokurikulerConfig?.(kelasKey, "caraLainnyaTemasByKelas", nextList);
  };

  // Student score mutators
  const handleScoreChange = (studentId: string, itemId: string, val: string) => {
    if (isViewingArchive) return;
    const studentScores: Record<string, string> = {};
    activeItems.forEach(item => {
      studentScores[item.id] = item.id === itemId ? val : getSiswaScore(studentId, item.id);
    });

    const updates: Record<string, string> = {
      [`${studentId}_KOKUR_VAL_${itemId}`]: val
    };

    const student = siswaList.find(s => s.id === studentId);
    if (student) {
      updates[`${studentId}_P5_DESC`] = buildAutoDescription(student.nama, studentScores);
    }

    onUpdateSiswaEkstra(updates);
    triggerSuccessLog("Nilai & Deskripsi Otomatis ter-update secara real-time.");
  };

  const handleManualDescChange = (studentId: string, text: string) => {
    if (isViewingArchive) return;
    onUpdateSiswaEkstra(`${studentId}_P5_DESC`, text);
  };

  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        siswaList.filter(
          s =>
            s.kelas === selectedClassAndParalel.kelas &&
            (selectedClassAndParalel.paralel === "Semua" || s.paralel === selectedClassAndParalel.paralel)
        )
      ),
    [siswaList, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel]
  );

  const handleSaveAll = () => {
    if (isViewingArchive) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada kelas/rombel aktif untuk disimpan.", "warning");
      return;
    }
    if (activeItems.length < 2) {
      showAlert("Harap memilih minimal 2 indikator / dimensi per semester agar raport sah!", "warning");
      return;
    }

    const bulkUpdates: Record<string, string> = {};
    filteredStudents.forEach(siswa => {
      const studentScores: Record<string, string> = {};
      activeItems.forEach(item => {
        studentScores[item.id] = getSiswaScore(siswa.id, item.id);
      });
      bulkUpdates[`${siswa.id}_P5_DESC`] = buildAutoDescription(siswa.nama, studentScores);
    });

    onUpdateSiswaEkstra(bulkUpdates);
    showAlert(
      "Seluruh nilai kokurikuler, predikat penyesuaian kelas " +
        selectedClassAndParalel.kelas +
        ", dan deskripsi capaian siswa berhasil disimpan ke sistem.",
      "success"
    );
    triggerSuccessLog("Seluruh data nilai Kokurikuler & deskripsi berhasil diperbarui.");
  };

  const handleAutofillDefault = () => {
    if (isViewingArchive) return;
    if (filteredStudents.length === 0) {
      showAlert("Belum ada data siswa pada kelas/rombel aktif untuk diisi otomatis.", "warning");
      return;
    }
    if (activeItems.length === 0) {
      showAlert("Harap pilih minimal 1-2 dimensi/kebiasaan terlebih dahulu!", "warning");
      return;
    }
    const defaultGrade = isLowerClass ? "BSH" : "B";

    const bulkUpdates: Record<string, string> = {};
    filteredStudents.forEach(siswa => {
      const studentScores: Record<string, string> = {};
      activeItems.forEach(item => {
        bulkUpdates[`${siswa.id}_KOKUR_VAL_${item.id}`] = defaultGrade;
        studentScores[item.id] = defaultGrade;
      });
      bulkUpdates[`${siswa.id}_P5_DESC`] = buildAutoDescription(siswa.nama, studentScores);
    });

    onUpdateSiswaEkstra(bulkUpdates);
    triggerSuccessLog("Bulk Autofill Predikat Default Berhasil Diterapkan & Tersimpan Otomatis.");
    showAlert(
      `Predikat default '${defaultGrade}' berhasil diisi dan disimpan otomatis untuk seluruh ${filteredStudents.length} siswa.`,
      "success"
    );
  };

  // Chips for quick-picking dimensi in "Tambah Kokurikuler" modal
  const modalChipOptions = isModeLainnya
    ? [...DIMENSI_ITEMS.map(d => d.short), ...KAIH_ITEMS.map(k => k.label)]
    : DIMENSI_ITEMS.map(d => d.short);

  const selectedChipsInForm = temaForm.dimensiLabel
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="bg-emerald-900 text-white rounded-2xl border border-emerald-800 shadow-xl overflow-hidden p-6 relative">
        <div className="absolute right-0 top-0 opacity-10 p-5 select-none pointer-events-none">
          <Award className="w-56 h-56" />
        </div>

        <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[9px] uppercase font-bold tracking-widest bg-emerald-950 px-2.5 py-1 rounded text-emerald-400 font-mono border border-emerald-800">
                Kokurikuler & Karakter
              </span>
              <span className="text-[9px] uppercase font-bold tracking-widest bg-amber-950 px-2.5 py-1 rounded text-amber-400 font-mono border border-amber-900">
                Kelas {selectedClassAndParalel.kelas}
              </span>
            </div>
            <h1 className="text-xl font-bold font-display text-white">
              Input Nilai Kokurikuler (Profil Lulusan & G7KAIH)
            </h1>
            <p className="text-xs text-emerald-100 max-w-2xl leading-relaxed">
              Pilih <b>Cara Pelaksanaan</b> kokurikuler, tentukan dimensi/kebiasaan serta tema yang dilaksanakan semester ini, lalu isi predikat penilaian siswa.
            </p>
          </div>

          {!isViewingArchive && (
            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              <span className="inline-flex items-center gap-1.5 bg-emerald-950/80 text-emerald-300 border border-emerald-700/70 px-2.5 py-1.5 rounded-xl text-[10px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Auto-Save Cloud Aktif
              </span>
              <button
                onClick={handleAutofillDefault}
                className="bg-emerald-800 hover:bg-emerald-700 text-white border border-emerald-700 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Isi masal semua nilai kosong dengan nilai Baik"
              >
                <Flame className="w-4 h-4 text-amber-400" /> Autofill Default ({isLowerClass ? "BSH" : "B"})
              </button>
              <button
                onClick={handleSaveAll}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer border border-emerald-400"
                title="Seluruh input sudah tersimpan otomatis. Klik jika ingin menghitung ulang deskripsi capaian semua siswa."
              >
                <Sparkles className="w-4 h-4 text-slate-950" /> Segarkan Deskripsi
              </button>
            </div>
          )}
        </div>
      </div>

      {isViewingArchive && (
        <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Sedang melihat arsip periode lalu (Mode Baca). Pemilihan cara pelaksanaan, tema, indikator, dan input nilai kokurikuler dinonaktifkan.
          </span>
        </div>
      )}

      {/* Cara Pelaksanaan + Profil Lulusan + Tema Kokurikuler Panel */}
      <div className="bg-white rounded-xl border border-emerald-200 p-5 shadow-xs space-y-5">
        {/* Step 1: Cara Pelaksanaan Dropdown */}
        <div className="space-y-2">
          <label
            htmlFor="kokurikuler-cara-pelaksanaan"
            className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5 font-display"
          >
            <span className="bg-emerald-600 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs">
              1
            </span>
            Cara Pelaksanaan
          </label>
          <select
            id="kokurikuler-cara-pelaksanaan"
            disabled={isViewingArchive}
            value={caraPelaksanaan}
            onChange={e => handleCaraChange(e.target.value as KokurikulerCaraPelaksanaan)}
            className="w-full md:max-w-xl rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer"
          >
            {CARA_PELAKSANAAN_OPTIONS.map(opt => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 font-medium">
            {isModeKolaboratif &&
              "Profil Lulusan menggunakan 8 Standar Kelulusan beserta pilihan Tema Kokurikuler lintas disiplin ilmu."}
            {isModeG7Kaih &&
              "Profil Lulusan menggunakan 7 Kebiasaan Utama beserta pilihan Tema Kokurikuler/G7KAIH."}
            {isModeLainnya &&
              "Profil Lulusan merupakan gabungan 8 Standar Kelulusan dan 7 Kebiasaan Utama dengan tabel Tema Kokurikuler mandiri."}
          </p>
        </div>

        {/* Step 2: Profil Lulusan (Dropdown Checklist Columns) */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5 font-display">
            <span className="bg-emerald-100 text-emerald-800 rounded-full w-5 h-5 flex items-center justify-center text-xs">
              2
            </span>
            Profil Lulusan yang dinilai Semester ini:
          </h3>

          <div
            className={`grid grid-cols-1 ${
              showDimensiChecklist && showKaihChecklist ? "md:grid-cols-2" : "md:max-w-xl"
            } gap-4`}
          >
            {showDimensiChecklist && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-emerald-900 block">
                  Dimensi Kelulusan (8 Standar Kelulusan)
                </label>
                <ChecklistDropdown
                  placeholder="Klik untuk ceklist Dimensi Kelulusan..."
                  options={DIMENSI_ITEMS.map(d => ({
                    value: d.id,
                    label: d.label,
                    short: d.short
                  }))}
                  selectedValues={selectedDims}
                  onToggle={toggleDimensi}
                  onSelectAll={() => setAllDimensi(DIMENSI_ITEMS.map(d => d.id))}
                  onClear={() => setAllDimensi([])}
                  accent="emerald"
                  disabled={isViewingArchive}
                />
              </div>
            )}

            {showKaihChecklist && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-amber-900 block">
                  7 Kebiasaan Utama (7KAIH)
                </label>
                <ChecklistDropdown
                  placeholder="Klik untuk ceklist 7 Kebiasaan Utama..."
                  options={KAIH_ITEMS.map(k => ({
                    value: k.id,
                    label: k.label,
                    short: k.label
                  }))}
                  selectedValues={selectedKaih}
                  onToggle={toggleKaih}
                  onSelectAll={() => setAllKaih(KAIH_ITEMS.map(k => k.id))}
                  onClear={() => setAllKaih([])}
                  accent="amber"
                  disabled={isViewingArchive}
                />
              </div>
            )}
          </div>
        </div>

        {/* Step 3: Tema Kokurikuler Table */}
        <div className="space-y-3 pt-4 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5 font-display">
              <span className="bg-sky-100 text-sky-800 rounded-full w-5 h-5 flex items-center justify-center text-xs">
                3
              </span>
              {isModeG7Kaih ? "Tema Kokurikuler/G7KAIH" : "Tema Kokurikuler"}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {isModeKolaboratif && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAllKolaboratifThemes(prev => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    {showAllKolaboratifThemes ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-600" />
                        Tampilkan Hanya Diceklis ({checkedKolaboratifThemes.length})
                      </>
                    ) : (
                      <>
                        <ListChecks className="w-3.5 h-3.5 text-sky-600" />
                        Pilih / Tampilkan Semua Tema ({allKolaboratifThemes.length})
                      </>
                    )}
                  </button>
                  {!isViewingArchive && (
                    <button
                      type="button"
                      onClick={openAddTemaModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Kokurikuler
                    </button>
                  )}
                </>
              )}

              {isModeG7Kaih && (
                <button
                  type="button"
                  onClick={() => setShowAllG7Themes(prev => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  {showAllG7Themes ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-amber-600" />
                      Tampilkan Hanya Diceklis ({checkedG7Themes.length})
                    </>
                  ) : (
                    <>
                      <ListChecks className="w-3.5 h-3.5 text-sky-600" />
                      Pilih / Tampilkan Semua Tema ({DEFAULT_TEMA_G7KAIH.length})
                    </>
                  )}
                </button>
              )}

              {isModeLainnya && !isViewingArchive && (
                <>
                  <button
                    type="button"
                    onClick={handleAddEmptyLainnyaRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris Kosong
                  </button>
                  <button
                    type="button"
                    onClick={openAddTemaModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Kokurikuler
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Mode A: Pembelajaran Kolaboratif Lintas Disiplin Ilmu */}
          {isModeKolaboratif && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-16 border-r border-slate-200">Ceklist</th>
                    <th className="px-3 py-2.5 w-48 border-r border-slate-200">Tema Kokurikuler</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Penjabaran</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Contoh Kegiatan</th>
                    <th className="px-3 py-2.5 w-44">Dimensi Profil Lulusan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleKolaboratifThemes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Belum ada tema yang diceklis. Klik{" "}
                        <button
                          type="button"
                          onClick={() => setShowAllKolaboratifThemes(true)}
                          className="text-emerald-700 font-bold underline cursor-pointer"
                        >
                          Pilih / Tampilkan Semua Tema
                        </button>{" "}
                        untuk mencentang tema kokurikuler.
                      </td>
                    </tr>
                  ) : (
                    visibleKolaboratifThemes.map(item => {
                      const isChecked = selectedTemaIds.includes(item.id);
                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isChecked ? "bg-emerald-50/40" : "bg-white hover:bg-slate-50/60"
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center border-r border-slate-200 align-top">
                            <input
                              type="checkbox"
                              disabled={isViewingArchive}
                              checked={isChecked}
                              onChange={() => toggleKolaboratifTema(item.id)}
                              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-800 border-r border-slate-200 align-top">
                            <div className="flex flex-col gap-1">
                              <span>{item.tema}</span>
                              {item.isCustom && (
                                <div className="flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-sky-100 text-sky-800 border border-sky-200">
                                    Tambahan
                                  </span>
                                  {!isViewingArchive && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openEditTemaModal(item)}
                                        className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                        title="Edit tema tambahan"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCustomTema(item)}
                                        className="text-rose-400 hover:text-rose-600 cursor-pointer"
                                        title="Hapus tema tambahan"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 align-top leading-relaxed">
                            {item.penjabaran || "-"}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 align-top leading-relaxed">
                            {item.contohKegiatan || "-"}
                          </td>
                          <td className="px-2 py-2 align-top min-w-[215px]">
                            <ChecklistDropdown
                              placeholder="Pilih Profil Lulusan..."
                              options={getTemaDropdownOptions("kolaboratif")}
                              selectedValues={getEffectiveTemaItemIds(item)}
                              onToggle={indId => handleToggleTemaDimensi(item, indId)}
                              onSelectAll={() =>
                                handleSetTemaDimensiIds(
                                  item,
                                  selectedDims.length > 0 ? [...selectedDims] : DIMENSI_ITEMS.map(d => d.id)
                                )
                              }
                              onClear={() => handleSetTemaDimensiIds(item, [])}
                              accent="emerald"
                              disabled={isViewingArchive}
                              compact
                              showChips
                            />
                            {Array.isArray(temaDimensiMap[item.id]) && !isViewingArchive && (
                              <button
                                type="button"
                                onClick={() => handleResetTemaDimensi(item)}
                                className="mt-1 text-[9.5px] font-semibold text-slate-400 hover:text-emerald-700 underline cursor-pointer"
                              >
                                Reset ke otomatis
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Mode B: Gerakan Tujuh Kebiasaan Anak Indonesia Hebat (G7KAIH) */}
          {isModeG7Kaih && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-amber-50/70 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-16 border-r border-slate-200">Ceklist</th>
                    <th className="px-3 py-2.5 w-48 border-r border-slate-200">Tema Kokurikuler</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Penjabaran</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Contoh Kegiatan</th>
                    <th className="px-3 py-2.5 w-44">7KAIH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleG7Themes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Belum ada tema G7KAIH yang diceklis. Klik{" "}
                        <button
                          type="button"
                          onClick={() => setShowAllG7Themes(true)}
                          className="text-amber-700 font-bold underline cursor-pointer"
                        >
                          Pilih / Tampilkan Semua Tema
                        </button>{" "}
                        untuk mencentang tema G7KAIH.
                      </td>
                    </tr>
                  ) : (
                    visibleG7Themes.map(item => {
                      const isChecked = selectedTemaG7Ids.includes(item.id);
                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isChecked ? "bg-amber-50/40" : "bg-white hover:bg-slate-50/60"
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center border-r border-slate-200 align-top">
                            <input
                              type="checkbox"
                              disabled={isViewingArchive}
                              checked={isChecked}
                              onChange={() => toggleG7Tema(item.id)}
                              className="w-4 h-4 accent-amber-600 rounded cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-800 border-r border-slate-200 align-top">
                            {item.tema}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 align-top leading-relaxed">
                            {item.penjabaran}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 align-top leading-relaxed">
                            {item.contohKegiatan}
                          </td>
                          <td className="px-2 py-2 align-top min-w-[215px]">
                            <ChecklistDropdown
                              placeholder="Pilih 7KAIH..."
                              options={getTemaDropdownOptions("g7")}
                              selectedValues={getEffectiveTemaItemIds(item)}
                              onToggle={indId => handleToggleTemaDimensi(item, indId)}
                              onSelectAll={() =>
                                handleSetTemaDimensiIds(
                                  item,
                                  selectedKaih.length > 0 ? [...selectedKaih] : KAIH_ITEMS.map(k => k.id)
                                )
                              }
                              onClear={() => handleSetTemaDimensiIds(item, [])}
                              accent="amber"
                              disabled={isViewingArchive}
                              compact
                              showChips
                            />
                            {Array.isArray(temaDimensiMap[item.id]) && !isViewingArchive && (
                              <button
                                type="button"
                                onClick={() => handleResetTemaDimensi(item)}
                                className="mt-1 text-[9.5px] font-semibold text-slate-400 hover:text-amber-700 underline cursor-pointer"
                              >
                                Reset ke otomatis
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Mode C: Cara Lainnya (Editable Custom Table) */}
          {isModeLainnya && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12 border-r border-slate-200">No.</th>
                    <th className="px-3 py-2.5 w-48 border-r border-slate-200">Tema Kokurikuler</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Penjabaran</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Contoh Kegiatan</th>
                    <th className="px-3 py-2.5 w-48 border-r border-slate-200">Dimensi Profil Lulusan</th>
                    {!isViewingArchive && <th className="px-2 py-2.5 text-center w-20">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {caraLainnyaTemas.length === 0 ? (
                    <tr>
                      <td colSpan={isViewingArchive ? 5 : 6} className="px-4 py-6 text-center text-slate-500">
                        Belum ada tema kokurikuler pada mode <b>Cara Lainnya</b>. Klik{" "}
                        <b>Tambah Kokurikuler</b> atau <b>Tambah Baris Kosong</b> untuk mengisi.
                      </td>
                    </tr>
                  ) : (
                    caraLainnyaTemas.map((item, idx) => (
                      <tr key={item.id} className="bg-white hover:bg-slate-50/40">
                        <td className="px-3 py-2 text-center font-mono text-slate-500 border-r border-slate-200 align-top">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 align-top">
                          <input
                            type="text"
                            disabled={isViewingArchive}
                            placeholder="Nama tema..."
                            value={item.tema}
                            onChange={e => handleInlineLainnyaChange(item.id, "tema", e.target.value)}
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 align-top">
                          <textarea
                            rows={2}
                            disabled={isViewingArchive}
                            placeholder="Penjabaran kegiatan..."
                            value={item.penjabaran}
                            onChange={e => handleInlineLainnyaChange(item.id, "penjabaran", e.target.value)}
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 outline-none focus:border-emerald-500 resize-y disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 align-top">
                          <textarea
                            rows={2}
                            disabled={isViewingArchive}
                            placeholder="Contoh kegiatan..."
                            value={item.contohKegiatan}
                            onChange={e => handleInlineLainnyaChange(item.id, "contohKegiatan", e.target.value)}
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 outline-none focus:border-emerald-500 resize-y disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 align-top min-w-[220px]">
                          <ChecklistDropdown
                            placeholder="Pilih Dimensi / 7KAIH..."
                            options={getTemaDropdownOptions("lainnya")}
                            selectedValues={getEffectiveTemaItemIds(item)}
                            onToggle={indId => handleToggleTemaDimensi(item, indId)}
                            onSelectAll={() =>
                              handleSetTemaDimensiIds(item, [...selectedDims, ...selectedKaih])
                            }
                            onClear={() => handleSetTemaDimensiIds(item, [])}
                            accent="emerald"
                            disabled={isViewingArchive}
                            compact
                            showChips
                          />
                        </td>
                        {!isViewingArchive && (
                          <td className="px-2 py-2 text-center align-top">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditTemaModal(item)}
                                className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                                title="Edit lewat formulir"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomTema(item)}
                                className="p-1 rounded text-rose-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                title="Hapus baris"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {(isModeKolaboratif || isModeG7Kaih) && (
            <p className="text-[10.5px] text-slate-500">
              Centang tema yang dilaksanakan semester ini, lalu gunakan tombol{" "}
              <b>Tampilkan Hanya Diceklis</b> agar tampilan tetap ringkas (hanya tema yang diceklis yang ditampilkan).
            </p>
          )}
        </div>

        {/* Requirements status notice */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <BookmarkCheck className="w-4 h-4 text-emerald-600" />
            <span className="font-semibold text-slate-700">
              Terpilih: <strong className="text-emerald-700 font-extrabold text-sm">{activeItems.length}</strong> indikator aktif
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-semibold text-slate-700">
              Tema aktif: <strong className="text-sky-700 font-extrabold text-sm">{activeCheckedThemesForMode.length}</strong>
            </span>
            {activeItems.length < 2 ? (
              <span className="text-rose-600 bg-rose-50 rounded px-2.5 py-0.5 font-bold inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-rose-600" /> Minimal pilih 2 indikator untuk memvalidasi raport!
              </span>
            ) : (
              <span className="text-emerald-700 bg-emerald-50 rounded px-2.5 py-0.5 font-bold inline-flex items-center gap-1 border border-emerald-100">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Syarat Minimal Terpenuhi
              </span>
            )}
          </div>
          <div className="text-[10px] text-zinc-500 leading-relaxed font-medium">
            Pilih dimensi/kebiasaan sesuai rencana kerja semesteran sekolah agar daftar kolom di bawah ringkas.
          </div>
        </div>
      </div>

      {/* Main Grading Table Container */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden text-xs">
        {successMessage && (
          <div className="m-4 mb-0 p-3 bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-xl font-bold flex items-center gap-2 animate-fade-in">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            {successMessage}
          </div>
        )}

        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-sans">
            Tidak ada siswa terdaftar pada{" "}
            <b>
              Kelas {selectedClassAndParalel.kelas} ({selectedClassAndParalel.paralel})
            </b>
            .
          </div>
        ) : activeItems.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-sans border-2 border-dashed border-slate-200 rounded-xl m-4 flex flex-col justify-center items-center gap-2">
            <AlertTriangle className="w-10 h-10 text-amber-500" />
            <p className="font-bold text-slate-700">Tidak ada dimensi atau kebiasaan terpilih</p>
            <p className="text-xs text-slate-400">
              Silakan centang beberapa {isModeG7Kaih ? "7 Kebiasaan Utama" : "dimensi Profil Lulusan / 7KAIH"} di atas untuk memulai penilaian.
            </p>
          </div>
        ) : (
          <div className="p-4">
            <div className="overflow-x-auto border border-slate-200 rounded-lg bg-zinc-50/20">
              <table className="w-full text-left border-collapse min-w-[800px]">
                <thead className="bg-[#f0f5fa] text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th rowSpan={2} className="px-4 py-3 w-10 text-center border-r border-slate-200 font-bold">
                      No
                    </th>
                    <th rowSpan={2} className="px-4 py-3 w-56 border-r border-slate-200 font-bold">
                      Nama Siswa
                    </th>
                    <th
                      colSpan={activeItems.length}
                      className="px-4 py-1.5 text-center bg-slate-100 border-r border-slate-200 border-b border-slate-200 font-extrabold text-indigo-900 text-xs tracking-wide"
                    >
                      Predikat ({isLowerClass ? "MB/SB/BSH/SAB" : "SB/B/C/PB"})
                    </th>
                    <th rowSpan={2} className="px-4 py-3 w-96 font-extrabold text-slate-800">
                      Deskripsi Capaian Otomatis (Dapat Diedit Manual)
                    </th>
                  </tr>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-zinc-600">
                    {activeItems.map(item => (
                      <th
                        key={item.id}
                        className="px-2.5 py-2 text-center w-36 border-r border-slate-200 font-bold truncate"
                        title={item.label}
                      >
                        {item.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white font-semibold text-xs text-slate-700">
                  {filteredStudents.map((siswa, idx) => {
                    const descKey = `${siswa.id}_P5_DESC`;
                    const descVal = siswaEkstra[descKey] || "";

                    return (
                      <tr key={siswa.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3 text-center border-r border-slate-200 font-mono text-zinc-400">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-200 font-bold text-slate-800 uppercase">
                          <div>{siswa.nama}</div>
                          <div className="text-[9px] font-bold text-slate-400 uppercase">
                            NIS: {siswa.nis || "-"}
                          </div>
                        </td>

                        {activeItems.map(item => {
                          const scoreVal = getSiswaScore(siswa.id, item.id);

                          return (
                            <td key={item.id} className="px-2 py-2.5 border-r border-slate-200 text-center">
                              {isLowerClass ? (
                                <select
                                  disabled={isViewingArchive}
                                  className={`w-full text-[11px] font-bold rounded-md border py-1.5 px-1 outline-none text-center transition-colors disabled:opacity-75 disabled:cursor-not-allowed ${
                                    scoreVal === "MB"
                                      ? "bg-red-50 border-red-200 text-red-700 font-extrabold"
                                      : scoreVal === "SB"
                                      ? "bg-amber-50 border-amber-200 text-amber-700 font-extrabold"
                                      : scoreVal === "BSH"
                                      ? "bg-sky-50 border-sky-200 text-sky-700 font-extrabold"
                                      : scoreVal === "SAB"
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-extrabold"
                                      : "bg-white border-slate-200 text-slate-500"
                                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                                  value={scoreVal}
                                  onChange={e => handleScoreChange(siswa.id, item.id, e.target.value)}
                                >
                                  <option value="">-</option>
                                  <option value="MB">MB (Mulai Berkembang)</option>
                                  <option value="SB">SB (Sedang Berkembang)</option>
                                  <option value="BSH">BSH (Berkembang Sesuai Harapan)</option>
                                  <option value="SAB">SAB (Sangat Berkembang)</option>
                                </select>
                              ) : (
                                <select
                                  disabled={isViewingArchive}
                                  className={`w-full text-[11px] font-bold rounded-md border py-1.5 px-1 outline-none text-center transition-colors disabled:opacity-75 disabled:cursor-not-allowed ${
                                    scoreVal === "SB"
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-extrabold"
                                      : scoreVal === "B"
                                      ? "bg-sky-50 border-sky-200 text-sky-700 font-extrabold"
                                      : scoreVal === "C"
                                      ? "bg-amber-50 border-amber-200 text-amber-700 font-extrabold"
                                      : scoreVal === "PB"
                                      ? "bg-red-50 border-red-200 text-red-700 font-extrabold"
                                      : "bg-white border-slate-200 text-slate-500"
                                  } ${isViewingArchive ? "" : "cursor-pointer"}`}
                                  value={scoreVal}
                                  onChange={e => handleScoreChange(siswa.id, item.id, e.target.value)}
                                >
                                  <option value="">-</option>
                                  <option value="SB">SB (Sangat Baik)</option>
                                  <option value="B">B (Baik)</option>
                                  <option value="C">C (Cukup)</option>
                                  <option value="PB">PB (Perlu Bimbingan)</option>
                                </select>
                              )}
                            </td>
                          );
                        })}

                        <td className="px-3 py-2">
                          <textarea
                            rows={2}
                            disabled={isViewingArchive}
                            className="w-full rounded-md border border-slate-200 p-2 text-xs font-sans font-medium outline-none bg-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 transition-colors resize-y leading-relaxed disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            placeholder="Deskripsi kokurikuler akan ter-generate otomatis saat predikat diisi..."
                            value={descVal}
                            onChange={e => handleManualDescChange(siswa.id, e.target.value)}
                          />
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

      {/* Legend & Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-5 text-slate-600 uppercase tracking-wider text-[9px]">
        <div className="space-y-1.5">
          <span className="font-bold text-slate-700 text-[10px] block mb-1">
            Standardisasi Predikat Kokurikuler:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5 leading-relaxed">
            <div className="space-y-1 bg-white p-2.5 rounded-lg border border-slate-100">
              <span className="font-extrabold text-emerald-800 text-[10px] block border-b border-slate-100 pb-0.5">
                KELAS I–III
              </span>
              <div>
                <strong className="text-red-700">MB</strong> = Mulai Berkembang
              </div>
              <div>
                <strong className="text-amber-700">SB</strong> = Sedang Berkembang
              </div>
              <div>
                <strong className="text-sky-700">BSH</strong> = Berkembang Sesuai Harapan
              </div>
              <div>
                <strong className="text-emerald-700">SAB</strong> = Sangat Berkembang
              </div>
            </div>
            <div className="space-y-1 bg-white p-2.5 rounded-lg border border-slate-100">
              <span className="font-extrabold text-indigo-800 text-[10px] block border-b border-slate-100 pb-0.5">
                KELAS IV–VI
              </span>
              <div>
                <strong className="text-emerald-700">SB</strong> = Sangat Baik
              </div>
              <div>
                <strong className="text-sky-700">B</strong> = Baik
              </div>
              <div>
                <strong className="text-amber-700">C</strong> = Cukup
              </div>
              <div>
                <strong className="text-red-700">PB</strong> = Perlu Bimbingan
              </div>
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <span className="font-bold text-slate-700 text-[10px] block mb-1">
            Panduan Operator Guru Kelas:
          </span>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            1. <strong>Cara Pelaksanaan:</strong> Pilih Pembelajaran Kolaboratif Lintas Disiplin Ilmu (8 Standar Kelulusan), G7KAIH (7 Kebiasaan Utama), atau Cara Lainnya (gabungan keduanya).
          </p>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            2. <strong>Tema Kokurikuler:</strong> Centang tema yang digunakan semester ini (atau tambahkan tema baru melalui tombol <b>Tambah Kokurikuler</b>). Hanya tema yang diceklis yang ditampilkan saat filter aktif.
          </p>
          <p className="text-slate-500 font-sans tracking-normal normal-case leading-relaxed font-semibold">
            3. <strong>Deskripsi Otomatis:</strong> Kalimat capaian otomatis menyertakan tema aktif dan predikat siswa, serta tetap dapat diedit manual langsung pada tabel.
          </p>
        </div>
      </div>

      {/* Modal Tambah / Edit Tema Kokurikuler */}
      {isTemaModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemaModal}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 bg-emerald-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold font-display">
                  {editingTemaId ? "Edit Tema Kokurikuler" : "Tambah Kokurikuler"}
                </h2>
                <p className="text-[11px] text-emerald-200">{caraPelaksanaan}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsTemaModalOpen(false)}
                className="p-1 rounded-lg hover:bg-emerald-800 text-emerald-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tema Kokurikuler <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={temaForm.tema}
                  onChange={e => setTemaForm(prev => ({ ...prev, tema: e.target.value }))}
                  placeholder="Contoh: Aku Cinta Lingkungan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Penjabaran</label>
                <textarea
                  rows={2}
                  value={temaForm.penjabaran}
                  onChange={e => setTemaForm(prev => ({ ...prev, penjabaran: e.target.value }))}
                  placeholder="Uraian singkat tujuan/penjabaran tema..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500 resize-y"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Contoh Kegiatan</label>
                <textarea
                  rows={2}
                  value={temaForm.contohKegiatan}
                  onChange={e => setTemaForm(prev => ({ ...prev, contohKegiatan: e.target.value }))}
                  placeholder="Contoh aktivitas siswa di sekolah/rumah..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500 resize-y"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Dimensi Profil Lulusan</label>
                <ChecklistDropdown
                  placeholder="Pilih Dimensi Kelulusan / 7KAIH..."
                  options={
                    isModeLainnya
                      ? [
                          ...DIMENSI_ITEMS.map(d => ({
                            value: d.short,
                            label: d.label,
                            short: d.short,
                            group: "Dimensi Kelulusan"
                          })),
                          ...KAIH_ITEMS.map(k => ({
                            value: k.label,
                            label: k.label,
                            short: k.label,
                            group: "7 Kebiasaan Utama (7KAIH)"
                          }))
                        ]
                      : DIMENSI_ITEMS.map(d => ({
                          value: d.short,
                          label: d.label,
                          short: d.short
                        }))
                  }
                  selectedValues={temaForm.dimensiLabel
                    .split(",")
                    .map(s => s.trim())
                    .filter(Boolean)}
                  onToggle={chip => toggleDimensiChipInForm(chip)}
                  onClear={() => setTemaForm(prev => ({ ...prev, dimensiLabel: "" }))}
                  accent="emerald"
                  showChips
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsTemaModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {editingTemaId ? "Simpan Perubahan" : "Simpan Tema"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
