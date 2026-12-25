import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Button } from "antd";
import { useState } from "react";
import { NavLink } from "react-router";

import { Colors } from "../general/infra/Colors.tsx";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { ThemeSection } from "./ThemeSection.tsx";
import { WallpaperSection } from "./WallpaperSection.tsx";
import cs from "./aevora.module.css";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

/** Aevora Desktop: wallpaper, theme, accent and the visual desktop editor entry. */
export function Desktop() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function startEdit() {
    setBusy(true);
    setError("");
    try {
      await call("aevora_desktop_edit_start");
      await getCurrentWebviewWindow().close();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <WallpaperSection />
      <ThemeSection />
      <Colors />
      <SettingsGroup>
        <SettingsSubGroup label={label("桌面布局", "Desktop layout")}>
          <SettingsOption
            label={label("可视化编辑桌面", "Visual desktop editor")}
            description={label(
              "拖动、缩放、网格吸附、对齐与撤销，退出自动保存；也可以直接在桌面空白处右键进入编辑。",
              "Drag, resize, snap and align components; right-click the desktop to enter again.",
            )}
            action={
              <Button size="small" loading={busy} onClick={() => void startEdit()}>
                {label("编辑桌面", "Edit desktop")}
              </Button>
            }
          />
          {error && <div className={cs.errorText}>{error}</div>}
        </SettingsSubGroup>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsSubGroup label={label("更多桌面设置", "More desktop settings")}>
          <div className={cs.links}>
            <NavLink className={cs.link} to="/monitors">
              {label("显示器与壁纸", "Monitors & wallpaper")}
            </NavLink>
            <NavLink className={cs.link} to="/specific_apps">
              {label("应用专属设置", "Per-app settings")}
            </NavLink>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>
    </>
  );
}
