export type Card = "calendar" | "focus" | "performance" | "notes" | "todo";

// Keep the original slots on large desktops. Only compress the gaps on
// smaller work areas. The host still applies user layout overrides last.
export function cardRect(card: Card, screen: {
  availWidth: number;
  availHeight: number;
  availLeft?: number;
  availTop?: number;
}, dpr: number) {
  const w = screen.availWidth || 1600;
  const h = screen.availHeight || 900;
  const wide = w >= 892;
  const gap = 12;
  const right = Math.max(gap, w - 328);
  const column = Math.max(gap, Math.min(900, right - 264 - gap));
  const left = wide ? Math.max(gap, Math.min(520, column - 264 - gap)) : column;
  const top = Math.max(gap, Math.min(118, h - 536));
  const middle = wide ? Math.max(gap, Math.min(248, h - 420)) : gap;
  const cards = {
    notes: [right, top, 300, 236],
    todo: [right, top + 274, 300, 250],
    calendar: [left, wide ? middle : 412, 264, wide ? 248 : Math.min(248, Math.max(184, h - 412))],
    performance: [column, middle, 264, 190],
    focus: [column, middle + (wide ? 222 : 202), 264, 186],
  } as const;
  const [x, y, width, height] = cards[card];
  const l = (screen.availLeft ?? 0) + Math.max(0, Math.min(x, w - width));
  const t = Math.max(screen.availTop ?? 0, Math.min(y, (screen.availTop ?? 0) + h - height));
  return {
    left: Math.round(l * dpr), top: Math.round(t * dpr),
    right: Math.round((l + Math.min(w, width)) * dpr), bottom: Math.round((t + Math.min(h, height)) * dpr),
  };
}

export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export function monthDays(year: number, month: number) {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, i - offset + 1));
}

export function objectValue(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export function readTodos(data: Record<string, unknown>): TodoItem[] {
  if (!Array.isArray(data.items)) throw new Error("Invalid task list");
  const ids = new Set<string>();
  return data.items.map((item) => {
    if (!objectValue(item) || typeof item.text !== "string") throw new Error("Invalid task");
    const id = typeof item.id === "string" && item.id && !ids.has(item.id) ? item.id : crypto.randomUUID();
    ids.add(id);
    return { ...item, id, text: item.text, done: item.done === true };
  });
}

export type Mode = "focus" | "break";
export const durations = { focus: 1500, break: 300 };
export interface TimerState {
  mode: Mode;
  day: string;
  sessions: number;
  remaining: number;
  endAt: number | null;
}

export function restoreTimer(data: Record<string, unknown>, now: number): TimerState {
  const { mode, sessions = 0, endAt = null } = data;
  if ((mode !== "focus" && mode !== "break") || typeof sessions !== "number" || !Number.isFinite(sessions)
    || (endAt !== null && (typeof endAt !== "number" || !Number.isFinite(endAt)))) {
    throw new Error("Invalid timer data");
  }
  return {
    mode,
    sessions: Math.max(0, Math.floor(sessions)),
    day: typeof data.day === "string" ? data.day : localDay(new Date(now)),
    remaining: typeof data.remaining === "number" && data.remaining > 0
      ? Math.min(durations[mode], data.remaining) : durations[mode],
    endAt,
  };
}

// Count a finished session on its actual local completion date, even after sleep.
// A stored deadline replaces per-second writes. A break never starts by itself.
export function advanceTimer(timer: TimerState, now: number) {
  const today = localDay(new Date(now));
  const rollover = timer.day !== today;
  if (rollover) {
    timer.day = today;
    timer.sessions = 0;
  }
  if (timer.endAt === null) return rollover;
  timer.remaining = Math.min(durations[timer.mode], (timer.endAt - now) / 1000);
  if (timer.remaining > 0) return rollover;
  if (timer.mode === "focus" && localDay(new Date(timer.endAt)) === today) timer.sessions++;
  timer.mode = timer.mode === "focus" ? "break" : "focus";
  timer.remaining = durations[timer.mode];
  timer.endAt = null;
  return true;
}

export function cpuSummary(cores: Array<{ usage: number; frequency: number }>) {
  const valid = cores.filter((core) => Number.isFinite(core.usage) && core.usage >= 0);
  if (!valid.length) return null;
  const usage = valid.reduce((n, c) => n + Math.min(100, c.usage), 0) / valid.length;
  const frequencies = valid.map((core) => core.frequency).filter((hz) => Number.isFinite(hz) && hz > 0);
  const mhz = frequencies.length ? frequencies.reduce((n, f) => n + f, 0) / frequencies.length : 0;
  return { usage, mhz, count: valid.length };
}

export function memorySummary(memory: { total: number; free: number } | null) {
  if (!memory) return null;
  const { total, free } = memory;
  if (!Number.isFinite(total) || !Number.isFinite(free) || total <= 0 || free < 0 || free > total) return null;
  return { usage: 100 * (total - free) / total, used: total - free, total };
}
