import { useTranslation } from "react-i18next";
import { LuCheck } from "react-icons/lu";
import { appearance, patchAppearance, type ThemeMode } from "./state/appearance.ts";

const modes: Array<{ id: ThemeMode; zh: string; en: string }> = [
  { id: "light", zh: "浅色", en: "Light" },
  { id: "dark", zh: "深色", en: "Dark" },
  { id: "system", zh: "跟随系统", en: "System" },
];

export function Modes() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const active = appearance.value.themeMode;
  return (
    <section className="panel modePanel">
      <h2>{zh ? "外观主题" : "Appearance theme"}</h2>
      <div className="choices modes" role="group" aria-label={zh ? "外观主题" : "Appearance theme"}>
        {modes.map(({ id, zh: cn, en }) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            onClick={() => void patchAppearance({ themeMode: id })}
          >
            <span className={id} aria-hidden="true">
              <span className="sampleRail"><span>{zh ? "外观" : "Style"}</span></span>
              <span className="samplePane">
                <strong>Aevora</strong>
                <span className="miniField">{zh ? "搜索组件" : "Search"}</span>
                <span className="miniRow">{zh ? "动效" : "Motion"}<i className="sampleToggle" data-on="true" /></span>
                <span className="miniButton">{zh ? "编辑" : "Edit"}</span>
              </span>

              {active === id && <LuCheck size={14} aria-hidden="true" />}
            </span>
            {zh ? cn : en}
          </button>
        ))}
      </div>
    </section>
  );
}
