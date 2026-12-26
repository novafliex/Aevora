import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";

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

const FILE = "focus.json";
const DEFAULT_WIDTH = 264;
const DEFAULT_HEIGHT = 186;
const DURATIONS = { focus: 25 * 60, break: 5 * 60 } as const;
type Mode = keyof typeof DURATIONS;

let mode: Mode = "focus";
let remaining = DURATIONS.focus;
let running = false;
let sessions = 0;
let endAt = 0;
let ticker: number | undefined;

const statusEl = document.getElementById("focus-status");
const timeEl = document.getElementById("focus-time");
const toggleBtn = document.getElementById("focus-toggle");
const resetBtn = document.getElementById("focus-reset");
const focusModeBtn = document.getElementById("mode-focus");
const breakModeBtn = document.getElementById("mode-break");
const subEl = document.getElementById("focus-sub");

function defaultRect() {
  const screenAny = window.screen as Screen & { availLeft?: number };
  const dpr = window.devicePixelRatio || 1;
  const availLeft = screenAny.availLeft ?? 0;
  // Below the performance slot (top 248 + height 190) in the same column; fixed logical top
  // avoids the screen.availTop startup race.
  const left = availLeft + 900;
  const top = 470;
  return {
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + DEFAULT_WIDTH) * dpr),
    bottom: Math.round((top + DEFAULT_HEIGHT) * dpr),
  };
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

let saveTimer: number | undefined;
function saveState(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void (invoke(SeelenCommand.WriteFile, {
      filename: FILE,
      content: JSON.stringify({ mode, sessions }),
    }) as Promise<void>).catch(() => {});
  }, 200);
}

async function loadState(): Promise<void> {
  try {
    const raw = (await invoke(SeelenCommand.ReadFile, { filename: FILE })) as string;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.mode === "focus" || parsed.mode === "break")) {
      mode = parsed.mode;
    }
    if (parsed && Number.isFinite(parsed.sessions)) {
      sessions = Math.max(0, Math.floor(parsed.sessions));
    }
  } catch {
    // First run: no data file yet.
  }
}

function render(): void {
  const label = mode === "focus" ? "专注" : "休息";
  if (statusEl) statusEl.textContent = running ? `${label}中` : label;
  if (timeEl) timeEl.textContent = formatTime(remaining);
  if (toggleBtn) toggleBtn.textContent = running ? "暂停" : remaining < DURATIONS[mode] ? "继续" : "开始";
  if (focusModeBtn) focusModeBtn.classList.toggle("active", mode === "focus");
  if (breakModeBtn) breakModeBtn.classList.toggle("active", mode === "break");
  if (subEl) subEl.textContent = `今日完成 ${sessions} 个专注`;
  document.title = running ? `${formatTime(remaining)} · ${label}` : "专注计时";
}

function stopTicker(): void {
  if (ticker !== undefined) {
    window.clearInterval(ticker);
    ticker = undefined;
  }
}

function startTicker(): void {
  stopTicker();
  endAt = Date.now() + remaining * 1000;
  ticker = window.setInterval(() => {
    remaining = Math.max(0, (endAt - Date.now()) / 1000);
    if (remaining <= 0) {
      complete();
      return;
    }
    // The widget displays whole seconds; a 1 s tick is enough and avoids 4x DOM/wakeup churn.
    render();
  }, 1000);
}

function complete(): void {
  stopTicker();
  running = false;
  if (mode === "focus") {
    sessions += 1;
    mode = "break";
    remaining = DURATIONS.break;
  } else {
    mode = "focus";
    remaining = DURATIONS.focus;
  }
  render();
  void saveState();
}

function toggleRunning(): void {
  if (running) {
    running = false;
    stopTicker();
  } else {
    running = true;
    startTicker();
  }
  render();
}

function resetTimer(): void {
  running = false;
  stopTicker();
  remaining = DURATIONS[mode];
  render();
}

function switchMode(next: Mode): void {
  if (mode === next && !running) return;
  mode = next;
  running = false;
  stopTicker();
  remaining = DURATIONS[mode];
  render();
  void saveState();
}

focusModeBtn?.addEventListener("click", () => switchMode("focus"));
breakModeBtn?.addEventListener("click", () => switchMode("break"));
toggleBtn?.addEventListener("click", toggleRunning);
resetBtn?.addEventListener("click", resetTimer);

await loadState();
render();
await widget.setPosition(defaultRect());
await widget.ready();
