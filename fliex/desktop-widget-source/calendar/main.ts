import { invoke, Widget } from "@seelen-ui/lib";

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
const DEFAULT_HEIGHT = 248;
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

const monthEl = document.getElementById("cal-month");
const weekdaysEl = document.getElementById("cal-weekdays");
const gridEl = document.getElementById("cal-grid");
const prevBtn = document.getElementById("cal-prev");
const nextBtn = document.getElementById("cal-next");
const todayBtn = document.getElementById("cal-today");

function defaultRect() {
  const screenAny = window.screen as Screen & { availLeft?: number };
  const dpr = window.devicePixelRatio || 1;
  const availLeft = screenAny.availLeft ?? 0;
  // Fixed logical top: screen.availTop changes between startup and later reloads
  // (app bar reservation timing), which would make the card jump by the toolbar height.
  const left = availLeft + 520;
  const top = 248;
  return {
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + DEFAULT_WIDTH) * dpr),
    bottom: Math.round((top + DEFAULT_HEIGHT) * dpr),
  };
}

const now = new Date();
let viewYear = now.getFullYear();
let viewMonth = now.getMonth();

if (weekdaysEl) {
  weekdaysEl.innerHTML = WEEKDAYS.map((name) => `<span>${name}</span>`).join("");
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function render(): void {
  const today = new Date();
  if (monthEl) monthEl.textContent = `${viewYear}年${viewMonth + 1}月`;
  if (!gridEl) return;

  const first = new Date(viewYear, viewMonth, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const start = new Date(viewYear, viewMonth, 1 - offset);
  const cells: string[] = [];

  for (let index = 0; index < 42; index++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const inMonth = date.getMonth() === viewMonth;
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const classes = ["cal-day"];
    if (!inMonth) classes.push("muted");
    if (weekend) classes.push("weekend");
    if (sameDay(date, today)) classes.push("today");
    cells.push(`<span class="${classes.join(" ")}">${date.getDate()}</span>`);
  }
  gridEl.innerHTML = cells.join("");
}

function shiftMonth(delta: number): void {
  const next = new Date(viewYear, viewMonth + delta, 1);
  viewYear = next.getFullYear();
  viewMonth = next.getMonth();
  render();
}

prevBtn?.addEventListener("click", () => shiftMonth(-1));
nextBtn?.addEventListener("click", () => shiftMonth(1));
todayBtn?.addEventListener("click", () => {
  const current = new Date();
  viewYear = current.getFullYear();
  viewMonth = current.getMonth();
  render();
});

render();
await widget.setPosition(defaultRect());
await widget.ready();
