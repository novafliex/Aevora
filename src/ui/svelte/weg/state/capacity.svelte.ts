import { emit, listen } from "@tauri-apps/api/event";
import {
  DEFAULT_DOCK_WIDTH_PERCENT,
  DOCK_MAX_VISIBLE_STORAGE_KEY,
  DOCK_WIDTH_STORAGE_KEY,
  normalizeDockWidth,
  readPersistedMaxVisible,
  serializeMaxVisible,
} from "../appManagement/capacity.ts";

const EVENT = "aevora::dock-maximum-width-changed";
const MAX_VISIBLE_EVENT = "aevora::dock-max-visible-changed";
let value = $state(normalizeDockWidth(localStorage.getItem(DOCK_WIDTH_STORAGE_KEY) ?? DEFAULT_DOCK_WIDTH_PERCENT));
let maxVisible = $state(readPersistedMaxVisible(localStorage.getItem(DOCK_MAX_VISIBLE_STORAGE_KEY)));

export const dockCapacity = {
  get percent() {
    return value;
  },
  get maxVisible() {
    return maxVisible;
  },
  setPercent(percent: number) {
    value = normalizeDockWidth(percent);
    localStorage.setItem(DOCK_WIDTH_STORAGE_KEY, String(value));
    void emit(EVENT, value);
  },
  setMaxVisible(limit: number) {
    maxVisible = readPersistedMaxVisible(serializeMaxVisible(limit));
    localStorage.setItem(DOCK_MAX_VISIBLE_STORAGE_KEY, serializeMaxVisible(maxVisible));
    void emit(MAX_VISIBLE_EVENT, maxVisible);
  },
};

void listen<number>(EVENT, ({ payload }) => {
  value = normalizeDockWidth(payload);
  localStorage.setItem(DOCK_WIDTH_STORAGE_KEY, String(value));
});

void listen<number>(MAX_VISIBLE_EVENT, ({ payload }) => {
  maxVisible = readPersistedMaxVisible(serializeMaxVisible(payload));
  localStorage.setItem(DOCK_MAX_VISIBLE_STORAGE_KEY, serializeMaxVisible(maxVisible));
});
