const DEGREE_CANONICAL_MAP: Record<string, string> = {
  "s.pd": "S.Pd",
  "s.pd.sd": "S.Pd.SD",
  "s.pd.i": "S.Pd.I",
  "s.pd.aud": "S.Pd.AUD",
  "s.pd.gr": "S.Pd.Gr",
  "s.ag": "S.Ag",
  "s.si": "S.Si",
  "s.kom": "S.Kom",
  "s.or": "S.Or",
  "s.sos": "S.Sos",
  "s.e": "S.E",
  "s.h": "S.H",
  "s.t": "S.T",
  "s.psi": "S.Psi",
  "s.sn": "S.Sn",
  "s.ip": "S.IP",
  "s.p": "S.P",
  "s.pt": "S.Pt",
  "s.pi": "S.Pi",
  "s.hut": "S.Hut",
  "s.hum": "S.Hum",
  "s.fil": "S.Fil",
  "s.farm": "S.Farm",
  "s.kep": "S.Kep",
  "s.km": "S.KM",
  "s.ked": "S.Ked",
  "s.stat": "S.Stat",
  "s.tr.t": "S.Tr.T",
  "s.tr.kom": "S.Tr.Kom",
  "m.pd": "M.Pd",
  "m.pd.i": "M.Pd.I",
  "m.pd.sd": "M.Pd.SD",
  "m.si": "M.Si",
  "m.kom": "M.Kom",
  "m.m": "M.M",
  "m.h": "M.H",
  "m.ag": "M.Ag",
  "m.or": "M.Or",
  "m.kes": "M.Kes",
  "m.hum": "M.Hum",
  "m.sc": "M.Sc",
  "m.eng": "M.Eng",
  "m.t": "M.T",
  "m.e": "M.E",
  "m.psi": "M.Psi",
  "m.sn": "M.Sn",
  "m.sos": "M.Sos",
  "m.ip": "M.IP",
  "ph.d": "Ph.D",
  "a.ma": "A.Ma",
  "a.ma.pd": "A.Ma.Pd",
  "a.ma.pd.sd": "A.Ma.Pd.SD",
  "a.ma.pd.or": "A.Ma.Pd.OR",
  "a.md": "A.Md",
  "a.md.kom": "A.Md.Kom",
  "drs": "Drs",
  "dra": "Dra",
  "dr": "Dr",
  "h": "H",
  "hj": "Hj",
  "kh": "KH",
  "prof": "Prof",
  "ir": "Ir",
  "ns": "Ns",
  "apt": "Apt",
  "gr": "Gr",
  "sd": "SD",
  "mi": "MI",
  "aud": "AUD",
  "or": "OR"
};

const ROMAN_NUMERALS = new Set(["II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII"]);

const capWordWithApostrophe = (word: string): string => {
  if (!word) return word;
  // Keep lowercase after apostrophe for Indonesian/Arabic-derived names (e.g., Qona'ah, Syafi'i, Rifa'i)
  const parts = word.split(/(['’])/);
  let afterApostrophe = false;
  return parts
    .map(part => {
      if (part === "'" || part === "’") {
        afterApostrophe = true;
        return part;
      }
      if (!part) return part;
      const lower = part.toLowerCase();
      if (afterApostrophe) {
        afterApostrophe = false;
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("");
};

const formatToken = (token: string): string => {
  if (!token) return token;

  // Separate trailing comma/punctuation while preserving dots inside academic degrees
  const leadMatch = token.match(/^([("'‘“]*)/);
  const lead = leadMatch ? leadMatch[1] : "";
  const restAfterLead = token.slice(lead.length);
  const trailMatch = restAfterLead.match(/([,;:)\]}'"’”]*)$/);
  const trail = trailMatch ? trailMatch[1] : "";
  const coreRaw = restAfterLead.slice(0, restAfterLead.length - trail.length);
  if (!coreRaw) return token;

  const hasTrailingDot = coreRaw.endsWith(".");
  const coreNoTrailDot = hasTrailingDot ? coreRaw.replace(/\.+$/, "") : coreRaw;
  const dotSuffix = hasTrailingDot ? coreRaw.slice(coreNoTrailDot.length) : "";
  const lowerCore = coreNoTrailDot.toLowerCase();

  // Exact degree / title match (e.g. S.Pd.SD, M.Pd.I, Drs., Hj.)
  const canonical = DEGREE_CANONICAL_MAP[lowerCore];
  if (canonical) {
    return `${lead}${canonical}${dotSuffix}${trail}`;
  }

  // Compound dot-separated degree tokens not in map (e.g. S.Pd.Bi, M.Pd.Mat)
  if (coreNoTrailDot.includes(".")) {
    const formattedSegs = coreNoTrailDot
      .split(".")
      .map(seg => {
        if (!seg) return seg;
        const segCanonical = DEGREE_CANONICAL_MAP[seg.toLowerCase()];
        if (segCanonical) return segCanonical;
        return capWordWithApostrophe(seg);
      })
      .join(".");
    return `${lead}${formattedSegs}${dotSuffix}${trail}`;
  }

  // Hyphenated names (e.g. Dwi-Cahyo, Siti-Aminah)
  if (coreNoTrailDot.includes("-")) {
    const formattedHyphen = coreNoTrailDot
      .split("-")
      .map(part => capWordWithApostrophe(part))
      .join("-");
    return `${lead}${formattedHyphen}${dotSuffix}${trail}`;
  }

  const upperCore = coreNoTrailDot.toUpperCase();
  if (ROMAN_NUMERALS.has(upperCore)) {
    return `${lead}${upperCore}${dotSuffix}${trail}`;
  }

  return `${lead}${capWordWithApostrophe(coreNoTrailDot)}${dotSuffix}${trail}`;
};

/**
 * Formats teacher / principal names into proper Indonesian Title Case (besar kecil)
 * while preserving academic degrees (e.g. "S.Pd.SD", "M.Pd.I", "Drs.", "Hj.")
 * and apostrophe names (e.g. "NUR AYU QONA'AH" -> "Nur Ayu Qona'ah").
 * Strings that already use intentional mixed case are preserved as-is.
 */
export function formatNamaGuru(raw: string | undefined | null): string {
  const cleaned = String(raw || "").trim().replace(/\s+/g, " ");
  if (!cleaned || cleaned === "-") return cleaned;

  const lettersOnly = cleaned.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (!lettersOnly) return cleaned;

  const isAllUpper = lettersOnly === lettersOnly.toUpperCase();
  const isAllLower = lettersOnly === lettersOnly.toLowerCase();

  // Preserve intentional mixed case typed by users (e.g. "Nur Ayu Qona'ah")
  if (!isAllUpper && !isAllLower) return cleaned;

  return cleaned
    .split(" ")
    .map(formatToken)
    .join(" ");
}
