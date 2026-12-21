import { emit, listen } from "@tauri-apps/api/event";
import { normalizeDockWidth, DEFAULT_DOCK_WIDTH_PERCENT } from "../appManagement/capacity.ts";

const KEY = "aevora.dock.maximum-width-percent.v1";
const EVENT = "aevora::dock-maximum-width-changed";
let value = $state(normalizeDockWidth(localStorage.getItem(KEY) ?? DEFAULT_DOCK_WIDTH_PERCENT));

export const dockCapacity = {
  get percent() { return value; },
  setPercent(percent: number) {
    value = normalizeDockWidth(percent);
    localStorage.setItem(KEY, String(value));
    void emit(EVENT, value);
  },
};

void listen<number>(EVENT, ({ payload }) => {
  value = normalizeDockWidth(payload);
  localStorage.setItem(KEY, String(value));
});
