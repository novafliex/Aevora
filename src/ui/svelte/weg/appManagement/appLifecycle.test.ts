import assert from "node:assert";
import { test } from "node:test";
import "./test-loader.mjs";
const { isLaunchPending, launchOrActivate, TRAY_SETTLE_MS } = await import("./launchOrActivate.ts");
import type { SysTrayIcon, UserAppWindow } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

const { calls, reset, defaultInvoke, setInvokeOverride } = (await import("@seelen-ui/lib")) as unknown as {
  calls: Array<{ command: string; args?: Record<string, unknown> }>;
  reset: () => void;
  defaultInvoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  setInvokeOverride: (fn: ((command: string, args?: Record<string, unknown>) => Promise<unknown>) | null) => void;
};

const EXE = "C:\\Program Files\\Tencent\\Weixin\\Weixin.exe";

function item(id: string, partial: Partial<AppOrFileWegItem> = {}): AppOrFileWegItem {
  return {
    id,
    type: "AppOrFile",
    displayName: "Weixin",
    umid: null,
    path: EXE,
    pinned: true,
    preventPinning: false,
    relaunch: null,
    ...partial,
  };
}

function icon(partial: Partial<SysTrayIcon> = {}): SysTrayIcon {
  return {
    sessionId: "weixin",
    executablePath: EXE,
    isVisible: true,
    isPromoted: false,
    tooltip: "Weixin",
    ...partial,
  } as SysTrayIcon;
}

function window(partial: Partial<UserAppWindow> = {}): UserAppWindow {
  return {
    id: "1_0_0",
    appName: "Weixin",
    title: "Weixin",
    umid: null,
    process: { id: 1, path: EXE },
    relaunch: null,
    isIconic: false,
    lastForegroundAt: 0,
    ...partial,
  } as UserAppWindow;
}

test("a tray click that restores no window must not freeze the dock for 15 seconds", async () => {
  reset();
  const app = item("ineffective-tray");
  const tray = [icon()];
  await launchOrActivate(app, [], tray);
  assert.equal(isLaunchPending(app), false);
  assert.equal(calls.some((c) => c.command === "tray_action"), true);

  reset();
  await new Promise((r) => setTimeout(r, TRAY_SETTLE_MS + 10));
  await launchOrActivate(app, [], tray);
  assert.equal(
    calls.filter((c) => c.command === "run").length,
    1,
    "a click after an ineffective tray activation must launch the application",
  );
});

test("rapid clicks during an in-flight tray activation coalesce into one reveal", async () => {
  reset();
  const app = item("inflight-tray");
  const tray = [icon()];
  const pending: Array<() => void> = [];
  // Hold the reveal IPC open to simulate a slow enumeration on a busy desktop.
  setInvokeOverride((command, args) => {
    if (command === "reveal") {
      return new Promise((resolve) =>
        pending.push(() => defaultInvoke(command, args).then(resolve)),
      );
    }
    return defaultInvoke(command, args);
  });
  try {
    const clicks = [
      launchOrActivate(app, [], tray),
      launchOrActivate(app, [], tray),
      launchOrActivate(app, [], tray),
    ];
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.filter((c) => c.command === "reveal").length, 1);
    pending.forEach((release) => release());
    await Promise.all(clicks);
  } finally {
    setInvokeOverride(null);
  }
});

test("a failed reveal/tray IPC releases the launch guard so the next click can launch", async () => {
  reset();
  const app = item("failed-tray");
  setInvokeOverride((command, args) => {
    if (command === "tray_action") return Promise.reject(new Error("tray owner busy"));
    return defaultInvoke(command, args);
  });
  try {
    await launchOrActivate(app, [], [icon()]);
  } finally {
    setInvokeOverride(null);
  }
  assert.equal(isLaunchPending(app), false);
  reset();
  await new Promise((r) => setTimeout(r, TRAY_SETTLE_MS + 10));
  await launchOrActivate(app, [], [icon()]);
  assert.equal(calls.filter((c) => c.command === "run").length, 1);
});

test("multiple tray icons of one app select the visible promoted owner instead of doing nothing", async () => {
  reset();
  const app = item("ambiguous-tray");
  const tray = [
    icon({ sessionId: "hidden-helper", isVisible: false, tooltip: "" }),
    icon({ sessionId: "main", isPromoted: true, tooltip: "Weixin" }),
  ];
  await launchOrActivate(app, [], tray);
  assert.deepEqual(calls.find((c) => c.command === "tray_action")?.args, {
    id: "main",
    action: "LeftClick",
  });
});

test("an active window is always activated instead of relaunching the application", async () => {
  reset();
  const app = item("existing-window");
  await launchOrActivate(app, [window()], [icon()]);
  assert.deepEqual(calls, [{ command: "toggle", args: { id: "1_0_0", wasFocused: false } }]);
});
