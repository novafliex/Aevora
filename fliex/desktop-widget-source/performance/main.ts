import {
  invoke,
  SeelenCommand,
  SeelenEvent,
  subscribe,
  Widget,
} from "@seelen-ui/lib";

const widget = Widget.self;
await widget.init({ saveAndRestoreLastRect: false, useThemes: false });

async function applyGlass(): Promise<void> {
  try {
    const raw = (await (invoke as any)("aevora_appearance_get")) as string;
    const data = JSON.parse(raw);
    const opacity = Math.min(100, Math.max(40, Number(data.glassOpacity ?? 100)));
    document.documentElement.style.setProperty("--aevora-glass", (opacity / 100).toFixed(3));
  } catch {
    // appearance service unavailable: keep the default glass look
  }
}

await applyGlass();

const DEFAULT_WIDTH = 264;
const DEFAULT_HEIGHT = 190;

interface CoreInfo {
  name?: string;
  brand?: string;
  usage?: number;
  frequency?: number;
}

interface MemoryInfo {
  total?: number;
  free?: number;
  swapTotal?: number;
  swapFree?: number;
  swap_total?: number;
  swap_free?: number;
}

const cpuVal = document.getElementById("perf-cpu-val");
const cpuBar = document.getElementById("perf-cpu-bar");
const cpuSub = document.getElementById("perf-cpu-sub");
const memVal = document.getElementById("perf-mem-val");
const memBar = document.getElementById("perf-mem-bar");
const memSub = document.getElementById("perf-mem-sub");
const statusEl = document.getElementById("perf-status");

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function defaultRect() {
  const screenAny = window.screen as Screen & { availLeft?: number };
  const dpr = window.devicePixelRatio || 1;
  const availLeft = screenAny.availLeft ?? 0;
  // Same row as the calendar slot but in the next free column (calendar ends at 784 logical,
  // notes start at ~1380 logical); fixed logical top avoids the screen.availTop startup race.
  const left = availLeft + 900;
  const top = 248;
  return {
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + DEFAULT_WIDTH) * dpr),
    bottom: Math.round((top + DEFAULT_HEIGHT) * dpr),
  };
}

function updateCores(cores: CoreInfo[]): void {
  const list = Array.isArray(cores) ? cores : [];
  if (list.length === 0) {
    if (cpuSub) cpuSub.textContent = "无 CPU 数据";
    return;
  }
  let usageSum = 0;
  let freqSum = 0;
  let hasFreq = false;
  for (const core of list) {
    usageSum += Number(core.usage) || 0;
    const freq = Number(core.frequency) || 0;
    if (freq > 0) {
      freqSum += freq;
      hasFreq = true;
    }
  }
  const usage = clampPercent(usageSum / list.length);
  if (cpuVal) cpuVal.textContent = `${Math.round(usage)}%`;
  if (cpuBar) cpuBar.style.width = `${usage.toFixed(1)}%`;
  if (cpuSub) {
    const count = list.length;
    const freq = hasFreq ? freqSum / count : 0;
    // sysinfo reports frequency in MHz.
    const freqText = freq > 0 ? ` · ${(freq >= 1000 ? freq / 1000 : freq).toFixed(1)} ${freq >= 1000 ? "GHz" : "MHz"}` : "";
    cpuSub.textContent = `${count} 核心${freqText}`;
  }
}

function updateMemory(memory: MemoryInfo): void {
  const total = Number(memory?.total) || 0;
  const free = Number(memory?.free) || 0;
  if (total <= 0) {
    if (memSub) memSub.textContent = "无内存数据";
    return;
  }
  const used = Math.max(0, total - free);
  const percent = clampPercent((used / total) * 100);
  if (memVal) memVal.textContent = `${percent.toFixed(0)}%`;
  if (memBar) memBar.style.width = `${percent.toFixed(1)}%`;
  const gb = (bytes: number) => (bytes / 1024 / 1024 / 1024).toFixed(1);
  if (memSub) memSub.textContent = `${gb(used)} / ${gb(total)} GB`;
}

async function refresh(): Promise<void> {
  try {
    const [cores, memory] = await Promise.all([
      invoke(SeelenCommand.GetSystemCores) as Promise<CoreInfo[]>,
      invoke(SeelenCommand.GetSystemMemory) as Promise<MemoryInfo>,
    ]);
    updateCores(cores);
    updateMemory(memory);
    if (statusEl) statusEl.textContent = "实时";
  } catch (error) {
    console.warn("performance: failed to read system info", error);
    if (statusEl) statusEl.textContent = "不可用";
  }
}

let refreshTimer: number | undefined;
function scheduleRefresh(): void {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void refresh(), 120);
}

// Subscribe before the first read so an update arriving during initialization is not lost.
subscribe(SeelenEvent.SystemCoresChanged, (event) => {
  updateCores((event as any).payload ?? []);
});
subscribe(SeelenEvent.SystemMemoryChanged, (event) => {
  updateMemory((event as any).payload ?? {});
});

await refresh();
await widget.setPosition(defaultRect());
await widget.ready();
// Guard against missing push events (e.g. backend poll paused): refresh slowly only while visible.
window.setInterval(() => {
  if (document.visibilityState === "visible") scheduleRefresh();
}, 15000);
