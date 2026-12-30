import { solidAccent } from "../modules/aevora/contrast.ts";
import { invoke } from "@seelen-ui/lib";
import { message } from "antd";
import { signal } from "@preact/signals";

export type ThemeMode = "system" | "light" | "dark";
export type MaterialMode = "glass" | "solid" | "none";
export type AnimationMode = "full" | "reduced" | "off";
export type IconStyle = "line" | "filled";
export type PanelPreset = "glass-dark" | "glass-light" | "minimal-flat";
export type DensityMode = "compact" | "standard";

export interface ComponentAppearance {
  inherit: boolean;
  opacity: number;
  blur: number;
  radius: number;
  material: MaterialMode;
  border: boolean;
  shadow: boolean;
  width: number;
}

export interface AppearanceSettings {
  version: number;
  themeMode: ThemeMode;
  accent: string;
  glassOpacity: number;
  glassMaterial: MaterialMode;
  fontFamily: string;
  iconStyle: IconStyle;
  animation: AnimationMode;
  panelPreset: PanelPreset;
  panelOpacity: number;
  panelBlur: number;
  density: DensityMode;
  onboardingDone: boolean;
  dock: ComponentAppearance;
  media: ComponentAppearance;
  minGlassOpacity: number;
  maxGlassOpacity: number;
  minPanelOpacity: number;
  maxPanelOpacity: number;
  maxPanelBlur: number;
  maxBlur: number;
  maxRadius: number;
  minMediaWidth: number;
  maxMediaWidth: number;
}

export type AppearancePatch = Partial<
  Omit<AppearanceSettings, "dock" | "media" | "version">
> & {
  dock?: Partial<ComponentAppearance>;
  media?: Partial<ComponentAppearance>;
};

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

const defaultComponent = (): ComponentAppearance => ({
  inherit: false,
  opacity: 86,
  blur: 16,
  radius: 18,
  material: "glass",
  border: true,
  shadow: true,
  width: 396,
});

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  version: 3,
  themeMode: (localStorage.getItem("aevora.settings.mode") as ThemeMode) || "system",
  accent: "#e05252",
  glassOpacity: 100,
  glassMaterial: "glass",
  fontFamily: "",
  iconStyle: "line",
  animation: "full",
  panelPreset: "glass-dark",
  panelOpacity: 76,
  panelBlur: 18,
  density: "standard",
  onboardingDone: false,
  dock: defaultComponent(),
  media: defaultComponent(),
  minGlassOpacity: 40,
  maxGlassOpacity: 100,
  minPanelOpacity: 40,
  maxPanelOpacity: 100,
  maxPanelBlur: 40,
  maxBlur: 40,
  maxRadius: 32,
  minMediaWidth: 260,
  maxMediaWidth: 426,
};

export const appearance = signal<AppearanceSettings>({ ...DEFAULT_APPEARANCE });
export const appearanceLoaded = signal(false);
export const onboardingOpen = signal(false);
export const selectedLayoutPreset = signal<"signature" | "minimal">(
  (localStorage.getItem("aevora.onboarding.layout") as "signature" | "minimal") || "signature",
);

const DARK_GRAYS: Record<string, string> = {
  25: "18%", 50: "21%", 75: "24%", 100: "27%", 200: "36%", 300: "45%",
  400: "54%", 500: "63%", 600: "72%", 700: "79%", 800: "86%", 900: "92%",
};
const LIGHT_GRAYS: Record<string, string> = {
  25: "99%", 50: "96%", 75: "93%", 100: "90%", 200: "81%", 300: "72%",
  400: "63%", 500: "54%", 600: "45%", 700: "36%", 800: "27%", 900: "18%",
};

