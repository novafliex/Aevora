import assert from "node:assert/strict";
import test from "node:test";
import {
  baseName,
  buildLaunchSpec,
  cleanPath,
  launchLockKey,
  matchingWindows,
  quoteForCmd,
  umidFromAppsFolder,
  windowMatchesItem,
  type LaunchWindow,
} from "../launch.ts";
import { createItemFromTarget, type WorkspaceItem } from "../model.ts";

function app(target: string, name?: string, extra: Partial<WorkspaceItem> = {}): WorkspaceItem {
  return {
    ...createItemFromTarget(target, { name, type: "application" }),
    ...extra,
  };
}

function win(id: string, appName: string, processPath: string | null, lastForegroundAt: number, umid: string | null = null): LaunchWindow {
  return { id, appName, title: appName, processPath, lastForegroundAt, umid };
}

test("path helpers handle quoted paths and shell folders", () => {
  assert.equal(cleanPath('"C:\\Program Files\\App\\app.exe"'), "C:\\Program Files\\App\\app.exe");
  assert.equal(baseName("C:\\Program Files\\App\\App.EXE"), "app.exe");
  assert.equal(baseName("D:/Tools/ORCA.exe"), "orca.exe");
  assert.equal(umidFromAppsFolder("shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App"), "openai.codex_2p2nqsd0c76g0!app");
  assert.equal(umidFromAppsFolder("C:\\app.exe"), null);
});

test("application window matching prefers exe filename, then UMID or app name", () => {
  const orca = app("C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe", "Orca");
  const windows = [
    win("w1", "Orca", "C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe", 100),
    win("w2", "Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", 200),
    win("w3", "Orca", "C:\\Other\\orca.exe", 300),
  ];
  assert.equal(windowMatchesItem(orca, windows[0]!), true);
  assert.equal(windowMatchesItem(orca, windows[1]!), false);
  const matched = matchingWindows(orca, windows);
  assert.deepEqual(matched.map((entry) => entry.id), ["w3", "w1"]);
});

test("UMID matching works for packaged applications like Codex and Terminal", () => {
  const codex = app("shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App", "Codex");
  const windows = [
    win("w1", "ChatGPT", "C:\\Program Files\\WindowsApps\\OpenAI.Codex\\app\\ChatGPT.exe", 200, "OpenAI.Codex_2p2nqsd0c76g0!App"),
    win("w2", "Codex", "C:\\Other\\codex.exe", 100, null),
  ];
  assert.deepEqual(matchingWindows(codex, windows).map((entry) => entry.id), ["w1"]);
  const terminal = app("shell:AppsFolder\\Microsoft.WindowsTerminal_8wekyb3d8bbwe!App", "Terminal");
  assert.equal(
    windowMatchesItem(
      terminal,
      win("t", "Windows Terminal", "C:\\Windows\\System32\\WindowsTerminal.exe", 1, "Microsoft.WindowsTerminal_8wekyb3d8bbwe!App"),
    ),
    true,
  );
});

test("lnk shortcuts match executables by stem", () => {
  const lnk = app("C:\\Users\\me\\OpenCode-Class.lnk", "OpenCode");
  assert.equal(windowMatchesItem(lnk, win("w", "OpenCode", "D:\\Environment\\opencode.exe", 1)), true);
  assert.equal(windowMatchesItem(lnk, win("w", "Other", "D:\\Environment\\something.exe", 1)), false);
});

test("folder, file and URL items never activate application windows", () => {
  const folder = createItemFromTarget("D:\\Projects", { type: "folder" });
  assert.equal(windowMatchesItem(folder, win("w", "Projects", "C:\\Windows\\explorer.exe", 1)), false);
});

test("buildLaunchSpec preserves user arguments and working directory", () => {
  const openCode = app("D:\\Tools\\opencode.exe", "OpenCode", {
    args: '"E:\\Code\\Project"',
    workingDir: "E:\\Code\\Project",
  });
  assert.deepEqual(buildLaunchSpec(openCode), {
    kind: "run",
    program: "D:\\Tools\\opencode.exe",
    args: '"E:\\Code\\Project"',
    workingDir: "E:\\Code\\Project",
  });
  const simple = app("C:\\Apps\\Demo.exe");
  assert.deepEqual(buildLaunchSpec(simple), {
    kind: "run",
    program: "C:\\Apps\\Demo.exe",
    args: null,
    workingDir: null,
  });
});

test("folders, files and URLs open through the shell handler", () => {
  for (const type of ["folder", "file", "url"] as const) {
    const item = createItemFromTarget(type === "url" ? "https://example.com" : "C:\\Docs\\thing", { type });
    assert.deepEqual(buildLaunchSpec(item), { kind: "open", target: item.target });
  }
  const webFile = createItemFromTarget("C:\\Docs\\site.url", { type: "url" });
  assert.deepEqual(buildLaunchSpec(webFile), { kind: "open", target: "C:\\Docs\\site.url" });
});

test("command items open a terminal in the configured working directory", () => {
  const command = createItemFromTarget("git status", { type: "command", workingDir: "D:\\Repo" });
  const spec = buildLaunchSpec(command);
  assert.equal(spec.kind, "run");
  if (spec.kind === "run") {
    assert.equal(spec.program, "cmd.exe");
    assert.equal(spec.args, '/c start "" cmd /k "git status"');
    assert.equal(spec.workingDir, "D:\\Repo");
  }
  assert.equal(quoteForCmd('echo "hi"'), 'echo ""hi""');
});

test("pending launch locks only apply to applications and commands", () => {
  const appItem = app("C:\\Apps\\Demo.exe");
  const folder = createItemFromTarget("D:\\Projects", { type: "folder" });
  const command = createItemFromTarget("npm test", { type: "command" });
  assert.ok(launchLockKey(appItem));
  assert.ok(launchLockKey(command));
  assert.equal(launchLockKey(folder), null);
});
