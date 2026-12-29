import { useComputed } from "@preact/signals";
import {
  HideMode,
  SeelenWegMode,
  SeelenWegSide,
  WegAttentionReveal,
  WegMiddleClickAction,
  WegPinnedItemsVisibility,
  WegTemporalItemsVisibility,
} from "@seelen-ui/lib/types";
import { Button, InputNumber, Popconfirm, Select, Slider, Switch, message } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DockPreview } from "./DockPreview.tsx";

import { $is_touch_primary } from "libs/ui/react/utils/signals";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { DEFAULT_SETTINGS, settings } from "../../state/mod.ts";
import {
  appearance,
  patchAppearance,
  applyLocalAppearance,
  resetComponentAppearance,
  type ComponentAppearance,
  type MaterialMode,
} from "../../state/appearance.ts";
import { importFromWindowsTaskbar, patchWegConfig } from "../resources/Widget/seelenweg/application.ts";

import {
  DockAnimationControl,
  DockHoverScaleControl,
  DockMaxVisibleControl,
  DockStackWindowsControl,
  DockWidthControl,
} from "../resources/Widget/seelenweg/Capacity.tsx";
import cs from "./aevora.module.css";

function MaterialSelect({
  value,
  disabled,
  onChange,
}: {
  value: MaterialMode;
  disabled?: boolean;
  onChange: (value: MaterialMode) => void;
}) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  return (
    <Select
      size="small"
      style={{ width: 140 }}
      disabled={disabled}
      value={value}
      options={[
        { value: "glass", label: zh ? "玻璃" : "Glass" },
        { value: "solid", label: zh ? "纯色" : "Solid" },
        { value: "none", label: zh ? "无背景" : "None" },
      ]}
      onChange={onChange}
    />
  );
}

function AppearanceControls({
  target,
  value: saved,
  title,
}: {
  target: "dock" | "media";
  value: ComponentAppearance;
  title: string;
}) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [draft, setDraft] = useState<Partial<ComponentAppearance>>({});
  useEffect(() => () => applyLocalAppearance(appearance.peek()), []);
  const update = (patch: Partial<ComponentAppearance>) => void patchAppearance({ [target]: patch });
  function slider(field: "opacity" | "blur" | "radius" | "width") {
    return {
      onChange: (next: number) => {
        setDraft({ [field]: next });
        applyLocalAppearance({ ...appearance.value, [target]: { ...value, [field]: next } });
      },
      onChangeComplete: (next: number) => {
        setDraft({});
        update({ [field]: next });
      },
    };
  }
  const value = { ...saved, ...draft };
  const controlsDisabled = value.inherit;

  return (
    <SettingsSubGroup label={title}>
      <SettingsOption
        label={label("材质与透明度跟随全局", "Inherit global material & opacity")}
        description={label(
          "开启后使用外观页的全局材质与透明度；其余参数仍可单独调整。",
          "Uses the global material and opacity from Appearance; other parameters remain independent.",
        )}
        action={<Switch size="small" checked={value.inherit} onChange={(inherit) => update({ inherit })} />}
      />
      <SettingsOption
        label={label("背景材质", "Background material")}
        action={
          <MaterialSelect
            value={value.inherit ? appearance.value.glassMaterial : value.material}
            disabled={controlsDisabled}
            onChange={(material) => update({ material })}
          />
        }
      />
      <SettingsOption
        label={label("背景不透明度", "Background opacity")}
        action={
          <div className="sliderField">
            <Slider
              style={{ width: 150, margin: 0 }}
              min={40}
              max={100}
              step={2}
              disabled={controlsDisabled}
              value={controlsDisabled ? appearance.value.glassOpacity : value.opacity}
              {...slider("opacity")}
              tooltip={{ formatter: (v) => `${v}%` }}
            />
            <span className="sliderValue">
              {controlsDisabled ? appearance.value.glassOpacity : value.opacity}%
            </span>
          </div>
        }
      />
      <SettingsOption
        label={label("模糊强度", "Blur strength")}
        action={
          <div className="sliderField">
            <Slider
              style={{ width: 150, margin: 0 }}
              min={0}
              max={40}
              step={1}
              disabled={(value.inherit ? appearance.value.glassMaterial : value.material) === "none"}
              value={value.blur}
              {...slider("blur")}
              tooltip={{ formatter: (v) => `${v}px` }}
            />
            <span className="sliderValue">{value.blur}px</span>
          </div>
        }
      />
      <SettingsOption
        label={label("圆角", "Corner radius")}
        action={
          <div className="sliderField">
            <Slider
              style={{ width: 150, margin: 0 }}
              min={0}
              max={32}
              step={1}
              value={value.radius}
              {...slider("radius")}
              tooltip={{ formatter: (v) => `${v}px` }}
            />
            <span className="sliderValue">{value.radius}px</span>
          </div>
        }
      />
      {target === "media" && (
        <SettingsOption
          label={label("胶囊宽度", "Capsule width")}
          action={
            <div className="sliderField">
              <Slider
                style={{ width: 150, margin: 0 }}
                min={260}
                max={426}
                step={6}
                value={value.width}
                {...slider("width")}
                tooltip={{ formatter: (v) => `${v}px` }}
              />
              <span className="sliderValue">{value.width}px</span>
            </div>
          }
        />
      )}
      <SettingsOption
        label={label("边框", "Border")}
        action={<Switch size="small" checked={value.border} onChange={(border) => update({ border })} />}
      />
      <SettingsOption
        label={label("阴影", "Shadow")}
        action={<Switch size="small" checked={value.shadow} onChange={(shadow) => update({ shadow })} />}
      />
      <SettingsOption
        label={label("恢复此组件默认外观", "Reset this component's appearance")}
        action={
          <Button size="small" onClick={() => void resetComponentAppearance(target)}>
            {label("恢复默认", "Reset")}
          </Button>
        }
      />
    </SettingsSubGroup>
  );
}

