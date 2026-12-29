import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Button, Modal, Select, Slider, Switch } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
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
} from "../../state/appearance.ts";
import { saveSettingsUntilClean } from "../../state/mod.ts";

import cs from "./index.module.css";

const STEPS = 3;

export const WelcomeModal = () => {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const open = appearanceLoaded.value && (!appearance.value.onboardingDone || onboardingOpen.value);
  const current = appearance.value;

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  async function markSeen() {
    await patchAppearance({ onboardingDone: true });
    onboardingOpen.value = false;
  }

  async function finish() {
    setBusy(true);
    try {
      await markSeen();
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setBusy(true);
    try {
      await markSeen();
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  async function openGuideTarget(path: string) {
    if (busy) return;
    setBusy(true);
    try {
      await markSeen();
      const [to, anchor] = path.split("#");
      if (anchor) {
        try {
          sessionStorage.setItem("aevora.routeAnchor", anchor);
        } catch {
          // Storage can be unavailable in isolated previews.
        }
      }
      navigate(to || "/desktop");
    } finally {
      setBusy(false);
    }
  }

  async function startEditing() {
    if (busy) return;
    setBusy(true);
    try {
      await markSeen();
      if (!(await saveSettingsUntilClean())) return;
      await (invoke as any)("aevora_desktop_edit_start");
      await getCurrentWebviewWindow().close();
    } catch (error) {
      console.error("Failed to start desktop editing", error);
    } finally {
      setBusy(false);
    }
  }

  async function switchToWindows() {
    if (busy) return;
    setBusy(true);
    try {
      await markSeen();
      await (invoke as any)("aevora_set_desktop_mode", { active: false });
    } catch (error) {
      console.error("Failed to switch desktop", error);
    } finally {
      setBusy(false);
    }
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
              ? label("桌面使用指南", "Desktop guide")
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
          <p className={cs.lead}>{label("你的桌面已经可以直接使用。下面四步可以随时再回来查看。","Your desktop is ready to use. You can revisit these four actions anytime.")}</p>
          <p>{label("在桌面设置中选择「编辑桌面」，拖动组件或边角调整布局。","Open Desktop → Edit desktop to move or resize widgets.")}</p>
          <p>{label("打开「组件 → 工作区」，搜索本机应用并拖动入口排序。","Search installed apps and reorder shortcuts under Components → Workspaces.")}</p>
          <p>{label("在 Dock 中调整应用与媒体胶囊，在外观中更改材质。","Configure the Dock and media capsule in Dock. Choose materials in Appearance.")}</p>
          <p>{label("右键任务栏通知区域的 Aevora 图标，选择 Windows 原生桌面即可切回。","Right-click Aevora in the notification area and select Windows desktop to switch back.")}</p>
          <div className={cs.guideActions}>
            <Button disabled={busy} onClick={() => void startEditing()}>{label("编辑桌面", "Edit desktop")}</Button>
            <Button disabled={busy} onClick={() => void openGuideTarget("/components#workspace-manager")}>{label("工作区", "Workspaces")}</Button>
            <Button disabled={busy} onClick={() => void openGuideTarget("/dock")}>{label("Dock", "Dock")}</Button>
            <Button disabled={busy} onClick={() => void switchToWindows()}>{label("切回 Windows 桌面", "Switch to Windows desktop")}</Button>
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
