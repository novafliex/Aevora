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

const FILE = "todo.json";
const DEFAULT_WIDTH = 300;
const DEFAULT_HEIGHT = 250;

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

let items: TodoItem[] = [];
let interactive = false;

const root = document.getElementById("todo-root");
const listEl = document.getElementById("todo-list");
const inputEl = document.getElementById("todo-input") as HTMLInputElement | null;
const addBtn = document.getElementById("todo-add-btn");
const countEl = document.getElementById("todo-count");
const statusEl = document.getElementById("todo-status");

function setStatus(text: string): void {
  if (statusEl) statusEl.textContent = text;
}

function defaultRect() {
  const screenAny = window.screen as Screen & { availLeft?: number };
  const dpr = window.devicePixelRatio || 1;
  const availLeft = screenAny.availLeft ?? 0;
  const availWidth = screenAny.availWidth || 1600;
  const left = availLeft + Math.max(8, availWidth - DEFAULT_WIDTH - 28);
  // Fixed logical top: screen.availTop changes between startup and later reloads
  // (app bar reservation timing), which would make the card jump by the toolbar height.
  const top = 118 + DEFAULT_HEIGHT + 24;
  return {
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + DEFAULT_WIDTH) * dpr),
    bottom: Math.round((top + DEFAULT_HEIGHT) * dpr),
  };
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

let saveTimer: number | undefined;
let saving = false;
let saveAgain = false;

async function saveNow(): Promise<void> {
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  setStatus("保存中…");
  try {
    await invoke(SeelenCommand.WriteFile, {
      filename: FILE,
      content: JSON.stringify({ items }),
    });
    setStatus("已保存");
  } catch (error) {
    console.warn("todo: failed to save", error);
    setStatus("保存失败");
  } finally {
    saving = false;
    if (saveAgain) {
      saveAgain = false;
      void saveNow();
    }
  }
}

function scheduleSave(): void {
  setStatus("保存中…");
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveNow(), 350);
}

async function loadState(): Promise<void> {
  try {
    const raw = (await invoke(SeelenCommand.ReadFile, { filename: FILE })) as string;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) {
      items = parsed.items
        .filter((entry: any) => entry && typeof entry.text === "string")
        .map((entry: any) => ({
          id: typeof entry.id === "string" && entry.id ? entry.id : newId(),
          text: String(entry.text).slice(0, 240),
          done: entry.done === true,
        }));
    }
  } catch {
    // First run: no data file yet.
  }
  render();
  setStatus("已保存");
}

function updateCount(): void {
  const remaining = items.filter((item) => !item.done).length;
  if (countEl) {
    countEl.textContent = items.length === 0 ? "0 项" : `${items.length - remaining}/${items.length}`;
  }
}

function render(): void {
  if (!listEl) return;
  listEl.textContent = "";
  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "todo-empty";
    empty.textContent = "暂无待办，添加一项吧";
    listEl.appendChild(empty);
    updateCount();
    return;
  }

  for (const item of items) {
    const row = document.createElement("div");
    row.className = item.done ? "todo-item done" : "todo-item";

    const check = document.createElement("button");
    check.type = "button";
    check.className = "todo-check";
    check.textContent = item.done ? "✓" : "";
    check.setAttribute("aria-label", item.done ? "标记为未完成" : "标记为已完成");
    check.addEventListener("click", (event) => {
      event.stopPropagation();
      item.done = !item.done;
      render();
      scheduleSave();
    });

    const text = document.createElement("span");
    text.className = "todo-text";
    text.textContent = item.text;
    text.addEventListener("click", () => {
      item.done = !item.done;
      render();
      scheduleSave();
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "todo-del";
    del.textContent = "×";
    del.setAttribute("aria-label", "删除待办");
    del.addEventListener("click", (event) => {
      event.stopPropagation();
      items = items.filter((entry) => entry.id !== item.id);
      render();
      scheduleSave();
    });

    row.append(check, text, del);
    listEl.appendChild(row);
  }
  updateCount();
}

function addItem(): void {
  const value = (inputEl?.value || "").trim();
  if (!value) return;
  items.push({ id: newId(), text: value.slice(0, 240), done: false });
  if (inputEl) inputEl.value = "";
  render();
  scheduleSave();
  // keep list scrolled to the newest item
  if (listEl) listEl.scrollTop = listEl.scrollHeight;
}

async function setInteractive(active: boolean, requestFocus = false): Promise<void> {
  if (interactive === active) {
    if (active && requestFocus) {
      try {
        await widget.window.setFocusable(true);
        await invoke(SeelenCommand.RequestFocus);
      } catch (error) {
        console.warn("todo: focus request failed", error);
      }
    }
    return;
  }
  interactive = active;
  try {
    await widget.window.setFocusable(active);
    if (active && requestFocus) {
      await invoke(SeelenCommand.RequestFocus);
    }
  } catch (error) {
    console.warn("todo: focus switch failed", error);
  }
}

function bindEvents(): void {
  addBtn?.addEventListener("click", addItem);
  inputEl?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addItem();
    }
  });
  inputEl?.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (document.activeElement !== inputEl) void setInteractive(false);
    }, 80);
  });

  root?.addEventListener("pointerenter", () => void setInteractive(true));
  root?.addEventListener("pointerleave", () => {
    if (document.activeElement !== inputEl) void setInteractive(false);
  });
  root?.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement | null;
    const onInput = target === inputEl;
    void (async () => {
      await setInteractive(true, onInput);
      if (onInput) inputEl?.focus();
    })();
  });

  window.addEventListener("pagehide", () => {
    if (saveTimer !== undefined) void saveNow();
  });
}

await loadState();
await widget.setPosition(defaultRect());
await widget.ready();
bindEvents();
