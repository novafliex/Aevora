import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Popconfirm, Switch, message } from "antd";
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import {
  LuLayoutDashboard,
  LuMonitor,
  LuPanelsTopLeft,
  LuRotateCcw,
} from "react-icons/lu";

import { saveSettingsUntilClean } from "../../state/mod.ts";
import { getSuspendOnGameMode, setSuspendOnGameMode } from "../general/application.ts";
import { WallpaperSection } from "./WallpaperSection.tsx";
import cs from "./aevora.module.css";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

export function LayoutTools({ primary = false }: { primary?: boolean }) {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [available, setAvailable] = useState({saved:false, undo:false});
  const [ready, setReady] = useState(false);
  const actions = [
    ["default",label("替换为默认组件","Replace with default widgets"),
      label("将桌面组件替换为时钟和两组本机快捷入口；保留壁纸、Dock、状态栏、插件及其他设置。","Replace desktop widgets with a clock and two local shortcut groups. Keep wallpaper, Dock, status bar, plugins and all other settings.")],
    ["save",label("保存当前布局","Save current layout"),label("保存当前桌面组件、位置与尺寸，替换上次手动保存的布局。","Replace the saved desktop widgets, positions and sizes.")],
    ["restore",label("载入已保存布局","Load saved layout"),label("恢复手动保存的桌面组件、位置与尺寸；不改动 Dock、状态栏或插件。","Restore saved desktop widgets, positions and sizes without touching Dock, status bar or plugins.")],
    ["undo",label("恢复自动备份","Restore automatic backup"),label("恢复上一次布局操作前自动备份的桌面组件、位置与尺寸；不改动 Dock、状态栏或插件。","Restore the automatic backup of desktop widgets, positions and sizes without touching Dock, status bar or plugins.")],
    ["clear",label("清空桌面组件","Clear desktop widgets"),label("移除时钟与桌面组件，保留壁纸、Dock、状态栏、插件及其他设置。","Clear the clock and desktop widgets. Keep wallpaper, Dock, status bar, plugins and all other settings.")],
  ] as const;

  async function template(action: string) {
    setBusy(true);
    setError("");
    try {
      if (action !== "status" && !(await saveSettingsUntilClean())) {
        setError(label("设置未保存，布局未更改。请重试。", "Settings could not be saved. Layout unchanged. Try again."));
        return;
      }
      setAvailable(JSON.parse(await call("aevora_desktop_template", {action})));
      setReady(true);
      if (action === "save") message.success(label("已保存当前布局", "Layout saved"));
      else if (action !== "status") message.success(label("布局已更新，可恢复自动备份", "Layout updated. You can restore the automatic backup."));
    } catch (e) {
      setError(String(e));
      if (action === "status") setReady(false);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!primary) void template("status");
  }, [primary]);

  async function startEdit() {
    setBusy(true);
    setError("");
    try {
      if (!(await saveSettingsUntilClean())) {
        setError(label("请先重试保存设置，再编辑桌面。", "Retry saving settings before editing."));
        setBusy(false);
        return;
      }
      await call("aevora_desktop_edit_start");
      await getCurrentWebviewWindow().close();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  async function resetLayout() {
    setBusy(true);
    setError("");
    try {
      await call("aevora_desktop_reset_layout");
      message.success(label("已重置组件位置和大小", "Widget positions and sizes reset"));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  if (primary) return (
    <>
      <div className="desktopActions">
        <button type="button" disabled={busy} onClick={() => void startEdit()}>
          <LuLayoutDashboard />
          {label("编辑桌面", "Edit desktop")}
        </button>
        <NavLink to="/components">
          <LuPanelsTopLeft />
          {label("管理组件", "Components")}
        </NavLink>
        <NavLink to="/monitors">
          <LuMonitor />
          {label("多屏布局", "Displays")}
        </NavLink>
      </div>
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
    </>
  );

  function layoutAction(key: typeof actions[number][0]) {
    const action = actions.find(([id]) => id === key);
    if (!action || (key === "restore" && !available.saved) || (key === "undo" && !available.undo)) return null;
    const [, title, detail] = action;
    if (key === "save" && ready && !available.saved) {
      return <button type="button" disabled={busy} onClick={() => void template("save")}>{title}</button>;
    }
    const confirm = key === "save" ? label("覆盖已保存的布局", "Overwrite saved layout") : title;
    return (
      <Popconfirm title={confirm}
        description={<div style={{ maxWidth: 300 }}>{detail}
          {key !== "save" && <p>{label("当前布局将成为新的自动备份。", "The current layout becomes the new automatic backup.")}</p>}
        </div>}
        okText={confirm} cancelText={label("取消", "Cancel")}
        okButtonProps={{ danger: key === "clear" }}
        disabled={busy} onConfirm={() => template(key)}>
        <button type="button" disabled={busy}>{title}</button>
      </Popconfirm>
    );
  }

  return (
    <section className="panel layoutPanel" aria-busy={busy}>
      <h2>{label("桌面布局", "Desktop layout")}</h2>
      <div className="choices templateChoices">
        {ready && layoutAction("save")}
        {layoutAction("restore")}
        {layoutAction("undo")}
        {!ready && !busy && <button type="button" onClick={() => void template("status")}>{label("重新读取布局", "Retry loading layouts")}</button>}
      </div>
      <details className={cs.advanced}>
        <summary>{label("重置与清空", "Reset or clear widgets")}</summary>
        <div className="choices templateChoices">
          <Popconfirm
            title={label("重置组件位置和大小？", "Reset widget positions and sizes?")}
            description={<div style={{ maxWidth: 300 }}>{label(
              "保留现有组件和手动保存的布局。此操作不会创建自动备份。",
              "Keeps your widgets and saved layout. This reset does not create an automatic backup.",
            )}</div>}
            okText={label("重置", "Reset")} cancelText={label("取消", "Cancel")}
            onConfirm={resetLayout} disabled={busy}
          >
            <button type="button" disabled={busy}>
              <LuRotateCcw />{label("重置位置和大小", "Reset positions and sizes")}
            </button>
          </Popconfirm>
          {layoutAction("default")}
          {layoutAction("clear")}
        </div>
      </details>
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
    </section>
  );
}

export function Desktop() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  return (
    <>
      <WallpaperSection tools={<LayoutTools primary />} />
      <div className="pair desktopTools">
        <LayoutTools />
        <section className="panel">
          <h2>{label("游戏模式", "Game mode")}</h2>
          <div className={cs.optionList}>
            <label className={cs.optionRow}>
              <span>
                <b>{label("全屏游戏时暂停组件活动", "Suspend desktop widgets in game mode")}</b>
                <small>
                  {label(
                    "全屏游戏运行时暂停非必要动画和轮询，退出后恢复。",
                    "Pauses non-essential animation and polling during fullscreen games, then restores them afterwards.",
                  )}
                </small>
              </span>
              <Switch
                size="small"
                checked={getSuspendOnGameMode()}
                onChange={setSuspendOnGameMode}
              />
            </label>
          </div>
          <div className={cs.links}>
            <NavLink className={cs.link} to="/specific_apps">
              {label("应用专属设置", "Per-app settings")}
            </NavLink>

          </div>
        </section>
      </div>
    </>
  );
}
