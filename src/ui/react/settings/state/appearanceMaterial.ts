import materialSpec from "../../../../shared/aevora-materials.json";

/** Canonical Aevora visual materials. Legacy `solid`/`none` values are accepted as input only. */
export type MaterialMode = "glass" | "minimal" | "bare";
export type LegacyMaterialMode = MaterialMode | "solid" | "none";

export const MATERIAL_SPEC = materialSpec;

/** Maps legacy and unknown material names to one of the canonical materials. */
export function normalizeMaterial(value: unknown): MaterialMode {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  const aliases = materialSpec.aliases as Record<string, string>;
  const mapped = Object.prototype.hasOwnProperty.call(aliases, raw) ? aliases[raw]! : raw;
  return (materialSpec.materials as string[]).includes(mapped)
    ? (mapped as MaterialMode)
    : (materialSpec.default as MaterialMode);
}

export interface WidgetMaterialTokens {
  material: MaterialMode;
  background: string;
  border: string;
  shadow: string;
  blur: string;
}

/** Resolves the shared widget surface tokens for the global material. */
export function resolveWidgetMaterial(materialInput: unknown, glassOpacity: number): WidgetMaterialTokens {
  const material = normalizeMaterial(materialInput);
  const opacity = Math.min(100, Math.max(40, Number(glassOpacity) || 100));
  if (material === "bare") {
    return { material, background: "transparent", border: "transparent", shadow: "none", blur: "0px" };
  }
  if (material === "minimal") {
    return {
      material,
      background: "rgb(17 18 21 / 0.97)",
      border: "rgb(255 255 255 / 17%)",
      shadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
      blur: "0px",
    };
  }
  const alpha = materialSpec.glass.widgetAlphaBase + materialSpec.glass.widgetAlphaRange * (opacity / 100);
  return {
    material,
    background: `rgb(17 18 21 / ${alpha.toFixed(3)})`,
    border: "rgb(255 255 255 / 17%)",
    shadow: "inset 0 1px 0 #ffffff17, inset 0 -8px 22px #00000016",
    blur: "16px",
  };
}

export type PanelPreset = "glass-dark" | "glass-light" | "minimal-flat";

export interface PanelMaterialTokens {
  material: MaterialMode;
  dark: boolean;
  surface: string;
  background: string;
  border: string;
  shadow: string;
  blurPx: number;
  backdrop: string;
}

/** Resolves the shared popover panel tokens. The global material takes precedence over the preset. */
export function resolvePanelMaterial(input: {
  material: unknown;
  panelPreset: PanelPreset | string;
  panelOpacity: number;
  panelBlur: number;
  dark: boolean;
}): PanelMaterialTokens {
  const material = normalizeMaterial(input.material);
  const preset: PanelPreset = input.panelPreset === "glass-light"
    ? "glass-light"
    : input.panelPreset === "minimal-flat"
    ? "minimal-flat"
    : "glass-dark";
  const panelOpacity = Math.round(Math.min(100, Math.max(40, Number(input.panelOpacity) || 76)));
  const panelBlur = Math.round(Math.min(40, Math.max(0, Number(input.panelBlur) || 0)));
  const panelDark = preset === "glass-dark" ? true : preset === "glass-light" ? false : input.dark;
  const presetSurface = preset === "glass-light"
    ? "#f4f5f7"
    : preset === "minimal-flat"
    ? (panelDark ? "#1a1b1e" : "#f5f6f8")
    : "#141518";
  const subtleBorder = panelDark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.16)";
  const glassBorder = panelDark ? "rgba(255,255,255,0.11)" : "rgba(15,23,42,0.10)";
  const subtleShadow = panelDark ? "0 6px 18px rgba(0,0,0,0.22)" : "0 6px 18px rgba(15,23,42,0.10)";
  const glassShadow = panelDark
    ? "0 16px 40px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.06)"
    : "0 16px 40px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.55)";

  if (material === "bare") {
    return {
      material,
      dark: panelDark,
      surface: presetSurface,
      background: "transparent",
      border: "transparent",
      shadow: "none",
      blurPx: 0,
      backdrop: "none",
    };
  }
  if (material === "minimal") {
    return {
      material,
      dark: panelDark,
      surface: panelDark ? "#1a1b1e" : "#f5f6f8",
      background: `color-mix(in srgb, ${panelDark ? "#1a1b1e" : "#f5f6f8"} 97%, transparent)`,
      border: subtleBorder,
      shadow: subtleShadow,
      blurPx: 0,
      backdrop: "none",
    };
  }
  const flat = preset === "minimal-flat";
  const alpha = flat
    ? 0.97
    : materialSpec.glass.panelAlphaBase + materialSpec.glass.panelAlphaRange * (panelOpacity / 100);
  const pct = Math.round(alpha * 100);
  const blurPx = flat ? 0 : panelBlur;
  return {
    material,
    dark: panelDark,
    surface: presetSurface,
    background: `color-mix(in srgb, ${presetSurface} ${pct}%, transparent)`,
    border: flat ? subtleBorder : glassBorder,
    shadow: flat ? subtleShadow : glassShadow,
    blurPx,
    backdrop: blurPx <= 0 ? "none" : `blur(${blurPx}px) saturate(1.18)`,
  };
}

export interface ComponentMaterialTokens {
  material: MaterialMode;
  background: string;
  opacity: string;
  blur: string;
  border: string;
  shadow: string;
}

/** Resolves Dock / media capsule surface tokens with an optional per-component material override. */
export function resolveComponentMaterial(input: {
  material: unknown;
  opacity: number;
  blur: number;
  border: boolean;
  shadow: boolean;
  borderColor: string;
  shadowColor: string;
  surface: string;
}): ComponentMaterialTokens {
  const material = normalizeMaterial(input.material);
  const opacity = Math.round(Math.min(100, Math.max(40, Number(input.opacity) || 86)));
  const blur = Math.round(Math.min(40, Math.max(0, Number(input.blur) || 0)));
  if (material === "bare") {
    return {
      material,
      background: "transparent",
      opacity: `${opacity}%`,
      blur: "0px",
      border: "0 solid transparent",
      shadow: "none",
    };
  }
  const percentage = material === "minimal" ? Math.max(opacity, materialSpec.minimal.minAlpha) : opacity;
  return {
    material,
    background: `color-mix(in srgb, var(--slu-std-bg-color, ${input.surface}) ${percentage}%, transparent)`,
    opacity: `${opacity}%`,
    blur: material === "glass" ? `${blur}px` : "0px",
    border: input.border ? `1px solid ${input.borderColor}` : "0 solid transparent",
    shadow: !input.shadow
      ? "none"
      : material === "minimal"
      ? input.shadowColor
      : `inset 0 1px 0 rgba(255,255,255,0.10), ${input.shadowColor}`,
  };
}
