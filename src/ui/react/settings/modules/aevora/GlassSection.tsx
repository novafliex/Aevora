import { invoke } from "@seelen-ui/lib";
import { message, Slider } from "antd";
import { useEffect, useState } from "react";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

let latest = 100, saved = 100;
import { flushGlass, queueGlass } from "../../state/glass.ts";
function applyLocalGlass(opacity: number) {
  const factor = Math.min(1, Math.max(0.4, opacity / 100));
  document.documentElement.style.setProperty("--aevora-glass", factor.toFixed(3));
}

/** Global glass surface opacity for Aevora-owned surfaces (settings, notes, calendar, workspaces). */
export function GlassSection() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [opacity, setOpacity] = useState(100);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    flushGlass().then(() => call("aevora_appearance_get"))
      .then((raw: string) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(String(raw));
          const value = Math.min(100, Math.max(40, Number(data.glassOpacity ?? 100)));
          saved = value;
          setOpacity(value);
          applyLocalGlass(value);
        } catch {
          // keep the default
        }
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function change(next: number) {
    setOpacity(next);
    applyLocalGlass(next);
    queueGlass(async () => {
      if (next !== latest) return;
      try {
        await call("aevora_appearance_set_glass", { opacity: next });
        saved = next;
      } catch (error) {
        if (next === latest) {
          setOpacity(saved);
          applyLocalGlass(saved);
          message.error(String(error));
        }
      }
    });
    latest = next;
  }

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("玻璃透明度", "Glass opacity")}>
        <SettingsOption
          label={label("玻璃基底不透明度", "Glass surface opacity")}
          description={label(
            "调整便签、待办、月历、性能监视与工作区卡片的玻璃透明度，100% 为当前外观。",
            "Adjusts the glass opacity of notes, todo, calendar, performance and workspace cards (100% is the current look).",
          )}
          action={
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 230 }}>
              <Slider
                style={{ width: 160, margin: 0 }}
                min={40}
                max={100}
                step={5}
                value={opacity}
                disabled={!loaded}
                onChange={(value) => change(Number(value))}
                tooltip={{ formatter: (value) => `${value}%` }}
              />
              <span style={{ width: 38, textAlign: "right", fontSize: 12 }}>{opacity}%</span>
            </div>
          }
        />
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
