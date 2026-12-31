import assert from "node:assert";
import { test } from "node:test";
import { isSameAppItem, isWindowOfItem } from "./appIdentity.ts";
import "./test-loader.mjs";
const { LAUNCH_LOCK_MS, TRAY_SETTLE_MS, launchOrActivate, openAevoraMenu, isLaunchPending, mostRecentWindow } = await import("./launchOrActivate.ts");
import type { SysTrayIcon, UserAppWindow } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

// The real backend is replaced by the loader used to run this file (see test-loader.mjs).
const { calls, reset, setStartMenuResponse, publishStubEvent } = (await import("@seelen-ui/lib")) as unknown as {
  calls: Array<{ command: string; args?: Record<string, unknown> }>;
  reset: () => void;
  setStartMenuResponse: (promise: Promise<unknown[]>) => void;
  publishStubEvent: (event: string, payload: unknown) => void;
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

test("Aevora opens settings directly and routes only right-click to its tray menu", async () => {
  reset();
  const path = "D:/Software/Aevora Desktop/AEVORA.exe";
  const app = item({ id: "aevora", path });
  const icons = trays({ sessionId: "self", executablePath: path });
  await launchOrActivate(app, [], icons);
  await launchOrActivate(app, [win({ process: { id: 10, path } })]);
  assert.equal(isLaunchPending(app), false);
  assert.equal(openAevoraMenu(app, []), false);
  assert.equal(openAevoraMenu(app, icons), true);
  assert.deepEqual(calls.map(c => c.command), ["widget", "widget", "tray_action"]);
  assert.deepEqual(calls[0]?.args, { payload: { id: "@seelen/settings" } });
  assert.deepEqual(calls[2]?.args, { id: "self", action: "RightClick" });
});

test("expired pending launch entries cannot become active again after the clock changes", async () => {
  reset();
  const app = item({ id: "expired-lock", path: EXE });
  await launchOrActivate(app, []);
  const before = Date.now();
  assert.equal(isLaunchPending(app, before), true);
  assert.equal(isLaunchPending(app, before + LAUNCH_LOCK_MS + 1), false);
  assert.equal(isLaunchPending(app, before), false);
});

test("most recent window uses the latest timestamp and keeps the first tie", () => {
  const first = win({ id: "first", lastForegroundAt: 20 });
  const older = win({ id: "older", lastForegroundAt: 10 });
  const tie = win({ id: "tie", lastForegroundAt: 20 });
  assert.strictEqual(mostRecentWindow([older, first, tie]), first);
  assert.equal(mostRecentWindow([]), undefined);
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

test("a tray-only app can retry once an ambiguous icon resolves to a single icon", async () => {
  reset();
  const app = item({ id: "tray-resolves", path: EXE });
  const first = { sessionId: "one", executablePath: EXE };
  let now = 1_000;
  const clock = () => now;
  await launchOrActivate(app, [], trays(first, { sessionId: "two", executablePath: EXE }), clock);
  now += TRAY_SETTLE_MS + 1;
  await launchOrActivate(app, [], trays(first), clock);
  assert.equal(calls.filter((call) => call.command === "run").length, 0);
  assert.deepEqual(calls.find((call) => call.command === "tray_action")?.args, { id: "one", action: "LeftClick" });
});

test("tray reveal uses the actual tray executable rather than a different pinned launcher", async () => {
  reset();
  const app = item({ id: "tray-owner", path: "D:\\Launcher\\app.exe" });
  const actual = "D:\\Actual\\app.exe";
  await launchOrActivate(app, [], trays({ sessionId: "actual", executablePath: actual }));
  assert.deepEqual(calls.find((call) => call.command === "reveal")?.args, { exe: "d:/actual/app.exe" });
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


test("the shared Start Menu cache uses fresh events instead of a stale startup response", async () => {
  reset();
  const { watchStartMenuItems, getStartMenuItems } = await import("./startMenu.ts");
  let resolve!: (items: unknown[]) => void;
  setStartMenuResponse(new Promise((r) => { resolve = r; }));
  const first: unknown[] = [], second: unknown[] = [];
  const stopFirst = watchStartMenuItems((items) => first.push(items));
  const stopSecond = watchStartMenuItems((items) => second.push(items));
  await new Promise<void>((ready) => setImmediate(ready));
  assert.equal(calls.filter((call) => call.command === "start_menu").length, 1);
  const fresh = [{ path: "C:\\Fresh.lnk" }];
  publishStubEvent("start-menu::items-changed", fresh);
  resolve([{ path: "C:\\Stale.lnk" }]);
  assert.deepEqual(await getStartMenuItems(), fresh);
  await Promise.resolve();
  assert.deepEqual(first, [fresh]);
  assert.deepEqual(second, [fresh]);
  const later = [{ path: "C:\\Later.lnk" }];
  publishStubEvent("start-menu::items-changed", later);
  assert.deepEqual(await getStartMenuItems(), later);
  assert.deepEqual(first, [fresh, later]);
  assert.deepEqual(second, [fresh, later]);
  stopFirst(); stopSecond();
});

test("an Edge profile shortcut launches instead of invoking a background Edge tray icon", async () => {
  const command = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const args = "--profile-directory=Work";
  const edge = item({ id: "edge-browser", umid: "MSEdge", path: "Microsoft Edge.lnk",
    relaunch: { command, args, workingDir: null, icon: null } });
  const tray = trays({ sessionId: "edge-assistant", executablePath: command });
  reset();
  await launchOrActivate(edge, [], tray);
  assert.deepEqual(calls, [{ command: "run", args: { program: command, args, workingDir: null, elevated: false } }]);
  reset();
  await launchOrActivate(edge, [win({ umid: "MSEdge", process: { id: 7, path: command } })], tray);
  assert.deepEqual(calls, [{ command: "toggle", args: { id: "1_0_0", wasFocused: false } }]);
});

test("Chrome launches its pinned target instead of invoking the background tray assistant", async () => {
  const command = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const args = "--source-shortcut-location=taskbar";
  const chrome = item({ id: "browser", umid: "Chrome", path: "Google Chrome.lnk",
    relaunch: { command, args, workingDir: null, icon: null } });
  const tray = trays({ sessionId: "assistant", executablePath: command });
  reset();
  await launchOrActivate(chrome, [], tray);
  assert.deepEqual(calls, [{ command: "run", args: { program: command, args, workingDir: null, elevated: false } }]);
  reset();
  await launchOrActivate(chrome, [win({ umid: "Chrome" }), win({ id: "2_0_0", umid: "Chrome", isIconic: true, lastForegroundAt: 5 })], tray);
  assert.deepEqual(calls, [{ command: "toggle", args: { id: "2_0_0", wasFocused: false } }]);
});
