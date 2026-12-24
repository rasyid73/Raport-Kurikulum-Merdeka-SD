import React, { useMemo, useState } from "react";
import {
  Siswa,
  Ekstra,
  SiswaEkstraMap,
  AbsenMap,
  sortSiswaByName,
  getDefaultEkstraValue,
  getEffectiveEkstraValue,
  getEkstraRequirementType,
  parseEkstraValue
} from "../types";
import { Plus, Trash2, Shield, Calendar, Edit2, CheckCircle, Check, X, Award, AlertCircle, Lock } from "lucide-react";
import { showConfirm } from "../utils/uiFeedback";
import { buildDefaultEkstraDescription, findEkstraTpEntry } from "../utils/ekstraTpDescriptions";

interface EkstraAbsenProps {
  siswaList: Siswa[];
  ekstraList: Ekstra[];
  siswaEkstra: SiswaEkstraMap;
  absen: AbsenMap;
  onAddEkstra: (nama: string) => void;
  onDeleteEkstra: (id: string) => void;
  onUpdateEkstra: (id: string, nama: string) => void;
  onUpdateSiswaEkstra: (key: string, value: string) => void;
  onUpdateAbsen: (studentId: string, type: "sakit" | "izin" | "alfa" | "catatan", value: any) => void;
  selectedClassAndParalel: { kelas: string; paralel: string };
  isViewingArchive?: boolean;
}

