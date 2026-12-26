import { invoke, SupportedLanguages } from "@seelen-ui/lib";
import { dialog } from "@seelen-ui/lib/tauri";
import { PerformanceMode, type PerformanceModeSettings } from "@seelen-ui/lib/types";
import { useComputed } from "@preact/signals";
import { Button, Input, InputNumber, message, Select, Switch } from "antd";
import { useTransition } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { autostart } from "../../state/system.ts";
import { LoadCustomConfigFile } from "../developer/application.ts";
import {
  patchPerformanceMode,
  setDateFormat,
  setHardwareAcceleration,
  setLanguage,
  setPollingInterval,
  setStartOfWeek,
  setSuspendOnGameMode,
} from "../general/application.ts";
import { startup } from "../shared/tauri/infra.ts";
import { EnvConfig } from "../shared/config/infra.ts";
import cs from "./aevora.module.css";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

export function Common() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const { t } = useTranslation();
  const [changingAutostart, startTransition] = useTransition();
  const current = useComputed(() => settings.value);
  const perf = current.value.performanceMode;

  function onAutoStart(value: boolean) {
    startTransition(async () => {
      try {
        if (value) await startup.enable();
        else await startup.disable();
        autostart.value = await startup.isEnabled();
      } catch (error) {
        message.error(String(error));
      }
    });
  }

  function patchPerf(patch: Partial<PerformanceModeSettings>) {
    patchPerformanceMode(patch);
  }

  const perfOptions = [
    { label: t("general.performance_mode.options.disabled"), value: PerformanceMode.Disabled },
    { label: t("general.performance_mode.options.minimal"), value: PerformanceMode.Minimal },
    { label: t("general.performance_mode.options.extreme"), value: PerformanceMode.Extreme },
  ];

  async function exportConfig() {
    const path = await dialog.save({
      title: label("导出配置", "Export settings"),
      defaultPath: "aevora-settings.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return;
    try {
      await call("aevora_settings_export", {
        path: String(path),
        content: JSON.stringify(settings.value, null, 2),
      });
      message.success(label("配置已导出", "Settings exported"));
    } catch (error) {
      message.error(String(error));
    }
  }

  return (
    <>
      <SettingsGroup>
        <SettingsSubGroup label={label("通用", "General")}>
          <SettingsOption
            label={t("general.startup")}
            action={
              <Switch size="small" onChange={onAutoStart} checked={autostart.value} loading={changingAutostart} />
            }
          />
          <SettingsOption
            label={t("general.language")}
            action={
              <Select
                size="small"
                style={{ width: 180 }}
                value={current.value.language}
                options={[...SupportedLanguages]}
                onSelect={(value) => setLanguage(value)}
              />
            }
          />
          <SettingsOption
            label={t("general.date_format")}
            action={
              <Input
                size="small"
                style={{ width: 180 }}
                placeholder="YYYY-MM-DD"
                value={current.value.dateFormat}
                onChange={(e) => setDateFormat(e.currentTarget.value)}
              />
            }
          />
          <SettingsOption
            label={t("general.start_of_week")}
            action={
              <Select
                size="small"
                style={{ width: 140 }}
                value={current.value.startOfWeek}
                options={[
                  { label: t("general.monday"), value: "Monday" },
                  { label: t("general.sunday"), value: "Sunday" },
                  { label: t("general.saturday"), value: "Saturday" },
                ]}
                onSelect={(value) => setStartOfWeek(value)}
              />
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("性能", "Performance")}>
          <SettingsOption
            label={label("共享 WebView 渲染进程", "Shared WebView renderer")}
            description={label(
              "合并桌面组件渲染进程以降低内存；修改后需重启。",
              "Merge desktop renderers to save memory; restart required.",
            )}
            action={
              <Switch
                size="small"
                checked={current.value.unstableOptimizations}
                onChange={(unstableOptimizations) => {
                  settings.value = { ...settings.value, unstableOptimizations };
                }}
              />
            }
          />
          <SettingsOption
            label={t("general.hardware_acceleration")}
            action={
              <Switch size="small" onChange={setHardwareAcceleration} checked={current.value.hardwareAcceleration} />
            }
          />
          <SettingsOption
            label={t("general.suspend_on_game_mode")}
            action={<Switch size="small" onChange={setSuspendOnGameMode} checked={current.value.suspendOnGameMode} />}
          />
          <SettingsOption
            label={t("general.polling_interval")}
            action={
              <InputNumber
                size="small"
                style={{ width: 90 }}
                min={1}
                step={1}
                precision={0}
                value={current.value.pollingInterval}
                onChange={(value) => value !== null && setPollingInterval(value)}
              />
            }
          />
          <SettingsOption
            label={t("general.performance_mode.plugged")}
            action={
              <Select
                size="small"
                style={{ width: 140 }}
                value={perf.default}
                options={perfOptions}
                onSelect={(value) => patchPerf({ default: value })}
              />
            }
          />
          <SettingsOption
            label={t("general.performance_mode.on_battery")}
            action={
              <Select
                size="small"
                style={{ width: 140 }}
                value={perf.onBattery}
                options={perfOptions}
                onSelect={(onBattery) => patchPerf({ onBattery })}
              />
            }
          />
          <SettingsOption
            label={t("general.performance_mode.on_energy_saver")}
            action={
              <Select
                size="small"
                style={{ width: 140 }}
                value={perf.onEnergySaver}
                options={perfOptions}
                onSelect={(onEnergySaver) => patchPerf({ onEnergySaver })}
              />
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("配置", "Configuration")}>
          <SettingsOption
            label={label("导入配置", "Import settings")}
            description={label(
              "从 JSON 文件加载 Aevora 配置（自动保存）。",
              "Load an Aevora JSON settings file (auto-saved).",
            )}
            action={
              <Button
                size="small"
                onClick={() => void LoadCustomConfigFile().catch((error) => message.error(String(error)))}
              >
                {label("导入", "Import")}
              </Button>
            }
          />
          <SettingsOption
            label={label("导出配置", "Export settings")}
            description={label("保存当前 settings.json 到指定文件。", "Save the current settings.json to a file.")}
            action={
              <Button size="small" onClick={() => void exportConfig()}>
                {label("导出", "Export")}
              </Button>
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("关于", "About")}>
          <SettingsOption
            label={label("版本", "Version")}
            description="Aevora · AGPL-3.0-or-later · THIRD_PARTY_NOTICES.md"
            action={<span>v{EnvConfig.version}</span>}
          />
          <SettingsOption
            label={label("项目", "Project")}
            description={
              <a href="https://github.com/novafliex/Aevora" target="_blank" rel="noreferrer">
                github.com/novafliex/Aevora
              </a>
            }
          />
          <SettingsOption
            label={label("上游致谢", "Upstream credits")}
            description={
              <a href="https://github.com/eythaann/Seelen-UI" target="_blank" rel="noreferrer">
                Seelen UI
              </a>
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("更多设置", "More settings")}>
          <div className={cs.links}>
            <NavLink className={cs.link} to="/shortcuts">
              {label("快捷键", "Shortcuts")}
            </NavLink>
            <NavLink className={cs.link} to="/security">
              {label("安全与隐私", "Security & privacy")}
            </NavLink>
            <NavLink className={cs.link} to="/monitors">
              {label("显示器", "Monitors")}
            </NavLink>
            <NavLink className={cs.link} to="/specific_apps">
              {label("应用专属", "Per-app")}
            </NavLink>
            <NavLink className={cs.link} to="/developer">
              {label("开发者工具", "Developer tools")}
            </NavLink>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>
    </>
  );
}
