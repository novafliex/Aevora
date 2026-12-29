import { invoke, SeelenCommand, SupportedLanguages } from "@seelen-ui/lib";
import { PerformanceMode, type PerformanceModeSettings } from "@seelen-ui/lib/types";
import { useComputed } from "@preact/signals";
import { Button, Input, InputNumber, message, Popconfirm, Select, Switch } from "antd";
import { useTransition } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import { LuExternalLink, LuRefreshCw, LuRotateCcw, LuShield, LuUndo2 } from "react-icons/lu";

import { EnvConfig } from "../shared/config/infra.ts";
import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { manageSettings, needRestart, saveSettingsUntilClean, settings } from "../../state/mod.ts";
import { autostart } from "../../state/system.ts";
import { onboardingOpen, openWindowsSettings } from "../../state/appearance.ts";
import { startup } from "../shared/tauri/infra.ts";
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
import cs from "./aevora.module.css";

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

export function System() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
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

  async function manage(action: "backup" | "folder" | "reset" | "reload") {
    try {
      if (action === "reload") {
        if (await saveSettingsUntilClean()) window.location.reload();
        return;
      }
      const result = await manageSettings(action);
      if (action === "folder") {
        await invoke(SeelenCommand.OpenFile, { path: result });
        return;
      }
      message.success((action === "backup" ? label("备份已保存至 ", "Backup saved to ")
        : label("已恢复默认值，原配置备份于 ", "Defaults restored. Backup saved to ")) + result);
    } catch (error) {
      message.error(String(error));
    }
  }

  async function exportConfig() {
    try {
      if (!(await saveSettingsUntilClean())) return;
      const saved = (await call("aevora_settings_export")) === true;
      if (saved) message.success(label("配置已导出", "Settings exported"));
    } catch (error) {
      message.error(String(error));
    }
  }

  async function restartNow() {
    try {
      if (!(await saveSettingsUntilClean())) return;
      await invoke(SeelenCommand.AppRestart);
    } catch (error) {
      message.error(String(error));
    }
  }

  async function setDesktopMode(active: boolean) {
    try {
      await call("aevora_set_desktop_mode", { active });
      message.success(active
        ? label("已切换到 Aevora 桌面", "Switched to the Aevora desktop")
        : label("已恢复 Windows 原生桌面", "Restored the native Windows desktop"));
    } catch (error) {
      message.error(String(error));
    }
  }

  const perfOptions = [
    { label: t("general.performance_mode.options.disabled"), value: PerformanceMode.Disabled },
    { label: t("general.performance_mode.options.minimal"), value: PerformanceMode.Minimal },
    { label: t("general.performance_mode.options.extreme"), value: PerformanceMode.Extreme },
  ];

  return (
    <>
      <div className="systemIdentity">
        <strong>Aevora</strong><span>v{EnvConfig.version}</span>
      </div>
      <SettingsGroup>
        <SettingsSubGroup label={label("启动与语言", "Startup & language")}>
          <SettingsOption
            label={t("general.startup")}
            description={label(
              "登录 Windows 后自动运行 Aevora，默认停留在原生桌面，可从托盘切换。",
              "Start Aevora after Windows sign-in. It stays on the native desktop by default and can be switched from the tray.",
            )}
            action={
              <Switch
                size="small"
                checked={autostart.value}
                loading={changingAutostart}
                onChange={onAutoStart}
              />
            }
          />
          <SettingsOption
            label={t("general.language")}
            action={
              <Select
                size="small"
                showSearch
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
                style={{ width: 150 }}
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
        <SettingsSubGroup label={label("Aevora 性能模式", "Aevora performance mode")}>
          <SettingsOption
            description={label("仅调整 Aevora 的资源使用。", "Only affects Aevora resource use.")}
            label={t("general.performance_mode.plugged")}
            action={
              <Select
                size="small"
                style={{ width: 150 }}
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
                style={{ width: 150 }}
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
                style={{ width: 150 }}
                value={perf.onEnergySaver}
                options={perfOptions}
                onSelect={(onEnergySaver) => patchPerf({ onEnergySaver })}
              />
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("配置备份与恢复", "Backup & restore")}>
          <SettingsOption
            label={label("导出配置", "Export settings")}
            description={label(
              "导出设置、应用规则和快捷键。壁纸文件、外观和桌面布局单独保存。",
              "Settings, app rules and shortcuts only. Appearance, wallpaper files and desktop layout are separate.",
            )}
            action={
              <Button size="small" onClick={() => void exportConfig()}>
                {label("导出", "Export")}
              </Button>
            }
          />
          <SettingsOption
            label={label("导入配置", "Import settings")}
            description={label(
              "确认后校验 JSON 文件，备份当前设置并检查写入结果。",
              "Validate the selected file, save a backup and check the applied settings.",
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
            label={label("本机备份", "Local backups")}
            description={label("每次备份单独保存，恢复前会再保留一份当前设置。", "Each snapshot is a new file. Restoring also creates a backup.")}
            action={
              <div className={cs.links}>
                <Button onClick={() => void manage("backup")}>{label("立即备份", "Back up")}</Button>
                <Button onClick={() => void LoadCustomConfigFile(true).catch((error) => message.error(String(error)))}>
                  {label("选择备份恢复", "Restore backup")}
                </Button>
              </div>
            }
          />
          <SettingsOption label={label("配置目录", "Settings directory")} action={
            <div className={cs.links}>
              <Button onClick={() => void manage("folder")}>{label("打开目录", "Open folder")}</Button>
              <Button onClick={() => void manage("reload")}>{label("重载设置窗口", "Reload settings window")}</Button>
            </div>
          } />
          <SettingsOption
            label={label("恢复默认设置", "Reset settings")}
            description={label("重置设置、应用规则和快捷键。操作前自动备份。", "Reset settings, app rules and shortcuts after creating a backup.")}
            action={
              <Popconfirm title={label("确认恢复默认设置？", "Restore defaults?")}
                onConfirm={() => manage("reset")} okButtonProps={{ danger: true }}>
                <Button danger>{label("恢复默认", "Reset")}</Button>
              </Popconfirm>
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("Windows 原生桌面", "Windows desktop")}>
          <SettingsOption
            label={label("恢复 Windows 原生桌面", "Restore native Windows desktop")}
            description={label(
              "隐藏 Aevora Dock 与桌面组件、恢复系统任务栏并释放 Aevora 全局快捷键；不会删除配置，也不会关闭你的应用。",
              "Hides the Aevora Dock and desktop widgets, restores the native taskbar and releases Aevora global shortcuts. Your settings and apps are not deleted or closed.",
            )}
            action={
              <Popconfirm
                title={label("恢复 Windows 原生桌面？", "Restore the native Windows desktop?")}
                description={label("可从托盘菜单随时切回 Aevora 桌面。", "You can switch back to the Aevora desktop from the tray menu at any time.")}
                onConfirm={() => void setDesktopMode(false)}
              >
                <Button size="small" icon={<LuRotateCcw size={14} />}>
                  {label("恢复原生桌面", "Restore")}
                </Button>
              </Popconfirm>
            }
          />
          <div className={cs.actionRow}>
            <button type="button" className={cs.link} onClick={() => void openWindowsSettings("powersleep")}>
              {label("Windows 电源与电池", "Windows power & battery")}
            </button>
            <Button size="small" icon={<LuRefreshCw size={14} />} onClick={() => void setDesktopMode(true)}>
              {label("切换到 Aevora 桌面", "Use Aevora desktop")}
            </Button>
            <button type="button" className={cs.linkButton} onClick={() => void openWindowsSettings("multitasking")}>
              {label("Windows 多任务处理设置", "Windows multitasking settings")}
              <LuExternalLink size={13} />
            </button>
          </div>
        </SettingsSubGroup>
      </SettingsGroup>

      <details className={cs.advanced}>
        <summary>{label("高级与实验功能", "Advanced & experimental features")}</summary>
        <SettingsGroup>
          <SettingsSubGroup label={label("渲染与后台", "Rendering & background")}>
            <SettingsOption
              label={label("共享 WebView 渲染进程（实验性）", "Shared WebView renderer (experimental)")}
              description={label(
                "合并桌面组件渲染进程以降低内存；某个组件崩溃时会影响其他组件。修改后需重启。",
                "Merge desktop component renderers to reduce memory; a component crash then affects other components. Restart required.",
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
              description={t("general.hardware_acceleration_description")}
              action={
                <Switch
                  size="small"
                  checked={current.value.hardwareAcceleration}
                  onChange={setHardwareAcceleration}
                />
              }
            />
            <SettingsOption
              label={t("general.polling_interval")}
              description={t("general.polling_interval_description")}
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
              label={t("general.suspend_on_game_mode")}
              description={t("general.suspend_on_game_mode_description")}
              action={
                <Switch
                  size="small"
                  checked={current.value.suspendOnGameMode}
                  onChange={setSuspendOnGameMode}
                />
              }
            />
            {needRestart.value && (
              <div className={cs.notice}>
                {label("部分改动需要重启 Aevora 后生效。", "Some changes take effect after restarting Aevora.")}
                <Button size="small" icon={<LuRefreshCw size={14} />} onClick={() => void restartNow()}>
                  {label("立即重启", "Restart now")}
                </Button>
              </div>
            )}
          </SettingsSubGroup>
        </SettingsGroup>
        <SettingsGroup>
          <SettingsSubGroup label={label("维护入口", "Maintenance")}>
            <div className={cs.links}>
              <NavLink className={cs.link} to="/security">
                <LuShield size={14} />
                {label("安全与隐私", "Security & privacy")}
              </NavLink>
              <NavLink className={cs.link} to="/developer">
                {label("开发者工具", "Developer tools")}
              </NavLink>
              <button type="button" className={cs.link} onClick={() => { onboardingOpen.value = true; }}>
                <LuUndo2 size={14} />
                {label("重新查看新手引导", "Replay onboarding")}
              </button>
            </div>
          </SettingsSubGroup>
        </SettingsGroup>
      </details>

      <SettingsGroup>
        <SettingsSubGroup label={label("关于 Aevora", "About Aevora")}>
          <SettingsOption
            label={label("项目与许可", "Project & license")}
            description={
              <a href="https://github.com/novafliex/Aevora" target="_blank" rel="noreferrer">
                github.com/novafliex/Aevora · THIRD_PARTY_NOTICES.md
              </a>
            }
          />
          <SettingsOption
            label={label("上游致谢", "Upstream credits")}
            description={
              <a href="https://github.com/eythaann/Seelen-UI" target="_blank" rel="noreferrer">
                Seelen UI 2.8.13
              </a>
            }
          />
        </SettingsSubGroup>
      </SettingsGroup>
    </>
  );
}
