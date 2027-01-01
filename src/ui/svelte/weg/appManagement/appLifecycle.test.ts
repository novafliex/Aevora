import assert from "node:assert";
import { test } from "node:test";
import "./test-loader.mjs";
const { isLaunchPending, launchOrActivate, observeDockWindows, TRAY_SETTLE_MS } = await import("./launchOrActivate.ts");
import type { SysTrayIcon, UserAppWindow } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

const { calls, reset, defaultInvoke, setInvokeOverride } = (await import("@seelen-ui/lib")) as unknown as {
  calls: Array<{ command: string; args?: Record<string, unknown> }>;
  reset: () => void;
  defaultInvoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  setInvokeOverride: (fn: ((command: string, args?: Record<string, unknown>) => Promise<unknown>) | null) => void;
};

const EXE = "C:\\Program Files\\Tencent\\Weixin\\Weixin.exe";
const OWNER = "1a2b_4d2_1da223e15f1f34e";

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
    windowHandle: OWNER,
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

function activateWith(
  resolve: (args?: Record<string, unknown>) => Promise<unknown>,
): void {
  setInvokeOverride((command, args) => {
    if (command === "resolve_activation") return resolve(args);
    return defaultInvoke(command, args);
  });
}

function captureInfo(): { entries: Array<Record<string, unknown>>; restore: () => void } {
  const original = console.info;
  const entries: Array<Record<string, unknown>> = [];
  console.info = (message?: unknown) => {
    if (typeof message === "string" && message.startsWith("[dock.activation] ")) {
      entries.push(JSON.parse(message.slice("[dock.activation] ".length)));
    }
  };
  return { entries, restore: () => { console.info = original; } };
}

test("a tray resident with a hidden window is revealed through the native resolver and never cold launched", async () => {
  reset();
  const app = item("hidden-window");
  const tray = [icon()];
  activateWith(() => Promise.resolve({ kind: "revealed", id: OWNER }));
  try {
    await launchOrActivate(app, [], tray);
  } finally {
    setInvokeOverride(null);
  }
  const resolve = calls.find((call) => call.command === "resolve_activation");
  assert.ok(resolve, "the native resolver must reconcile the hidden window");
  assert.equal((resolve.args?.tray as SysTrayIcon[])[0]?.windowHandle, OWNER);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.equal(isLaunchPending(app), false);
});

test("a windowless tray-only app activates through its tray owner instead of launching a new process", async () => {
  reset();
  const app = item("tray-only");
  const tray = [icon()];
  activateWith(() => Promise.resolve({ kind: "tray", icons: tray }));
  try {
    await launchOrActivate(app, [], tray);
  } finally {
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.deepEqual(calls.find((call) => call.command === "tray_action")?.args, {
    id: "weixin",
    action: "LeftClick",
  });
});

test("repeated clicks inside the 400ms settle window are debounced without duplicate activation or fallback", async () => {
  reset();
  const app = item("debounced");
  const tray = [icon()];
  let now = 1_000;
  const clock = () => now;
  activateWith(() => Promise.resolve({ kind: "tray", icons: tray }));
  const info = captureInfo();
  try {
    await launchOrActivate(app, [], tray, clock);
    assert.equal(calls.filter((call) => call.command === "tray_action").length, 1);

    now = 1_000 + TRAY_SETTLE_MS - 100;
    await launchOrActivate(app, [], tray, clock);
    await launchOrActivate(app, [], tray, clock);
    assert.equal(calls.filter((call) => call.command === "resolve_activation").length, 1);
    assert.equal(calls.filter((call) => call.command === "reveal").length, 1);
    assert.equal(calls.filter((call) => call.command === "tray_action").length, 1);
    assert.equal(calls.filter((call) => call.command === "run").length, 0);
    assert.equal(
      info.entries.filter((entry) => entry.branch === "settling").length,
      2,
      "each ignored click still records its own decision",
    );

    now = 1_000 + TRAY_SETTLE_MS + 1;
    await launchOrActivate(app, [], tray, clock);
    assert.equal(calls.filter((call) => call.command === "resolve_activation").length, 2);
    assert.equal(calls.filter((call) => call.command === "tray_action").length, 2);
    assert.equal(calls.filter((call) => call.command === "run").length, 0);
  } finally {
    info.restore();
    setInvokeOverride(null);
  }
});

test("a tray app whose activation is unresponsive still blocks native launch after the settle window", async () => {
  reset();
  const app = item("unresponsive-tray");
  const tray = [icon()];
  let now = 2_000;
  const clock = () => now;
  activateWith(() => Promise.resolve({ kind: "tray", icons: tray }));
  try {
    await launchOrActivate(app, [], tray, clock);
    // The app ignored the posted click and has not shown a window yet.
    now += TRAY_SETTLE_MS + 1;
    await launchOrActivate(app, [], tray, clock);
    now += TRAY_SETTLE_MS + 1;
    await launchOrActivate(app, [], tray, clock);
  } finally {
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "tray_action").length, 3);
  assert.equal(
    calls.filter((call) => call.command === "run").length,
    0,
    "an unresponsive resident app must not start a second instance or login flow",
  );
  assert.equal(isLaunchPending(app), false);
});

