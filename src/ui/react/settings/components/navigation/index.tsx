import { hasChanges, saveFailed, saveSettingsUntilClean, writingSettings } from "../../state/mod.ts";
import { Link, useLocation } from "react-router";
import {
  LuDock,
  LuLayoutGrid,
  LuMonitor,
  LuMousePointerClick,
  LuPalette,
  LuSettings,
} from "react-icons/lu";
import { EnvConfig } from "../../modules/shared/config/infra.ts";
import { useTranslation } from "react-i18next";

export const pages = [
  ["/desktop", "桌面", "Desktop", "壁纸、桌面布局与编辑", LuMonitor],
  ["/components", "组件", "Components", "工作区、桌面组件与扩展插件", LuLayoutGrid],
  ["/dock", "Dock", "Dock", "程序坞布局、媒体胶囊与独立外观", LuDock],
  ["/appearance", "外观", "Appearance", "主题、强调色、材质与字体", LuPalette],
  ["/interaction", "交互", "Interaction", "窗口行为、鼠标操作与快捷键", LuMousePointerClick],
  ["/system", "系统", "System", "启动、语言、性能与配置管理", LuSettings],
] as const;

const ALIASES: Record<string, string> = {
  "/widget": "/components",
  "/monitors": "/desktop",
  "/specific_apps": "/desktop",
  "/security": "/system",
  "/developer": "/system",
  "/aevora_components": "/desktop",
  "/resources": "/appearance",
  "/shortcuts": "/interaction",
  "/common": "/system",
  "/performance": "/system",
  "/about": "/system",
};

function isActive(path: string, pathname: string): boolean {
  const normalized = pathname.startsWith("/resources/") ? "/resources" : pathname;
  const canonical = ALIASES[normalized] || normalized;
  if (path === "/appearance") {
    return canonical === "/appearance" || normalized.startsWith("/resources");
  }
  return canonical === path;
}

export function Navigation() {
  const { i18n } = useTranslation();
  const location = useLocation();
  const zh = i18n.language.startsWith("zh");
  return (
    <aside className="rail" style={{"--ridge":'url("./ridge.webp")'}}>
      <div className="brand" data-tauri-drag-region="">
        <img src="./logo.svg" width="26" height="26" alt="" draggable={false} />
        <span>
          Aevora<small>{zh ? "桌面设置" : "Desktop settings"}</small>
        </span>
      </div>
      <nav aria-label={zh ? "设置导航" : "Settings navigation"}>
        {pages.map(([path, cn, en, , Glyph]) => (
          <Link
            key={path}
            to={path}
            aria-label={zh ? cn : en}
            aria-current={isActive(path, location.pathname) ? "page" : undefined}
          >
            <Glyph size={18} strokeWidth={1.7} />
            <span>{zh ? cn : en}</span>
          </Link>
        ))}
      </nav>
      <footer>
        <small className="buildNumber">v{EnvConfig.version}</small>
        {saveFailed.value
          ? (
            <button type="button" className="saveState" aria-live="assertive" data-state="error"
              onClick={() => void saveSettingsUntilClean()}>
              {zh ? "保存异常 · 重新核对" : "Save failed · Check again"}
            </button>
          ) : (
            <span role="status" className="saveState" data-state={writingSettings.value || hasChanges.value ? "pending" : "clean"}>
              {writingSettings.value ? (zh ? "正在保存" : "Saving")
                : hasChanges.value ? (zh ? "等待保存" : "Pending") : (zh ? "设置已保存" : "Settings saved")}
            </span>
          )}
      </footer>
    </aside>
  );
}
