import { advanceTimer, durations, type Mode, restoreTimer } from "../model.ts";
import { bindStore, initDesktop, onNewDay, readError, readObject } from "../shared.ts";

const widget = await initDesktop("focus");
const file = "focus.json";
const status = document.getElementById("focus-status")!;
const time = document.getElementById("focus-time")!;
const toggle = document.getElementById("focus-toggle")!;
const reset = document.getElementById("focus-reset")!;
const buttons = { focus: document.getElementById("mode-focus")!, break: document.getElementById("mode-break")! };
const sub = document.getElementById("focus-sub")!;
const saved = document.querySelector<HTMLButtonElement>("#focus-save")!;

function setup(data: Record<string, unknown> | null) {
  const state = restoreTimer(data ?? { mode: "focus" }, Date.now());
  const store = bindStore(file, () => ({ ...data, ...state }), saved);
  let tick: number | undefined;

  function render() {
    const { mode, remaining, endAt, sessions } = state;
    const running = endAt !== null;
    const seconds = Math.ceil(remaining);
    const label = mode === "focus" ? "专注" : "休息";
    time.textContent = [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
    status.textContent = running ? label + "中" : remaining < durations[mode] ? "已暂停" : label;
    toggle.textContent = running ? "暂停" : remaining < durations[mode] ? "继续" : "开始";
    for (const [key, button] of Object.entries(buttons)) {
      button.classList.toggle("active", key === mode);
      button.setAttribute("aria-pressed", String(key === mode));
    }
    sub.textContent = `今日完成 ${sessions} 个专注`;
    document.title = running ? `${time.textContent} · ${label}` : "专注计时";
    if (running && tick === undefined) tick = window.setInterval(update, 1000);
    if (!running) {
      window.clearInterval(tick);
      tick = undefined;
    }
  }

  function update() {
    const running = state.endAt !== null;
    if (advanceTimer(state, Date.now())) store.save();
    render();
    if (running && state.endAt === null) status.textContent = state.mode === "break" ? "专注完成" : "休息结束";
  }
  function restart(mode: Mode) {
    state.mode = mode;
    state.endAt = null;
    state.remaining = durations[mode];
    render();
    store.save();
  }
  toggle.onclick = () => {
    const wasRunning = state.endAt !== null;
    update();
    if (wasRunning && state.endAt === null) return;
    state.endAt = wasRunning ? null : Date.now() + Math.round(state.remaining * 1000);
    render();
    store.save();
  };
  reset.onclick = () => restart(state.mode);
  buttons.focus.onclick = () => { if (state.mode !== "focus") restart("focus"); };
  buttons.break.onclick = () => { if (state.mode !== "break") restart("break"); };
  update();
  if (data && !data.day) store.save();
  onNewDay(update);
}

try {
  setup(await readObject(file));
} catch (error) {
  document.querySelectorAll<HTMLButtonElement>("button").forEach((button) => button.disabled = true);
  status.textContent = "未加载";
  readError(saved, error);
}
await widget.ready();