export default function EkstraAbsen({
  siswaList,
  ekstraList,
  siswaEkstra,
  absen,
  onAddEkstra,
  onDeleteEkstra,
  onUpdateEkstra,
  onUpdateSiswaEkstra,
  onUpdateAbsen,
  selectedClassAndParalel,
  isViewingArchive = false
}: EkstraAbsenProps) {
  const [activeTab, setActiveTab] = useState<"absen" | "ekstra">("absen");
  const [newEkstraName, setNewEkstraName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  // States for CRUD inline editing
  const [editingEkstraId, setEditingEkstraId] = useState<string | null>(null);
  const [editingEkstraName, setEditingEkstraName] = useState("");

  const filteredStudents = useMemo(
    () =>
      sortSiswaByName(
        siswaList.filter(
          s => s.kelas === selectedClassAndParalel.kelas && (selectedClassAndParalel.paralel === "Semua" || s.paralel === selectedClassAndParalel.paralel)
        )
      ),
    [siswaList, selectedClassAndParalel.kelas, selectedClassAndParalel.paralel]
  );

  const handleAddEkstraSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewingArchive) return;
    if (!newEkstraName.trim()) return;
    onAddEkstra(newEkstraName.trim());
    setNewEkstraName("");
    setFeedback("Kegiatan Ekstrakurikuler berhasil ditambahkan.");
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleStartEditEkstra = (ek: Ekstra) => {
    if (isViewingArchive) return;
    setEditingEkstraId(ek.id);
    setEditingEkstraName(ek.nama);
  };

  const handleSaveEkstraEdit = (id: string) => {
    if (isViewingArchive) return;
    if (!editingEkstraName.trim()) return;
    onUpdateEkstra(id, editingEkstraName.trim());
    setEditingEkstraId(null);
    setFeedback("Nama Kegiatan Ekstrakurikuler berhasil diubah.");
    setTimeout(() => setFeedback(null), 3500);
  };

  const clampAttendance = (val: string) => {
    const num = parseInt(val, 10);
    return Math.min(365, Math.max(0, isNaN(num) ? 0 : num));
  };

  const handleUpdateSakit = (studentId: string, val: string) => {
    if (isViewingArchive) return;
    onUpdateAbsen(studentId, "sakit", clampAttendance(val));
  };

  const handleUpdateIzin = (studentId: string, val: string) => {
    if (isViewingArchive) return;
    onUpdateAbsen(studentId, "izin", clampAttendance(val));
  };

  const handleUpdateAlfa = (studentId: string, val: string) => {
    if (isViewingArchive) return;
    onUpdateAbsen(studentId, "alfa", clampAttendance(val));
  };

  const handleUpdateCatatan = (studentId: string, val: string) => {
    if (isViewingArchive) return;
    onUpdateAbsen(studentId, "catatan", val);
  };

  return (
    <div className="space-y-6 text-xs bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Sub Menu tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-px bg-slate-50/50">
        <button
          onClick={() => setActiveTab("absen")}
          className={`px-4 py-3 font-bold cursor-pointer transition-all border-b-2 uppercase tracking-wide flex items-center gap-1 ${
            activeTab === "absen"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Absensi & Catatan Wali Kelas
        </button>
        <button
          onClick={() => setActiveTab("ekstra")}
          className={`px-4 py-3 font-bold cursor-pointer transition-all border-b-2 uppercase tracking-wide flex items-center gap-1 ${
            activeTab === "ekstra"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <Shield className="w-3.5 h-3.5" /> Evaluasi Ekstrakurikuler
        </button>
      </div>

      <div className="p-4 space-y-4">
        {isViewingArchive && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Sedang melihat arsip periode lalu (Mode Baca). Perubahan absensi, catatan wali kelas, dan ekstrakurikuler dinonaktifkan.</span>
          </div>
        )}
        {feedback && (
          <div className="p-2 py-1.5 bg-sky-50 text-sky-800 rounded text-[10px] font-medium border border-sky-100 flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5 text-sky-600" />
            {feedback}
          </div>
        )}

        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-slate-400 font-sans border border-slate-100 rounded">
            Tidak ada siswa terdaftar pada kelas aktif ini. Silakan input siswa terlebih dahulu di menu <b>Data Siswa</b>.
          </div>
        ) : activeTab === "absen" ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg border border-slate-100 mb-2">
              <span className="font-semibold block text-slate-700">Input Tingkat Kejadian Absen & Catatan Wali Kelas</span>
              <span className="text-[10px] text-slate-400 text-right uppercase">Kelas {selectedClassAndParalel.kelas}-{selectedClassAndParalel.paralel}</span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 w-64">Nama Peserta Didik</th>
                    <th className="px-2 py-2.5 text-center w-20">Sakit</th>
                    <th className="px-2 py-2.5 text-center w-20">Izin</th>
                    <th className="px-2 py-2.5 text-center w-20">Tanpa Keterangan</th>
                    <th className="px-4 py-2.5">Catatan/Masukan Wali Kelas di Raport</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredStudents.map(siswa => {
                    const studentAbsen = absen[siswa.id] || { sakit: 0, izin: 0, alfa: 0, catatan: "" };
                    return (
                      <tr key={siswa.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-800 uppercase">
                          {siswa.nama}
                          <div className="text-[9px] text-slate-400 font-sans font-medium">NIS {siswa.nis} | NISN {siswa.nisn}</div>
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input
                            type="number"
                            min="0"
                            max="365"
                            disabled={isViewingArchive}
                            placeholder="0"
                            className="w-12 rounded border border-slate-200 px-1 py-1 text-center font-mono font-bold disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            value={studentAbsen.sakit}
                            onChange={e => handleUpdateSakit(siswa.id, e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input
                            type="number"
                            min="0"
                            max="365"
                            disabled={isViewingArchive}
                            placeholder="0"
                            className="w-12 rounded border border-slate-200 px-1 py-1 text-center font-mono font-bold disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            value={studentAbsen.izin}
                            onChange={e => handleUpdateIzin(siswa.id, e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input
                            type="number"
                            min="0"
                            max="365"
                            disabled={isViewingArchive}
                            placeholder="0"
                            className="w-12 rounded border border-slate-200 px-1 py-1 text-center font-mono font-bold text-red-600 focus:border-red-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            value={studentAbsen.alfa}
                            onChange={e => handleUpdateAlfa(siswa.id, e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <textarea
                            rows={1}
                            disabled={isViewingArchive}
                            placeholder="Saran/catatan motivasi belajar untuk dicetak di halaman raport..."
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs outline-none focus:border-emerald-500 font-sans disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                            value={studentAbsen.catatan}
                            onChange={e => handleUpdateCatatan(siswa.id, e.target.value)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-[11px] flex items-start gap-2">
              <Award className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <b>Ketentuan Default Ekstrakurikuler:</b> <b>Pramuka</b> bersifat wajib bagi seluruh murid dengan predikat awal <b>B (Baik)</b>, sedangkan <b>BTQ</b> bersifat semi wajib bagi murid beragama <b>Islam</b> dengan predikat awal <b>B (Baik)</b>. Seluruh predikat maupun keterangan tetap dapat diubah sesuai penilaian guru.
              </div>
            </div>

            {/* CRUD Ekstra List */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-slate-50/50 p-4 border border-slate-200 rounded-xl space-y-3">
                <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider">Cabang Ekstrakurikuler</span>
                
                {!isViewingArchive && (
                  <form onSubmit={handleAddEkstraSubmit} className="flex gap-1">
                    <input
                      type="text"
                      required
                      placeholder="e.g. Pramuka Garuda"
                      className="flex-1 rounded border border-slate-200 px-2.5 py-1.5 bg-white text-xs outline-none focus:border-emerald-500"
                      value={newEkstraName}
                      onChange={e => setNewEkstraName(e.target.value)}
                    />
                    <button type="submit" className="bg-emerald-600 text-white font-bold p-1.5 rounded hover:bg-emerald-700 cursor-pointer flex items-center">
                      <Plus className="w-4 h-4" />
                    </button>
                  </form>
                )}

                <div className="divide-y divide-slate-200 py-1 max-h-80 overflow-y-auto pr-1">
                  {ekstraList.map(ek => {
                    const isEditing = editingEkstraId === ek.id;
                    const reqType = getEkstraRequirementType(ek.nama);
                    return (
                      <div key={ek.id} className="flex items-center justify-between py-2 text-xs font-semibold text-slate-700 gap-2">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 w-full">
                            <input
                              type="text"
                              className="flex-1 rounded border border-slate-300 px-2 py-1 bg-white text-xs outline-none focus:border-indigo-500 font-bold"
                              value={editingEkstraName}
                              onChange={e => setEditingEkstraName(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === "Enter") {
                                  handleSaveEkstraEdit(ek.id);
                                } else if (e.key === "Escape") {
                                  setEditingEkstraId(null);
                                }
                              }}
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEkstraEdit(ek.id)}
                              className="p-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-700 rounded cursor-pointer"
                              title="Simpan"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEkstraId(null)}
                              className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                              title="Batal"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{ek.nama}</span>
                              {reqType === "wajib" && (
                                <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                                  Wajib
                                </span>
                              )}
                              {reqType === "semi_islam" && (
                                <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-sky-100 text-sky-800 border border-sky-200 shrink-0">
                                  Islam
                                </span>
                              )}
                            </div>
                            {!isViewingArchive && (
                              <div className="flex gap-1.5 items-center flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditEkstra(ek)}
                                  className="text-slate-400 hover:text-slate-600 p-1 rounded hover:bg-slate-100 transition-colors cursor-pointer animate-fade-in"
                                  title="Edit nama ekskul"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {reqType === "wajib" ? (
                                  <span
                                    className="text-emerald-500 p-1"
                                    title="Ekstrakurikuler wajib tidak dapat dihapus"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (await showConfirm(`Hapus ekskul "${ek.nama}"? Semua penilaian siswa pada Cabang Ekskul ini juga tidak akan ditampilkan.`, { title: "Hapus Ekstrakurikuler", confirmLabel: "Hapus", danger: true })) {
                                        onDeleteEkstra(ek.id);
                                      }
                                    }}
                                    className="text-rose-400 hover:text-rose-600 p-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                                    title="Hapus ekskul"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Student Extracurricular evaluation entries */}
              <div className="col-span-2 overflow-x-auto border border-slate-200 rounded-lg">
                {ekstraList.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50/40">
                    <Award className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-700 text-xs">Belum ada cabang kegiatan ekstrakurikuler</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Tambahkan nama kegiatan ekstrakurikuler terlebih dahulu di panel sebelah kiri (misal: Pramuka, UKS, atau Paskibra) untuk mulai mengisi nilai siswa.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 bg-slate-100/30 font-bold" rowSpan={2}>Nama Siswa</th>
                        {ekstraList.map(ek => {
                          const reqType = getEkstraRequirementType(ek.nama);
                          return (
                            <th key={ek.id} colSpan={2} className="px-3 py-1.5 text-center font-bold text-xs bg-slate-100/80 border-l border-b border-slate-200">
                              <div className="inline-flex items-center gap-1.5">
                                <span>{ek.nama}</span>
                                {reqType === "wajib" && (
                                  <span className="px-1.5 py-0.5 text-[8.5px] font-bold uppercase rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    Wajib
                                  </span>
                                )}
                                {reqType === "semi_islam" && (
                                  <span className="px-1.5 py-0.5 text-[8.5px] font-bold uppercase rounded bg-sky-100 text-sky-800 border border-sky-200">
                                    Semi Wajib · Islam
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                      <tr>
                        {ekstraList.map(ek => (
                          <React.Fragment key={ek.id}>
                            <th className="px-2 py-1 text-center text-[9px] text-slate-400 font-bold border-l border-slate-200 w-[132px]">Predikat</th>
                            <th className="px-2 py-1 text-left text-[9px] text-slate-400 font-bold border-l border-slate-200 min-w-[180px]">Keterangan Khusus</th>
                          </React.Fragment>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {filteredStudents.map(siswa => (
                        <tr key={siswa.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3 font-bold text-slate-800 uppercase">
                            <div>{siswa.nama}</div>
                            {siswa.agama && (
                              <div className="text-[9px] text-slate-400 font-sans font-medium normal-case">{siswa.agama}</div>
                            )}
                          </td>
                          {ekstraList.map(ek => {
                            const comboKey = `${siswa.id}_${ek.id}`;
                            const rawVal = siswaEkstra[comboKey];
                            const hasSavedRaw = typeof rawVal === "string" && rawVal.trim() !== "";
                            const reqType = getEkstraRequirementType(ek.nama);
                            const defaultVal = getDefaultEkstraValue(siswa, ek);
                            const effectiveVal = getEffectiveEkstraValue(siswa, ek, siswaEkstra);
                            const isUsingAutoDefault = (!hasSavedRaw || (reqType === "wajib" && rawVal.trim() === "- Tidak Ikut -")) && defaultVal !== "";

                            const { predikat: parsedPred, keterangan: extraKeterangan } = parseEkstraValue(effectiveVal);
                            const normalizedPredLower = parsedPred.toLowerCase();
                            let displayPredikat = parsedPred;
                            if (normalizedPredLower === "a") displayPredikat = "Sangat Baik";
                            else if (normalizedPredLower === "b") displayPredikat = "Baik";
                            else if (normalizedPredLower === "c") displayPredikat = "Cukup";
                            else if (normalizedPredLower === "d") displayPredikat = "Kurang";

                            return (
                              <React.Fragment key={ek.id}>
                                <td className="px-2 py-1.5 border-l border-slate-100 text-center">
                                  <select
                                    disabled={isViewingArchive}
                                    className={`w-full rounded border px-1 py-1 text-[11px] font-semibold text-slate-700 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${
                                      isUsingAutoDefault
                                        ? "border-emerald-200 bg-emerald-50/40"
                                        : "border-slate-200 bg-white"
                                    }`}
                                    value={displayPredikat}
                                    onChange={e => {
                                      if (isViewingArchive) return;
                                      const nextPred = e.target.value;
                                      if (nextPred === "") {
                                        if (reqType === "wajib") return;
                                        // Simpan marker eksplisit saat siswa default-auto (BTQ Islam) dinonaktifkan agar tidak kembali ke default saat dimuat ulang
                                        onUpdateSiswaEkstra(comboKey, defaultVal !== "" ? "- Tidak Ikut -" : "");
                                      } else {
                                        const nextVal = extraKeterangan ? `${nextPred} (${extraKeterangan})` : nextPred;
                                        onUpdateSiswaEkstra(comboKey, nextVal);
                                      }
                                    }}
                                  >
                                    {reqType !== "wajib" && <option value="">- Tidak Ikut -</option>}
                                    <option value="Sangat Baik">A (Sangat Baik)</option>
                                    <option value="Baik">B (Baik)</option>
                                    <option value="Cukup">C (Cukup)</option>
                                    <option value="Kurang">D (Kurang)</option>
                                  </select>
                                  {isUsingAutoDefault && (
                                    <div className="text-[8.5px] font-semibold text-emerald-700 mt-0.5 leading-none">
                                      Default {reqType === "wajib" ? "Wajib" : "Islam"}
                                    </div>
                                  )}
                                </td>
                                <td className="px-2 py-1.5 border-l border-slate-100">
                                  {(() => {
                                    const autoDesc = displayPredikat
                                      ? buildDefaultEkstraDescription(ek.nama, siswa.kelas, displayPredikat)
                                      : "";
                                    const hasTpMatch = Boolean(findEkstraTpEntry(ek.nama));
                                    return (
                                      <input
                                        type="text"
                                        disabled={isViewingArchive || displayPredikat === ""}
                                        placeholder={displayPredikat === "" ? "Tidak Ikut" : autoDesc}
                                        title={displayPredikat === "" ? "Tidak Ikut" : `Otomatis${hasTpMatch ? " (TP per Fase)" : ""}: ${autoDesc}`}
                                        className="w-full rounded border border-slate-200 px-2 py-1 text-[11px] font-normal text-slate-800 bg-slate-50/30 disabled:bg-slate-100/50 disabled:cursor-not-allowed outline-none focus:border-emerald-500 focus:bg-white"
                                        value={extraKeterangan}
                                        onChange={e => {
                                          if (isViewingArchive) return;
                                          const nextKet = e.target.value;
                                          const currentPred = displayPredikat || "Baik";
                                          const nextVal = nextKet ? `${currentPred} (${nextKet})` : currentPred;
                                          onUpdateSiswaEkstra(comboKey, nextVal);
                                        }}
                                      />
                                    );
                                  })()}
                                </td>
                              </React.Fragment>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
