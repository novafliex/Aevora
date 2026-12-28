import { saveSettings } from "../../state/mod.ts";
import { useLocation } from "react-router";
import { Modes } from "../../mode.tsx";
import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Switch } from "antd";
import { useState } from "react";
import { NavLink } from "react-router";

import {
  LuGamepad2,
  LuLayoutDashboard,
  LuMonitor,
  LuPalette,
  LuPanelsTopLeft,
  LuSettings2,
  LuShuffle,
} from "react-icons/lu";
import { getWallConfig, patchWallConfig } from "../resources/Widget/Wall/application.ts";
import { getSuspendOnGameMode, setSuspendOnGameMode } from "../general/application.ts";
import { WallpaperSection } from "./WallpaperSection.tsx";
import cs from "./aevora.module.css";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

/** Aevora Desktop: wallpaper, theme, accent and the visual desktop editor entry. */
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
      if (!(await saveSettings())) {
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

  return (
    <section className="panel">
      <h2>{label("桌面布局", "Desktop layout")}</h2>
      <div className="choices">
        <button disabled={busy} onClick={startEdit}>
          <LuLayoutDashboard />
          {label("编辑桌面", "Edit desktop")}
        </button>
        <NavLink to={onComponents ? "/aevora_components" : "/components"}>
          <LuPanelsTopLeft />
          {onComponents ? label("桌面设置", "Desktop") : label("管理组件", "Components")}
        </NavLink>
        <NavLink to="/monitors">
          <LuMonitor />
          {label("多屏布局", "Displays")}
        </NavLink>
      </div>
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
    </section>
  );
}

export function Desktop() {
  const zh = navigator.language.startsWith("zh");
  const wall = getWallConfig();
  return (
    <>
      <WallpaperSection />
      <div className="pair">
        <Modes />
        <LayoutTools />
      </div>
      <section className="panel pair lower">
        <div>
          <h2>{zh ? "桌面效果" : "Desktop effects"}</h2>
          <label>
            <LuPalette />
            {zh ? "使用主题色" : "Use accent color"}
            <Switch disabled={!wall.enabled} checked={wall.useAccentColor} onChange={(useAccentColor) => patchWallConfig({ useAccentColor })} />
          </label>
          <label>
            <LuShuffle />
            {zh ? "随机轮换壁纸" : "Shuffle slideshow"}
            <Switch disabled={!wall.enabled} checked={wall.randomize} onChange={(randomize) => patchWallConfig({ randomize })} />
          </label>
        </div>
        <div>
          <h2>{zh ? "显示设置" : "Display settings"}</h2>
          <label>
            <LuGamepad2 />
            {zh ? "游戏模式下暂停" : "Suspend in game mode"}
            <Switch checked={getSuspendOnGameMode()} onChange={setSuspendOnGameMode} />
          </label>
          <NavLink to="/specific_apps">
            <LuSettings2 />
            {zh ? "应用专属设置" : "Per-app settings"}
            <span>›</span>
          </NavLink>
        </div>
      </section>
    </>
  );
}
