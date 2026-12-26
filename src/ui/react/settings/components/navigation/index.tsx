import { NavLink } from "react-router";
import {
  LuDock,
  LuFlaskConical,
  LuLayoutGrid,
  LuMonitor,
  LuMousePointerClick,
  LuPalette,
  LuPuzzle,
  LuSettings,
} from "react-icons/lu";
import { EnvConfig } from "../../modules/shared/config/infra.ts";
import { useTranslation } from "react-i18next";

export const pages = [
  ["/aevora_components", "桌面", "Desktop", "定制你的桌面工作空间", LuMonitor],
  ["/components", "组件", "Components", "管理桌面组件与布局", LuLayoutGrid],
  ["/dock", "Dock", "Dock", "调整程序坞的位置与行为", LuDock],
  ["/resources", "外观", "Appearance", "管理主题、色彩与材质", LuPalette],
  ["/shortcuts", "交互", "Interaction", "自定义键盘快捷方式", LuMousePointerClick],
  ["/common", "系统", "System", "启动、性能与配置管理", LuSettings],
  ["/resources/plugin", "插件管理", "Plugins", "管理已安装的扩展", LuPuzzle],
  ["/performance", "实验功能", "Experiments", "调整渲染与节能策略", LuFlaskConical],
] as const;

export function Navigation() {
  const zh = useTranslation().i18n.language.startsWith("zh");
  return (
    <aside className="rail">
      <div className="brand" data-tauri-drag-region="">
        <svg viewBox="0 0 60 60" width="42" aria-hidden="true">
          <path
            d="M4 55L30 5L41 25M46 35L56 55"
            fill="none"
            stroke="currentColor"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="35" r="3.7" fill="currentColor" />
        </svg>
        <span>
          Aevora<small>Personal Desktop</small>
        </span>
      </div>
      <nav>
        {pages.map(([path, cn, en, , Glyph], i) => (
          <div key={path}>
            {i === 6 && <small>{zh ? "扩展" : "Extensions"}</small>}
            <NavLink end to={path} title={zh ? cn : en}>
              <Glyph size={19} strokeWidth={1.65} />
              <span>{zh ? cn : en}</span>
            </NavLink>
          </div>
        ))}
      </nav>
      <svg className="terrain" viewBox="0 0 240 130" aria-hidden="true">
        {Array.from({ length: 31 }, (_, i) => (
          <path
            key={i}
            d={`M-5 ${92 + i} L${70 + i * 3} ${58 + i * 1.8} L${183 - i * 4} ${12 + i * 3.5} L245 ${50 + i * 2.5}`}
          />
        ))}
      </svg>
      <footer>
        <i>⁄⁄</i>
        <span>
          Aevora v{EnvConfig.version}
          <small>Built for Focus</small>
        </span>
      </footer>
    </aside>
  );
}
