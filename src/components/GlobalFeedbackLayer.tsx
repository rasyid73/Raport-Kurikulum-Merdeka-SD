import React, { useEffect, useState } from "react";
import { AlertCircle, Check, X } from "lucide-react";
import { ConfirmRequest, subscribeFeedback, ToastItem } from "../utils/uiFeedback";

export const GlobalFeedbackLayer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmQueue, setConfirmQueue] = useState<ConfirmRequest[]>([]);

  useEffect(() => {
    return subscribeFeedback({
      onToast: (toast) => {
        setToasts((prev) => [...prev.slice(-3), toast]);
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== toast.id));
        }, 4800);
      },
      onConfirm: (req) => {
        setConfirmQueue((prev) => [...prev, req]);
      }
    });
  }, []);

  const activeConfirm = confirmQueue[0] || null;

  return (
    <>
      <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print px-4 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs backdrop-blur-sm transition-all ${
              toast.type === "error"
                ? "bg-rose-50/95 border-rose-200 text-rose-900"
                : toast.type === "warning"
                ? "bg-amber-50/95 border-amber-200 text-amber-900"
                : toast.type === "success"
                ? "bg-emerald-50/95 border-emerald-200 text-emerald-900"
                : "bg-slate-900/95 border-slate-700 text-white"
            }`}
          >
            {toast.type === "success" ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  toast.type === "error"
                    ? "text-rose-600"
                    : toast.type === "warning"
                    ? "text-amber-600"
                    : "text-indigo-300"
                }`}
              />
            )}
            <p className="flex-1 font-semibold whitespace-pre-line leading-relaxed">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="opacity-60 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="Tutup notifikasi"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {activeConfirm && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs no-print">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  activeConfirm.danger ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-600"
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-slate-900">{activeConfirm.title}</h3>
                <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">{activeConfirm.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  activeConfirm.resolve(false);
                  setConfirmQueue((prev) => prev.slice(1));
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {activeConfirm.cancelLabel || "Batal"}
              </button>
              <button
                type="button"
                onClick={() => {
                  activeConfirm.resolve(true);
                  setConfirmQueue((prev) => prev.slice(1));
                }}
                className={`px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer ${
                  activeConfirm.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
                }`}
              >
                {activeConfirm.confirmLabel || "Ya, Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
