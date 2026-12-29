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
import { getWallConfig, patchWallConfig } from "../resources/Widget/Wall/application.ts";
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
  const [selected, setSelected] = useState("");
  const actions = [
    ["default",label("应用 Aevora 默认布局","Apply Aevora default layout"),
      label("将桌面组件替换为时钟和两组本机快捷入口；保留壁纸、Dock、状态栏、插件及其他设置。","Replace desktop widgets with a clock and two local shortcut groups. Keep wallpaper, Dock, status bar, plugins and all other settings.")],
    ["save",label("保存当前布局","Save current layout"),label("保存当前桌面组件、位置与尺寸，替换上次手动保存的布局。","Replace the saved desktop widgets, positions and sizes.")],
    ["restore",label("载入已保存布局","Load saved layout"),label("恢复手动保存的桌面组件、位置与尺寸；不改动 Dock、状态栏或插件。","Restore saved desktop widgets, positions and sizes without touching Dock, status bar or plugins.")],
    ["undo",label("撤销上次布局操作","Undo last layout change"),label("恢复上一次布局操作前自动备份的桌面组件、位置与尺寸；不改动 Dock、状态栏或插件。","Restore the automatic backup of desktop widgets, positions and sizes without touching Dock, status bar or plugins.")],
    ["clear",label("清空桌面组件","Clear desktop widgets"),label("移除时钟与桌面组件，保留壁纸、Dock、状态栏、插件及其他设置。","Clear the clock and desktop widgets. Keep wallpaper, Dock, status bar, plugins and all other settings.")],
  ] as const;

  async function template(action: string) {
    setBusy(true);
    setError("");
    try {
      if (action !== "status" && !(await saveSettingsUntilClean())) return;
      setAvailable(JSON.parse(await call("aevora_desktop_template", {action})));
      if (action !== "status") message.success(label("布局操作已完成","Layout updated"));
      setSelected("");
    } catch (e) {
      setError(String(e));
      setAvailable({ saved: false, undo: false });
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
      message.success(label("已恢复默认桌面布局", "Default desktop layout restored"));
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

  return (
    <section className="panel layoutPanel">
      <h2>
        {label("桌面布局", "Desktop layout")}
        <Popconfirm
          title={label("恢复默认桌面布局？", "Restore the default desktop layout?")}
          description={label(
            "清除已保存的组件位置与尺寸覆盖，让桌面组件回到各自默认位置；不会删除组件或配置。",
            "Clears saved widget position and size overrides so desktop widgets return to their own defaults. Widgets and settings are not deleted.",
          )}
          onConfirm={() => void resetLayout()}
          disabled={busy}
        >
          <button className={cs.linkButton} type="button" disabled={busy}>
            <LuRotateCcw />
            {label("恢复默认布局", "Restore default")}
          </button>
        </Popconfirm>
      </h2>
      <div className="choices templateChoices">
        {actions.map(([key, title, detail]) => (
          <Popconfirm key={key} title={title} description={<div style={{maxWidth:310}}>{detail}
            {key !== "save" && <p>{label("操作前会自动备份当前布局。","The current layout is backed up first.")}</p>}</div>}
            onConfirm={() => template(key)} open={selected === key}
            onOpenChange={open => setSelected(open ? key : "")}>
            <button type="button" disabled={busy || (key === "restore" && !available.saved)
              || (key === "undo" && !available.undo)}>{title}</button>
          </Popconfirm>
        ))}
      </div>
      <small>{label("壁纸请在上方单独恢复。完整配置备份位于系统设置。","Restore wallpaper above. Full configuration backups are in System.")}</small>
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
    </section>
  );
}

export function Desktop() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const wall = getWallConfig();
  return (
    <>
      <WallpaperSection tools={<LayoutTools primary />} />
      <div className="pair desktopTools">
        <LayoutTools />
        <section className="panel">
          <h2>{label("显示与效果", "Desktop options")}</h2>
          <div className={cs.optionList}>
            <label className={cs.optionRow}>
              <span>
                <b>{label("游戏模式下暂停桌面组件", "Suspend desktop widgets in game mode")}</b>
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
            <label className={cs.optionRow}>
              <span>
                <b>{label("壁纸轮换时随机播放", "Shuffle wallpaper slideshow")}</b>
                <small>
                  {label(
                    "仅在启用壁纸轮换时生效；关闭轮换后不会在后台刷新壁纸。",
                    "Only applies while wallpaper rotation is enabled; no background wallpaper refresh runs when off.",
                  )}
                </small>
              </span>
              <Switch
                size="small"
                disabled={!wall.enabled}
                checked={wall.randomize}
                onChange={(randomize) => patchWallConfig({ randomize })}
              />
            </label>
            <label className={cs.optionRow}>
              <span>
                <b>{label("从壁纸提取强调色", "Use wallpaper accent color")}</b>
                <small>
                  {label(
                    "让 Aevora 主题强调色跟随当前壁纸；关闭时使用外观页设置。",
                    "Lets the Aevora accent follow the current wallpaper; when off, Appearance settings are used.",
                  )}
                </small>
              </span>
              <Switch
                size="small"
                disabled={!wall.enabled}
                checked={wall.useAccentColor}
                onChange={(useAccentColor) => patchWallConfig({ useAccentColor })}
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
