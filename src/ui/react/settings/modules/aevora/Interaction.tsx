import { useComputed } from "@preact/signals";
import { Button, Modal, Select, Switch } from "antd";
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuMousePointerClick, LuShieldCheck, LuSquareDashedMousePointer } from "react-icons/lu";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { openWindowsSettings } from "../../state/appearance.ts";
import { getWegConfig, patchWegConfig } from "../resources/Widget/seelenweg/application.ts";
import { DockHoverScaleControl } from "../resources/Widget/seelenweg/Capacity.tsx";
import { getWmConfig, setWmEnabled } from "../resources/Widget/WindowManager/application.ts";
import { Shortcuts } from "../shortcuts/infrastructure.tsx";
import { QuickControlsSection } from "./QuickControlsSection.tsx";
import cs from "./aevora.module.css";
import { WegMiddleClickAction } from "@seelen-ui/lib/types";

export function Interaction() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const { hash } = useLocation();
  const [controlsOpen, setControlsOpen] = useState(false);
  const current = useComputed(() => settings.value);
  const wm = getWmConfig();
  const weg = getWegConfig();
  // Read the signal so WM/Weg changes re-render this page.
  void current.value;

  const [section, setSection] = useState("windows");
  useEffect(() => {
    const groups = ["windows", "mouse", "shortcuts", "quick-controls"];
    let frame: number | undefined;
    function locate(explicit?: string) {
      let anchor = explicit || hash.slice(1);
      try {
        const stored = sessionStorage.getItem("aevora.routeAnchor");
        if (!anchor && stored && groups.includes(stored)) anchor = stored;
        if (stored && groups.includes(stored)) sessionStorage.removeItem("aevora.routeAnchor");
      } catch {
        // In-page links work without session storage.
      }
      if (frame !== undefined) cancelAnimationFrame(frame);
      setSection(groups.includes(anchor) ? anchor : "windows");
      if (!groups.includes(anchor)) return;
      if (anchor === "quick-controls") setControlsOpen(true);
      frame = requestAnimationFrame(() => {
        document.getElementById(anchor)?.scrollIntoView({ block: "start" });
      });
    }
    function onRoute(event: Event) {
      const { path, anchor } = (event as CustomEvent<{ path: string; anchor: string }>).detail;
      if (path === "#/interaction") locate(anchor);
    }
    locate();
    window.addEventListener("aevora:navigate-route", onRoute);
    return () => {
      window.removeEventListener("aevora:navigate-route", onRoute);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [hash]);

  function toggleWm(enabled: boolean) {
    if (!enabled) {
      setWmEnabled(false);
      return;
    }
    Modal.confirm({
      title: label("启用 Aevora 高级窗口管理？", "Enable Aevora advanced window management?"),
      content: label(
        "启用后 Aevora 会按所选布局管理普通窗口。默认的 Windows 原生窗口管理不受影响，随时可以在此关闭。",
        "Aevora will manage regular windows using the selected layout. The default Windows native window management is untouched and can be restored here at any time.",
      ),
      okText: label("启用", "Enable"),
      cancelText: label("取消", "Cancel"),
      centered: true,
      onOk: () => setWmEnabled(true),
    });
  }

  return (
    <>
      <div role="navigation" className="behaviorIndex" aria-label={label("跳到交互分组", "Jump to interaction settings")}>
        <NavLink aria-current={section === "windows" ? "location" : false} to="#windows">{label("窗口", "Windows")}</NavLink>
        <NavLink aria-current={section === "mouse" ? "location" : false} to="#mouse">{label("鼠标", "Mouse")}</NavLink>
        <NavLink aria-current={section === "shortcuts" ? "location" : false} to="#shortcuts">{label("快捷键", "Shortcuts")}</NavLink>
        <NavLink aria-current={section === "quick-controls" ? "location" : false} to="#quick-controls" onClick={() => {
          setControlsOpen(true);
          if (hash === "#quick-controls") document.getElementById("quick-preferences")?.scrollIntoView({ block: "start" });
        }}>
          {label("快捷控制", "Quick controls")}
        </NavLink>
      </div>
      <SettingsGroup>
        <SettingsSubGroup label={label("窗口行为", "Window behavior")}>
          <div id="windows" className={cs.windowMode} data-active={!wm.enabled}>
            <span className={cs.windowModeIcon}>
              <LuShieldCheck size={20} />
            </span>
            <div className={cs.windowModeText}>
              <b>{wm.enabled ? label("Aevora 高级窗口管理已启用", "Aevora window manager enabled") : label("Windows 原生窗口管理", "Windows native window management")}</b>
              <p>
                {wm.enabled
                  ? label(
                    "窗口按所选布局自动排列。关闭高级窗口管理即可恢复 Windows 默认行为。",
                    "Regular windows follow Aevora layout plugins. Turn the switch below off to restore native Windows dragging, snapping and maximizing.",
                  )
                  : label(
                    "由 Windows 处理拖动、边缘贴靠、最大化和跨屏移动。",
                    "Aevora does not take over regular windows by default: no forced tiling, no resizing of other apps and no interception of native dragging, snapping, maximizing or cross-monitor movement.",
                  )}
              </p>
            </div>
            <span className={cs.modeTag}>{wm.enabled ? label("高级", "Advanced") : label("默认", "Default")}</span>
          </div>
          <SettingsOption
            label={label("自动平铺窗口", "Tile windows automatically")}
            description={label(
              "使用布局插件自动平铺窗口，保留 Windows 原生拖动和贴靠。",
              "Enable only when you intentionally want tiled layouts; off by default. Native Windows dragging and edge snapping are never modified by Aevora.",
            )}
            action={<Switch aria-label={label("高级窗口管理", "Advanced window management")} size="small" checked={wm.enabled} onChange={toggleWm} />}
          />
          <SettingsOption
            label={label("Windows 多任务处理设置", "Windows multitasking settings")}
            description={label(
              "在 Windows 中调整贴靠布局和多任务切换。",
              "If you dislike Windows' own drag snapping, turn it off in Windows Settings. Aevora never changes that system switch for you.",
            )}
            action={
              <Button size="small" icon={<LuExternalLink size={14} />} onClick={() => void openWindowsSettings("multitasking")}>
                {label("打开系统设置", "Open settings")}
              </Button>
            }
          />
          {wm.enabled && (
            <SettingsOption
              label={label("窗口管理布局与参数", "Window manager layouts and options")}
              action={
                <NavLink className={cs.link} to="/widget?id=%40seelen%2Fwindow-manager">
                  {label("配置窗口管理", "Configure window manager")}
                </NavLink>
              }
            />
          )}
        </SettingsSubGroup>
      </SettingsGroup>

      <details id="quick-preferences" className={cs.advanced} open={controlsOpen}
        onToggle={(event) => setControlsOpen(event.currentTarget.open)}>
        <summary>{label("快捷控制与状态栏", "Quick controls & status bar")}</summary>
        {controlsOpen && <QuickControlsSection />}
      </details>

      <SettingsGroup>
        <SettingsSubGroup label={label("鼠标操作", "Mouse")}>
          <div id="mouse"><DockHoverScaleControl /></div>
          <SettingsOption
            label={label("Dock 图标中键操作", "Dock middle-click action")}
            action={
              <Select
                size="small"
                style={{ width: 160 }}
                value={weg.middleClickAction}
                options={[
                  { value: WegMiddleClickAction.OpenNewInstance, label: label("打开新实例", "Open new instance") },
                  { value: WegMiddleClickAction.CloseApp, label: label("关闭应用", "Close app") },
                ]}
                onChange={(middleClickAction) => patchWegConfig({ middleClickAction })}
              />
            }
          />
          <SettingsOption
            label={label("桌面空白处右键", "Right-click empty desktop")}
            description={label(
              "桌面空白处、文件和快捷方式由 Windows 处理。编辑桌面、添加组件和设置可从 Aevora 托盘菜单打开。",
              "Windows handles the desktop context menu. Use the tray to edit Aevora or add components.",
            )}
            action={<LuMousePointerClick size={18} />}
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("快捷键", "Shortcuts")}>
          <div className={cs.infoRow}>
            <LuSquareDashedMousePointer size={18} />
            <p>
              {label(
                "快捷键仅在使用 Aevora 桌面时注册；切回 Windows 原生桌面后会释放全部 Aevora 全局快捷键，避免拦截系统原生快捷键。重复分配的组合键会标红。",
                "Shortcuts are registered only while the Aevora desktop is active. Returning to the native Windows desktop releases all Aevora global shortcuts so native shortcuts keep working. Conflicts are highlighted below.",
              )}
            </p>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>

      <div className={cs.keyBindings}>
        <div id="shortcuts"><Shortcuts /></div>
      </div>

      <SettingsGroup>
        <SettingsSubGroup label={label("高级交互", "Advanced interaction")}>
          <SettingsOption
            label={label("应用专属窗口行为", "Per-app window behavior")}
            description={label(
              "为单个应用配置浮动、强制纳入或排除窗口管理。",
              "Configure floating, forced management or exclusion from window management for individual apps.",
            )}
            action={
              <NavLink className={cs.link} to="/specific_apps">
                {label("应用专属设置", "Per-app settings")}
              </NavLink>
            }
          />
          <SettingsOption
            label={label("多显示器与工作区", "Displays & workspaces")}
            description={label(
              "为不同显示器和虚拟桌面配置壁纸、组件与布局覆盖。",
              "Configure wallpapers, components and layout overrides per display and virtual desktop.",
            )}
            action={
              <NavLink className={cs.link} to="/monitors">
                {label("显示器设置", "Display settings")}
              </NavLink>
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>
    </>
  );
}
