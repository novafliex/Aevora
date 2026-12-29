import { useComputed } from "@preact/signals";
import { Button, Switch } from "antd";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowDown, LuArrowUp, LuRotateCcw } from "react-icons/lu";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import {
  QUICK_ITEM_DEFINITIONS,
  type QuickItemId,
} from "libs/ui/popover/quickConfig.ts";
import {
  loadQuickControls,
  moveQuickItemInSettings,
  quickControls,
  quickControlsError,
  resetQuickControls,
  toggleQuickItem,
} from "../../state/quickControls.ts";
import {
  loadToolbarLayout,
  moveStatusBarEntry,
  setStatusBarEntry,
  toolbarItemId,
  toolbarLayout,
} from "../../state/toolbarItems.ts";
import cs from "./aevora.module.css";

interface StatusEntry {
  id: string;
  zh: string;
  en: string;
  descZh: string;
  descEn: string;
}

const STATUS_ENTRIES: StatusEntry[] = [
  { id: "@seelen/tb-keyboard-selector", zh: "输入法 / 键盘", en: "Keyboard / IME", descZh: "当前键盘布局，点击切换输入法", descEn: "Current keyboard layout" },
  { id: "@seelen/tb-network-popup", zh: "网络", en: "Network", descZh: "Wi-Fi 或有线网络状态", descEn: "Wi-Fi or Ethernet status" },
  { id: "@seelen/tb-bluetooth-popup", zh: "蓝牙", en: "Bluetooth", descZh: "蓝牙设备与连接状态", descEn: "Bluetooth devices" },
  { id: "@seelen/tb-media-popup", zh: "音量 / 媒体", en: "Volume / media", descZh: "系统音量与媒体控制", descEn: "System volume and media" },
  { id: "@default/power", zh: "电池（默认）", en: "Battery (default)", descZh: "有电池时显示电量；无电池时隐藏", descEn: "Battery percentage when present" },
  { id: "@aevora/battery-status", zh: "电池（含接通电源）", en: "Battery (with AC)", descZh: "无电池时显示插电图标", descEn: "Shows plug icon without battery" },
  { id: "@aevora/display-status", zh: "显示器亮度", en: "Display brightness", descZh: "支持硬件亮度时显示百分比", descEn: "Brightness percentage when supported" },
  { id: "@seelen/tb-notifications", zh: "通知", en: "Notifications", descZh: "未读通知数量与勿扰状态", descEn: "Notification count and DND" },
  { id: "@seelen/tb-calendar-popup", zh: "日期 / 日历", en: "Date / calendar", descZh: "默认位于状态栏中间", descEn: "Usually placed in the center" },
  { id: "@seelen/tb-system-tray", zh: "系统托盘", en: "System tray", descZh: "托盘图标溢出入口", descEn: "Overflow tray icons" },
  { id: "@seelen/tb-quick-settings", zh: "控制中心", en: "Control Center", descZh: "打开快捷控制中心", descEn: "Open Control Center" },
];

