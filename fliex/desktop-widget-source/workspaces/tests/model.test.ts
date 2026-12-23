import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import defaults from "../default-workspaces.json" with { type: "json" };
import {
  addDroppedPaths,
  addGroup,
  addItem,
  BUILTIN_ICONS,
  cloneConfig,
  configSummary,
  createEmptyConfig,
  createItemsFromDroppedPaths,
  inferItemType,
  migrateLegacyApps,
  moveGroup,
  moveItem,
  normalizeConfig,
  parseConfigJson,
  removeGroup,
  removeItem,
  reorderGroups,
  shiftItem,
  updateGroup,
  updateItem,
  updateSettings,
} from "../model.ts";

test("default document restores the original AI Workspace / Development entries", () => {
  const config = normalizeConfig(defaults);
  assert.deepEqual(config.groups.map((group) => group.name), ["AI Workspace", "Development"]);
  const ai = config.groups[0]!;
  const dev = config.groups[1]!;
  assert.deepEqual(ai.items.map((item) => item.name), ["OpenCode", "Orca", "Codex"]);
  assert.deepEqual(dev.items.map((item) => item.name), ["Course", "Personal", "VS Code", "Terminal"]);
  assert.equal(ai.columns, 3);
  assert.equal(dev.columns, 4);
  assert.equal(ai.items[0]!.target, String.raw`D:\Environment\npm\node_modules\@opencode\cli\bin\opencode.exe`);
  assert.equal(ai.items[0]!.args, String.raw`"E:\Code\In-ClassExercise"`);
  assert.equal(ai.items[0]!.workingDir, String.raw`E:\Code\In-ClassExercise`);
  assert.ok(ai.items.every((item) => item.icon.startsWith("data:image/png;base64,")));
  assert.equal(dev.items[0]!.target, String.raw`E:\Code\Coursework`);
  assert.equal(dev.items[0]!.icon, BUILTIN_ICONS.grad);
  assert.equal(dev.items[1]!.icon, BUILTIN_ICONS.folder);
  assert.equal(dev.items[2]!.target, String.raw`D:\Development\VSCode\Code.exe`);
  assert.ok(dev.items[2]!.icon.startsWith("data:image/png;base64,"));
  assert.equal(dev.items[3]!.icon, BUILTIN_ICONS.terminal);
  assert.equal(dev.items[3]!.target, String.raw`shell:AppsFolder\Microsoft.WindowsTerminal_8wekyb3d8bbwe!App`);
});

test("legacy apps.json migrates real paths, names and existing semantics", () => {
  const legacy = [
    { group: "ai", path: String.raw`C:\Users\me\OpenCode-Class.lnk`, name: "OpenCode", icon: "data:image/png;base64,AAA" },
    { group: "ai", path: String.raw`C:\Apps\Orca.exe`, name: "Orca", icon: "data:image/png;base64,BBB" },
    { group: "ai", path: String.raw`shell:AppsFolder\OpenAI.Codex_abc!App`, name: "Codex", icon: "data:image/png;base64,CCC" },
    { group: "dev", path: String.raw`E:\Code\Coursework`, name: "Coursework", icon: "ignored" },
    { group: "dev", path: String.raw`E:\Code\Personal`, name: "Personal", icon: "ignored" },
    { group: "dev", path: String.raw`D:\Development\VSCode\Code.exe`, name: "VS Code", icon: "data:image/png;base64,DDD" },
    { group: "dev", path: String.raw`shell:AppsFolder\Microsoft.WindowsTerminal_x!App`, name: "Terminal", icon: "ignored" },
  ];
  const migrated = migrateLegacyApps(legacy);
  assert.equal(migrated.groups.length, 2);
  assert.deepEqual(migrated.groups[0]!.items.map((item) => item.name), ["OpenCode", "Orca", "Codex"]);
  assert.deepEqual(migrated.groups[1]!.items.map((item) => item.name), ["Course", "Personal", "VS Code", "Terminal"]);
  assert.equal(migrated.groups[1]!.items[0]!.type, "folder");
  assert.equal(migrated.groups[1]!.items[0]!.icon, BUILTIN_ICONS.grad);
  assert.equal(migrated.groups[1]!.items[1]!.icon, BUILTIN_ICONS.folder);
  assert.equal(migrated.groups[1]!.items[3]!.icon, BUILTIN_ICONS.terminal);
  assert.equal(migrated.groups[0]!.items[2]!.target, String.raw`shell:AppsFolder\OpenAI.Codex_abc!App`);
});