function ensureAevoraStyle(id: string, css: string) {
  const parent = document.head || document.documentElement;
  if (!parent) return;
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    parent.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

function resolveTheme(mode: ThemeMode, prefersDark: boolean): "light" | "dark" {
  return mode === "system" ? (prefersDark ? "dark" : "light") : mode;
}

/** Applies the same CSS contract as the backend bootstrap script for instant local preview. */
export function applyLocalAppearance(settings: AppearanceSettings) {
  if (typeof document === "undefined" || !document.documentElement) return;
  const root = document.documentElement;
  const prefersDark = typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : true;
  const mode = resolveTheme(settings.themeMode, prefersDark);
  const dark = mode === "dark";
  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accent || "") ? settings.accent : "#e05252";
  const glassOpacity = Math.min(100, Math.max(40, Number(settings.glassOpacity) || 100));
  const glassMaterial = ["glass", "solid", "none"].includes(settings.glassMaterial)
    ? settings.glassMaterial
    : "glass";
  const surface = dark ? "#111214" : "#f2f3f5";
  const borderColor = dark ? "rgba(255,255,255,0.16)" : "rgba(20,24,32,0.12)";
  const shadowColor = dark ? "0 10px 28px rgba(0,0,0,0.28)" : "0 10px 28px rgba(20,24,32,0.12)";
  const animation = ["full", "reduced", "off"].includes(settings.animation) ? settings.animation : "full";
  const panelPreset: PanelPreset = ["glass-light", "minimal-flat"].includes(settings.panelPreset)
    ? settings.panelPreset
    : "glass-dark";
  const panelOpacity = Math.round(Math.min(100, Math.max(40, Number(settings.panelOpacity) || 76)));
  const panelBlur = Math.round(Math.min(40, Math.max(0, Number(settings.panelBlur) || 0)));
  const density: DensityMode = settings.density === "compact" ? "compact" : "standard";

  root.dataset.aevoraTheme = mode;
  root.dataset.aevoraThemeMode = settings.themeMode;
  root.dataset.aevoraMaterial = glassMaterial;
  root.dataset.aevoraAnimation = animation;
  root.dataset.aevoraPanelPreset = panelPreset;
  root.dataset.aevoraDensity = density;
  root.style.colorScheme = mode;

  const grays = dark ? DARK_GRAYS : LIGHT_GRAYS;
  for (const [key, value] of Object.entries(grays)) {
    root.style.setProperty(`--color-gray-${key}`, `oklch(${value} 0 0)`);
  }
  root.style.setProperty("--color-white", dark ? "oklch(0% 0 0)" : "oklch(100% 0 0)");
  root.style.setProperty("--color-black", dark ? "oklch(100% 0 0)" : "oklch(0% 0 0)");
  root.style.setProperty("--system-accent-color", accent);
  root.style.setProperty("--system-accent-light-color", `color-mix(in srgb, ${accent} 82%, white)`);
  root.style.setProperty("--system-accent-lighter-color", `color-mix(in srgb, ${accent} 65%, white)`);
  root.style.setProperty("--system-accent-lightest-color", `color-mix(in srgb, ${accent} 45%, white)`);
  root.style.setProperty("--system-accent-dark-color", `color-mix(in srgb, ${accent} 82%, black)`);
  root.style.setProperty("--system-accent-darker-color", `color-mix(in srgb, ${accent} 65%, black)`);
  root.style.setProperty("--system-accent-darkest-color", `color-mix(in srgb, ${accent} 45%, black)`);
  root.style.setProperty("--slu-std-ui-color", accent);
  root.style.setProperty("--slu-std-ui-fg-color", "#ffffff");
  root.style.setProperty("--slu-std-ui-hover-color", `color-mix(in srgb, ${accent} 84%, white)`);
  root.style.setProperty("--slu-std-ui-hover-overlay", `color-mix(in srgb, ${accent} 20%, transparent)`);
  root.style.setProperty("--slu-std-ui-pressed-overlay", `color-mix(in srgb, ${accent} 30%, transparent)`);
  root.style.setProperty("--slu-std-ui-selected-overlay", `color-mix(in srgb, ${accent} 10%, transparent)`);

  const solid = solidAccent(accent);
  root.style.setProperty("--aevora-accent-solid", solid);
  root.style.setProperty("--aevora-accent-solid-hover", `color-mix(in srgb, ${solid} 90%, black)`);
  root.style.setProperty("--aevora-accent", accent);
  root.style.setProperty("--aevora-accent-hover", `color-mix(in srgb, ${accent} 86%, white)`);
  root.style.setProperty("--aevora-accent-pressed", `color-mix(in srgb, ${accent} 82%, black)`);
  root.style.setProperty("--aevora-accent-soft", `color-mix(in srgb, ${accent} 14%, transparent)`);
  root.style.setProperty("--aevora-accent-line", `color-mix(in srgb, ${accent} 55%, transparent)`);
  root.style.setProperty("--aevora-surface-solid", surface);
  root.style.setProperty("--aevora-glass", (glassOpacity / 100).toFixed(3));
  root.style.setProperty("--aevora-glass-opacity", `${glassOpacity}%`);
  const font = settings.fontFamily.trim()
    ? `"${settings.fontFamily.replace(/["\\;{}]/g, "").trim()}", "Segoe UI", "Microsoft YaHei UI", sans-serif`
    : '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", sans-serif';
  root.style.setProperty("--aevora-font", font);
  ensureAevoraStyle("aevora-interface-font", "html, body { font-family: var(--aevora-font) !important; }");
  ensureAevoraStyle(
    "aevora-interface-motion",
    animation === "off"
      ? "*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }"
      : animation === "reduced"
      ? "*, *::before, *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; scroll-behavior: auto !important; }"
      : "",
  );

  const panelDark = panelPreset === "glass-dark" ? true : panelPreset === "glass-light" ? false : dark;
  const panelSurface = panelPreset === "glass-light"
    ? "#f4f5f7"
    : panelPreset === "minimal-flat"
    ? (panelDark ? "#1a1b1e" : "#f5f6f8")
    : "#141518";
  const panelAlpha = panelPreset === "minimal-flat" ? 0.97 : 0.58 + 0.34 * (panelOpacity / 100);
  const panelPct = Math.round(panelAlpha * 100);
  const panelBlurPx = panelPreset === "minimal-flat" ? 0 : panelBlur;
  const panelCompact = density === "compact";
  root.style.setProperty("--aevora-panel-bg", `color-mix(in srgb, ${panelSurface} ${panelPct}%, transparent)`);
  root.style.setProperty("--aevora-panel-solid", panelSurface);
  root.style.setProperty("--aevora-panel-fg", panelDark ? "#f4f5f7" : "#17191e");
  root.style.setProperty("--aevora-panel-fg-secondary", panelDark ? "rgba(244,245,247,0.72)" : "rgba(23,25,30,0.68)");
  root.style.setProperty("--aevora-panel-fg-muted", panelDark ? "rgba(244,245,247,0.48)" : "rgba(23,25,30,0.46)");
  root.style.setProperty("--aevora-panel-surface", panelDark ? "rgba(255,255,255,0.065)" : "rgba(15,23,42,0.055)");
  root.style.setProperty("--aevora-panel-surface-hover", panelDark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.085)");
  root.style.setProperty(
    "--aevora-panel-border",
    panelPreset === "minimal-flat"
      ? (panelDark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.16)")
      : (panelDark ? "rgba(255,255,255,0.11)" : "rgba(15,23,42,0.10)"),
  );
  root.style.setProperty(
    "--aevora-panel-shadow",
    panelPreset === "minimal-flat"
      ? (panelDark ? "0 6px 18px rgba(0,0,0,0.22)" : "0 6px 18px rgba(15,23,42,0.10)")
      : (panelDark
        ? "0 16px 40px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.06)"
        : "0 16px 40px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.55)"),
  );
  root.style.setProperty("--aevora-panel-blur", `${panelBlurPx}px`);
  root.style.setProperty("--aevora-panel-backdrop", panelBlurPx <= 0 ? "none" : `blur(${panelBlurPx}px) saturate(1.18)`);
  root.style.setProperty("--aevora-panel-radius", "18px");
  root.style.setProperty("--aevora-panel-control-radius", "11px");
  root.style.setProperty("--aevora-panel-padding", panelCompact ? "12px" : "14px");
  root.style.setProperty("--aevora-panel-gap", panelCompact ? "8px" : "10px");
  root.style.setProperty("--aevora-panel-width", "340px");
  root.style.setProperty("--aevora-panel-font-size", panelCompact ? "12.5px" : "13px");
  root.style.setProperty("--aevora-panel-title-size", "16px");
  root.style.setProperty("--aevora-panel-duration", animation === "off" ? "0ms" : animation === "reduced" ? "1ms" : "150ms");
  root.style.setProperty("--aevora-panel-accent", accent);
  root.style.setProperty("--aevora-panel-accent-soft", `color-mix(in srgb, ${accent} 15%, transparent)`);
  root.style.setProperty("--aevora-panel-accent-line", `color-mix(in srgb, ${accent} 52%, transparent)`);
  root.style.setProperty(
    "--aevora-panel-surface-active",
    `color-mix(in srgb, ${accent} 18%, ${panelDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.06)"})`,
  );
  root.style.setProperty("--aevora-panel-track", panelDark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.14)");

  const widgetAlpha = (0.58 + 0.36 * (glassOpacity / 100)).toFixed(3);
  root.style.setProperty(
    "--aevora-widget-bg",
    glassMaterial === "none"
      ? "transparent"
      : glassMaterial === "solid"
      ? "rgb(17 18 21 / 0.97)"
      : `rgb(17 18 21 / ${widgetAlpha})`,
  );
  root.style.setProperty("--aevora-widget-border", glassMaterial === "none" ? "transparent" : "rgb(255 255 255 / 17%)");
  root.style.setProperty(
    "--aevora-widget-shadow",
    glassMaterial === "none" ? "none" : "inset 0 1px 0 #ffffff17, inset 0 -8px 22px #00000016",
  );

  const applyComponent = (name: "dock" | "media", component: ComponentAppearance, fallbackWidth: number) => {
    const inherit = component.inherit === true;
    const opacity = Math.round(
      Math.min(100, Math.max(40, inherit ? glassOpacity : Number(component.opacity) || 86)),
    );
    const blur = Math.round(Math.min(40, Math.max(0, Number(component.blur) || 0)));
    const radius = Math.round(Math.min(32, Math.max(0, Number(component.radius) || 0)));
    const material = inherit ? glassMaterial : component.material;
    const percentage = material === "solid" ? Math.max(opacity, 94) : opacity;
    root.style.setProperty(
      `--aevora-${name}-bg`,
      material === "none"
        ? "transparent"
        : `color-mix(in srgb, var(--slu-std-bg-color, ${surface}) ${percentage}%, transparent)`,
    );
    root.style.setProperty(`--aevora-${name}-opacity`, `${opacity}%`);
    root.style.setProperty(`--aevora-${name}-blur`, `${material === "none" ? 0 : blur}px`);
    root.style.setProperty(`--aevora-${name}-radius`, `${radius}px`);
    root.style.setProperty(
      `--aevora-${name}-border`,
      material === "none" || !component.border ? "0 solid transparent" : `1px solid ${borderColor}`,
    );
    root.style.setProperty(
      `--aevora-${name}-shadow`,
      material === "none" || !component.shadow
        ? "none"
        : `inset 0 1px 0 rgba(255,255,255,0.10), ${shadowColor}`,
    );
    root.dataset[`aevora${name[0]!.toUpperCase()}${name.slice(1)}Material`] = material;
    if (fallbackWidth) {
      const width = Math.round(
        Math.min(426, Math.max(260, Number(component.width) || fallbackWidth)),
      );
      root.style.setProperty(`--aevora-${name}-width`, `${width}px`);
    }
  };
  applyComponent("dock", settings.dock, 0);
  applyComponent("media", settings.media, 396);
}