export function QuickControlsSection() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const quick = useComputed(() => quickControls.value);
  const bar = useComputed(() => toolbarLayout.value);
  const quickError = useComputed(() => quickControlsError.value);

  useEffect(() => {
    void loadQuickControls();
    void loadToolbarLayout();
  }, []);

  const rightIds = bar.value.right.map(toolbarItemId);
  const allIds = [...bar.value.left, ...bar.value.center, ...bar.value.right].map(toolbarItemId);
  const statusOrder = [
    ...rightIds.filter((id) => STATUS_ENTRIES.some((entry) => entry.id === id)),
    ...STATUS_ENTRIES.map((entry) => entry.id).filter((id) => !rightIds.includes(id)),
  ];

  return (
    <div id="quick-controls" className={cs.quickControls}>
      <SettingsGroup>
        <SettingsSubGroup label={label("快捷控制中心", "Quick Control Center")}>
          <p className={cs.hintText}>
            {label(
              "控制中心默认显示 Wi-Fi、蓝牙、深色模式、勿扰模式、亮度、音量和电池。可选功能默认隐藏，开启后若设备不支持会明确显示不可用原因。修改自动保存并立即生效。",
              "Control Center shows Wi-Fi, Bluetooth, dark mode, do not disturb, brightness, volume and battery by default. Optional controls stay hidden until enabled and explain when the device does not support them. Changes save automatically and apply immediately.",
            )}
          </p>
          {quickError.value && <div className={cs.inlineError} role="alert">{quickError.value}</div>}
          <div className={cs.quickList}>
            {quick.value.items.map((item, index) => {
              const definition = QUICK_ITEM_DEFINITIONS[item.id as QuickItemId];
              return (
                <div className={cs.quickRow} key={item.id}>
                  <div className={cs.quickRowText}>
                    <b>{zh ? definition.zh : definition.en}</b>
                    <small>
                      {definition.optional
                        ? label("可选功能", "Optional")
                        : label("默认快捷功能", "Default control")}
                    </small>
                  </div>
                  <Switch
                    size="small"
                    checked={item.enabled}
                    aria-label={`${label("显示", "Show")} ${zh ? definition.zh : definition.en}`}
                    onChange={(enabled) => void toggleQuickItem(item.id, enabled)}
                  />
                  <div className={cs.quickRowActions}>
                    <Button
                      size="small"
                      icon={<LuArrowUp size={13} />}
                      aria-label={label("上移", "Move up")}
                      disabled={index === 0}
                      onClick={() => void moveQuickItemInSettings(item.id, -1)}
                    />
                    <Button
                      size="small"
                      icon={<LuArrowDown size={13} />}
                      aria-label={label("下移", "Move down")}
                      disabled={index === quick.value.items.length - 1}
                      onClick={() => void moveQuickItemInSettings(item.id, 1)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <Button size="small" icon={<LuRotateCcw size={13} />} onClick={() => void resetQuickControls()}>
            {label("恢复默认快捷功能", "Reset quick controls")}
          </Button>
        </SettingsSubGroup>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSubGroup label={label("顶部状态栏入口", "Top bar entries")}>
          <p className={cs.hintText}>
            {label(
              "这里与状态栏右键菜单、拖拽排序共用同一份配置。重复的系统状态建议只保留一个入口；不需要的入口可以隐藏，不影响对应面板或系统功能。",
              "This list shares one configuration with the toolbar context menu and drag ordering. Keep one entry per system state; hiding an entry does not disable the panel or the system feature.",
            )}
          </p>
          <div className={cs.quickList}>
            {statusOrder.map((id) => {
              const entry = STATUS_ENTRIES.find((candidate) => candidate.id === id);
              if (!entry) return null;
              const shown = allIds.includes(id);
              const rightIndex = rightIds.indexOf(id);
              return (
                <div className={cs.quickRow} key={id}>
                  <div className={cs.quickRowText}>
                    <b>{zh ? entry.zh : entry.en}</b>
                    <small>{zh ? entry.descZh : entry.descEn}</small>
                  </div>
                  <Switch
                    size="small"
                    checked={shown}
                    aria-label={`${label("显示", "Show")} ${zh ? entry.zh : entry.en}`}
                    onChange={(enabled) => void setStatusBarEntry(id, enabled)}
                  />
                  <div className={cs.quickRowActions}>
                    <Button
                      size="small"
                      icon={<LuArrowUp size={13} />}
                      aria-label={label("上移", "Move up")}
                      disabled={rightIndex <= 0}
                      onClick={() => void moveStatusBarEntry(id, -1)}
                    />
                    <Button
                      size="small"
                      icon={<LuArrowDown size={13} />}
                      aria-label={label("下移", "Move down")}
                      disabled={rightIndex < 0 || rightIndex >= rightIds.length - 1}
                      onClick={() => void moveStatusBarEntry(id, 1)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </SettingsSubGroup>
      </SettingsGroup>
    </div>
  );
}