test("normalization clamps unsafe values and drops malformed entries", () => {
  const config = normalizeConfig({
    version: 1,
    settings: { columns: 99, iconSize: 1, iconGap: -4, groupGap: 500, cardOpacity: 2, anchor: "weird", showTitles: "yes" },
    groups: [
      {
        id: "g1",
        name: "Test",
        icon: "",
        columns: 100,
        gap: 0,
        items: [
          { id: "i1", name: "Doc", type: "unknown", target: "C:\\doc.pdf", icon: "" },
          { id: "i2", target: "" },
        ],
      },
      { id: "bad", name: "   ", items: [] },
    ],
  });
  assert.equal(config.settings.columns, 12);
  assert.equal(config.settings.iconSize, 24);
  assert.equal(config.settings.iconGap, 4);
  assert.equal(config.settings.groupGap, 96);
  assert.equal(config.settings.cardOpacity, 1);
  assert.equal(config.settings.anchor, "left");
  assert.equal(config.settings.showTitles, true);
  assert.equal(config.groups.length, 1);
  assert.equal(config.groups[0]!.columns, 12);
  assert.equal(config.groups[0]!.gap, 4);
  assert.equal(config.groups[0]!.items.length, 1);
  assert.equal(config.groups[0]!.items[0]!.type, "file");
  assert.equal(config.groups[0]!.items[0]!.icon, BUILTIN_ICONS.file);
});

test("corrupt or unsupported JSON never overwrites data with an invalid config", () => {
  const fallback = normalizeConfig(defaults);
  const broken = parseConfigJson("{not json", fallback);
  assert.equal(broken.ok, false);
  assert.deepEqual(broken.config, fallback);
  const wrongVersion = parseConfigJson(JSON.stringify({ version: 99, groups: [] }), fallback);
  assert.equal(wrongVersion.ok, false);
  assert.match(wrongVersion.error || "", /不支持的配置版本/);
  const valid = parseConfigJson(JSON.stringify({ version: 1, settings: {}, groups: [] }), fallback);
  assert.equal(valid.ok, true);
  assert.equal(valid.config.groups.length, 0);
});

test("workspace CRUD: arbitrary names, icons, ordering, visibility and deletion", () => {
  let config = createEmptyConfig();
  const first = addGroup(config, { name: "学习资料", icon: "📚" });
  config = first.config;
  const second = addGroup(config, { name: "游戏", icon: "🎮", columns: 2, gap: 8 });
  config = second.config;
  assert.deepEqual(config.groups.map((group) => group.name), ["学习资料", "游戏"]);

  config = updateGroup(config, first.group.id, { name: "我的学习", icon: "✦", visible: false, columns: 3, gap: 12 });
  assert.equal(config.groups[0]!.name, "我的学习");
  assert.equal(config.groups[0]!.visible, false);
  assert.equal(config.groups[0]!.columns, 3);

  config = moveGroup(config, second.group.id, -1);
  assert.deepEqual(config.groups.map((group) => group.name), ["游戏", "我的学习"]);
  config = reorderGroups(config, second.group.id, 1);
  assert.deepEqual(config.groups.map((group) => group.name), ["我的学习", "游戏"]);
  config = updateGroup(config, first.group.id, { columns: null, gap: null });
  assert.equal(config.groups.find((group) => group.id === first.group.id)!.columns, undefined);
  assert.equal(config.groups.find((group) => group.id === first.group.id)!.gap, undefined);

  config = removeGroup(config, second.group.id);
  assert.deepEqual(config.groups.map((group) => group.name), ["我的学习"]);
});

test("item creation supports every type and update edits name, icon, args and working directory", () => {
  let config = addGroup(createEmptyConfig(), { name: "Tools" }).config;
  const groupId = config.groups[0]!.id;
  const inputs = [
    { name: "App", type: "application" as const, target: String.raw`C:\Apps\demo.exe`, args: "--flag", workingDir: String.raw`C:\Apps` },
    { name: "Folder", type: "folder" as const, target: String.raw`D:\Docs` },
    { name: "File", type: "file" as const, target: String.raw`D:\Docs\a.pdf` },
    { name: "Web", type: "url" as const, target: "https://example.com/path" },
    { name: "Cmd", type: "command" as const, target: "git status", workingDir: String.raw`D:\Repo` },
  ];
  let firstId = "";
  for (const draft of inputs) {
    const added = addItem(config, groupId, draft);
    config = added.config;
    if (!firstId) firstId = added.item.id;
  }
  assert.deepEqual(config.groups[0]!.items.map((item) => item.type), ["application", "folder", "file", "url", "command"]);
  assert.equal(config.groups[0]!.items[0]!.args, "--flag");
  assert.equal(config.groups[0]!.items[4]!.icon, BUILTIN_ICONS.command);
  config = updateItem(config, groupId, firstId, {
    name: "Renamed App",
    icon: "🚀",
    args: "--new-arg",
    workingDir: String.raw`E:\Work`,
  });
  const edited = config.groups[0]!.items[0]!;
  assert.equal(edited.name, "Renamed App");
  assert.equal(edited.icon, "🚀");
  assert.equal(edited.args, "--new-arg");
  assert.equal(edited.workingDir, String.raw`E:\Work`);
  assert.throws(() => addItem(config, groupId, { target: "   " }), /不能为空/);
});

