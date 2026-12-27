import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
import { type Card, cardRect, objectValue } from "./model.ts";

export async function initDesktop(card: Card) {
  const widget = Widget.self;
  await widget.init({ saveAndRestoreLastRect: false, useThemes: false });
  try {
    const { glassOpacity } = JSON.parse(await invoke(SeelenCommand.AevoraAppearanceGet));
    if (Number.isFinite(glassOpacity)) {
      const opacity = Math.min(100, Math.max(40, glassOpacity)) / 100;
      document.documentElement.style.setProperty("--aevora-glass", opacity.toFixed(3));
    }
  } catch {
    // The default CSS glass surface is usable when appearance preferences are unavailable.
  }
  await widget.setPosition(cardRect(card, window.screen, window.devicePixelRatio || 1));
  return widget;
}

export function onNewDay(refresh: () => void) {
  let timer: number;
  function reschedule() {
    window.clearTimeout(timer);
    const next = new Date();
    next.setHours(24, 0, 0, 50);
    timer = window.setTimeout(() => { refresh(); reschedule(); }, Math.max(1, next.getTime() - Date.now()));
  }
  reschedule();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { refresh(); reschedule(); }
  });
  window.addEventListener("focus", refresh);
}

// Only an absent file means first run. Fail closed on damaged data or denied reads.
export async function readObject(filename: string) {
  const raw = await invoke(SeelenCommand.ReadFileIfExists, { filename });
  if (raw == null) return null;
  const value: unknown = JSON.parse(raw);
  if (!objectValue(value)) throw new Error("Invalid widget data");
  return value;
}

export function bindEditor(root: HTMLElement) {
  const widget = Widget.self;
  const isInput = (el: EventTarget | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
  const focusable = (enabled: boolean) => widget.window.setFocusable(enabled).catch(console.warn);
  root.addEventListener("pointerenter", () => void focusable(true));
  root.addEventListener("pointerdown", async ({ target }) => {
    if (!isInput(target)) return;
    await focusable(true);
    await widget.focus();
    if (target.isConnected) target.focus();
  });
  const release = () => {
    if (!root.matches(":hover") && !isInput(document.activeElement)) void focusable(false);
  };
  root.addEventListener("pointerleave", release);
  root.addEventListener("focusout", () => window.setTimeout(release, 80));
}

export function bindStore(filename: string, snapshot: () => unknown, status: HTMLButtonElement) {
  let timer: number | undefined;
  let dirty = false;
  let saving = false;

  function message(text: string, retry = false) {
    status.textContent = text;
    status.disabled = !retry;
  }

  async function flush() {
    window.clearTimeout(timer);
    if (saving || !dirty) return;
    saving = true;
    message("保存中…");
    try {
      do {
        dirty = false;
        await invoke(SeelenCommand.WriteFile, { filename, content: JSON.stringify(snapshot()) });
      } while (dirty);
      message("已保存");
    } catch (error) {
      console.warn(filename, error);
      dirty = true;
      message("保存失败 · 重试", true);
    } finally {
      saving = false;
    }
  }

  status.addEventListener("click", flush);
  window.addEventListener("blur", flush);
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) void flush(); });
  return {
    flush,
    save(delay = 0) {
      dirty = true;
      message("保存中…");
      window.clearTimeout(timer);
      if (delay) timer = window.setTimeout(flush, delay);
      else void flush();
    },
  };
}

export function readError(status: HTMLButtonElement, error: unknown) {
  console.warn("Could not read widget data", error);
  status.textContent = "读取失败 · 重试";
  status.disabled = false;
  status.title = "原文件已保留，点击重新读取";
  status.onclick = () => location.reload();
}
