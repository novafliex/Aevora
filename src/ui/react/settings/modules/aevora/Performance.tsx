import { InputNumber, Switch } from "antd";
import { useTranslation } from "react-i18next";

import {
  getHardwareAcceleration,
  getPollingInterval,
  getSuspendOnGameMode,
  setHardwareAcceleration,
  setPollingInterval,
  setSuspendOnGameMode,
} from "../general/application.ts";
import { PerformanceSettings } from "../general/infra/Performance.tsx";
import { getUnstableOptimizations, setUnstableOptimizations } from "../developer/application.ts";

import { SettingsGroup, SettingsOption } from "../../components/SettingsBox/index.tsx";

/** Aevora Performance: acceleration, background polling, game mode and renderer sharing. */
export function Performance() {
  const hardwareAcceleration = getHardwareAcceleration();
  const pollingInterval = getPollingInterval();
  const suspendOnGameMode = getSuspendOnGameMode();
  const unstableOptimizations = getUnstableOptimizations();
  const zh = navigator.language.startsWith("zh");
  const { t } = useTranslation();

  return (
    <>
      <SettingsGroup>
        <SettingsOption
          label={zh ? "共享 WebView 渲染进程" : "Shared WebView renderer"}
          description={
            zh
              ? "合并桌面组件的渲染进程，显著降低内存；某个组件崩溃时会影响所有组件。修改后需重启。"
              : "Merge desktop component renderers to save memory; a component crash then affects all components. Restart required."
          }
          action={<Switch value={unstableOptimizations} onChange={setUnstableOptimizations} />}
        />

        <SettingsOption
          label={t("general.hardware_acceleration")}
          description={t("general.hardware_acceleration_description")}
          action={<Switch onChange={setHardwareAcceleration} checked={hardwareAcceleration} />}
        />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsOption
          label={t("general.suspend_on_game_mode")}
          description={t("general.suspend_on_game_mode_description")}
          action={<Switch onChange={setSuspendOnGameMode} checked={suspendOnGameMode} />}
        />

        <SettingsOption
          label={t("general.polling_interval")}
          description={t("general.polling_interval_description")}
          action={
            <InputNumber
              style={{ width: "100px" }}
              min={1}
              step={1}
              precision={0}
              value={pollingInterval}
              onChange={(value) => value !== null && setPollingInterval(value)}
            />
          }
        />
      </SettingsGroup>

      <PerformanceSettings />
    </>
  );
}