test("item drag/drop operations reorder within a group and move across groups", () => {
  let config = createEmptyConfig();
  const a = addGroup(config, { name: "A" });
  config = a.config;
  const b = addGroup(config, { name: "B" });
  config = b.config;
  const ids: string[] = [];
  for (const name of ["one", "two", "three"]) {
    const added = addItem(config, a.group.id, { name, type: "file", target: `C:\\${name}.txt` });
    config = added.config;
    ids.push(added.item.id);
  }
  config = addItem(config, b.group.id, { name: "other", type: "file", target: "C:\\other.txt" }).config;
  // [one, two, three] -> drag "one" after "three" => [two, three, one]
  config = moveItem(config, a.group.id, ids[0]!, a.group.id, 2);
  assert.deepEqual(config.groups[0]!.items.map((item) => item.name), ["two", "three", "one"]);
  // move "three" into B at the beginning => B: [three, other], A: [two, one]
  config = moveItem(config, a.group.id, ids[2]!, b.group.id, 0);
  assert.deepEqual(config.groups[0]!.items.map((item) => item.name), ["two", "one"]);
  assert.deepEqual(config.groups[1]!.items.map((item) => item.name), ["three", "other"]);
  // shift within group via helper: move "one" left by one
  config = shiftItem(config, a.group.id, ids[0]!, -1);
  assert.deepEqual(config.groups[0]!.items.map((item) => item.name), ["one", "two"]);
  assert.equal(configSummary(config).items, 4);
  assert.equal(configSummary(config).visibleGroups, 2);
});

test("removing a shortcut only edits config and never deletes the original file", () => {
  const dir = mkdtempSync(join(tmpdir(), "aevora-workspace-test-"));
  try {
    const file = join(dir, "important.txt");
    writeFileSync(file, "keep me", "utf8");
    let config = addGroup(createEmptyConfig(), { name: "Files" }).config;
    const groupId = config.groups[0]!.id;
    const added = addItem(config, groupId, { name: "Important", type: "file", target: file });
    config = added.config;
    assert.equal(existsSync(file), true);
    config = removeItem(config, groupId, added.item.id);
    assert.equal(config.groups[0]!.items.length, 0);
    assert.equal(existsSync(file), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dropping paths detects applications, folders and files and creates a group when needed", () => {
  const detected = createItemsFromDroppedPaths(
    [
      String.raw`C:\Apps\App.exe`,
      String.raw`C:\Users\me\Desktop\App.lnk`,
      String.raw`D:\Projects\Course`,
      String.raw`D:\Docs\report.pdf`,
      "https://example.com/article",
      String.raw`D:\Docs\report.pdf`,
      "",
    ],
    {
      isDirectory: (path) => path.endsWith("Course"),
    },
  );
  assert.deepEqual(detected.map((item) => item.type), ["application", "application", "folder", "file", "url"]);
  assert.deepEqual(detected.map((item) => item.name), ["App", "App", "Course", "report.pdf", "article"]);
  assert.equal(detected[2]!.target, String.raw`D:\Projects\Course`);

  let config = createEmptyConfig();
  const dropped = addDroppedPaths(config, null, [String.raw`C:\Apps\Demo.exe`, String.raw`D:\Docs\a.txt`]);
  config = dropped.config;
  assert.equal(config.groups.length, 1);
  assert.equal(config.groups[0]!.name, "我的工作区");
  assert.equal(dropped.added.length, 2);
  assert.equal(config.groups[0]!.items.length, 2);

  const withExisting = addGroup(config, { name: "目标组" });
  config = withExisting.config;
  const second = addDroppedPaths(config, withExisting.group.id, [String.raw`D:\Docs\b.txt`]);
  assert.equal(second.groupId, withExisting.group.id);
  assert.deepEqual(second.config.groups[0]!.items.length, 2);
  assert.equal(second.config.groups[1]!.items[0]!.name, "b.txt");
});

test("inference helpers classify new targets sensibly", () => {
  assert.equal(inferItemType("https://example.com"), "url");
  assert.equal(inferItemType(String.raw`shell:AppsFolder\Foo!App`), "application");
  assert.equal(inferItemType(String.raw`C:\Apps\demo.EXE`), "application");
  assert.equal(inferItemType(String.raw`C:\Folder`), "folder");
  assert.equal(inferItemType(String.raw`C:\Folder`), "folder");
  assert.equal(inferItemType("C:\\x.weird", { isDirectory: true }), "folder");
  assert.equal(inferItemType(String.raw`C:\docs\a.docx`), "file");
});

test("settings updates clamp ranges and cloneConfig is independent", () => {
  const config = cloneConfig(normalizeConfig(defaults));
  const updated = updateSettings(config, { columns: 0, iconSize: 999, cardOpacity: -1, anchor: "right", offsetX: -16, showDividers: false });
  assert.equal(updated.settings.columns, 1);
  assert.equal(updated.settings.iconSize, 96);
  assert.equal(updated.settings.cardOpacity, 0.2);
  assert.equal(updated.settings.anchor, "right");
  assert.equal(updated.settings.offsetX, -16);
  assert.equal(updated.settings.showDividers, false);
  assert.notEqual(config, updated);
  assert.equal(config.groups.length, 2);
});
