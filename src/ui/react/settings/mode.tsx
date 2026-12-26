import { signal } from "@preact/signals";
import { useTranslation } from "react-i18next";
export const mode = signal(localStorage.getItem("aevora.settings.mode") || "system");
export function Modes() {
  const zh = useTranslation().i18n.language.startsWith("zh");
  return (
    <section className="panel">
      <h2>{zh ? "外观主题" : "Appearance"}</h2>
      <div className="choices modes">
        {["light", "dark", "system"].map((id, i) => (
          <button
            key={id}
            aria-pressed={mode.value === id}
            onClick={() => {
              localStorage.setItem("aevora.settings.mode", id);
              mode.value = id;
            }}
          >
            <span className={id} />
            {zh ? ["浅色", "深色", "跟随系统"][i] : ["Light", "Dark", "System"][i]}
          </button>
        ))}
      </div>
    </section>
  );
}