function mergeAppearance(current: AppearanceSettings, patch: AppearancePatch): AppearanceSettings {
  return {
    ...current,
    ...patch,
    dock: patch.dock ? { ...current.dock, ...patch.dock } : current.dock,
    media: patch.media ? { ...current.media, ...patch.media } : current.media,
  } as AppearanceSettings;
}

export async function loadAppearance(): Promise<void> {
  try {
    const raw = await call("aevora_appearance_get");
    const parsed = JSON.parse(String(raw)) as Partial<AppearanceSettings>;
    const next: AppearanceSettings = {
      ...DEFAULT_APPEARANCE,
      ...parsed,
      dock: { ...DEFAULT_APPEARANCE.dock, ...(parsed.dock || {}) },
      media: { ...DEFAULT_APPEARANCE.media, ...(parsed.media || {}) },
    };
    appearance.value = next;
    localStorage.setItem("aevora.settings.mode", next.themeMode);
    applyLocalAppearance(next);
  } catch (error) {
    console.error("Failed to load Aevora appearance", error);
  } finally {
    appearanceLoaded.value = true;
  }
}

let appearanceTail: Promise<void> = Promise.resolve();
let confirmedAppearance: AppearanceSettings | undefined;
const pendingAppearance: AppearancePatch[] = [];

