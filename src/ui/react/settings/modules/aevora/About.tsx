import { EnvConfig } from "../shared/config/infra.ts";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";

/** Aevora About: version, project links and license attribution. */
export function About() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);

  return (
    <SettingsGroup>
      <SettingsSubGroup label="Aevora">
        <SettingsOption label={label("版本", "Version")} action={<span>v{EnvConfig.version}</span>} />
        <SettingsOption
          label={label("项目", "Project")}
          description={
            <a href="https://github.com/novafliex/Aevora" target="_blank" rel="noreferrer">
              github.com/novafliex/Aevora
            </a>
          }
        />
        <SettingsOption
          label={label("许可证", "License")}
          description="AGPL-3.0-or-later · THIRD_PARTY_NOTICES.md"
        />
      </SettingsSubGroup>

      <SettingsSubGroup label={label("上游与致谢", "Upstream & credits")}>
        <SettingsOption
          label="Seelen UI"
          description={
            <a href="https://github.com/eythaann/Seelen-UI" target="_blank" rel="noreferrer">
              github.com/eythaann/Seelen-UI
            </a>
          }
        />
        <SettingsOption
          label={label("说明", "Note")}
          description={label(
            "Aevora 是独立维护的个人桌面工作台，基于 Seelen UI 的部分模块，保留上游署名与 AGPL 许可证。",
            "Aevora is an independently maintained personal desktop workspace reusing parts of Seelen UI; upstream attribution and the AGPL license are preserved.",
          )}
        />
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
