import { emit, listen } from "@tauri-apps/api/event";
import {
  DEFAULT_DOCK_WIDTH_PERCENT,
  DOCK_ANIMATION_STORAGE_KEY,
  DOCK_HOVER_SCALE_STORAGE_KEY,
  DOCK_MAX_VISIBLE_STORAGE_KEY,
  DOCK_STACK_WINDOWS_STORAGE_KEY,
  DOCK_WIDTH_STORAGE_KEY,
  animationDurationMs,
  normalizeAnimationMode,
  normalizeDockWidth,
  readPersistedAnimationMode,
  readPersistedBoolean,
  readPersistedHoverScale,
  readPersistedMaxVisible,
  serializeBoolean,
  serializeHoverScale,
  serializeMaxVisible,
  type DockAnimationMode,
} from "../appManagement/capacity.ts";

const EVENT = "aevora::dock-maximum-width-changed";
const MAX_VISIBLE_EVENT = "aevora::dock-max-visible-changed";
const HOVER_SCALE_EVENT = "aevora::dock-hover-scale-changed";
const ANIMATION_EVENT = "aevora::dock-animation-changed";
const STACK_WINDOWS_EVENT = "aevora::dock-stack-windows-changed";

let value = $state(normalizeDockWidth(localStorage.getItem(DOCK_WIDTH_STORAGE_KEY) ?? DEFAULT_DOCK_WIDTH_PERCENT));
let maxVisible = $state(readPersistedMaxVisible(localStorage.getItem(DOCK_MAX_VISIBLE_STORAGE_KEY)));
let hoverScale = $state(readPersistedHoverScale(localStorage.getItem(DOCK_HOVER_SCALE_STORAGE_KEY)));
let animationMode = $state<DockAnimationMode>(readPersistedAnimationMode(localStorage.getItem(DOCK_ANIMATION_STORAGE_KEY)));
let stackWindows = $state(readPersistedBoolean(localStorage.getItem(DOCK_STACK_WINDOWS_STORAGE_KEY), false));

export const dockCapacity = {
  get percent() {
    return value;
  },
  get maxVisible() {
    return maxVisible;
  },
  get hoverScale() {
    return hoverScale;
  },
  get animationMode() {
    return animationMode;
  },
  get animationDurationMs() {
    return animationDurationMs(animationMode);
  },
  get stackWindows() {
    return stackWindows;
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
  setHoverScale(scale: number) {
    hoverScale = readPersistedHoverScale(serializeHoverScale(scale));
    localStorage.setItem(DOCK_HOVER_SCALE_STORAGE_KEY, serializeHoverScale(hoverScale));
    void emit(HOVER_SCALE_EVENT, hoverScale);
  },
  setAnimationMode(mode: DockAnimationMode | string) {
    animationMode = normalizeAnimationMode(mode);
    localStorage.setItem(DOCK_ANIMATION_STORAGE_KEY, animationMode);
    void emit(ANIMATION_EVENT, animationMode);
  },
  setStackWindows(enabled: boolean) {
    stackWindows = !!enabled;
    localStorage.setItem(DOCK_STACK_WINDOWS_STORAGE_KEY, serializeBoolean(stackWindows));
    void emit(STACK_WINDOWS_EVENT, stackWindows);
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

void listen<number>(HOVER_SCALE_EVENT, ({ payload }) => {
  hoverScale = readPersistedHoverScale(serializeHoverScale(payload));
  localStorage.setItem(DOCK_HOVER_SCALE_STORAGE_KEY, serializeHoverScale(hoverScale));
});

void listen<string>(ANIMATION_EVENT, ({ payload }) => {
  animationMode = normalizeAnimationMode(payload);
  localStorage.setItem(DOCK_ANIMATION_STORAGE_KEY, animationMode);
});

void listen<boolean>(STACK_WINDOWS_EVENT, ({ payload }) => {
  stackWindows = !!payload;
  localStorage.setItem(DOCK_STACK_WINDOWS_STORAGE_KEY, serializeBoolean(stackWindows));
});