test("a failed tray IPC is fail-closed until the backend explicitly verifies absence", async () => {
  reset();
  const app = item("failed-tray");
  const tray = [icon()];
  let now = 3_000;
  const clock = () => now;
  setInvokeOverride((command, args) => {
    if (command === "tray_action") return Promise.reject(new Error("tray owner busy"));
    return defaultInvoke(command, args);
  });
  try {
    await launchOrActivate(app, [], tray, clock);
    assert.equal(isLaunchPending(app), false);
    assert.equal(calls.filter((call) => call.command === "run").length, 0);

    now += TRAY_SETTLE_MS + 1;
    activateWith(() => Promise.resolve({ kind: "absent" }));
    await launchOrActivate(app, [], tray, clock);
  } finally {
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "run").length, 1);
});

test("the native backend alone can authorize cold launch once tray owner and process are both gone", async () => {
  reset();
  const app = item("verified-absent");
  const tray = [icon()];
  activateWith(() => Promise.resolve({ kind: "absent" }));
  const info = captureInfo();
  try {
    await launchOrActivate(app, [], tray);
  } finally {
    info.restore();
    setInvokeOverride(null);
  }
  const resolve = calls.find((call) => call.command === "resolve_activation");
  assert.ok(resolve, "absence must come from an explicit native verification");
  assert.equal((resolve.args?.owners as unknown[]).length, 1);
  assert.equal(calls.filter((call) => call.command === "run").length, 1);
  assert.equal(isLaunchPending(app), true);
  const decision = info.entries.at(-1);
  assert.equal(decision?.branch, "cold-launch");
  assert.equal(decision?.fallbackBlocked, false);
  assert.equal(decision?.nativeLaunch, true);
});

test("resolver errors and unknown residency never authorize a native launch", async () => {
  for (const [id, response] of [
    ["resolver-error", () => Promise.reject(new Error("backend timeout"))],
    ["resolver-unknown", () => Promise.resolve({ kind: "unknown" })],
  ] as const) {
    reset();
    const app = item(id);
    activateWith(response);
    const info = captureInfo();
    try {
      await launchOrActivate(app, [], [icon()]);
    } finally {
      info.restore();
      setInvokeOverride(null);
    }
    assert.equal(calls.filter((call) => call.command === "run").length, 0, id);
    assert.equal(isLaunchPending(app), false, id);
    assert.equal(info.entries.length, 1, id);
    assert.equal(info.entries[0]?.fallbackBlocked, true, id);
    assert.equal(info.entries[0]?.nativeLaunch, false, id);
  }
});

test("every Dock decision logs identity, branch, matched owner, interception and elapsed time", async () => {
  reset();
  const app = item("logged-decision", { umid: "Tencent.Weixin" });
  activateWith(() => Promise.resolve({ kind: "revealed", id: OWNER }));
  const info = captureInfo();
  try {
    await launchOrActivate(app, [], [icon()]);
  } finally {
    info.restore();
    setInvokeOverride(null);
  }
  assert.equal(info.entries.length, 1);
  const decision = info.entries[0]!;
  assert.equal(decision.appId, "Tencent.Weixin");
  assert.equal(decision.exe, "weixin.exe");
  assert.equal(decision.branch, "reveal-hidden");
  assert.equal(decision.pid, 1234);
  assert.equal(decision.hwnd, "0x1a2b");
  assert.equal(decision.fallbackBlocked, true);
  assert.equal(decision.nativeLaunch, false);
  assert.equal(typeof decision.elapsedMs, "number");
  assert.ok((decision.elapsedMs as number) >= 0);
});

test("a window event clears a pending launch so reopening after a quick close launches again", async () => {
  reset();
  const app = item("quick-close");
  activateWith(() => Promise.resolve({ kind: "absent" }));
  try {
    await launchOrActivate(app, [], []);
    assert.equal(isLaunchPending(app), true);
    observeDockWindows([window({ process: { id: 2, path: "C:\\Other\\other.exe" } })]);
    assert.equal(isLaunchPending(app), true, "unrelated windows keep the launch lock");
    observeDockWindows([window()]);
    assert.equal(isLaunchPending(app), false);
    await launchOrActivate(app, [], []);
  } finally {
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "run").length, 2);
});

