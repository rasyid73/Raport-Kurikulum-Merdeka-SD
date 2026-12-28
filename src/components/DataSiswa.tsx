import React, { useMemo, useState } from "react";
import { Siswa, Sekolah, formatKelasLabel, getKelasListForJenjang, normalizeJenjang, normalizeKelasCode, sortSiswaByName } from "../types";
import { Users, Plus, Edit2, Trash2, Check, X, FileText, Printer, Download, Upload, Eye, EyeOff, Database, RefreshCw, HelpCircle, Server, CheckCircle, Wifi, Play, AlertCircle, MessageSquare } from "lucide-react";
import * as XLSX from "xlsx";
import { showAlert, showConfirm } from "../utils/uiFeedback";

interface DataSiswaProps {
  siswaList: Siswa[];
  sekolah: Sekolah;
  onAdd: (siswa: Omit<Siswa, "id">) => void;
  onEdit: (siswa: Siswa) => void;
  onDelete: (id: string) => void;
  onBulkAdd?: (siswa: Omit<Siswa, "id">[]) => void;
  onTriggerWhatsApp?: (siswaId: string) => void;
  onResetAll?: () => void;
  isViewingArchive?: boolean;
}

export default function DataSiswa({ siswaList, sekolah, onAdd, onEdit, onDelete, onBulkAdd, onTriggerWhatsApp, onResetAll, isViewingArchive = false }: DataSiswaProps) {
  const effectiveJenjang = normalizeJenjang(sekolah.jenjang);
  const jenjangKelasList = getKelasListForJenjang(effectiveJenjang);
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeCoverSiswa, setActiveCoverSiswa] = useState<Siswa | null>(null);
  const [expandedSiswaId, setExpandedSiswaId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Load custom logo if uploaded, otherwise use official high-fidelity /tutwuri.png image directly
  const [customLogoUrl, setCustomLogoUrl] = useState<string>(() => {
    return localStorage.getItem("rapor_custom_logo") || "";
  });

  React.useEffect(() => {
    const handleStorageChange = () => {
      setCustomLogoUrl(localStorage.getItem("rapor_custom_logo") || "");
    };
    window.addEventListener("storage", handleStorageChange);
    // Add custom event listener for in-app instant updates
    window.addEventListener("rapor_custom_logo_updated", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("rapor_custom_logo_updated", handleStorageChange);
    };
  }, []);

  const [filterSearch, setFilterSearch] = useState("");
  const [filterKelas, setFilterKelas] = useState("Semua");
  const [filterParalel, setFilterParalel] = useState("Semua");

  const [form, setForm] = useState<Omit<Siswa, "id">>({
    nama: "",
    nis: "",
    nisn: "",
    jenisKelamin: "Laki-laki",
    tempatLahir: "",
    tanggalLahir: "",
    agama: "Islam",
    statusKeluarga: "Anak Kandung",
    anakKe: "1",
    alamatRumah: "",
    namaAyah: "",
    pekerjaanAyah: "",
    namaIbu: "",
    pekerjaanIbu: "",
    noHp: "",
    namaWali: "-",
    pekerjaanWali: "-",
    sekolahAsal: "-",
    desaKelurahan: "",
    kecamatan: "",
    kabupatenKota: "",
    provinsi: "",
    kelas: "V",
    paralel: "A",
    statusSiswa: "Aktif",
    catatanWali: ""
  });

  const [editForm, setEditForm] = useState<Siswa>({
    id: "",
    nama: "",
    nis: "",
    nisn: "",
    jenisKelamin: "Laki-laki",
    tempatLahir: "",
    tanggalLahir: "",
    agama: "Islam",
    statusKeluarga: "Anak Kandung",
    anakKe: "1",
    alamatRumah: "",
    namaAyah: "",
    pekerjaanAyah: "",
    namaIbu: "",
    pekerjaanIbu: "",
    noHp: "",
    namaWali: "-",
    pekerjaanWali: "-",
    sekolahAsal: "-",
    desaKelurahan: "",
    kecamatan: "",
    kabupatenKota: "",
    provinsi: "",
    kelas: "V",
    paralel: "A",
    statusSiswa: "Aktif",
    catatanWali: ""
  });

  const filteredSiswaList = useMemo(() => {
    const searchLower = filterSearch.toLowerCase().trim();
    const filtered = siswaList.filter(siswa => {
      const matchSearch = !searchLower ||
        siswa.nama.toLowerCase().includes(searchLower) ||
        siswa.nis.includes(searchLower) ||
        siswa.nisn.includes(searchLower);
      const matchKelas = filterKelas === "Semua" || siswa.kelas === filterKelas;
      const matchParalel = filterParalel === "Semua" || siswa.paralel === filterParalel;
      return matchSearch && matchKelas && matchParalel;
    });
    return sortSiswaByName(filtered);
  }, [siswaList, filterSearch, filterKelas, filterParalel]);

  const isUsableId = (v: string) => v !== "" && v !== "-";

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanNis = form.nis.trim();
    const cleanNisn = form.nisn.trim();
    const duplicate = siswaList.find(
      s =>
        (isUsableId(cleanNisn) && isUsableId(s.nisn.trim()) && s.nisn.trim() === cleanNisn) ||
        (isUsableId(cleanNis) && isUsableId(s.nis.trim()) && s.nis.trim() === cleanNis)
    );
    if (duplicate) {
      showAlert(`NIS/NISN sudah terdaftar atas nama ${duplicate.nama} (Kelas ${duplicate.kelas}-${duplicate.paralel}).`, "warning");
      return;
    }
    onAdd({
      ...form,
      nama: form.nama.trim().toUpperCase(),
      nis: cleanNis,
      nisn: cleanNisn
    });
    setForm({
      nama: "",
      nis: "",
      nisn: "",
      jenisKelamin: "Laki-laki",
      tempatLahir: "",
      tanggalLahir: "",
      agama: "Islam",
      statusKeluarga: "Anak Kandung",
      anakKe: "1",
      alamatRumah: "",
      namaAyah: "",
      pekerjaanAyah: "",
      namaIbu: "",
      pekerjaanIbu: "",
      noHp: "",
      namaWali: "-",
      pekerjaanWali: "-",
      sekolahAsal: "-",
      desaKelurahan: "",
      kecamatan: "",
      kabupatenKota: "",
      provinsi: "",
      kelas: "V",
      paralel: "A",
      statusSiswa: "Aktif",
      catatanWali: ""
    });
    setIsAdding(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    const cleanNis = editForm.nis.trim();
    const cleanNisn = editForm.nisn.trim();
    const duplicate = siswaList.find(
      s =>
        s.id !== editForm.id &&
        ((isUsableId(cleanNisn) && isUsableId(s.nisn.trim()) && s.nisn.trim() === cleanNisn) ||
          (isUsableId(cleanNis) && isUsableId(s.nis.trim()) && s.nis.trim() === cleanNis))
    );
    if (duplicate) {
      showAlert(`NIS/NISN sudah digunakan oleh siswa ${duplicate.nama}.`, "warning");
      return;
    }
    onEdit({ ...editForm, nama: editForm.nama.trim().toUpperCase(), nis: cleanNis, nisn: cleanNisn });
    setEditingId(null);
  };

  const printCover = () => {
    window.print();
  };

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewingArchive) {
      e.target.value = "";
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        
        // Read raw 2D array representing lines and cell grids
        const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });

        if (!rows || rows.length === 0) {
          showAlert("File Excel kosong atau format kolom tidak sesuai.", "warning");
          return;
        }

        // --- HIGH ACCURACY INTUITIVE DETECTOR FOR DAPODIK EXCEL VS STANDARD TEMPLATE ---
        let importMode: "dapodik" | "template" = "template";
        let headerRowIndex = -1;

        // Verify if any Indicator of Dapodik Unduhan exists in the first 15 rows of the Excel sheet
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const row = rows[i];
          if (Array.isArray(row)) {
            for (const cell of row) {
              if (cell !== null && cell !== undefined) {
                const str = String(cell).toLowerCase().trim();
                if (
                  str.includes("daftar peserta didik") ||
                  str.includes("tanggal unduh") ||
                  str.includes("dapodik") ||
                  str.includes("jumlah siswa ditarik") ||
                  (str.includes("sd negeri") && i < 5) ||
                  (str.includes("prov. jawa tengah") && i < 5)
                ) {
                  importMode = "dapodik";
                  break;
                }
              }
            }
          }
          if (importMode === "dapodik") break;
        }

        if (importMode === "dapodik") {
          // Dapodik Unduhan file starts parsing on the 7th row, header is on row 6 (index 5)
          // We search index 4 to 12 for a row containing typical Dapodik columns like "no" (for row number count), "nama", "nipd", or "nisn"
          for (let i = 4; i <= Math.min(rows.length - 1, 12); i++) {
            const row = rows[i];
            if (Array.isArray(row)) {
              let hasNo = false;
              let hasNama = false;
              let hasNipdOrNisn = false;
              row.forEach(cell => {
                if (cell === null || cell === undefined) return;
                const s = String(cell).toLowerCase().trim();
                if (s === "no" || s === "no." || s === "nomor" || s === "nomor urut") hasNo = true;
                if (s === "nama" || s === "nama lengkap" || s === "nama peserta didik") hasNama = true;
                if (s === "nipd" || s === "nisn" || s === "nis" || s === "jk" || s === "jenis kelamin") hasNipdOrNisn = true;
              });

              if (hasNama && (hasNo || hasNipdOrNisn)) {
                headerRowIndex = i;
                break;
              }
            }
          }

          if (headerRowIndex === -1 && rows.length > 5) {
            headerRowIndex = 5; // Default fallback to Row 6 (index 5) for Standard Dapodik format
          }
        } else {
          // Standard Template mode. Header is row 1 (index 0). Data starts at row 2 (index 1)
          importMode = "template";
          headerRowIndex = 0;
        }

        console.log(`[Impor Siswa] Deteksi Mode: ${importMode.toUpperCase()}, Baris Header: ${headerRowIndex + 1}`);

        const mappedSiswaList: Omit<Siswa, "id">[] = [];

        if (headerRowIndex !== -1) {
          const headers = rows[headerRowIndex];
          const colIndexes: { [key: string]: number } = {};

          headers.forEach((cell: any, colIdx: number) => {
            if (cell === null || cell === undefined) return;
            const label = String(cell).toLowerCase().trim();
            
            // Exclude "no", "no.", "nomor", etc. from matching the name column to prevent numbering column being read as student name!
            if (
              (label.includes("nama") || label.includes("peserta didik") || label.includes("student") || label.includes("murid")) &&
              !label.includes("ayah") && !label.includes("bapak") && !label.includes("ibu") && !label.includes("wali") && 
              !label.includes("sekolah") && !label.includes("pekerjaan") && !label.includes("tempat") && !label.includes("tanggal") && !label.includes("tgl") &&
              label !== "no" && label !== "no." && label !== "nomor" && label !== "nomor urut" && label !== "no urut" && label !== "no_urut"
            ) {
              colIndexes["nama"] = colIdx;
            } else if (
              label === "nis" || label === "nipd" || label === "nomor induk" || label === "no induk" || 
              label === "no. induk" || label === "no_induk" || label.includes("nipd/nis") || label.includes("nis/nipd") ||
              label.includes("nis/no_induk") || label.includes("nipd")
            ) {
              colIndexes["nis"] = colIdx;
            } else if (label === "nisn" || label.includes("nisn")) {
              colIndexes["nisn"] = colIdx;
            } else if (
              label.includes("l/p") || label.includes("l / p") || label.includes("jenis kelamin") || 
              label.includes("kelamin") || label === "jk" || label === "sex" || label === "gender"
            ) {
              colIndexes["jk"] = colIdx;
            } else if (
              (label.includes("tempat") && label.includes("lahir")) || 
              label === "tempat_lahir" || label === "tmp_lahir"
            ) {
              colIndexes["tempat_lahir"] = colIdx;
            } else if (
              ((label.includes("tanggal") || label.includes("tgl")) && label.includes("lahir")) || 
              label === "tanggal_lahir" || label === "tgl_lahir"
            ) {
              colIndexes["tanggal_lahir"] = colIdx;
            } else if (label.includes("agama")) {
              colIndexes["agama"] = colIdx;
            } else if (
              label === "alamat" || label.includes("alamat jalan") || label.includes("jalan") || label.includes("alamat rumah") || label.includes("alamat tinggal")
            ) {
              colIndexes["alamat"] = colIdx;
            } else if (
              label.includes("pekerjaan") && (label.includes("ayah") || label.includes("bapak"))
            ) {
              colIndexes["pekerjaan_ayah"] = colIdx;
            } else if (
              (label.includes("ayah") || label.includes("bapak")) && 
              (label.includes("nama") || label.includes("kandung") || label === "ayah" || label === "bapak")
            ) {
              colIndexes["ayah"] = colIdx;
            } else if (
              label.includes("pekerjaan") && label.includes("ibu")
            ) {
              colIndexes["pekerjaan_ibu"] = colIdx;
            } else if (
              label.includes("ibu") && 
              (label.includes("nama") || label.includes("kandung") || label === "ibu")
            ) {
              colIndexes["ibu"] = colIdx;
            } else if (
              label.includes("pekerjaan") && label.includes("wali")
            ) {
              colIndexes["pekerjaan_wali"] = colIdx;
            } else if (
              label.includes("wali") && 
              (label.includes("nama") || label === "wali") && 
              !label.includes("catatan") && !label.includes("saran") && !label.includes("kelas")
            ) {
              colIndexes["wali"] = colIdx;
            } else if (
              label.includes("hp") || label.includes("telepon") || label.includes("telp") || label.includes("telpon") || 
              label.includes("phone") || label.includes("wa") || label.includes("whatsapp") || label.includes("no_hp") || 
              label.includes("no.hp")
            ) {
              colIndexes["no_hp"] = colIdx;
            } else if (
              (label.includes("sekolah") && label.includes("asal")) || 
              label === "sekolah_asal" || label === "asal_sekolah"
            ) {
              colIndexes["sekolah_asal"] = colIdx;
            } else if (
              label === "desa" || label === "kelurahan" || label.includes("desa") || label.includes("kelurahan")
            ) {
              colIndexes["desa"] = colIdx;
            } else if (label.includes("kecamatan")) {
              colIndexes["kecamatan"] = colIdx;
            } else if (label.includes("kabupaten") || label.includes("kota")) {
              colIndexes["kabupaten"] = colIdx;
            } else if (label.includes("provinsi") || label === "prov") {
              colIndexes["provinsi"] = colIdx;
            } else if (
              label === "rombel" || label.includes("rombongan") || label === "kelas" || label.includes("tingkatan") || 
              label.includes("rombel saat ini") || label === "rombel kelas"
            ) {
              colIndexes["rombel"] = colIdx;
            } else if (
              label.includes("paralel") && !label.includes("nama")
            ) {
              colIndexes["rombel_paralel"] = colIdx;
            } else if (
              label.includes("status") && !label.includes("keluarga")
            ) {
              colIndexes["status_siswa"] = colIdx;
            } else if (label.includes("catatan") || label.includes("saran")) {
              colIndexes["catatan_wali"] = colIdx;
            }
          });

          // Process student rows starting from immediately after the header
          for (let j = headerRowIndex + 1; j < rows.length; j++) {
            const row = rows[j];
            if (!row || !Array.isArray(row) || row.length === 0) continue;

            const nameIdx = colIndexes["nama"];
            if (nameIdx === undefined) continue;

            const namaSiswa = String(row[nameIdx] || "").trim();
            const namaLower = namaSiswa.toLowerCase();
            // Ignore separator/subheaders/empty/total summaries or exact header rows (without dropping names like PURNAMA)
            if (
              !namaSiswa ||
              namaLower === "nama" ||
              namaLower === "nama lengkap" ||
              namaLower === "nama siswa" ||
              namaLower === "nama peserta didik" ||
              namaLower.includes("daftar peserta didik") ||
              namaSiswa.startsWith("---") ||
              namaSiswa.startsWith("===") ||
              namaLower.startsWith("total") ||
              namaLower.startsWith("halaman")
            ) {
              continue;
            }

            const getVal = (colKey: string, fallback = ""): string => {
              const idx = colIndexes[colKey];
              if (idx !== undefined && row[idx] !== undefined && row[idx] !== null) {
                return String(row[idx]).trim();
              }
              return fallback;
            };

            const jkRaw = getVal("jk", "Laki-laki").toUpperCase();
            const jenisKelamin = (jkRaw === "P" || jkRaw === "PR" || jkRaw === "PEREMPUAN" || jkRaw.includes("PREMP") || jkRaw.includes("WANITA") || jkRaw === "PEREMPUAN (P)") ? "Perempuan" : "Laki-laki";

            const rawRombel = getVal("rombel", jenjangKelasList[0] || "I");
            let rombelKelas = jenjangKelasList[0] || "I";
            let rombelParalel = "A";

            const upperRombel = rawRombel.toUpperCase();
            // Match multi-jenjang Arabic numbers (1-12), PAUD/TK, or Roman numerals (I-XII)
            const numMatch = upperRombel.match(/(?:^|\D)(1[0-2]|[1-9])(?:\D|$)/);
            if (numMatch) {
              const candidate = normalizeKelasCode(numMatch[1]);
              if (jenjangKelasList.includes(candidate)) {
                rombelKelas = candidate;
              }
            } else if (/\bTK\s*A\b|^A(?:\b|\s|\-)/.test(upperRombel) && jenjangKelasList.includes("A")) {
              rombelKelas = "A";
            } else if (/\bTK\s*B\b|^B(?:\b|\s|\-)/.test(upperRombel) && jenjangKelasList.includes("B")) {
              rombelKelas = "B";
            } else if (/\b(KB|PAUD|PLAYGROUP)\b/.test(upperRombel) && jenjangKelasList.includes("KB")) {
              rombelKelas = "KB";
            } else {
              const romanMatch = upperRombel.match(/\b(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/);
              if (romanMatch && jenjangKelasList.includes(romanMatch[1])) {
                rombelKelas = romanMatch[1];
              }
            }

            const lastChar = rawRombel.trim().slice(-1).toUpperCase();
            if (["A", "B", "C", "D"].includes(lastChar)) {
              rombelParalel = lastChar;
            } else {
              const rParalel = getVal("rombel_paralel", "A").toUpperCase();
              rombelParalel = ["A", "B", "C", "D"].includes(rParalel) ? rParalel : "A";
            }

            // Clean & map dates if serial or common DD-MM-YYYY / DD/MM/YYYY / YYYY/MM/DD string
            let tglLahir = getVal("tanggal_lahir");
            if (tglLahir && !isNaN(Number(tglLahir)) && Number(tglLahir) > 20000) {
              try {
                const dateObj = new Date((Number(tglLahir) - 25569) * 86400 * 1000);
                tglLahir = dateObj.toISOString().split('T')[0];
              } catch(e) {}
            } else if (tglLahir) {
              const ddmmyyyy = tglLahir.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
              const yyyymmdd = tglLahir.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
              if (ddmmyyyy) {
                const [, d, m, y] = ddmmyyyy;
                tglLahir = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
              } else if (yyyymmdd) {
                const [, y, m, d] = yyyymmdd;
                tglLahir = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
              }
            }

            const mapped: Omit<Siswa, "id"> = {
              nama: namaSiswa.toUpperCase(),
              nis: getVal("nis"),
              nisn: getVal("nisn"),
              jenisKelamin,
              tempatLahir: getVal("tempat_lahir"),
              tanggalLahir: tglLahir,
              agama: getVal("agama", "Islam"),
              statusKeluarga: getVal("status_keluarga", "Anak Kandung"),
              anakKe: getVal("anak_ke", "1"),
              alamatRumah: getVal("alamat"),
              namaAyah: getVal("ayah"),
              pekerjaanAyah: getVal("pekerjaan_ayah"),
              namaIbu: getVal("ibu"),
              pekerjaanIbu: getVal("pekerjaan_ibu"),
              noHp: getVal("no_hp"),
              namaWali: getVal("wali", "-"),
              pekerjaanWali: getVal("pekerjaan_wali", "-"),
              sekolahAsal: getVal("sekolah_asal", "-"),
              desaKelurahan: getVal("desa"),
              kecamatan: getVal("kecamatan"),
              kabupatenKota: getVal("kabupaten"),
              provinsi: getVal("provinsi"),
              kelas: rombelKelas,
              paralel: rombelParalel,
              statusSiswa: getVal("status_siswa", "Aktif"),
              catatanWali: getVal("catatan_wali", "")
            };

            mappedSiswaList.push(mapped);
          }
        }

        // --- INSTANT VALIDATION FOR DUPLICATE NISN ---
        const duplicateNisnsInFile: string[] = [];
        const seenNisns = new Set<string>();

        mappedSiswaList.forEach((siswa) => {
          const trimmed = siswa.nisn ? siswa.nisn.trim() : "";
          if (trimmed && trimmed !== "-") {
            if (seenNisns.has(trimmed)) {
              if (!duplicateNisnsInFile.includes(trimmed)) {
                duplicateNisnsInFile.push(trimmed);
              }
            }
            seenNisns.add(trimmed);
          }
        });

        if (duplicateNisnsInFile.length > 0) {
          const dupNames: string[] = [];
          mappedSiswaList.forEach(s => {
            if (s.nisn && duplicateNisnsInFile.includes(s.nisn.trim())) {
              dupNames.push(`- ${s.nama.toUpperCase().trim()} (NISN: ${s.nisn.trim()})`);
            }
          });

          const confirmation = await showConfirm(
            `Sistem mendeteksi beberapa NISN duplikat dalam satu file impor:\n\n` +
              dupNames.slice(0, 12).join("\n") +
              (dupNames.length > 12 ? `\n...dan ${dupNames.length - 12} lainnya` : "") +
              `\n\nLanjutkan impor data siswa ini?`,
            {
              title: "Deteksi NISN Duplikat dalam File",
              confirmLabel: "Lanjutkan Impor",
              cancelLabel: "Batalkan"
            }
          );

          if (!confirmation) {
            e.target.value = "";
            return;
          }
        }

        if (mappedSiswaList.length === 0) {
          showAlert("Tidak dapat mendeteksi atau mengimpor data peserta didik. Pastikan kolom Nama Peserta Didik atau Nama Lengkap ada pada file Excel.", "warning");
          return;
        }

        const sortedMappedSiswa = sortSiswaByName(mappedSiswaList);
        if (onBulkAdd) {
          onBulkAdd(sortedMappedSiswa);
        } else {
          sortedMappedSiswa.forEach(s => onAdd(s));
        }

        showAlert(
          `Berhasil mengimpor & mengintegrasikan ${mappedSiswaList.length} data murid (${importMode === "dapodik" ? "Format Unduhan Dapodik" : "Format Template"}).`,
          "success"
        );
      } catch (err) {
        console.error("error importing excel", err);
        showAlert("Terjadi kesalahan saat mengurai file Excel. Pastikan file berformat Excel/Spreadsheet modern.", "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.onerror = () => {
      e.target.value = "";
      showAlert("Gagal membaca file Excel. Silakan coba pilih ulang file.", "error");
    };
    reader.readAsArrayBuffer(file);
  };

  const downloadTemplate = () => {
    const header = [
      "Nama Lengkap", "NIS", "NISN", "Jenis Kelamin", "Tempat Lahir", "Tanggal Lahir",
      "Agama", "Alamat Rumah", "Nama Ayah", "Pekerjaan Ayah", "Nama Ibu", "Pekerjaan Ibu",
      "No.HP/WhatsApp", "Nama Wali", "Pekerjaan Wali", "Sekolah Asal", "Desa/Kelurahan",
      "Kecamatan", "Kabupaten/Kota", "Provinsi", "Tingkatan Kelas", "Rombel Paralel"
    ];
    
    const sample = [
      {
        "Nama Lengkap": "ADI SAPUTRA",
        "NIS": "5440",
        "NISN": "0123456788",
        "Jenis Kelamin": "Laki-laki",
        "Tempat Lahir": "Sambas",
        "Tanggal Lahir": "2014-06-21",
        "Agama": "Islam",
        "Alamat Rumah": "Dusun Parit III",
        "Nama Ayah": "SAMSUL",
        "Pekerjaan Ayah": "Petani",
        "Nama Ibu": "FATIMAH",
        "Pekerjaan Ibu": "Ibu Rumah Tangga",
        "No.HP/WhatsApp": "081255554321",
        "Nama Wali": "-",
        "Pekerjaan Wali": "-",
        "Sekolah Asal": "TK Melati",
        "Desa/Kelurahan": "Sungai Kelambu",
        "Kecamatan": "Tebas",
        "Kabupaten/Kota": "Sambas",
        "Provinsi": "Kalimantan Barat",
        "Tingkatan Kelas": "V",
        "Rombel Paralel": "A"
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(sample, { header });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "FormatSiswa");
    XLSX.writeFile(workbook, "Template_Siswa_Raport.xlsx");
  };

  const exportToExcel = () => {
    if (filteredSiswaList.length === 0) {
      showAlert("Tidak ada data siswa untuk diekspor.", "warning");
      return;
    }

    const header = [
      "No", "Nama Peserta Didik", "NIS", "NISN", "Jenis Kelamin", "Tempat Lahir", "Tanggal Lahir",
      "Agama", "Status Dalam Keluarga", "Anak Ke", "Alamat Rumah", "Nama Ayah Kandung", "Pekerjaan Ayah", 
      "Nama Ibu Kandung", "Pekerjaan Ibu", "Nama Wali", "Pekerjaan Wali", "No HP/WhatsApp", "Sekolah Asal", 
      "Desa/Kelurahan", "Kecamatan", "Kabupaten/Kota", "Provinsi", "Rombel Kelas", "Rombel Paralel",
      "Status Siswa", "Catatan Wali Kelas"
    ];

    const data = filteredSiswaList.map((s, index) => ({
      "No": index + 1,
      "Nama Peserta Didik": s.nama.toUpperCase(),
      "NIS": s.nis || "",
      "NISN": s.nisn || "",
      "Jenis Kelamin": s.jenisKelamin || "Laki-laki",
      "Tempat Lahir": s.tempatLahir || "",
      "Tanggal Lahir": s.tanggalLahir || "",
      "Agama": s.agama || "Islam",
      "Status Dalam Keluarga": s.statusKeluarga || "Anak Kandung",
      "Anak Ke": s.anakKe || "1",
      "Alamat Rumah": s.alamatRumah || "",
      "Nama Ayah Kandung": s.namaAyah || "",
      "Pekerjaan Ayah": s.pekerjaanAyah || "",
      "Nama Ibu Kandung": s.namaIbu || "",
      "Pekerjaan Ibu": s.pekerjaanIbu || "",
      "Nama Wali": s.namaWali || "-",
      "Pekerjaan Wali": s.pekerjaanWali || "-",
      "No HP/WhatsApp": s.noHp || "",
      "Sekolah Asal": s.sekolahAsal || "-",
      "Desa/Kelurahan": s.desaKelurahan || "",
      "Kecamatan": s.kecamatan || "",
      "Kabupaten/Kota": s.kabupatenKota || "",
      "Provinsi": s.provinsi || "",
      "Rombel Kelas": s.kelas || "V",
      "Rombel Paralel": s.paralel || "A",
      "Status Siswa": s.statusSiswa || "Aktif",
      "Catatan Wali Kelas": s.catatanWali || ""
    }));

    const worksheet = XLSX.utils.json_to_sheet(data, { header });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Data_Siswa");
    XLSX.writeFile(workbook, `Ekspor_Data_Siswa_Kelas_${filterKelas}_Paralel_${filterParalel}.xlsx`);
  };

  return (
    <div id="data-siswa" className="space-y-6 text-xs">
      {/* Reset Confirmation Modal */}
      {confirmReset && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-rose-100 animate-fade-in text-slate-800">
            <div className="flex items-center gap-3 text-rose-600 mb-4">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <h3 className="text-sm font-black uppercase tracking-wider font-display">Konfirmasi Reset Seluruh Data Siswa</h3>
            </div>
            
            <p className="text-xs text-slate-600 leading-relaxed font-semibold">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-extrabold">seluruh data peserta didik ({siswaList.length} siswa)</strong> secara permanen?
            </p>
            
            <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-[10px] text-rose-900 leading-normal font-sans">
              <strong>PENTING:</strong> Tindakan ini akan menghapus seluruh data siswa, riwayat nilai rapor Kurikulum Merdeka yang terikat, nilai ekstrakurikuler, dan catatan absensi wali kelas. Tindakan ini tidak dapat dibatalkan!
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

      {/* Visual Cover Modal for Sampul Raport (modal shell hidden on print, cover printable) */}
      {activeCoverSiswa && (
        <>
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 overflow-y-auto no-print">
            <div className="bg-white rounded-xl shadow-lg w-full max-w-2xl p-6 relative max-h-[95vh] overflow-y-auto">
              <button
                onClick={() => setActiveCoverSiswa(null)}
                className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="flex gap-4 border-b border-slate-100 pb-4 mb-4">
                <button
                  onClick={printCover}
                  className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Cetak Sampul
                </button>
                <button
                  onClick={() => setActiveCoverSiswa(null)}
                  className="border border-slate-200 text-slate-700 font-semibold px-3 py-1.5 rounded hover:bg-slate-50 cursor-pointer"
                >
                  Tutup Preview
                </button>
              </div>

              {/* Screen Preview Sampul Raport */}
              <div className="font-sans border border-slate-300 p-16 bg-white rounded shadow-xs text-center text-slate-900 leading-relaxed mx-auto max-w-[210mm] min-h-[297mm] flex flex-col justify-between">
                <div>
                  <h1 className="text-2xl font-black tracking-widest uppercase">RAPOR PESERTA DIDIK</h1>
                  <h2 className="text-lg font-extrabold uppercase tracking-wider mt-1 text-slate-800">SEKOLAH DASAR (SD)</h2>
                  <h3 className="text-xs font-bold uppercase text-slate-500 mt-1">KURIKULUM MERDEKA</h3>
                </div>

                {/* Logo Tut Wuri Handayani */}
                <div className="my-10 flex justify-center">
                  <div className="w-36 h-36 flex items-center justify-center bg-white p-2 border border-slate-100 rounded-lg shadow-xs overflow-hidden">
                    <img 
                      src={customLogoUrl || "/assets/aistudio/tutwurikanan_c9b45d0c.png"} 
                      alt="Logo Tut Wuri Handayani" 
                      className="max-w-full max-h-full object-contain filter drop-shadow-sm" 
                      referrerPolicy="no-referrer" 
                    />
                  </div>
                </div>

                <div className="space-y-6 max-w-md mx-auto w-full">
                  <div>
                    <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-400 mb-1">Nama Lengkap Siswa</label>
                    <div className="border border-slate-400 rounded px-6 py-2.5 text-md font-black bg-slate-50 uppercase tracking-wide shadow-xs">
                      {activeCoverSiswa.nama}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-400 mb-1">NIS (Nmr Induk)</label>
                      <div className="border border-slate-400 rounded py-1.5 font-mono text-xs font-bold bg-slate-50">
                        {activeCoverSiswa.nis}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-400 mb-1">NISN Nasional</label>
                      <div className="border border-slate-400 rounded py-1.5 font-mono text-xs font-bold bg-slate-50">
                        {activeCoverSiswa.nisn}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="my-10 space-y-2.5 text-left max-w-md mx-auto text-xs font-semibold leading-relaxed">
                  <div className="grid grid-cols-3 border-b border-dashed border-slate-300 py-1">
                    <span className="text-slate-500 uppercase text-[9px]">Nama Sekolah</span>
                    <span className="col-span-2 text-slate-900 font-bold">: {sekolah.namaSekolah}</span>
                  </div>
                  <div className="grid grid-cols-3 border-b border-dashed border-slate-300 py-1">
                    <span className="text-slate-500 uppercase text-[9px]">NPSN</span>
                    <span className="col-span-2 font-mono font-bold text-slate-900">: {sekolah.npsn}</span>
                  </div>
                  <div className="grid grid-cols-3 border-b border-dashed border-slate-300 py-1">
                    <span className="text-slate-500 uppercase text-[9px]">Alamat Sekolah</span>
                    <span className="col-span-2 text-slate-900">: {sekolah.alamatSekolah}</span>
                  </div>
                  <div className="grid grid-cols-3 border-b border-dashed border-slate-300 py-1">
                    <span className="text-slate-500 uppercase text-[9px]">Desa / Kecamatan</span>
                    <span className="col-span-2 text-slate-900">: {sekolah.desaKelurahan} / {sekolah.kecamatan}</span>
                  </div>
                  <div className="grid grid-cols-3 border-b border-dashed border-slate-300 py-1">
                    <span className="text-slate-500 uppercase text-[9px]">Kabupaten / Provinsi</span>
                    <span className="col-span-2 text-slate-900 font-bold">: {sekolah.kabupatenKota} - {sekolah.provinsi}</span>
                  </div>
                </div>

                <div className="text-[10px] text-slate-400 font-bold tracking-wider leading-relaxed">
                  KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>REPUBLIK INDONESIA
                </div>
              </div>
            </div>
          </div>

          {/* Dedicated Print-Only Sampul Raport outside .no-print */}
          <div className="print-only print-area font-sans p-12 bg-white text-center text-slate-900 leading-relaxed mx-auto max-w-[210mm] min-h-[280mm] flex flex-col justify-between">
            <div>
              <h1 className="text-2xl font-black tracking-widest uppercase">RAPOR PESERTA DIDIK</h1>
              <h2 className="text-lg font-extrabold uppercase tracking-wider mt-1 text-slate-800">SEKOLAH DASAR (SD)</h2>
              <h3 className="text-xs font-bold uppercase text-slate-500 mt-1">KURIKULUM MERDEKA</h3>
            </div>

            <div className="my-10 flex justify-center">
              <div className="w-36 h-36 flex items-center justify-center bg-white p-2 overflow-hidden">
                <img
                  src={customLogoUrl || "/assets/aistudio/tutwurikanan_c9b45d0c.png"}
                  alt="Logo Tut Wuri Handayani"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            </div>

            <div className="space-y-6 max-w-md mx-auto w-full">
              <div>
                <div className="text-[10px] uppercase font-bold tracking-widest text-slate-500 mb-1">Nama Lengkap Siswa</div>
                <div className="border border-black rounded px-6 py-2.5 text-md font-black uppercase tracking-wide">
                  {activeCoverSiswa.nama}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-widest text-slate-500 mb-1">NIS (Nmr Induk)</div>
                  <div className="border border-black rounded py-1.5 font-mono text-xs font-bold">
                    {activeCoverSiswa.nis}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-widest text-slate-500 mb-1">NISN Nasional</div>
                  <div className="border border-black rounded py-1.5 font-mono text-xs font-bold">
                    {activeCoverSiswa.nisn}
                  </div>
                </div>
              </div>
            </div>

            <div className="my-10 space-y-2.5 text-left max-w-md mx-auto text-xs font-semibold leading-relaxed">
              <div className="grid grid-cols-3 border-b border-dashed border-slate-400 py-1">
                <span className="text-slate-600 uppercase text-[9px]">Nama Sekolah</span>
                <span className="col-span-2 text-black font-bold">: {sekolah.namaSekolah}</span>
              </div>
              <div className="grid grid-cols-3 border-b border-dashed border-slate-400 py-1">
                <span className="text-slate-600 uppercase text-[9px]">NPSN</span>
                <span className="col-span-2 font-mono font-bold text-black">: {sekolah.npsn}</span>
              </div>
              <div className="grid grid-cols-3 border-b border-dashed border-slate-400 py-1">
                <span className="text-slate-600 uppercase text-[9px]">Alamat Sekolah</span>
                <span className="col-span-2 text-black">: {sekolah.alamatSekolah}</span>
              </div>
              <div className="grid grid-cols-3 border-b border-dashed border-slate-400 py-1">
                <span className="text-slate-600 uppercase text-[9px]">Desa / Kecamatan</span>
                <span className="col-span-2 text-black">: {sekolah.desaKelurahan} / {sekolah.kecamatan}</span>
              </div>
              <div className="grid grid-cols-3 border-b border-dashed border-slate-400 py-1">
                <span className="text-slate-600 uppercase text-[9px]">Kabupaten / Provinsi</span>
                <span className="col-span-2 text-black font-bold">: {sekolah.kabupatenKota} - {sekolah.provinsi}</span>
              </div>
            </div>

            <div className="text-[10px] text-slate-700 font-bold tracking-wider leading-relaxed">
              KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>REPUBLIK INDONESIA
            </div>
          </div>
        </>
      )}

      {/* Main Student CRUD Card */}
      <div id="student-crud-card" className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden no-print">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50/50">
          <div>
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2 font-display">
              <Users className="w-4 h-4 text-emerald-600" />
              Database Peserta Didik (Siswa Kelas 1 s.d. 6)
            </h2>
            <p className="text-[10px] text-slate-500">Mendukung 22 rincian profil biodata siswa, sinkronisasi cloud real-time, dan impor file Excel.</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            {!isViewingArchive && onResetAll && siswaList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all border border-rose-200 hover:border-rose-300 uppercase tracking-wider text-[10px]"
                title="Hapus Seluruh Data Siswa"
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
              <label className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-black px-3 py-1.5 rounded flex items-center gap-1.5 cursor-pointer transition-all border border-emerald-200 hover:border-emerald-300">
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
                id="add-siswa-btn"
                onClick={() => setIsAdding(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded flex items-center gap-1 cursor-pointer transition-all uppercase tracking-wider text-[10px]"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Manual
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-4">
          {isViewingArchive && (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Sedang melihat arsip periode lalu (Mode Baca). Penambahan, pengeditan, impor, dan penghapusan data siswa dinonaktifkan.</span>
            </div>
          )}
          {/* Form Tambah Siswa */}
          {isAdding && (
            <form id="add-siswa-form" onSubmit={handleAddSubmit} className="bg-emerald-50/20 rounded-xl p-5 border border-emerald-100 space-y-4">
              <div className="flex items-center justify-between border-b border-emerald-100 pb-2">
                <span className="font-extrabold text-emerald-900 text-[11px] uppercase tracking-wider block">Registrasi Biodata Siswa Lengkap (22 Atribut)</span>
                <button type="button" onClick={() => setIsAdding(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Group 1: Informasi Akademik & Personal dasar */}
              <div className="space-y-3">
                <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider block border-l-2 border-slate-300 pl-1.5">A. Informasi Akademik & Identitas</span>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Lengkap Siswa</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. RIAN ADITYA"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 uppercase"
                      value={form.nama}
                      onChange={e => setForm({ ...form, nama: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nomor Induk Siswa (NIS)</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 5432"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-mono"
                      value={form.nis}
                      onChange={e => setForm({ ...form, nis: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">NISN (Nasional)</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 0123456781"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-mono"
                      value={form.nisn}
                      onChange={e => setForm({ ...form, nisn: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Agama</label>
                    <select
                      className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-semibold"
                      value={form.agama}
                      onChange={e => setForm({ ...form, agama: e.target.value })}
                    >
                      {["Islam", "Kristen", "Katolik", "Hindu", "Buddha", "Konghucu", "Lainnya"].map(ag => (
                        <option key={ag} value={ag}>{ag}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Status Dalam Keluarga</label>
                    <input
                      type="text"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      placeholder="e.g. Anak Kandung"
                      value={form.statusKeluarga || ""}
                      onChange={e => setForm({ ...form, statusKeluarga: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Anak Ke</label>
                    <input
                      type="text"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-mono"
                      placeholder="e.g. 1"
                      value={form.anakKe || ""}
                      onChange={e => setForm({ ...form, anakKe: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jenis Kelamin</label>
                    <select
                      className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.jenisKelamin}
                      onChange={e => setForm({ ...form, jenisKelamin: e.target.value })}
                    >
                      <option value="Laki-laki">Laki-laki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tempat Lahir</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sambas"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.tempatLahir}
                      onChange={e => setForm({ ...form, tempatLahir: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tanggal Lahir</label>
                    <input
                      type="date"
                      required
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.tanggalLahir}
                      onChange={e => setForm({ ...form, tanggalLahir: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kelas Diampu</label>
                      <select
                        className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs font-bold text-indigo-700"
                        value={form.kelas}
                        onChange={e => setForm({ ...form, kelas: e.target.value })}
                      >
                        {jenjangKelasList.map(cls => (
                          <option key={cls} value={cls}>{formatKelasLabel(cls, effectiveJenjang)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Paralel</label>
                      <select
                        className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs font-bold text-indigo-700"
                        value={form.paralel}
                        onChange={e => setForm({ ...form, paralel: e.target.value })}
                      >
                        {["A", "B", "C", "D"].map(prl => (
                          <option key={prl} value={prl}>Room {prl}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Group 2: Alamat Lengkap & Geografis */}
              <div className="space-y-3">
                <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider block border-l-2 border-slate-300 pl-1.5">B. Domisili & Detil Alamat</span>
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Alamat Rumah Lengkap</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dusun Parit Rt 005 Rw 003"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.alamatRumah}
                      onChange={e => setForm({ ...form, alamatRumah: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Desa / Kelurahan</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sungai Kelambu"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.desaKelurahan}
                      onChange={e => setForm({ ...form, desaKelurahan: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kecamatan</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Tebas"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.kecamatan}
                      onChange={e => setForm({ ...form, kecamatan: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kabupaten / Kota</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sambas"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.kabupatenKota}
                      onChange={e => setForm({ ...form, kabupatenKota: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Provinsi</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Kalimantan Barat"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.provinsi}
                      onChange={e => setForm({ ...form, provinsi: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Group 3: Identitas Wali / Orang Tua */}
              <div className="space-y-3">
                <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider block border-l-2 border-slate-300 pl-1.5">C. Informasi Orang Tua & Wali</span>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Ayah Kandung</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BUDI SURYANTO"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 uppercase"
                      value={form.namaAyah}
                      onChange={e => setForm({ ...form, namaAyah: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Pekerjaan Ayah</label>
                    <input
                      type="text"
                      placeholder="e.g. Petani, Wiraswasta"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.pekerjaanAyah}
                      onChange={e => setForm({ ...form, pekerjaanAyah: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Ibu Kandung</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. SITI AMINAH"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 uppercase"
                      value={form.namaIbu}
                      onChange={e => setForm({ ...form, namaIbu: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Pekerjaan Ibu</label>
                    <input
                      type="text"
                      placeholder="e.g. Ibu Rumah Tangga"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.pekerjaanIbu}
                      onChange={e => setForm({ ...form, pekerjaanIbu: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Wali Siswa (Jika ada)</label>
                    <input
                      type="text"
                      placeholder="e.g. -"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 uppercase"
                      value={form.namaWali}
                      onChange={e => setForm({ ...form, namaWali: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Pekerjaan Wali</label>
                    <input
                      type="text"
                      placeholder="e.g. -"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.pekerjaanWali}
                      onChange={e => setForm({ ...form, pekerjaanWali: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">No. HP / WhatsApp Wali</label>
                    <input
                      type="text"
                      placeholder="e.g. 081234567890"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-mono"
                      value={form.noHp}
                      onChange={e => setForm({ ...form, noHp: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Sekolah Asal (Siswa Baru)</label>
                    <input
                      type="text"
                      placeholder="e.g. TK Pertiwi / SD Asal Pindahan"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={form.sekolahAsal}
                      onChange={e => setForm({ ...form, sekolahAsal: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Group 4: Administrasi Dapodik */}
              <div className="space-y-3 pb-2">
                <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider block border-l-2 border-slate-300 pl-1.5 font-sans">D. Status Siswa & Catatan</span>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Status Siswa</label>
                    <select
                      className="w-full rounded border border-slate-200 px-2 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-bold text-emerald-800"
                      value={form.statusSiswa || "Aktif"}
                      onChange={e => setForm({ ...form, statusSiswa: e.target.value })}
                    >
                      {["Aktif", "Lulus", "Mutasi", "Keluar"].map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Catatan Wali Kelas / Perkembangan</label>
                    <input
                      type="text"
                      className="w-full rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      placeholder="e.g. Memiliki motivasi belajar yang tinggi dan aktif berpartisipasi dalam diskusi kelas."
                      value={form.catatanWali || ""}
                      onChange={e => setForm({ ...form, catatanWali: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-emerald-100">
                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-6 py-2 rounded cursor-pointer transition-all uppercase tracking-wider text-[10px]">
                  Simpan Siswa Baru
                </button>
              </div>
            </form>
          )}

          {/* Quick Filters Block */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full md:w-auto">
              {/* Search Field */}
              <div className="relative w-full sm:w-60">
                <input
                  type="text"
                  placeholder="Cari nama, NIS, atau NISN..."
                  className="w-full rounded-lg border border-slate-200 pl-3 pr-8 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-medium"
                  value={filterSearch}
                  onChange={e => setFilterSearch(e.target.value)}
                />
                {filterSearch && (
                  <button
                    onClick={() => setFilterSearch("")}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Kelas Filter */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wide">Kelas:</span>
                <select
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-bold text-slate-700"
                  value={filterKelas}
                  onChange={e => setFilterKelas(e.target.value)}
                >
                  <option value="Semua">Semua Kelas</option>
                  {jenjangKelasList.map(k => (
                    <option key={k} value={k}>{formatKelasLabel(k, effectiveJenjang)}</option>
                  ))}
                </select>
              </div>

              {/* Paralel Filter */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wide">Paralel:</span>
                <select
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500 font-bold text-slate-700"
                  value={filterParalel}
                  onChange={e => setFilterParalel(e.target.value)}
                >
                  <option value="Semua">Semua Paralel</option>
                  {["A", "B", "C", "D"].map(p => (
                    <option key={p} value={p}>Rombel {p}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Export & Statistics Controls */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
              <span className="text-[10px] font-bold text-slate-500 bg-slate-200/60 px-2.5 py-1 rounded">
                Terfilter: <strong className="text-emerald-700 font-extrabold">{filteredSiswaList.length}</strong> / {siswaList.length} Siswa
              </span>

              {/* Export Complete Student Data Button */}
              <button
                onClick={exportToExcel}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-all border border-indigo-700 uppercase tracking-wider text-[10px]"
                title="Ekspor Data Siswa Terfilter ke format Raport/Dapodik .XLSX Lengkap"
              >
                <FileText className="w-3.5 h-3.5" /> Ekspor Lengkap (.XLSX)
              </button>
            </div>
          </div>

          {/* List Siswa */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">NIS / NISN</th>
                  <th className="px-4 py-2.5">Nama Lengkap</th>
                  <th className="px-4 py-2.5 text-center">Kelas & Paralel</th>
                  <th className="px-4 py-2.5">L/P</th>
                  <th className="px-4 py-2.5">Agama</th>
                  <th className="px-4 py-2.5">Data Ortu / Wali</th>
                  <th className="px-4 py-2.5 text-right pr-6">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-xs">
                {filteredSiswaList.map(siswa => (
                  <React.Fragment key={siswa.id}>
                    <tr className="hover:bg-slate-50/50 transition-all">
                      {editingId === siswa.id ? (
                        <td colSpan={7} className="p-4 bg-amber-50/20">
                          <form onSubmit={handleEditSubmit} className="space-y-4">
                            <span className="font-extrabold text-amber-900 block border-b pb-1.5 text-[11px] uppercase tracking-wider">Edit Biodata Siswa: {siswa.nama}</span>
                            
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Nama</label>
                                <input
                                  type="text"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white uppercase font-bold"
                                  value={editForm.nama}
                                  onChange={e => setEditForm({ ...editForm, nama: e.target.value.toUpperCase() })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">NIS</label>
                                <input
                                  type="text"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-mono"
                                  value={editForm.nis}
                                  onChange={e => setEditForm({ ...editForm, nis: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">NISN</label>
                                <input
                                  type="text"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-mono"
                                  value={editForm.nisn}
                                  onChange={e => setEditForm({ ...editForm, nisn: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Agama</label>
                                <select
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-bold"
                                  value={editForm.agama}
                                  onChange={e => setEditForm({ ...editForm, agama: e.target.value })}
                                >
                                  {["Islam", "Kristen", "Katolik", "Hindu", "Buddha", "Konghucu", "Lainnya"].map(ag => (
                                    <option key={ag} value={ag}>{ag}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Status Dalam Keluarga</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.statusKeluarga || ""}
                                  onChange={e => setEditForm({ ...editForm, statusKeluarga: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Anak Ke</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-mono"
                                  value={editForm.anakKe || ""}
                                  onChange={e => setEditForm({ ...editForm, anakKe: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">L/P</label>
                                <select
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.jenisKelamin}
                                  onChange={e => setEditForm({ ...editForm, jenisKelamin: e.target.value })}
                                >
                                  <option value="Laki-laki">Laki-laki</option>
                                  <option value="Perempuan">Perempuan</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Tempat Lahir</label>
                                <input
                                  type="text"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.tempatLahir}
                                  onChange={e => setEditForm({ ...editForm, tempatLahir: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Tanggal Lahir</label>
                                <input
                                  type="date"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-mono"
                                  value={editForm.tanggalLahir}
                                  onChange={e => setEditForm({ ...editForm, tanggalLahir: e.target.value })}
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-1">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Kelas</label>
                                  <select
                                    className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-bold text-indigo-700"
                                    value={editForm.kelas}
                                    onChange={e => setEditForm({ ...editForm, kelas: e.target.value })}
                                  >
                                    {jenjangKelasList.map(kls => (
                                      <option key={kls} value={kls}>{formatKelasLabel(kls, effectiveJenjang)}</option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Paralel</label>
                                  <select
                                    className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-bold text-indigo-700"
                                    value={editForm.paralel}
                                    onChange={e => setEditForm({ ...editForm, paralel: e.target.value.toUpperCase() })}
                                  >
                                    {["A", "B", "C", "D"].map(prl => (
                                      <option key={prl} value={prl}>Room {prl}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border-t pt-3">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Alamat Rumah</label>
                                <input
                                  type="text"
                                  required
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.alamatRumah || editForm.alamat || ""}
                                  onChange={e => setEditForm({ ...editForm, alamatRumah: e.target.value, alamat: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Desa/Kelurahan</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.desaKelurahan || ""}
                                  onChange={e => setEditForm({ ...editForm, desaKelurahan: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Kecamatan</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.kecamatan || ""}
                                  onChange={e => setEditForm({ ...editForm, kecamatan: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Kabupaten/Kota</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.kabupatenKota || ""}
                                  onChange={e => setEditForm({ ...editForm, kabupatenKota: e.target.value })}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border-t pt-3 pb-3">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Nama Ayah</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white uppercase"
                                  value={editForm.namaAyah || ""}
                                  onChange={e => setEditForm({ ...editForm, namaAyah: e.target.value.toUpperCase() })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Pekerjaan Ayah</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.pekerjaanAyah || ""}
                                  onChange={e => setEditForm({ ...editForm, pekerjaanAyah: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Nama Ibu</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white uppercase"
                                  value={editForm.namaIbu || ""}
                                  onChange={e => setEditForm({ ...editForm, namaIbu: e.target.value.toUpperCase() })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Pekerjaan Ibu</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.pekerjaanIbu || ""}
                                  onChange={e => setEditForm({ ...editForm, pekerjaanIbu: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Nama Wali</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white uppercase"
                                  value={editForm.namaWali || ""}
                                  onChange={e => setEditForm({ ...editForm, namaWali: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Pekerjaan Wali</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.pekerjaanWali || ""}
                                  onChange={e => setEditForm({ ...editForm, pekerjaanWali: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">No HP/WA</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-mono"
                                  value={editForm.noHp || ""}
                                  onChange={e => setEditForm({ ...editForm, noHp: e.target.value })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Sekolah Asal</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.sekolahAsal || ""}
                                  onChange={e => setEditForm({ ...editForm, sekolahAsal: e.target.value })}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border-t pt-3 pb-3">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Status Siswa</label>
                                <select
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white font-bold text-indigo-700"
                                  value={editForm.statusSiswa || "Aktif"}
                                  onChange={e => setEditForm({ ...editForm, statusSiswa: e.target.value })}
                                >
                                  {["Aktif", "Lulus", "Mutasi", "Keluar"].map(st => (
                                    <option key={st} value={st}>{st}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="md:col-span-3">
                                <label className="block text-[10px] font-bold text-slate-500 uppercase">Catatan Wali Kelas</label>
                                <input
                                  type="text"
                                  className="w-full rounded border border-slate-300 px-2 py-1 bg-white"
                                  value={editForm.catatanWali || ""}
                                  onChange={e => setEditForm({ ...editForm, catatanWali: e.target.value })}
                                />
                              </div>
                            </div>

                            <div className="flex justify-end gap-1.5 border-t pt-2">
                              <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-1.5 rounded cursor-pointer">
                                Simpan Perubahan
                              </button>
                              <button type="button" onClick={() => setEditingId(null)} className="bg-slate-500 hover:bg-slate-600 text-white font-bold px-4 py-1.5 rounded cursor-pointer">
                                Batal
                              </button>
                            </div>
                          </form>
                        </td>
                      ) : (
                        <>
                          <td className="px-4 py-3 font-mono text-slate-500">
                            <div className="font-bold text-slate-700">NIS {siswa.nis}</div>
                            <div className="text-[10px] text-slate-400">NISN {siswa.nisn}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-800 font-bold uppercase">
                            <div className="flex items-center gap-2">
                              <span>{siswa.nama}</span>
                              {siswa.statusSiswa && siswa.statusSiswa !== "Aktif" && (
                                <span className="bg-amber-100 text-amber-900 border border-amber-200 text-[8px] font-black px-1.5 py-0.5 rounded-full uppercase leading-none tracking-wider">
                                  {siswa.statusSiswa}
                                </span>
                              )}
                            </div>
                            {siswa.noHp && <div className="font-mono text-[9px] text-slate-400">WA: {siswa.noHp}</div>}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span className="bg-emerald-50 border border-emerald-100 text-emerald-800 font-extrabold px-1.5 py-0.5 rounded text-[10px] tracking-wide">
                              Kelas {siswa.kelas}-{siswa.paralel}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-600">
                            {siswa.jenisKelamin === "Laki-laki" ? "L" : "P"}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                              siswa.agama === "Islam" ? "bg-emerald-100 text-emerald-800" :
                              siswa.agama === "Kristen" || siswa.agama === "Katolik" ? "bg-sky-100 text-sky-800" :
                              "bg-amber-100 text-amber-800"
                            }`}>
                              {siswa.agama}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-[10px] leading-relaxed">
                            <div>Ayah: <span className="font-bold text-slate-700">{siswa.namaAyah || "-"}</span> ({siswa.pekerjaanAyah || "Tiada Data"})</div>
                            <div>Ibu: <span className="font-bold text-slate-700">{siswa.namaIbu || "-"}</span> ({siswa.pekerjaanIbu || "Tiada Data"})</div>
                          </td>
                          <td className="px-4 py-3 text-right pr-6 space-x-1.5">
                            {/* Toggle Bio Accordion Button */}
                            <button
                              onClick={() => setExpandedSiswaId(expandedSiswaId === siswa.id ? null : siswa.id)}
                              className="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer inline-flex items-center"
                              title="Tinjau Detail Biodata"
                            >
                               {expandedSiswaId === siswa.id ? <EyeOff className="w-3.5 h-3.5 mr-0.5" /> : <Eye className="w-3.5 h-3.5 mr-0.5" />} Detail
                            </button>
                            {onTriggerWhatsApp && (
                              <button
                                onClick={() => onTriggerWhatsApp(siswa.id)}
                                className="text-emerald-600 hover:text-emerald-800 font-semibold cursor-pointer inline-flex items-center"
                                title="Kirim Rapor/Catatan via WhatsApp"
                              >
                                <MessageSquare className="w-3.5 h-3.5 mr-0.5" /> WA
                              </button>
                            )}
                            {!isViewingArchive && (
                              <>
                                <button
                                  onClick={() => {
                                    setEditForm(siswa);
                                    setEditingId(siswa.id);
                                  }}
                                  className="text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer inline-flex items-center"
                                >
                                  <Edit2 className="w-3.5 h-3.5 mr-0.5" /> Edit
                                </button>
                                <button
                                  onClick={async () => {
                                    if (await showConfirm(`Hapus data siswa ${siswa.nama}?`, { title: "Hapus Data Siswa", confirmLabel: "Hapus", danger: true })) {
                                      onDelete(siswa.id);
                                    }
                                  }}
                                  className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer inline-flex items-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5 mr-0.5" /> Hapus
                                </button>
                              </>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                    
                    {/* Collapsible Student Bio Rincian Section */}
                    {expandedSiswaId === siswa.id && (
                      <tr className="bg-slate-50/70 border-b border-slate-200">
                        <td colSpan={7} className="px-6 py-4">
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-[11px] text-slate-700 leading-relaxed font-semibold">
                            <div>
                              <span className="block text-[8px] uppercase tracking-wider text-slate-400 font-bold mb-1 font-sans">Informasi Kelahiran & Agama</span>
                              <div className="bg-white rounded p-3 border border-slate-200 space-y-1">
                                <div><span className="text-slate-400 font-bold">Lahir:</span> {siswa.tempatLahir}, {siswa.tanggalLahir || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Jenis Kelamin:</span> {siswa.jenisKelamin}</div>
                                <div><span className="text-slate-400 font-bold">Agama:</span> {siswa.agama}</div>
                                <div><span className="text-slate-400 font-bold">Status Keluarga:</span> {siswa.statusKeluarga || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Anak Ke:</span> {siswa.anakKe || "-"}</div>
                                <div><span className="text-slate-400 font-bold">No. HP/WA:</span> {siswa.noHp || "-"}</div>
                              </div>
                            </div>
                            <div>
                              <span className="block text-[8px] uppercase tracking-wider text-slate-400 font-bold mb-1 font-sans">Domisili Rumah Lengkap</span>
                              <div className="bg-white rounded p-3 border border-slate-200 space-y-1">
                                <div><span className="text-slate-400 font-bold">Alamat:</span> {siswa.alamatRumah || (siswa as any).alamat || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Desa:</span> {siswa.desaKelurahan || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Kecamatan:</span> {siswa.kecamatan || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Kab/Kota:</span> {siswa.kabupatenKota || "-"}</div>
                                <div><span className="text-slate-400 font-bold">Provinsi:</span> {siswa.provinsi || "-"}</div>
                              </div>
                            </div>
                            <div>
                              <span className="block text-[8px] uppercase tracking-wider text-slate-400 font-bold mb-1 font-sans">Orang Tua, Wali & Status Pindahan</span>
                              <div className="bg-white rounded p-3 border border-slate-200 space-y-1">
                                <div><span className="text-slate-400 font-bold">Ayah:</span> {siswa.namaAyah || "-"} ({siswa.pekerjaanAyah || "-"})</div>
                                <div><span className="text-slate-400 font-bold">Ibu:</span> {siswa.namaIbu || "-"} ({siswa.pekerjaanIbu || "-"})</div>
                                <div><span className="text-slate-400 font-bold">Wali:</span> {siswa.namaWali || "-"} ({siswa.pekerjaanWali || "-"})</div>
                                <div><span className="text-slate-400 font-bold">Sekolah Asal:</span> {siswa.sekolahAsal || "-"}</div>
                              </div>
                            </div>
                            <div>
                              <span className="block text-[8px] uppercase tracking-wider text-slate-400 font-bold mb-1 font-sans">Status & Catatan Wali Kelas</span>
                              <div className="bg-white rounded p-3 border border-slate-200 space-y-1">
                                <div>
                                  <span className="text-slate-400 font-bold">Status Siswa:</span>{" "}
                                  <span className="bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-0.5 rounded text-[9px] font-black uppercase">
                                    {siswa.statusSiswa || "Aktif"}
                                  </span>
                                </div>
                                <div className="pt-1.5">
                                  <span className="text-slate-400 font-bold block mb-0.5">Catatan/Perkembangan Wali Kelas:</span>
                                  <div className="text-indigo-950 font-medium italic border-l-2 border-indigo-200 pl-2 py-1 bg-indigo-50/20 text-[10px] rounded">
                                    "{siswa.catatanWali || "Belum ada catatan bimbingan atau perkembangan dari wali kelas."}"
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
