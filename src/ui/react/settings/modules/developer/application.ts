import { dialog } from "@seelen-ui/lib/tauri";
import { path } from "@tauri-apps/api";
import { manageSettings, settings } from "../../state/mod";
import { message, Modal } from "antd";
import i18n from "../../i18n";

export async function simulatePerm(_widgetId: string, _perm: string): Promise<void> {
  // todo: uncomment after peding refactor
  // Permission simulation stays disabled for developer builds.
}

/**
 * Gets the devTools setting
 */
export function getDevTools(): boolean {
  return settings.value.devTools;
}

/**
 * Sets the devTools setting
 */
export function setDevTools(devTools: boolean) {
  settings.value = {
    ...settings.value,
    devTools,
  };
}

export function getUnlockShortcuts(): boolean {
  return settings.value.unlockShortcuts;
}

export function setUnlockShortcuts(unlockShortcuts: boolean) {
  settings.value = {
    ...settings.value,
    unlockShortcuts,
  };
}

export function getUnstableOptimizations(): boolean {
  return settings.value.unstableOptimizations;
}

export function setUnstableOptimizations(unstableOptimizations: boolean) {
  settings.value = {
    ...settings.value,
    unstableOptimizations,
  };
}

/**
 * Loads a custom configuration file
 */
export async function LoadCustomConfigFile(restore = false) {
  const zh = i18n.language.startsWith("zh");
  const directory = restore ? await manageSettings("folder") : null;
  const file = await dialog.open({
    defaultPath: directory ? await path.join(directory, "settings-backups") : await path.homeDir(),
    multiple: false,
    title: zh ? (restore ? "选择备份" : "导入配置") : (restore ? "Select backup" : "Import settings"),
    filters: [{ name: "settings", extensions: ["json"] }],
  });

  if (!file) {
    return;
  }

  Modal.confirm({
    title: zh ? "用所选文件替换当前设置？" : "Replace current settings with this file?",
    content: (zh ? "应用前会自动备份当前设置。文件：" : "Current settings will be backed up first. File: ") + file,
    okText: zh ? "确认替换" : "Apply",
    cancelText: zh ? "取消" : "Cancel",
    onOk: async () => {
      try {
        const backup = await manageSettings(restore ? "restore" : "import", file);
        message.success((zh ? "配置已验证。原配置备份于 " : "Verified. Previous settings saved to ") + backup);
      } catch (error) {
        message.error(String(error));
      }
    },
  });
}