test("rapid clicks during an in-flight tray activation coalesce into one reveal", async () => {
  reset();
  const app = item("inflight-tray");
  const tray = [icon()];
  const pending: Array<() => void> = [];
  // Hold the reveal IPC open to simulate a slow enumeration on a busy desktop.
  activateWith(() => Promise.resolve({ kind: "tray", icons: tray }));
  const baseOverride = (command: string, args?: Record<string, unknown>) => {
    if (command === "reveal") {
      return new Promise((resolve) =>
        pending.push(() => defaultInvoke(command, args).then(resolve)),
      );
    }
    return defaultInvoke(command, args);
  };
  setInvokeOverride((command, args) =>
    command === "resolve_activation"
      ? Promise.resolve({ kind: "tray", icons: tray })
      : baseOverride(command, args),
  );
  try {
    const clicks = [
      launchOrActivate(app, [], tray),
      launchOrActivate(app, [], tray),
      launchOrActivate(app, [], tray),
    ];
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.filter((c) => c.command === "resolve_activation").length, 1);
    assert.equal(calls.filter((c) => c.command === "reveal").length, 1);
    pending.forEach((release) => release());
    await Promise.all(clicks);
  } finally {
    setInvokeOverride(null);
  }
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

function captureErrors(): { count: () => number; restore: () => void } {
  const original = console.error;
  let count = 0;
  console.error = () => {
    count += 1;
  };
  return { count: () => count, restore: () => { console.error = original; } };
}

test("a stale window handle is never treated as success: failed activation reconciles with the native resolver", async () => {
  reset();
  const app = item("stale-window");
  const tray = [icon()];
  setInvokeOverride((command, args) => {
    if (command === "toggle") return Promise.reject(new Error("handle closed"));
    if (command === "resolve_activation") return Promise.resolve({ kind: "revealed", id: OWNER });
    return defaultInvoke(command, args);
  });
  const info = captureInfo();
  const errors = captureErrors();
  try {
    await launchOrActivate(app, [window()], tray);
  } finally {
    info.restore();
    errors.restore();
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "toggle").length, 1);
  assert.equal(calls.filter((call) => call.command === "resolve_activation").length, 1);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.deepEqual(
    info.entries.map((entry) => entry.branch),
    ["activate-window", "activate-failed", "reveal-hidden"],
  );
  assert.equal(info.entries[1]?.fallbackBlocked, true);
  assert.equal(info.entries[1]?.nativeLaunch, false);
  assert.equal(errors.count(), 1);
  assert.equal(isLaunchPending(app), false);
});

test("a resolver-confirmed visible window that cannot be activated fails closed and retries on the next click", async () => {
  reset();
  const app = item("visible-focus-denied");
  setInvokeOverride((command, args) => {
    if (command === "toggle") return Promise.reject(new Error("foreground denied"));
    if (command === "resolve_activation") return Promise.resolve({ kind: "visible", id: OWNER });
    return defaultInvoke(command, args);
  });
  const info = captureInfo();
  const errors = captureErrors();
  try {
    await launchOrActivate(app, [], [icon()]);
    await launchOrActivate(app, [], [icon()]);
  } finally {
    info.restore();
    errors.restore();
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "toggle").length, 2);
  assert.equal(calls.filter((call) => call.command === "resolve_activation").length, 2);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.deepEqual(
    info.entries.map((entry) => entry.branch),
    ["activate-window", "activate-failed", "activate-window", "activate-failed"],
  );
  assert.equal(errors.count(), 2);
  assert.equal(isLaunchPending(app), false);
});

test("a shell app whose window activation fails never falls back to a duplicate launch", async () => {
  reset();
  const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const app = item("chrome-stale", { displayName: "Chrome", path: chrome });
  const tray = [icon({ executablePath: chrome, windowHandle: "1_2_3" })];
  setInvokeOverride((command, args) => {
    if (command === "toggle") return Promise.reject(new Error("stale handle"));
    return defaultInvoke(command, args);
  });
  const info = captureInfo();
  const errors = captureErrors();
  try {
    await launchOrActivate(
      app,
      [window({ appName: "Chrome", title: "Chrome", process: { id: 2, path: chrome } })],
      tray,
    );
  } finally {
    info.restore();
    errors.restore();
    setInvokeOverride(null);
  }
  assert.equal(calls.filter((call) => call.command === "toggle").length, 1);
  assert.equal(calls.filter((call) => call.command === "resolve_activation").length, 0);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.deepEqual(
    info.entries.map((entry) => entry.branch),
    ["activate-window", "activate-failed"],
  );
  assert.equal(isLaunchPending(app), false);
});

test("an active window is always activated instead of relaunching the application", async () => {
  reset();
  const app = item("existing-window");
  await launchOrActivate(app, [window()], [icon()]);
  assert.deepEqual(calls, [{ command: "toggle", args: { id: "1_0_0", wasFocused: false } }]);
});
