import { ColorPicker, Select } from "antd";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, NavLink } from "react-router";

import { Modes } from "../../mode.tsx";
import { FontSelect } from "../../components/FontSelect/index.tsx";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { appearance, patchAppearance } from "../../state/appearance.ts";
import { openWindowsSettings } from "../../state/appearance.ts";
import { GlassSection } from "./GlassSection.tsx";
import { PanelSection } from "./PanelSection.tsx";
import { ThemeSection } from "./ThemeSection.tsx";
import { ResourcesView } from "../resources/infra.tsx";
import cs from "./aevora.module.css";
import { accentText } from "./contrast.ts";

const ACCENTS = [
  { value: "#e05252", zh: "Aevora 红", en: "Aevora red" },
  { value: "#e67e45", zh: "暖橙", en: "Amber" },
  { value: "#d4a84f", zh: "金色", en: "Gold" },
  { value: "#5f9f78", zh: "松绿", en: "Pine" },
  { value: "#5c8bd6", zh: "钢蓝", en: "Steel blue" },
  { value: "#9b7bd4", zh: "雾紫", en: "Violet" },
];

export function AppearancePage() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const current = appearance.value;
  const [scene, setScene] = useState("neutral");

  return (
    <>
      <Modes />
      <SettingsGroup>
        <SettingsSubGroup label={label("强调色", "Accent color")}>
          <SettingsOption
            label={label("Aevora 强调色", "Aevora accent")}
            description={label(
              "用于开关、选中状态、Dock 运行指示与关键按钮；不会覆盖 Windows 系统强调色。",
              "Used for switches, selections, Dock running indicators and primary actions. Does not overwrite the Windows accent color.",
            )}
            action={
              <ColorPicker
                value={current.accent}
                disabledAlpha
                showText
                onChangeComplete={(color) => void patchAppearance({ accent: color.toHexString() })}
              />
            }
          />
          <div className={cs.accents}>
            {ACCENTS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={cs.accentSwatch}
                aria-pressed={current.accent.toLowerCase() === item.value}
                aria-label={zh ? item.zh : item.en}
                title={zh ? item.zh : item.en}
                onClick={() => void patchAppearance({ accent: item.value })}
                style={{ background: item.value, "--swatch-mark": accentText(item.value) }}
              >
                <span />
              </button>
            ))}
            <button
              type="button"
              className={cs.linkButton}
              onClick={() => void openWindowsSettings("colors")}
            >
              {label("Windows 系统颜色", "Windows colors")}
            </button>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>

      <section className="surfaceStudy">
        <div className="sampleStage" data-scene={scene}>
          <div className="desktopSurface" data-material={current.glassMaterial}>
            <div className="surfaceLine">
              <span>{label("快捷控制", "Quick controls")}</span>
              <span aria-hidden="true" className="surfaceDot" />
            </div>
            <div>
              <span>{label("动效", "Motion")}</span>
              <button type="button" role="switch" className="sampleToggle"
                aria-label={label("界面动效", "Interface motion")} aria-checked={current.animation !== "off"}
                onClick={() => void patchAppearance({ animation: current.animation === "off" ? "full" : "off" })} />
            </div>
          </div>
        </div>
        <div className="sampleBackdrop">
          <span>{label("预览底色", "Preview background")}</span>
          {(["dark", "neutral", "light"] as const).map((mode) => (
            <button key={mode} type="button" aria-pressed={scene === mode}
              onClick={() => setScene(mode)}>
              {mode === "dark" ? label("深灰", "Dark") : mode === "light" ? label("浅灰", "Light") : label("中性", "Neutral")}
            </button>
          ))}
        </div>
      </section>
      <GlassSection />
      <PanelSection />

      <SettingsGroup>
        <SettingsSubGroup label={label("默认材质与动效", "Default material & motion")}>
          <SettingsOption
            label={label("材质预设", "Material preset")}
            description={label(
              "玻璃：半透明并保留背景模糊；极简：接近纯色的平面，关闭模糊并减少层次；无底：透明背景，仅保留文字、图标与描边提示。全局材质同时作用于组件、面板和 Dock/媒体胶囊。",
              "Glass keeps translucent depth and backdrop blur; Minimal flattens to a near-opaque surface without blur or extra layering; Bare removes the backing and keeps text, icons and focus cues. The global material applies to widgets, panels and the Dock/media capsule.",
            )}
            action={
              <div className="materialSamples" role="group" aria-label={label("材质预设", "Material preset")}>
                {(["glass", "minimal", "bare"] as const).map((glassMaterial) => (
                  <button key={glassMaterial} type="button" aria-pressed={current.glassMaterial === glassMaterial}
                    onClick={() => void patchAppearance({ glassMaterial })}>
                    <span data-material={glassMaterial} aria-hidden="true" />
                    {glassMaterial === "glass" ? label("玻璃", "Glass") :
                      glassMaterial === "minimal" ? label("极简", "Minimal") : label("无底", "Bare")}
                  </button>
                ))}
              </div>
            }
          />
          <SettingsOption
            label={label("界面字体", "Interface font")}
            description={label("留空时使用系统默认 UI 字体。", "Leave empty for the system UI font.")}
            action={
              <FontSelect
                style={{ width: 200 }}
                value={current.fontFamily || undefined}
                onChange={(value) => void patchAppearance({ fontFamily: value || "" })}
              />
            }
          />
          <SettingsOption
            label={label("动画策略", "Animation policy")}
            description={label(
              "减弱与关闭会缩短界面反馈动画，系统“减少动态效果”也会生效。",
              "Reduced and off shorten interface transitions; the Windows reduced-motion preference is also respected.",
            )}
            action={
              <Select
                style={{ width: 150 }}
                value={current.animation}
                options={[
                  { value: "full", label: label("完整", "Full") },
                  { value: "reduced", label: label("减弱", "Reduced") },
                  { value: "off", label: label("关闭", "Off") },
                ]}
                onChange={(animation) => void patchAppearance({ animation })}
              />
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <details className={cs.advanced}>
        <summary>{label("主题与图标资源", "Theme and icon resources")}</summary>
        <div className={cs.resourceLinks}>
          <NavLink className={cs.link} to="/resources/theme">
            {label("主题管理", "Themes")}
          </NavLink>
          <NavLink className={cs.link} to="/resources/iconpack">
            {label("图标包", "Icon packs")}
          </NavLink>
          <NavLink className={cs.link} to="/resources/soundpack">
            {label("声音包", "Sound packs")}
          </NavLink>
        </div>
        <ThemeSection />
      </details>
    </>
  );
}

/** Keeps nested /resources/* pages reachable while /appearance and /resources render the new page. */
export function Appearance() {
  const pathname = useLocation().pathname;
  if (pathname !== "/resources" && pathname.startsWith("/resources/")) {
    return <ResourcesView />;
  }
  return <AppearancePage />;
}
