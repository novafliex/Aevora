import assert from "node:assert";
import { test } from "node:test";
import { isSameAppItem, isWindowOfItem } from "./appIdentity.ts";
import "./test-loader.mjs";
const { LAUNCH_LOCK_MS, launchOrActivate } = await import("./launchOrActivate.ts");
import type { SysTrayIcon, UserAppWindow } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

// The real backend is replaced by the loader used to run this file (see test-loader.mjs).
const { calls, reset } = (await import("@seelen-ui/lib")) as unknown as {
  calls: Array<{ command: string; args?: Record<string, unknown> }>;
  reset: () => void;
};

function trays(...items: Array<Pick<SysTrayIcon, "sessionId" | "executablePath">>): SysTrayIcon[] {
  return items as unknown as SysTrayIcon[];
}

const EXE = "C:\\Program Files\\Tencent\\Weixin\\Weixin.exe";

function item(partial: Partial<AppOrFileWegItem>): AppOrFileWegItem {
  return {
    id: "item",
    type: "AppOrFile",
    displayName: "App",
    umid: null,
    path: "",
    pinned: true,
    preventPinning: false,
    relaunch: null,
    ...partial,
  };
}

function win(partial: Partial<UserAppWindow>): UserAppWindow {
  return {
    id: "1_0_0",
    appName: "App",
    title: "Window",
    umid: null,
    process: { id: 1, path: EXE },
    relaunch: null,
    isIconic: false,
    lastForegroundAt: 0,
    ...partial,
  } as UserAppWindow;
}

test("a window reporting an app id still belongs to an item pinned as a plain executable (WeChat)", () => {
  const pinned = item({ path: EXE });
  assert.equal(isWindowOfItem(pinned, win({ umid: "Tencent.Weixin" })), true);
});

test("different app ids are different applications even on the same executable (web apps)", () => {
  const chrome = item({ umid: "Chrome", path: "C:\\Chrome\\chrome.exe", relaunch: { command: "C:\\Chrome\\chrome.exe", args: null, workingDir: null, icon: null } });
  const pwa = win({ umid: "WebApp", relaunch: { command: "C:\\Chrome\\chrome.exe", args: null, workingDir: null, icon: null }, process: { id: 2, path: "C:\\Chrome\\chrome.exe" } });
  assert.equal(isWindowOfItem(chrome, pwa), false);
  assert.equal(isWindowOfItem(chrome, win({ umid: "Chrome", process: { id: 3, path: "C:\\Chrome\\chrome.exe" } })), true);
});

test("a shortcut item is matched through the executable its Start Menu entry launches", () => {
  const shortcut = item({ umid: "NetEase.uuyc", path: "C:\\StartMenu\\UU.lnk" });
  const startMenu = [{ path: "c:\\startmenu\\uu.lnk", umid: "NetEase.uuyc", target: "D:\\UU\\uuyc.exe", display_name: "UU", toast_activator: null }];
  const running = win({ umid: null, process: { id: 4, path: "D:\\UU\\uuyc.exe" } });
  assert.equal(isWindowOfItem(shortcut, running, []), false, "without the Start Menu the target is unknown");
  assert.equal(isWindowOfItem(shortcut, running, startMenu), true);
});

test("unrelated applications never match", () => {
  const pinned = item({ umid: "Chrome", path: "C:\\Chrome\\chrome.exe" });
  assert.equal(isWindowOfItem(pinned, win({ umid: "Chrome" })), true);
  assert.equal(isWindowOfItem(pinned, win({ umid: "Spotify", process: { id: 5, path: "C:\\Spotify\\spotify.exe" } })), false);
  assert.equal(isWindowOfItem(item({ path: EXE }), win({ process: { id: 6, path: null } })), false);
});

test("two dock items of the same application are detected when merging", () => {
  const pinned = item({ id: "a", path: EXE });
  const temp = item({ id: "b", path: EXE, pinned: false, umid: null });
  assert.equal(isSameAppItem(pinned, temp), true);
  assert.equal(isSameAppItem(pinned, item({ id: "c", path: "D:\\Other\\app.exe" })), false);
});

test("launch lock: repeated clicks on a starting application launch it once, then only activate", async () => {
  reset();
  const app = item({ id: "lock", path: "C:\\Slow\\slow.exe" });
  await Promise.all(Array.from({ length: 10 }, () => launchOrActivate(app, [])));
  assert.equal(calls.filter((c) => c.command === "run").length, 1);

  // The first window showed up: the next click activates it and releases the lock.
  await launchOrActivate(app, [win({ process: { id: 9, path: "C:\\Slow\\slow.exe" } })]);
  assert.equal(calls.filter((c) => c.command === "toggle").length, 1);
  await launchOrActivate(app, []);
  assert.equal(calls.filter((c) => c.command === "run").length, 2);
});

test("launch lock: a window that is already in front is activated, never minimized", async () => {
  reset();
  const app = item({ id: "front", path: "C:\\App\\app.exe" });
  await launchOrActivate(app, [win({ process: { id: 10, path: "C:\\App\\app.exe" } })]);
  const toggle = calls.find((c) => c.command === "toggle");
  assert.deepEqual(toggle?.args, { id: "1_0_0", wasFocused: false });
  assert.ok(LAUNCH_LOCK_MS > 0);
});

test("cold shell start: a tray application is activated through its own icon without a new process", async () => {
  reset();
  const app = item({ id: "cold-tray", path: EXE });
  const tray = trays({ sessionId: "wechat-tray", executablePath: EXE });
  await launchOrActivate(app, [], tray);
  assert.equal(calls.filter((call) => call.command === "reveal").length, 1);
  assert.deepEqual(calls.find((call) => call.command === "tray_action")?.args, { id: "wechat-tray", action: "LeftClick" });
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
});

test("ambiguous tray icons are never guessed or launched as another instance", async () => {
  reset();
  const app = item({ id: "multiple-tray", path: EXE });
  await launchOrActivate(app, [], trays(
    { sessionId: "first", executablePath: EXE },
    { sessionId: "second", executablePath: EXE },
  ));
  assert.equal(calls.filter((call) => call.command === "tray_action").length, 0);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
});

test("AppAdapter: a launcher shortcut is merged with the window of the real interface executable (UU Remote)", () => {
  const shortcut = item({ id: "uu", umid: "NetEase.uuyc", path: "C:\\StartMenu\\UU.lnk" });
  const startMenu = [{ path: "c:\\startmenu\\uu.lnk", umid: "NetEase.uuyc", target: "D:\\UU\\GameViewer.exe", display_name: "UU", toast_activator: null }];
  const ui = ({ umid: null, process: { id: 7, path: "D:\\UU\\bin\\GameViewer.exe" } }) as never;
  assert.equal(isWindowOfItem(shortcut, ui, startMenu), true);
  // the alias is narrow: it does not merge unrelated applications
  assert.equal(isWindowOfItem(item({ id: "other", umid: "Some.App", path: "C:\\Other.lnk" }), ui, []), false);
});
