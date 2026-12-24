import { SupportedLanguages } from "@seelen-ui/lib";
import { Input, Select, Switch } from "antd";
import { useTransition } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";

import { autostart } from "../../state/system.ts";
import { startup } from "../shared/tauri/infra.ts";
import {
  getDateFormat,
  getLanguage,
  getStartOfWeek,
  setDateFormat,
  setLanguage,
  setStartOfWeek,
} from "../general/application.ts";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { Shortcuts } from "../shortcuts/infrastructure.tsx";
import cs from "./aevora.module.css";

/** Aevora System: startup, language/date and global shortcuts. */
export function System() {
  const [changingAutostart, startTransition] = useTransition();

  const language = getLanguage();
  const dateFormat = getDateFormat();
  const startOfWeek = getStartOfWeek();

  const { t } = useTranslation();

  function onAutoStart(value: boolean) {
    startTransition(async () => {
      try {
        if (value) {
          await startup.enable();
        } else {
          await startup.disable();
        }
        autostart.value = await startup.isEnabled();
      } catch (e) {
        console.error(e);
      }
    });
  }

  return (
    <>
      <SettingsGroup>
        <SettingsOption
          label={t("general.startup")}
          action={<Switch onChange={onAutoStart} value={autostart.value} loading={changingAutostart} />}
        />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsOption
          label={t("general.language")}
          action={
            <Select
              showSearch
              style={{ width: "200px" }}
              value={language}
              options={[...SupportedLanguages]}
              onSelect={(value) => setLanguage(value)}
            />
          }
        />

        <SettingsOption
          label={t("general.date_format")}
          action={
            <Input
              style={{ width: "200px", maxWidth: "200px" }}
              placeholder="YYYY-MM-DD"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.currentTarget.value)}
            />
          }
        />

        <SettingsOption
          label={t("general.start_of_week")}
          action={
            <Select
              style={{ width: "200px" }}
              value={startOfWeek}
              options={[
                { label: t("general.monday"), value: "Monday" },
                { label: t("general.sunday"), value: "Sunday" },
                { label: t("general.saturday"), value: "Saturday" },
              ]}
              onSelect={(value) => setStartOfWeek(value)}
            />
          }
        />
      </SettingsGroup>

      <Shortcuts />

      <SettingsGroup>
        <SettingsSubGroup label={navigator.language.startsWith("zh") ? "高级设置" : "Advanced settings"}>
          <div className={cs.links}>
            <NavLink className={cs.link} to="/security">
              {navigator.language.startsWith("zh") ? "安全与隐私" : "Security & privacy"}
            </NavLink>
            <NavLink className={cs.link} to="/developer">
              {navigator.language.startsWith("zh") ? "开发者工具" : "Developer tools"}
            </NavLink>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>
    </>
  );
}
