import { Slider, Select } from "antd";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  appearance,
  appearanceLoaded,
  applyLocalAppearance,
  patchAppearance,
  type DensityMode,
  type PanelPreset,
} from "../../state/appearance.ts";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import cs from "./aevora.module.css";

const PRESETS: Array<{ id: PanelPreset; zh: string; en: string; descZh: string; descEn: string }> = [
  {
    id: "glass-dark",
    zh: "玻璃深色",
    en: "Glass dark",
    descZh: "默认 · 深色半透明与适度模糊",
    descEn: "Default · dark translucent glass",
  },
  {
    id: "glass-light",
    zh: "玻璃浅色",
    en: "Glass light",
    descZh: "浅色半透明，适合明亮桌面",
    descEn: "Light translucent glass",
  },
  {
    id: "minimal-flat",
    zh: "极简平面",
    en: "Minimal flat",
    descZh: "关闭模糊，减少材质层次",
    descEn: "No blur, minimal layering",
  },
];

export function PanelSection() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const current = appearance.value;
  const [previewOpacity, setPreviewOpacity] = useState<number | null>(null);
  const [previewBlur, setPreviewBlur] = useState<number | null>(null);
  const opacity = previewOpacity ?? current.panelOpacity;
  const blur = previewBlur ?? current.panelBlur;
  const material = current.glassMaterial;
  const flat = current.panelPreset === "minimal-flat" || material !== "glass";
  const materialLocksSurface = material !== "glass";

  function preview(patch: Partial<typeof current>) {
    applyLocalAppearance({ ...current, ...patch });
  }

  function commitOpacity(next: number) {
    setPreviewOpacity(null);
    void patchAppearance({ panelOpacity: next });
  }

  function commitBlur(next: number) {
    setPreviewBlur(null);
    void patchAppearance({ panelBlur: next });
  }

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("控制面板外观", "Control panel appearance")}>
        <div className={cs.panelPresets} role="group" aria-label={label("面板风格预设", "Panel style preset")}>
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={cs.panelPresetCard}
              aria-pressed={current.panelPreset === preset.id}
              onClick={() => void patchAppearance({ panelPreset: preset.id })}
            >
              <span className={cs.panelPresetPreview} data-preset={preset.id}>
                <i />
                <i />
                <i />
              </span>
              <b>{zh ? preset.zh : preset.en}</b>
              <small>{zh ? preset.descZh : preset.descEn}</small>
            </button>
          ))}
        </div>

        <SettingsOption
          label={label("面板背景透明度", "Panel background opacity")}
          description={
            material === "bare"
              ? label("无底材质不绘制面板背景与阴影，透明度不生效。", "Bare material draws no panel background or shadow, so opacity does not apply.")
              : material === "minimal"
              ? label("极简材质使用固定 97% 底色并关闭模糊，透明度不生效。", "Minimal uses a fixed 97% surface and no blur, so opacity does not apply.")
              : label(
                "作用于快捷控制中心、通知、媒体、网络、蓝牙、键盘、托盘与日历等全部弹出面板。",
                "Applies to Control Center, notifications, media, network, Bluetooth, keyboard, tray and calendar popovers.",
              )
          }
          action={
            <div className="sliderField">
              <Slider
                style={{ width: 168, margin: 0 }}
                min={40}
                max={100}
                step={2}
                value={opacity}
                disabled={!appearanceLoaded.value || materialLocksSurface}
                onChange={(next) => {
                  const value = Number(next);
                  setPreviewOpacity(value);
                  preview({ panelOpacity: value });
                }}
                onChangeComplete={(next) => commitOpacity(Number(next))}
                tooltip={{ formatter: (value) => `${value}%` }}
              />
              <span className="sliderValue">{opacity}%</span>
            </div>
          }
        />

        <SettingsOption
          label={label("背景模糊程度", "Backdrop blur")}
          description={
            material === "bare"
              ? label("无底材质不启用背景模糊。", "Bare material disables backdrop blur.")
              : material === "minimal"
              ? label("极简材质不启用背景模糊。", "Minimal material disables backdrop blur.")
              : flat
              ? label("极简平面预设会关闭背景模糊。", "Minimal flat disables backdrop blur.")
              : label(
                "模糊程度过高会增加 GPU 合成开销；系统减少动画或低性能模式也会自动降级。",
                "Higher blur costs more GPU compositing; reduced-motion and low-performance modes also degrade it.",
              )
          }
          action={
            <div className="sliderField">
              <Slider
                style={{ width: 168, margin: 0 }}
                min={0}
                max={40}
                step={1}
                value={flat ? 0 : blur}
                disabled={!appearanceLoaded.value || flat}
                onChange={(next) => {
                  const value = Number(next);
                  setPreviewBlur(value);
                  preview({ panelBlur: value });
                }}
                onChangeComplete={(next) => commitBlur(Number(next))}
                tooltip={{ formatter: (value) => `${value}px` }}
              />
              <span className="sliderValue">{flat ? "0px" : `${blur}px`}</span>
            </div>
          }
        />

        <SettingsOption
          label={label("信息密度", "Information density")}
          description={label(
            "紧凑模式减小面板内边距与间距，不改变交互逻辑。",
            "Compact reduces panel padding and spacing without changing behavior.",
          )}
          action={
            <Select<DensityMode>
              style={{ width: 150 }}
              value={current.density}
              options={[
                { value: "standard", label: label("标准", "Standard") },
                { value: "compact", label: label("紧凑", "Compact") },
              ]}
              onChange={(density) => void patchAppearance({ density })}
            />
          }
        />
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
