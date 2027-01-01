import { Slider } from "antd";
import { useTranslation } from "react-i18next";
import { appearance, appearanceLoaded, applyLocalAppearance, patchAppearance } from "../../state/appearance.ts";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { useEffect, useState } from "react";

/** Global glass surface opacity for Aevora-owned surfaces (settings, notes, calendar, workspaces). */
export function GlassSection() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const current = appearance.value;
  const [preview, setPreview] = useState<number | null>(null);
  const value = preview ?? current.glassOpacity;

  useEffect(() => () => applyLocalAppearance(appearance.peek()), []);

  function previewOpacity(next: number) {
    setPreview(next);
    applyLocalAppearance({ ...current, glassOpacity: next });
  }

  function commit(next: number) {
    setPreview(null);
    void patchAppearance({ glassOpacity: next });
  }

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("玻璃不透明度", "Glass opacity")}>
        <SettingsOption
          label={label("全局默认不透明度", "Default surface opacity")}
          description={
            current.glassMaterial === "bare"
              ? label(
                "无底材质不绘制背景；此滑块仍决定未覆盖材质的 Dock 与媒体胶囊底色。",
                "Bare material draws no background; this slider still controls Dock and media surfaces that do not override it.",
              )
              : label(
                "作为便签、待办、月历、性能监视与工作区等组件的默认值；Dock 与媒体胶囊可单独覆盖。",
                "Default for notes, todo, calendar, performance, workspace and similar components. Dock and media can override it independently.",
              )
          }
          action={
            <div className="sliderField">
              <Slider
                style={{ width: 168, margin: 0 }}
                min={40}
                max={100}
                step={5}
                value={value}
                disabled={!appearanceLoaded.value}
                onChange={(next) => previewOpacity(Number(next))}
                onChangeComplete={(next) => commit(Number(next))}
                tooltip={{ formatter: (v) => `${v}%` }}
              />
              <span className="sliderValue">{value}%</span>
            </div>
          }
        />
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
