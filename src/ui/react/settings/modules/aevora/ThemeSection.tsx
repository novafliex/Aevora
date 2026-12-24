import type { ThemeId } from "@seelen-ui/lib/types";
import { useComputed } from "@preact/signals";
import { Switch } from "antd";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { themes } from "../../state/resources.ts";

const DEFAULT_THEME = "@default/theme";

export function ThemeSection() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const activeThemes = useComputed(() => settings.value.activeThemes);

  function toggleTheme(id: ThemeId) {
    if (id === DEFAULT_THEME) return;
    const active = activeThemes.value;
    const next = active.includes(id) ? active.filter((item) => item !== id) : [...active, id];
    settings.value = { ...settings.value, activeThemes: next };
  }

  const list = themes.value.filter((theme) => theme.id !== DEFAULT_THEME);

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("主题", "Theme")}>
        {list.length === 0 && (
          <SettingsOption
            label={label("默认主题", "Default theme")}
            description={label("未安装额外主题", "No extra themes installed")}
          />
        )}
        {list.map((theme) => (
          <SettingsOption
            key={theme.id}
            label={<ResourceText text={theme.metadata.displayName} />}
            action={
              <Switch
                size="small"
                checked={activeThemes.value.includes(theme.id)}
                onChange={() => toggleTheme(theme.id)}
              />
            }
          />
        ))}
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
