import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Popconfirm, Switch, message } from "antd";
import { useState } from "react";
import { NavLink, useLocation } from "react-router";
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

export function LayoutTools() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const onComponents = useLocation().pathname === "/components";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  return (
    <section className="panel layoutPanel">
      <h2>{label("桌面布局", "Desktop layout")}</h2>
      <div className="choices layoutChoices">
        <button type="button" disabled={busy} onClick={() => void startEdit()}>
          <LuLayoutDashboard />
          {label("编辑桌面", "Edit desktop")}
        </button>
        <NavLink to={onComponents ? "/desktop" : "/components"}>
          <LuPanelsTopLeft />
          {onComponents ? label("桌面设置", "Desktop") : label("管理组件", "Components")}
        </NavLink>
        <NavLink to="/monitors">
          <LuMonitor />
          {label("多屏布局", "Displays")}
        </NavLink>
        <Popconfirm
          title={label("恢复默认桌面布局？", "Restore the default desktop layout?")}
          description={label(
            "清除已保存的组件位置与尺寸覆盖，让桌面组件回到各自默认位置；不会删除组件或配置。",
            "Clears saved widget position and size overrides so desktop widgets return to their own defaults. Widgets and settings are not deleted.",
          )}
          onConfirm={() => void resetLayout()}
          disabled={busy}
        >
          <button type="button" disabled={busy}>
            <LuRotateCcw />
            {label("恢复默认布局", "Restore default")}
          </button>
        </Popconfirm>
      </div>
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
      <WallpaperSection />
      <div className="pair desktopTools">
        <LayoutTools />
        <section className="panel">
          <h2>{label("桌面选项", "Desktop options")}</h2>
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
            <NavLink className={cs.link} to="/monitors">
              {label("显示器与工作区", "Displays & workspaces")}
            </NavLink>
          </div>
        </section>
      </div>
    </>
  );
}
