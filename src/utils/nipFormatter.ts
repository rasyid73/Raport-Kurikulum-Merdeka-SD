/**
 * Validates and formats Indonesian civil servant NIP (18 digits) for report card printing.
 * Returns "--" whenever the teacher/homeroom teacher does not yet have a valid 18-digit NIP.
 */
export function formatWaliNip(rawNip?: string | null): string {
  const trimmed = String(rawNip || "").trim();
  const digitsOnly = trimmed.replace(/[\s.-]/g, "");
  return /^\d{18}$/.test(digitsOnly) ? trimmed : "--";
}
