import { NavLink } from "react-router";

import { AevoraComponents } from "../aevoraComponents/index.tsx";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import cs from "./aevora.module.css";

/** Aevora Desktop: component layout plus links to the remaining desktop-related pages. */
export function Desktop() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);

  return (
    <>
      <AevoraComponents />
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
