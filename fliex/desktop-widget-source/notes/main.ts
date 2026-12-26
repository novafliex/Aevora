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

const FILE = "notes.json";
const DEFAULT_WIDTH = 300;
const DEFAULT_HEIGHT = 236;

interface NotesState {
  title: string;
  body: string;
}

const state: NotesState = { title: "便签", body: "" };

const root = document.getElementById("notes-root");
const titleInput = document.getElementById("note-title") as HTMLInputElement | null;
const bodyInput = document.getElementById("note-body") as HTMLTextAreaElement | null;
const statusEl = document.getElementById("note-status");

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
  const top = 118;
  return {
    left: Math.round(left * dpr),
    top: Math.round(top * dpr),
    right: Math.round((left + DEFAULT_WIDTH) * dpr),
    bottom: Math.round((top + DEFAULT_HEIGHT) * dpr),
  };
}

async function loadState(): Promise<void> {
  try {
    const raw = (await invoke(SeelenCommand.ReadFile, { filename: FILE })) as string;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.title = typeof parsed.title === "string" && parsed.title ? parsed.title : "便签";
      state.body = typeof parsed.body === "string" ? parsed.body : "";
    }
  } catch {
    // First run: no data file yet.
  }
  if (titleInput) titleInput.value = state.title;
  if (bodyInput) bodyInput.value = state.body;
  setStatus("已保存");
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
      content: JSON.stringify(state),
    });
    setStatus("已保存");
  } catch (error) {
    console.warn("notes: failed to save", error);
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
  saveTimer = window.setTimeout(() => void saveNow(), 420);
}

let interactive = false;
async function setInteractive(active: boolean, requestFocus = false): Promise<void> {
  if (interactive === active) {
    if (active && requestFocus) {
      try {
        await widget.window.setFocusable(true);
        await invoke(SeelenCommand.RequestFocus);
      } catch (error) {
        console.warn("notes: focus request failed", error);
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
    console.warn("notes: focus switch failed", error);
  }
}

function bindInputs(): void {
  if (titleInput) {
    titleInput.addEventListener("input", () => {
      state.title = titleInput.value || "便签";
      scheduleSave();
    });
    titleInput.addEventListener("blur", () => void saveNow());
  }
  if (bodyInput) {
    bodyInput.addEventListener("input", () => {
      state.body = bodyInput.value;
      scheduleSave();
    });
    bodyInput.addEventListener("blur", () => void saveNow());
  }

  // Make the window activatable while the pointer is over it, so a single click can focus
  // the inputs without stealing focus on hover or at startup.
  root?.addEventListener("pointerenter", () => void setInteractive(true));
  root?.addEventListener("pointerleave", () => {
    const active = document.activeElement;
    if (active !== titleInput && active !== bodyInput) void setInteractive(false);
  });

  root?.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement | null;
    void (async () => {
      await setInteractive(true, true);
      if (target === titleInput) titleInput?.focus();
      else if (target === bodyInput) bodyInput?.focus();
    })();
  });

  const release = (): void => {
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active !== titleInput && active !== bodyInput) {
        void setInteractive(false);
      }
    }, 80);
  };
  titleInput?.addEventListener("blur", release);
  bodyInput?.addEventListener("blur", release);

  window.addEventListener("pagehide", () => {
    if (saveTimer !== undefined) void saveNow();
  });
}

await loadState();
await widget.setPosition(defaultRect());
await widget.ready();

bindInputs();
