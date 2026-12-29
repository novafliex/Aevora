import { Button, Modal, Select, Slider, Switch } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LuLayoutDashboard,
  LuListPlus,
  LuMousePointer2,
  LuPencilLine,
} from "react-icons/lu";

import {
  appearance,
  appearanceLoaded,
  onboardingOpen,
  patchAppearance,
  selectedLayoutPreset,
} from "../../state/appearance.ts";
import { applyLayoutPreset } from "../../state/workspacePresets.ts";
import cs from "./index.module.css";

const STEPS = 3;

export const WelcomeModal = () => {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const open = appearanceLoaded.value && (!appearance.value.onboardingDone || onboardingOpen.value);
  const current = appearance.value;
  const preset = selectedLayoutPreset.value;

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  async function finish() {
    setBusy(true);
    try {
      await applyLayoutPreset(preset);
      await patchAppearance({ onboardingDone: true });
      onboardingOpen.value = false;
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setBusy(true);
    try {
      await patchAppearance({ onboardingDone: true });
      onboardingOpen.value = false;
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  function choosePreset(value: "signature" | "minimal") {
    selectedLayoutPreset.value = value;
    localStorage.setItem("aevora.onboarding.layout", value);
  }

  const dockOpacity = current.dock.inherit ? current.glassOpacity : current.dock.opacity;

  return (
    <Modal
      className={cs.onboarding}
      open={open}
      centered
      width={640}
      closable={false}
      maskClosable={false}
      keyboard={false}
      title={
        <div className={cs.modalTitle}>
          <span className={cs.stepLabel}>{label(`第 ${step + 1} / ${STEPS} 步`, `Step ${step + 1} of ${STEPS}`)}</span>
          <strong>
            {step === 0
              ? label("选择初始桌面布局", "Choose your starting layout")
              : step === 1
              ? label("了解桌面编辑", "Meet desktop editing")
              : label("调整基础外观", "Tune the basics")}
          </strong>
        </div>
      }
      footer={
        <div className={cs.footer}>
          <Button type="text" disabled={busy} onClick={() => void skip()}>
            {label("跳过引导", "Skip")}
          </Button>
          <div className={cs.footerActions}>
            {step > 0 && (
              <Button disabled={busy} onClick={() => setStep((value) => value - 1)}>
                {label("上一步", "Back")}
              </Button>
            )}
            {step < STEPS - 1 ? (
              <Button type="primary" disabled={busy} onClick={() => setStep((value) => value + 1)}>
                {label("下一步", "Next")}
              </Button>
            ) : (
              <Button type="primary" loading={busy} onClick={() => void finish()}>
                {label("完成并进入桌面", "Finish")}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {step === 0 && (
        <div className={cs.stepBody}>
          <p className={cs.lead}>
            {label(
              "之后可以随时在“桌面”或“组件”中调整布局，也可以在系统页的引导入口重新打开这里。",
              "You can change the layout later from Desktop or Components, and reopen this guide from System.",
            )}
          </p>
          <div className={cs.presetGrid} role="radiogroup">
            <button
              type="button"
              role="radio"
              aria-checked={preset === "signature"}
              className={cs.presetCard}
              onClick={() => choosePreset("signature")}
            >
              <div className={cs.presetVisual} data-variant="signature">
                <span className={cs.vClock}>09:41</span>
                <span className={cs.vWorkspace}><i /><i /><i /></span>
                <span className={cs.vDock}><i /><i /><i /><b /></span>
              </div>
              <b>{label("Aevora 经典布局", "Aevora Signature")}</b>
              <small>
                {label(
                  "左上特色时钟、通用工作区、底部双胶囊 Dock 与媒体胶囊、极简顶部状态栏；保留原有 Windows 壁纸。",
                  "Clock at top-left, generic workspace, dual-capsule Dock and media capsule, minimal top bar; keeps your Windows wallpaper.",
                )}
              </small>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={preset === "minimal"}
              className={cs.presetCard}
              onClick={() => choosePreset("minimal")}
            >
              <div className={cs.presetVisual} data-variant="minimal">
                <span className={cs.vClock}>09:41</span>
                <span className={cs.vDock}><i /><i /><i /><b /></span>
              </div>
              <b>{label("极简布局", "Minimal")}</b>
              <small>
                {label(
                  "仅保留时钟、Dock 与顶部状态栏，隐藏工作区、便签、待办等可选组件，桌面更干净。",
                  "Keeps only the clock, Dock and top status bar, hiding optional workspaces, notes and todo components.",
                )}
              </small>
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className={cs.stepBody}>
          <div className={cs.tips}>
            <div className={cs.tip}>
              <span className={cs.tipIcon}><LuLayoutDashboard size={18} /></span>
              <div>
                <b>{label("移动与调整", "Move and resize")}</b>
                <p>{label("在“桌面”中进入编辑桌面，直接拖动组件或拖动边角调整大小；退出编辑时自动保存。", "Open Desktop → Edit desktop, then drag components or their corners. Leaving edit mode saves automatically.")}</p>
              </div>
            </div>
            <div className={cs.tip}>
              <span className={cs.tipIcon}><LuListPlus size={18} /></span>
              <div>
                <b>{label("添加与删除组件", "Add and remove components")}</b>
                <p>{label("在“组件”中启用或关闭组件、添加多个工作区实例；编辑模式下右键组件即可隐藏，也可在组件页删除实例。", "Enable or disable components and add workspace instances in Components. Right-click a widget in edit mode to hide it, or remove instances from Components.")}</p>
              </div>
            </div>
            <div className={cs.tip}>
              <span className={cs.tipIcon}><LuPencilLine size={18} /></span>
              <div>
                <b>{label("编辑工作区入口", "Edit workspace entries")}</b>
                <p>{label("设置 → 组件 → 工作区 可以修改名称、排列方式、图标大小，并添加真实的应用、文件夹、文件和网页入口。", "Settings → Components → Workspace lets you edit names, layout, icon size and add real apps, folders, files and web links.")}</p>
              </div>
            </div>
            <div className={cs.tip}>
              <span className={cs.tipIcon}><LuMousePointer2 size={18} /></span>
              <div>
                <b>{label("快捷键与恢复", "Shortcuts and recovery")}</b>
                <p>{label("快捷键只在 Aevora 桌面激活时生效；切回 Windows 原生桌面会释放全局快捷键并恢复系统任务栏。", "Shortcuts only apply while the Aevora desktop is active. Returning to the native Windows desktop releases global shortcuts and restores the taskbar.")}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className={cs.stepBody}>
          <div className={cs.appearanceStep}>
            <div className={cs.appearanceControls}>
              <div className={cs.fieldRow}>
                <span>{label("基础主题", "Base theme")}</span>
                <div className={cs.themeButtons}>
                  {(["light", "dark", "system"] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={current.themeMode === id}
                      onClick={() => void patchAppearance({ themeMode: id })}
                    >
                      {id === "light" ? label("浅色", "Light") : id === "dark" ? label("深色", "Dark") : label("跟随系统", "System")}
                    </button>
                  ))}
                </div>
              </div>
              <div className={cs.fieldRow}>
                <span>{label("玻璃质感", "Glass material")}</span>
                <Select
                  size="small"
                  style={{ width: 140 }}
                  value={current.glassMaterial}
                  options={[
                    { value: "glass", label: label("玻璃", "Glass") },
                    { value: "solid", label: label("纯色", "Solid") },
                    { value: "none", label: label("无背景", "None") },
                  ]}
                  onChange={(glassMaterial) => void patchAppearance({ glassMaterial })}
                />
              </div>
              <div className={cs.fieldRow}>
                <span>{label("全局透明度", "Global opacity")} <em>{current.glassOpacity}%</em></span>
                <Slider
                  min={40}
                  max={100}
                  step={5}
                  value={current.glassOpacity}
                  onChange={(value) => void patchAppearance({ glassOpacity: Number(value) })}
                />
              </div>
              <div className={cs.fieldRow}>
                <span>
                  {label("Dock 透明度", "Dock opacity")} <em>{dockOpacity}%</em>
                </span>
                <div className={cs.dockOpacityRow}>
                  <Switch
                    size="small"
                    checked={current.dock.inherit}
                    onChange={(inherit) => void patchAppearance({ dock: { inherit } })}
                  />
                  <span className={cs.inheritLabel}>{label("跟随全局", "Inherit")}</span>
                  <Slider
                    min={40}
                    max={100}
                    step={5}
                    disabled={current.dock.inherit}
                    value={dockOpacity}
                    onChange={(opacity) => void patchAppearance({ dock: { opacity: Number(opacity), inherit: false } })}
                  />
                </div>
              </div>
            </div>
            <div className={cs.onboardingPreview} aria-hidden="true">
              <div className={cs.miniClock}>
                <strong>09:41</strong>
                <small>{zh ? "周一，12 月 28 日" : "Monday, 28 December"}</small>
                <i />
              </div>
              <div className={cs.miniDock}>
                <span /><span /><span /><span />
                <b />
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
