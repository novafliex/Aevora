import { useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { Select, message } from "antd";
import { SettingsOption } from "../../../../components/SettingsBox/index.tsx";
import {
  DEFAULT_DOCK_WIDTH_PERCENT, DOCK_WIDTH_STORAGE_KEY, DOCK_MAX_VISIBLE_STORAGE_KEY,
  DOCK_HOVER_SCALE_STORAGE_KEY, WIDTH_OPTIONS, MAX_VISIBLE_OPTIONS, HOVER_SCALE_OPTIONS,
  EVENT, MAX_VISIBLE_EVENT, HOVER_SCALE_EVENT, normalizeDockWidth, readPersistedMaxVisible,
  readPersistedHoverScale,
} from "../../../../../../svelte/weg/appManagement/capacity.ts";

const options = [
  { key: DOCK_WIDTH_STORAGE_KEY, event: EVENT, values: WIDTH_OPTIONS, zh: "最大宽度", en: "Maximum width",
    read: (v: string | null) => normalizeDockWidth(v ?? DEFAULT_DOCK_WIDTH_PERCENT), suffix: "%" },
  { key: DOCK_MAX_VISIBLE_STORAGE_KEY, event: MAX_VISIBLE_EVENT, values: MAX_VISIBLE_OPTIONS,
    zh: "最多显示应用", en: "Visible apps", read: readPersistedMaxVisible, suffix: "" },
  { key: DOCK_HOVER_SCALE_STORAGE_KEY, event: HOVER_SCALE_EVENT, values: HOVER_SCALE_OPTIONS,
    zh: "悬停放大", en: "Hover scale", read: readPersistedHoverScale, suffix: "×" },
];

function Control({ option }: { option: (typeof options)[number] }) {
  const { key, event, values, suffix, read } = option;
  const [value, setValue] = useState(() => read(localStorage.getItem(key)));
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const off = listen<number>(event, ({ payload }) => setValue(read(String(payload))));
    return () => { void off.then(stop => stop()); };
  }, [event, read]);
  async function change(next: number) {
    setPending(true);
    const prior = localStorage.getItem(key);
    try {
      localStorage.setItem(key, String(next));
      await emit(event, next);
      setValue(next);
    } catch (error) {
      if (prior === null) localStorage.removeItem(key);
      else localStorage.setItem(key, prior);
      message.error(String(error));
    } finally { setPending(false); }
  }
  return <SettingsOption>
    <div>{navigator.language.startsWith("zh") ? option.zh : option.en}</div>
    <Select style={{ width: 110 }} value={value} disabled={pending}
      options={values.map(n => ({ value: n, label: n + suffix }))} onChange={change} />
  </SettingsOption>;
}

export function CapacityControls() {
  return <>{options.map(option => <Control key={option.key} option={option} />)}</>;
}
