export type ToastType = "info" | "success" | "warning" | "error";

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

export interface ConfirmRequest {
  id: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve: (accepted: boolean) => void;
}

type FeedbackListener = {
  onToast: (toast: ToastItem) => void;
  onConfirm: (request: ConfirmRequest) => void;
};

const listeners = new Set<FeedbackListener>();

export function subscribeFeedback(listener: FeedbackListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function detectToastType(message: string): ToastType {
  const lower = message.toLowerCase();
  if (lower.includes("gagal") || lower.includes("error") || lower.includes("ditolak") || lower.includes("harus") || lower.includes("tidak boleh") || lower.includes("belum ")) {
    return "error";
  }
  if (lower.includes("peringatan") || lower.includes("perhatian") || lower.includes("wajib") || lower.includes("maksimal") || lower.includes("hanya ")) {
    return "warning";
  }
  if (lower.includes("berhasil") || lower.includes("tersimpan") || lower.includes("selesai") || lower.includes("sukses")) {
    return "success";
  }
  return "info";
}

export function showAlert(message: string, type?: ToastType): void {
  const toast: ToastItem = {
    id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    message,
    type: type || detectToastType(message),
  };
  listeners.forEach((listener) => listener.onToast(toast));
}

export function showConfirm(
  message: string,
  options?: string | { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }
): Promise<boolean> {
  const opts = typeof options === "string" ? { title: options } : options || {};
  return new Promise<boolean>((resolve) => {
    if (listeners.size === 0) {
      resolve(false);
      return;
    }
    const request: ConfirmRequest = {
      id: `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: opts.title || "Konfirmasi Tindakan",
      message,
      confirmLabel: opts.confirmLabel || "Ya, Lanjutkan",
      cancelLabel: opts.cancelLabel || "Batal",
      danger: opts.danger ?? /hapus|reset|timpa|kosongkan|batalkan/i.test(message),
      resolve,
    };
    const first = listeners.values().next().value;
    if (first) {
      first.onConfirm(request);
    } else {
      resolve(false);
    }
  });
}
