export interface AppThemeDefinition {
  id: string;
  label: string;
  category: "gradient";
  styleName: string;
  desc: string;
  primaryColor: string;
  stops: [string, string, string, string];
  sidebarGradient: string;
  headerGradientLight: string;
  headerGradientDark: string;
  canvasGradientLight: string;
  canvasGradientDark: string;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  let clean = hex.replace(/^\s*#|\s*$/g, "");
  if (clean.length === 3) {
    clean = clean.replace(/(.)/g, "$1$1");
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function adjustColorBrightness(hex: string, percent: number): string {
  let rgb = hex.replace(/^\s*#|\s*$/g, "");
  if (rgb.length === 3) {
    rgb = rgb.replace(/(.)/g, "$1$1");
  }
  let r = parseInt(rgb.substr(0, 2), 16);
  let g = parseInt(rgb.substr(2, 2), 16);
  let b = parseInt(rgb.substr(4, 2), 16);

  if (percent > 0) {
    r = Math.round(r + (255 - r) * (percent / 100));
    g = Math.round(g + (255 - g) * (percent / 100));
    b = Math.round(b + (255 - b) * (percent / 100));
  } else {
    r = Math.round(r * (1 + percent / 100));
    g = Math.round(g * (1 + percent / 100));
    b = Math.round(b * (1 + percent / 100));
  }

  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));

  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function buildGradientTheme(params: {
  id: string;
  label: string;
  styleName: string;
  desc: string;
  primaryColor: string;
  stops: [string, string, string, string];
  sidebarMid: string;
  sidebarEnd: string;
}): AppThemeDefinition {
  const [c0, c1, c2, c3] = params.stops;
  return {
    id: params.id,
    label: params.label,
    category: "gradient",
    styleName: params.styleName,
    desc: params.desc,
    primaryColor: params.primaryColor,
    stops: params.stops,
    sidebarGradient: `linear-gradient(175deg, ${c0} 0%, ${params.sidebarMid} 56%, ${params.sidebarEnd} 100%)`,
    headerGradientLight: `linear-gradient(90deg, ${hexAlpha(c1, 0.08)} 0%, ${hexAlpha(c2, 0.09)} 55%, ${hexAlpha(c3, 0.1)} 100%), #ffffff`,
    headerGradientDark: `linear-gradient(90deg, ${hexAlpha(c0, 0.92)} 0%, ${hexAlpha(c1, 0.38)} 60%, ${hexAlpha(c2, 0.22)} 100%), #0f172a`,
    canvasGradientLight: `radial-gradient(circle at 10% 8%, ${hexAlpha(c1, 0.12)} 0%, transparent 48%), radial-gradient(circle at 92% 14%, ${hexAlpha(c2, 0.14)} 0%, transparent 45%), radial-gradient(circle at 75% 92%, ${hexAlpha(c3, 0.16)} 0%, transparent 50%), #f8fafc`,
    canvasGradientDark: `radial-gradient(circle at 12% 10%, ${hexAlpha(c1, 0.22)} 0%, transparent 46%), radial-gradient(circle at 88% 18%, ${hexAlpha(c2, 0.14)} 0%, transparent 45%), radial-gradient(circle at 72% 90%, ${hexAlpha(c3, 0.1)} 0%, transparent 48%), #020617`
  };
}

export const DEFAULT_THEME_ID = "ultraviolet";

export const APP_THEMES: AppThemeDefinition[] = [
  buildGradientTheme({
    id: "ultraviolet",
    label: "Ultraviolet",
    styleName: "Liquid Gradient",
    desc: "Ungu elektrik ke magenta cerah",
    primaryColor: "#6307AD",
    stops: ["#1C023E", "#6307AD", "#8327EA", "#E551C2"],
    sidebarMid: "#2F055E",
    sidebarEnd: "#4D0987"
  }),
  buildGradientTheme({
    id: "reef",
    label: "Reef",
    styleName: "Liquid Gradient",
    desc: "Samudra biru-toska & pastel karang",
    primaryColor: "#015C88",
    stops: ["#015C88", "#02C4A1", "#91E0F7", "#F0C0FD"],
    sidebarMid: "#014A6E",
    sidebarEnd: "#016D69"
  }),
  buildGradientTheme({
    id: "sunset",
    label: "Sunset",
    styleName: "Grain Gradient",
    desc: "Ungu senja ke oranye & emas hangat",
    primaryColor: "#5A189A",
    stops: ["#14002E", "#5A189A", "#FF6D00", "#FFD60A"],
    sidebarMid: "#2A0852",
    sidebarEnd: "#5A189A"
  }),
  buildGradientTheme({
    id: "lagoon",
    label: "Lagoon",
    styleName: "Marble Gradient",
    desc: "Biru laut dalam ke cyan laguna",
    primaryColor: "#0077B6",
    stops: ["#03045E", "#0077B6", "#00B4D8", "#CAF0F8"],
    sidebarMid: "#022B7A",
    sidebarEnd: "#00598C"
  }),
  buildGradientTheme({
    id: "absinthe",
    label: "Absinthe",
    styleName: "Mesh Gradient",
    desc: "Hijau rimba, toska, limau & rose",
    primaryColor: "#046C3B",
    stops: ["#024516", "#06D4CB", "#D1E77D", "#F6CCE9"],
    sidebarMid: "#023A1C",
    sidebarEnd: "#045E4C"
  }),
  buildGradientTheme({
    id: "citrus",
    label: "Citrus",
    styleName: "Light Leak",
    desc: "Biru malam & kobalt ke kuning sitrus",
    primaryColor: "#0278C2",
    stops: ["#2B3378", "#0278C2", "#F0FEA6", "#FFED03"],
    sidebarMid: "#1F2B68",
    sidebarEnd: "#04558E"
  })
];

export function resolveValidThemeId(themeId?: string | null): string {
  const found = APP_THEMES.find((t) => t.id === themeId);
  return found ? found.id : DEFAULT_THEME_ID;
}

export function getAppTheme(themeId?: string | null): AppThemeDefinition {
  return APP_THEMES.find((t) => t.id === themeId) || APP_THEMES[0];
}

export function buildThemeStyleCss(theme: AppThemeDefinition): string {
  const primary = theme.primaryColor;
  const brand50 = adjustColorBrightness(primary, 94);
  const brand100 = adjustColorBrightness(primary, 85);
  const brand200 = adjustColorBrightness(primary, 70);
  const brand300 = adjustColorBrightness(primary, 55);
  const brand400 = adjustColorBrightness(primary, 35);
  const brand500 = adjustColorBrightness(primary, 15);
  const brand600 = primary;
  const brand700 = adjustColorBrightness(primary, -12);
  const brand800 = adjustColorBrightness(primary, -24);
  const brand900 = adjustColorBrightness(primary, -36);
  const brand950 = adjustColorBrightness(primary, -48);
  const [c0, c1, c2, c3] = theme.stops;
  const fullGradient = `linear-gradient(135deg, ${c0} 0%, ${c1} 33%, ${c2} 67%, ${c3} 100%)`;
  const barGradient = `linear-gradient(90deg, ${c0} 0%, ${c1} 33%, ${c2} 67%, ${c3} 100%)`;

  return `:root {
    --brand-primary-50: ${brand50};
    --brand-primary-100: ${brand100};
    --brand-primary-200: ${brand200};
    --brand-primary-300: ${brand300};
    --brand-primary-400: ${brand400};
    --brand-primary-500: ${brand500};
    --brand-primary-600: ${brand600};
    --brand-primary-700: ${brand700};
    --brand-primary-800: ${brand800};
    --brand-primary-900: ${brand900};
    --brand-primary-950: ${brand950};
    --theme-gradient-full: ${fullGradient};
    --theme-gradient-bar: ${barGradient};
    --theme-sidebar-bg: ${theme.sidebarGradient};
    --theme-header-bg-light: ${theme.headerGradientLight};
    --theme-header-bg-dark: ${theme.headerGradientDark};
    --theme-canvas-bg-light: ${theme.canvasGradientLight};
    --theme-canvas-bg-dark: ${theme.canvasGradientDark};
  }`;
}
