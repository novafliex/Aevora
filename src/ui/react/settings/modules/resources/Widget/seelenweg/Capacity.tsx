import { useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { Select, Switch, message } from "antd";
import { SettingsOption } from "../../../../components/SettingsBox/index.tsx";
import {
  ANIMATION_EVENT,
  ANIMATION_OPTIONS,
  DEFAULT_DOCK_WIDTH_PERCENT,
  DOCK_ANIMATION_STORAGE_KEY,
  DOCK_HOVER_SCALE_STORAGE_KEY,
  DOCK_MAX_VISIBLE_STORAGE_KEY,
  DOCK_STACK_WINDOWS_STORAGE_KEY,
  DOCK_WIDTH_STORAGE_KEY,
  EVENT,
  HOVER_SCALE_EVENT,
  HOVER_SCALE_OPTIONS,
  MAX_VISIBLE_EVENT,
  MAX_VISIBLE_OPTIONS,
  STACK_WINDOWS_EVENT,
  WIDTH_OPTIONS,
  normalizeDockWidth,
  readPersistedAnimationMode,
  readPersistedBoolean,
  readPersistedHoverScale,
  readPersistedMaxVisible,
  serializeBoolean,
  type DockAnimationMode,
} from "../../../../../../svelte/weg/appManagement/capacity.ts";

type NumberOptionDef = {
  key: string;
  event: string;
  values: readonly number[];
  zh: string;
  en: string;
  read: (value: string | null) => number;
  serialize?: (value: number) => string;
  suffix: string;
};

const numberOptions = {
  width: {
    key: DOCK_WIDTH_STORAGE_KEY,
    event: EVENT,
    values: WIDTH_OPTIONS,
    zh: "最大宽度",
    en: "Maximum width",
    read: (v) => normalizeDockWidth(v ?? DEFAULT_DOCK_WIDTH_PERCENT),
    suffix: "%",
  },
  maxVisible: {
    key: DOCK_MAX_VISIBLE_STORAGE_KEY,
    event: MAX_VISIBLE_EVENT,
    values: MAX_VISIBLE_OPTIONS,
    zh: "最多显示应用",
    en: "Visible apps",
    read: readPersistedMaxVisible,
    serialize: (v) => String(v),
    suffix: "",
  },
  hoverScale: {
    key: DOCK_HOVER_SCALE_STORAGE_KEY,
    event: HOVER_SCALE_EVENT,
    values: HOVER_SCALE_OPTIONS,
    zh: "悬停放大",
    en: "Hover scale",
    read: readPersistedHoverScale,
    serialize: (v) => String(v),
    suffix: "×",
  },
} as const satisfies Record<string, NumberOptionDef>;

function NumberControl({ option, width = 110 }: { option: NumberOptionDef; width?: number }) {
  const { key, event, values, suffix, read, serialize } = option;
  const [value, setValue] = useState(() => read(localStorage.getItem(key)));
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const off = listen<number>(event, ({ payload }) => setValue(read(String(payload))));
    return () => { void off.then((stop) => stop()); };
  }, [event, read]);
  async function change(next: number) {
    setPending(true);
    const prior = localStorage.getItem(key);
    try {
      localStorage.setItem(key, serialize ? serialize(next) : String(next));
      await emit(event, next);
      setValue(next);
    } catch (error) {
      if (prior === null) localStorage.removeItem(key);
      else localStorage.setItem(key, prior);
      message.error(String(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <SettingsOption>
      <div>{navigator.language.startsWith("zh") ? option.zh : option.en}</div>
      <Select
        style={{ width }}
        size="small"
        value={value}
        disabled={pending}
        options={values.map((n) => ({ value: n, label: n + suffix }))}
        onChange={change}
      />
    </SettingsOption>
  );
}

export function DockWidthControl() {
  return <NumberControl option={numberOptions.width} />;
}

export function DockHoverScaleControl() {
  return <NumberControl option={numberOptions.hoverScale} />;
}

export function DockMaxVisibleControl() {
  return <NumberControl option={numberOptions.maxVisible} />;
}

export function CapacityControls() {
  return (
    <>
      <DockWidthControl />
      <DockMaxVisibleControl />
      <DockHoverScaleControl />
    </>
  );
}

const animationLabels: Record<DockAnimationMode, [string, string]> = {
  off: ["关闭", "Off"],
  subtle: ["轻量", "Subtle"],
  full: ["标准", "Full"],
};

export function DockAnimationControl() {
  const zh = navigator.language.startsWith("zh");
  const [value, setValue] = useState<DockAnimationMode>(() =>
    readPersistedAnimationMode(localStorage.getItem(DOCK_ANIMATION_STORAGE_KEY))
  );
  useEffect(() => {
    const off = listen<string>(ANIMATION_EVENT, ({ payload }) => {
      setValue(readPersistedAnimationMode(payload));
    });
    return () => { void off.then((stop) => stop()); };
  }, []);
  async function change(next: DockAnimationMode) {
    const prior = localStorage.getItem(DOCK_ANIMATION_STORAGE_KEY);
    try {
      localStorage.setItem(DOCK_ANIMATION_STORAGE_KEY, next);
      await emit(ANIMATION_EVENT, next);
      setValue(next);
    } catch (error) {
      if (prior === null) localStorage.removeItem(DOCK_ANIMATION_STORAGE_KEY);
      else localStorage.setItem(DOCK_ANIMATION_STORAGE_KEY, prior);
      message.error(String(error));
    }
  }
  return (
    <SettingsOption>
      <div>{zh ? "动画强度" : "Animation"}</div>
      <Select
        size="small"
        style={{ width: 110 }}
        value={value}
        options={ANIMATION_OPTIONS.map((mode) => ({
          value: mode,
          label: zh ? animationLabels[mode][0] : animationLabels[mode][1],
        }))}
        onChange={change}
      />
    </SettingsOption>
  );
}

export function DockStackWindowsControl() {
  const zh = navigator.language.startsWith("zh");
  const [value, setValue] = useState(() =>
    readPersistedBoolean(localStorage.getItem(DOCK_STACK_WINDOWS_STORAGE_KEY), false)
  );
  useEffect(() => {
    const off = listen<boolean>(STACK_WINDOWS_EVENT, ({ payload }) => setValue(!!payload));
    return () => { void off.then((stop) => stop()); };
  }, []);
  async function change(next: boolean) {
    const prior = localStorage.getItem(DOCK_STACK_WINDOWS_STORAGE_KEY);
    try {
      localStorage.setItem(DOCK_STACK_WINDOWS_STORAGE_KEY, serializeBoolean(next));
      await emit(STACK_WINDOWS_EVENT, next);
      setValue(next);
    } catch (error) {
      if (prior === null) localStorage.removeItem(DOCK_STACK_WINDOWS_STORAGE_KEY);
      else localStorage.setItem(DOCK_STACK_WINDOWS_STORAGE_KEY, prior);
      message.error(String(error));
    }
  }
  return (
    <SettingsOption>
      <div>{zh ? "多窗口应用堆叠显示" : "Stack windows per app"}</div>
      <Switch size="small" checked={value} onChange={change} />
    </SettingsOption>
  );
}