function renderPending() {
  const base = confirmedAppearance ?? appearance.value;
  const next = pendingAppearance.reduce<AppearanceSettings>(mergeAppearance, base);
  appearance.value = next;
  try {
    localStorage.setItem("aevora.settings.mode", next.themeMode);
  } catch (error) {
    console.warn("Could not cache theme preference", error);
  }
  applyLocalAppearance(next);
}

export function patchAppearance(patch: AppearancePatch): Promise<boolean> {
  if (!pendingAppearance.length) confirmedAppearance = appearance.value;
  pendingAppearance.push(patch);
  renderPending();
  const write = appearanceTail.then(async () => {
    try {
      await call("aevora_appearance_set", { patch: JSON.stringify(patch) });
      confirmedAppearance = mergeAppearance(confirmedAppearance!, patch);
      return true;
    } catch (error) {
      message.error(String(error));
      return false;
    } finally {
      pendingAppearance.shift();
      renderPending();
    }
  });
  appearanceTail = write.then(() => undefined, () => undefined);
  return write;
}

export async function resetComponentAppearance(component: "dock" | "media"): Promise<void> {
  const defaults = defaultComponent();
  await patchAppearance({ [component]: defaults } as AppearancePatch);
}

export async function openWindowsSettings(page: string): Promise<void> {
  try {
    await call("aevora_open_windows_settings", { page });
  } catch (error) {
    message.error(String(error));
  }
}