export function Dock() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const current = useComputed(() => settings.value);
  const weg = current.value.byWidget["@seelen/weg"];
  const defaults = DEFAULT_SETTINGS.byWidget["@seelen/weg"];
  const layoutDefaults = {
    position: defaults.position,
    size: defaults.size,
    spaceBetweenItems: defaults.spaceBetweenItems,
  };
  const layoutChanged = weg.position !== defaults.position || weg.size !== defaults.size ||
    weg.spaceBetweenItems !== defaults.spaceBetweenItems;
  const dockAppearance = appearance.value.dock;
  const mediaAppearance = appearance.value.media;
  const isTouchPrimary = $is_touch_primary.value;
  const [importing, setImporting] = useState(false);
  const [sizePreview, setSizePreview] = useState<number | null>(null);
  const [gapPreview, setGapPreview] = useState<number | null>(null);
  const size = sizePreview ?? weg.size;
  const gap = gapPreview ?? weg.spaceBetweenItems;
  const vertical = weg.position === SeelenWegSide.Left || weg.position === SeelenWegSide.Right;

  async function importTaskbarItems() {
    setImporting(true);
    try {
      const count = await importFromWindowsTaskbar();
      if (count === 0) message.info(t("weg.import_no_items"));
      else message.success(t("weg.import_success", { count }));
    } catch (error) {
      message.error(String(error));
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <div className="dockWorkbench">
      <section className="panel dockOverview" id="dock-layout">
        <div className={cs.dockTop}>
          <div>
            <h2>{label("实时预览", "Live preview")}</h2>
            <label className={cs.dockEnable}>
              <Switch
                size="small"
                checked={weg.enabled}
                onChange={(enabled) => patchWegConfig({ enabled })}
              />
              {label("启用 Dock", "Enable Dock")}
            </label>
          </div>
          {layoutChanged && (
            <Popconfirm title={label("重置位置、图标大小与间距？", "Reset position, size and spacing?")}
              onConfirm={() => patchWegConfig(layoutDefaults)}>
              <Button size="small">{label("恢复布局默认值", "Reset layout")}</Button>
            </Popconfirm>
          )}
        </div>
        <DockPreview side={weg.position} vertical={vertical} enabled={weg.enabled} size={size} gap={gap} />
      </section>

        <SettingsGroup>
          <SettingsSubGroup label={label("布局与尺寸", "Layout & size")}>
            <SettingsOption
              label={label("屏幕位置", "Screen position")}
              action={
                <Select
                  size="small"
                  style={{ width: 150 }}
                  value={weg.position}
                  options={[
                    { value: SeelenWegSide.Bottom, label: label("底部", "Bottom") },
                    { value: SeelenWegSide.Top, label: label("顶部", "Top") },
                    { value: SeelenWegSide.Left, label: label("左侧", "Left") },
                    { value: SeelenWegSide.Right, label: label("右侧", "Right") },
                  ]}
                  onChange={(position) => patchWegConfig({ position })}
                />
              }
            />
            <SettingsOption
              label={label("图标大小", "Icon size")}
              action={
                <div className="sliderField">
                  <Slider
                    style={{ width: 140, margin: 0 }}
                    min={28}
                    max={80}
                    step={1}
                    value={size}
                    onChange={(value) => setSizePreview(Number(value))}
                    onChangeComplete={(value) => {
                      setSizePreview(null);
                      patchWegConfig({ size: Number(value) });
                    }}
                    tooltip={{ formatter: (v) => `${v}px` }}
                  />
                  <InputNumber
                    size="small"
                    min={28}
                    max={80}
                    step={1}
                    precision={0}
                    value={size}
                    aria-label={label("图标大小（像素）", "Size (px)")}
                    onChange={(value) => {
                      if (value == null || value === weg.size) return;
                      setSizePreview(null);
                      patchWegConfig({ size: value });
                    }}
                  />
                  <span className="sliderUnit">px</span>
                </div>
              }
            />
            <SettingsOption
              label={label("图标间距", "Icon spacing")}
              action={
                <div className="sliderField">
                  <Slider
                    style={{ width: 140, margin: 0 }}
                    min={0}
                    max={24}
                    step={1}
                    value={gap}
                    onChange={(value) => setGapPreview(Number(value))}
                    onChangeComplete={(value) => {
                      setGapPreview(null);
                      patchWegConfig({ spaceBetweenItems: Number(value) });
                    }}
                    tooltip={{ formatter: (v) => `${v}px` }}
                  />
                  <InputNumber
                    size="small"
                    min={0}
                    max={24}
                    step={1}
                    precision={0}
                    value={gap}
                    aria-label={label("图标间距（像素）", "Gap (px)")}
                    onChange={(value) => {
                      if (value == null || value === weg.spaceBetweenItems) return;
                      setGapPreview(null);
                      patchWegConfig({ spaceBetweenItems: value });
                    }}
                  />
                  <span className="sliderUnit">px</span>
                </div>
              }
            />
            <DockWidthControl />
          </SettingsSubGroup>
          <SettingsSubGroup label={label("窗口与应用", "Windows & apps")}>
            <SettingsOption
              label={label("自动隐藏", "Auto hide")}
              action={
                <Select
                  size="small"
                  style={{ width: 150 }}
                  value={weg.hideMode}
                  options={[
                    { value: HideMode.Never, label: t("weg.hide_mode.never") },
                    { value: HideMode.Always, label: t("weg.hide_mode.always") },
                    { value: HideMode.OnOverlap, label: t("weg.hide_mode.on_overlap") },
                  ]}
                  onChange={(hideMode) => patchWegConfig({ hideMode })}
                />
              }
            />
            <DockHoverScaleControl />
            <SettingsOption
              label={label("运行状态指示", "Running indicator")}
              description={label(
                "运行中的应用自动在图标下方显示指示点，当前窗口使用强调色高亮；无需额外开关。",
                "Running apps automatically show a dot under the icon; the focused window is highlighted with the accent color. No extra switch is required.",
              )}
              action={<span className={cs.modeTag}>{label("自动", "Automatic")}</span>}
            />
          </SettingsSubGroup>
        </SettingsGroup>

      </div>
      <div className="dockMaterials" id="dock-materials">
        <SettingsGroup>
          <AppearanceControls
            target="dock"
            value={dockAppearance}
            title={label("应用 Dock 外观", "App Dock appearance")}
          />
        </SettingsGroup>
        <SettingsGroup>
          <div id="dock-media"><AppearanceControls
            target="media"
            value={mediaAppearance}
            title={label("媒体胶囊", "Media capsule")}
          /></div>
        </SettingsGroup>
      </div>

      <details className={cs.advanced} id="dock-advanced">
        <summary>{label("高级设置", "Advanced settings")}</summary>
        <div className="pair">
          <SettingsGroup>
            <SettingsSubGroup label={label("自动隐藏与显示", "Reveal & visibility")}>
              <SettingsOption
                label={label("显示延迟 (ms)", "Show delay (ms)")}
                action={
                  <InputNumber
                    size="small"
                    style={{ width: 110 }}
                    min={0}
                    max={10000}
                    disabled={weg.hideMode === HideMode.Never || isTouchPrimary}
                    value={weg.delayToShow}
                    onChange={(value) => patchWegConfig({ delayToShow: value ?? 0 })}
                  />
                }
              />
              <SettingsOption
                label={label("隐藏延迟 (ms)", "Hide delay (ms)")}
                action={
                  <InputNumber
                    size="small"
                    style={{ width: 110 }}
                    min={0}
                    max={10000}
                    disabled={weg.hideMode === HideMode.Never || isTouchPrimary}
                    value={weg.delayToHide}
                    onChange={(value) => patchWegConfig({ delayToHide: value ?? 0 })}
                  />
                }
              />
              <SettingsOption
                label={label("Shell 聚焦时显示", "Show on shell focus")}
                action={
                  <Switch
                    size="small"
                    checked={weg.showOnShellFocus}
                    disabled={weg.hideMode !== HideMode.OnOverlap || isTouchPrimary}
                    onChange={(showOnShellFocus) => patchWegConfig({ showOnShellFocus })}
                  />
                }
              />
              <SettingsOption
                label={label("应用请求关注时", "Reveal on attention")}
                action={
                  <Select
                    size="small"
                    style={{ width: 170 }}
                    disabled={weg.hideMode === HideMode.Never || isTouchPrimary}
                    value={weg.revealOnAttention}
                    options={[
                      { value: WegAttentionReveal.Never, label: t("weg.reveal_on_attention.never") },
                      { value: WegAttentionReveal.WhileFlashing, label: t("weg.reveal_on_attention.while_flashing") },
                      { value: WegAttentionReveal.UntilActivated, label: t("weg.reveal_on_attention.until_activated") },
                    ]}
                    onChange={(revealOnAttention) => patchWegConfig({ revealOnAttention })}
                  />
                }
              />
            </SettingsSubGroup>
          </SettingsGroup>

          <SettingsGroup>
            <SettingsSubGroup label={label("尺寸与项目", "Size & items")}>
              <SettingsOption
                label={label("宽度模式", "Width mode")}
                action={
                  <Select
                    size="small"
                    style={{ width: 150 }}
                    value={weg.mode}
                    options={[
                      { value: SeelenWegMode.MinContent, label: t("weg.mode.min_content") },
                      { value: SeelenWegMode.FullWidth, label: t("weg.mode.full_width") },
                    ]}
                    onChange={(mode) => patchWegConfig({ mode })}
                  />
                }
              />
              <SettingsOption
                label={label("外边距 (px)", "Margin (px)")}
                action={
                  <InputNumber
                    size="small"
                    style={{ width: 110 }}
                    min={0}
                    max={40}
                    value={weg.margin}
                    onChange={(value) => patchWegConfig({ margin: value ?? 0 })}
                  />
                }
              />
              <SettingsOption
                label={label("内边距 (px)", "Padding (px)")}
                action={
                  <InputNumber
                    size="small"
                    style={{ width: 110 }}
                    min={0}
                    max={40}
                    value={weg.padding}
                    onChange={(value) => patchWegConfig({ padding: value ?? 0 })}
                  />
                }
              />
              <DockMaxVisibleControl />
              <DockAnimationControl />
              <DockStackWindowsControl />
              <SettingsOption
                label={label("显示窗口标题", "Show window title")}
                action={
                  <Switch
                    size="small"
                    checked={weg.showWindowTitle}
                    onChange={(showWindowTitle) => patchWegConfig({ showWindowTitle })}
                  />
                }
              />
              <SettingsOption
                label={label("显示窗口数量", "Show window count")}
                action={
                  <Switch
                    size="small"
                    checked={weg.showInstanceCounter}
                    onChange={(showInstanceCounter) => patchWegConfig({ showInstanceCounter })}
                  />
                }
              />
              <SettingsOption
                label={label("拆分窗口", "Split windows")}
                action={
                  <Switch
                    size="small"
                    checked={weg.splitWindows}
                    onChange={(splitWindows) => patchWegConfig({ splitWindows })}
                  />
                }
              />
              <SettingsOption
                label={label("中键操作", "Middle click")}
                action={
                  <Select
                    size="small"
                    style={{ width: 160 }}
                    value={weg.middleClickAction}
                    options={[
                      { value: WegMiddleClickAction.OpenNewInstance, label: t("weg.items.middle_click_action.open_new_instance") },
                      { value: WegMiddleClickAction.CloseApp, label: t("weg.items.middle_click_action.close_app") },
                    ]}
                    onChange={(middleClickAction) => patchWegConfig({ middleClickAction })}
                  />
                }
              />
              <SettingsOption
                label={label("临时项目可见性", "Temporary items visibility")}
                action={
                  <Select
                    size="small"
                    style={{ width: 160 }}
                    value={weg.temporalItemsVisibility}
                    options={[
                      { value: WegTemporalItemsVisibility.All, label: t("weg.items.temporal_visibility.all") },
                      { value: WegTemporalItemsVisibility.OnMonitor, label: t("weg.items.temporal_visibility.on_monitor") },
                      { value: WegTemporalItemsVisibility.OnWorkspace, label: t("weg.items.temporal_visibility.on_workspace") },
                    ]}
                    onChange={(temporalItemsVisibility) => patchWegConfig({ temporalItemsVisibility })}
                  />
                }
              />
              <SettingsOption
                label={label("固定项目可见性", "Pinned items visibility")}
                action={
                  <Select
                    size="small"
                    style={{ width: 160 }}
                    value={weg.pinnedItemsVisibility}
                    options={[
                      { value: WegPinnedItemsVisibility.Always, label: t("weg.items.pinned_visibility.always") },
                      { value: WegPinnedItemsVisibility.WhenPrimary, label: t("weg.items.pinned_visibility.when_primary") },
                    ]}
                    onChange={(pinnedItemsVisibility) => patchWegConfig({ pinnedItemsVisibility })}
                  />
                }
              />
            </SettingsSubGroup>
          </SettingsGroup>
        </div>

        <SettingsGroup>
          <SettingsOption
            label={label("从 Windows 任务栏导入固定项目", "Import pinned items from Windows taskbar")}
            action={
              <Button size="small" loading={importing} onClick={() => void importTaskbarItems()}>
                {label("导入", "Import")}
              </Button>
            }
          />
        </SettingsGroup>
      </details>
    </>
  );
}
