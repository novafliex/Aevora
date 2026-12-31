import assert from "node:assert/strict";
import test from "node:test";
import type { StartMenuItem } from "@seelen-ui/lib/types";
import {
  buildWorkspaceAppSearch,
  collectWorkspaceEntryKeys,
  commitWorkspaceDraft,
  filterAvailableStartMenuApps,
  filterWorkspaceApps,
  normalizeWindowsPath,
  prepareWorkspaceAdditions,
  validateWorkspaceUrl,
  workspaceEntryFromPath,
  workspaceEntryFromStartMenu,
  workspaceEntryFromUrl,
  workspaceEntryIdentityKeys,
  workspaceUrlIdentity,
  type WorkspaceEntry,
} from "./workspaceEntries.ts";

function app(overrides: Partial<StartMenuItem>): StartMenuItem {
  return {
    path: "",
    umid: null,
    toast_activator: null,
    target: null,
    display_name: "",
    ...overrides,
  };
}

function entry(overrides: Partial<WorkspaceEntry> & Pick<WorkspaceEntry, "type" | "target">): WorkspaceEntry {
  return { id: overrides.id ?? overrides.target, name: overrides.name ?? overrides.target, ...overrides };
}

test("search index supports CJK, compact names, aliases and initials with stable ordering", () => {
  const apps = [
    app({
      display_name: "Visual Studio Code",
      path: "C:\\Users\\test\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Visual Studio Code.lnk",
      target: "C:\\Program Files\\Microsoft VS Code\\Code.exe",
    }),
    app({ display_name: "微信", path: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\微信.lnk" }),
    app({ display_name: "Google Chrome", path: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Google Chrome.lnk", target: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" }),
    app({ display_name: "计算器", umid: "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App" }),
  ];
  const index = buildWorkspaceAppSearch(apps);
  assert.deepEqual(filterWorkspaceApps(index, "微信"), [1]);
  assert.deepEqual(filterWorkspaceApps(index, "visual studio"), [0]);
  assert.deepEqual(filterWorkspaceApps(index, "vsc"), [0]);
  assert.deepEqual(filterWorkspaceApps(index, "chrome"), [2]);
  assert.deepEqual(filterWorkspaceApps(index, "code"), [0]);
  assert.deepEqual(filterWorkspaceApps(index, "calc"), [3]);
  assert.deepEqual(filterWorkspaceApps(index, "   "), [0, 1, 2, 3]);
  assert.deepEqual(filterWorkspaceApps(index, "does-not-exist"), []);
});

test("available apps drop uninstall entries and sort by display name", () => {
  const apps = [
    app({ display_name: "Zeta", path: "C:\\Zeta.lnk" }),
    app({ display_name: "Uninstall Tool", path: "C:\\uninstall.exe" }),
    app({ display_name: "Alpha", path: "C:\\Alpha.lnk" }),
    app({ display_name: "卸载助手", path: "C:\\卸载.lnk" }),
    app({ display_name: "", path: "C:\\Nameless.lnk" }),
  ];
  assert.deepEqual(filterAvailableStartMenuApps(apps).map((item) => item.display_name), ["Alpha", "Zeta"]);
});

test("Windows path identity folds case, drives, separators and trailing separators except roots", () => {
  assert.equal(normalizeWindowsPath("C:/Program Files/App/"), "c:\\program files\\app");
  assert.equal(normalizeWindowsPath("c:\\PROGRAM FILES\\app\\\\\\\\"), "c:\\program files\\app");
  assert.equal(normalizeWindowsPath("C:\\"), "c:\\");
  assert.equal(normalizeWindowsPath("C:/"), "c:\\");
  assert.equal(normalizeWindowsPath("C:"), "c:\\");
  assert.equal(normalizeWindowsPath("\\\\?\\C:\\Foo\\Bar.exe"), "c:\\foo\\bar.exe");
  assert.equal(normalizeWindowsPath("\\\\?\\UNC\\Server\\Share\\Folder\\"), "\\\\server\\share\\folder");
  assert.equal(normalizeWindowsPath("\\\\Server\\Share\\"), "\\\\server\\share");
  assert.equal(normalizeWindowsPath("D:\\Foo\\Bar"), "d:\\foo\\bar");
  assert.notEqual(normalizeWindowsPath("C:\\Foo"), normalizeWindowsPath("D:\\Foo"));
  const first = entry({ type: "folder", target: "C:\\Work\\Projects\\" });
  const second = entry({ type: "folder", target: "c:/work/projects" });
  assert.deepEqual(workspaceEntryIdentityKeys(first), workspaceEntryIdentityKeys(second));
  assert.notDeepEqual(workspaceEntryIdentityKeys(first), workspaceEntryIdentityKeys(entry({ type: "file", target: "C:\\Work\\Projects" })));
});

test("URL identity folds scheme/host/default port without lowercasing path, query or hash", () => {
  const raw = "  https://Example.COM:443/Path/To?Name=A#Hash  ";
  const validated = validateWorkspaceUrl(raw);
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  assert.equal(validated.target, "https://Example.COM:443/Path/To?Name=A#Hash");
  assert.equal(validated.identity, "https://example.com/Path/To?Name=A#Hash");
  assert.equal(validated.name, "example.com");

  assert.equal(workspaceUrlIdentity("Example.COM/Path"), workspaceUrlIdentity("https://example.com/Path"));
  assert.notEqual(workspaceUrlIdentity("https://example.com/Path?Q=A"), workspaceUrlIdentity("https://example.com/Path?q=a"));
  assert.notEqual(workspaceUrlIdentity("http://example.com/Path"), workspaceUrlIdentity("https://example.com/Path"));
  assert.equal(workspaceUrlIdentity("https://example.com:443/"), workspaceUrlIdentity("https://EXAMPLE.com/"));
  assert.equal(workspaceUrlIdentity("localhost:3000"), "https://localhost:3000/");
  // Bare host:port followed by a path or query is still a web address, not an unknown scheme.
  assert.equal(workspaceUrlIdentity("localhost:3000/app?x=1#top"), "https://localhost:3000/app?x=1#top");
  const portPath = validateWorkspaceUrl("Example.COM:8080/Path?Q=A");
  assert.equal(portPath.ok, true);
  if (portPath.ok) {
    assert.equal(portPath.target, "Example.COM:8080/Path?Q=A");
    assert.equal(portPath.identity, "https://example.com:8080/Path?Q=A");
    assert.equal(portPath.name, "example.com");
  }
  assert.equal(workspaceUrlIdentity("localhost:3000\\app"), null);
  assert.equal(workspaceUrlIdentity("example.com:abc/path"), null);
  assert.equal(workspaceUrlIdentity("mailto:User@Example.com"), "mailto:User@Example.com");
  assert.equal(workspaceUrlIdentity("javascript:alert(1)"), null);
  assert.equal(workspaceUrlIdentity("ftp://example.com/file"), null);
  assert.equal(validateWorkspaceUrl("   ").ok, false);
  assert.equal(validateWorkspaceUrl("not a url").ok, false);
});

test("app identity distinguishes packaged system apps from ordinary executable paths", () => {
  const system = workspaceEntryFromStartMenu(
    app({ display_name: "计算器", umid: "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App" }),
    "system",
  );
  assert.equal(system.target, "shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App");
  assert.equal(system.iconPath, undefined);
  assert.deepEqual(workspaceEntryIdentityKeys(system), ["app-id:microsoft.windowscalculator_8wekyb3d8bbwe!app"]);

  const chrome = app({
    display_name: "Google Chrome",
    path: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Google Chrome.lnk",
    target: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const candidate = workspaceEntryFromStartMenu(chrome, "chrome");
  assert.equal(candidate.target, chrome.path);
  assert.equal(candidate.iconPath, chrome.target);
  const oldShortcut = entry({ type: "app", target: chrome.path!, iconPath: chrome.target! });
  const legacyPreset = entry({ type: "app", target: chrome.target! });
  const keys = collectWorkspaceEntryKeys([oldShortcut]);
  assert.ok(workspaceEntryIdentityKeys(candidate).some((key) => keys.has(key)));
  assert.ok(workspaceEntryIdentityKeys(candidate).some((key) => collectWorkspaceEntryKeys([legacyPreset]).has(key)));

  // Preserve the original shortcut target and args-bearing path; identity comparison is separate.
  const shortcutWithArgs = workspaceEntryFromStartMenu(app({ display_name: "Chrome Profile", path: "C:\\Apps\\Chrome Profile.lnk" }), "profile");
  assert.equal(shortcutWithArgs.target, "C:\\Apps\\Chrome Profile.lnk");
});

test("factories preserve raw targets and validate or name entries", () => {
  const url = workspaceEntryFromUrl(" Example.COM/Path?Q=A ", "u1");
  assert.deepEqual(url, { id: "u1", type: "url", name: "example.com", target: "Example.COM/Path?Q=A" });
  assert.equal(workspaceEntryFromUrl("javascript:alert(1)", "bad"), null);
  assert.equal(workspaceEntryFromUrl("   ", "bad"), null);

  const file = workspaceEntryFromPath("file", "C:\\Docs\\Report.pdf", "f1");
  assert.deepEqual(file, { id: "f1", type: "file", name: "Report", target: "C:\\Docs\\Report.pdf" });
  const folder = workspaceEntryFromPath("folder", "C:\\Work\\Projects\\", "d1");
  assert.equal(folder.name, "Projects");
  assert.equal(folder.target, "C:\\Work\\Projects\\");
});

test("prepare additions validates, dedupes across identities and enforces the workspace limit", () => {
  const existing: WorkspaceEntry[] = [
    entry({ id: "e1", type: "url", target: "https://example.com/Path", name: "Example" }),
    entry({ id: "e2", type: "folder", target: "C:\\Work\\", name: "Work" }),
    entry({ id: "e3", type: "app", target: "C:\\Program Files\\Chrome\\chrome.exe" }),
  ];
  const draft: WorkspaceEntry[] = [
    entry({ id: "d1", type: "url", target: "https://EXAMPLE.com:443/Path", name: "Duplicate URL" }),
    entry({ id: "d2", type: "folder", target: "c:/work", name: "Duplicate folder" }),
    entry({ id: "d3", type: "app", target: "C:\\Start Menu\\Chrome.lnk", iconPath: "C:\\Program Files\\Chrome\\chrome.exe" }),
    entry({ id: "d4", type: "file", target: "C:\\Docs\\New.txt", name: "New" }),
    entry({ id: "d5", type: "file", target: "c:/docs/new.txt", name: "Duplicate within draft" }),
  ];
  const snapshotExisting = structuredClone(existing);
  const snapshotDraft = structuredClone(draft);
  const result = prepareWorkspaceAdditions(existing, draft, 64);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.added.length, 1);
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.entries, [...existing, draft[3]!]);
  assert.equal(result.entries.at(-1)?.target, "C:\\Docs\\New.txt");
  assert.deepEqual(existing, snapshotExisting);
  assert.deepEqual(draft, snapshotDraft);

  assert.deepEqual(prepareWorkspaceAdditions(existing, [draft[0]!]), { ok: false, code: "duplicate" });
  assert.deepEqual(prepareWorkspaceAdditions(existing, []), { ok: false, code: "empty" });
  assert.deepEqual(prepareWorkspaceAdditions(existing, [entry({ type: "url", target: "javascript:alert(1)" })]), { ok: false, code: "invalid" });
  assert.deepEqual(prepareWorkspaceAdditions(existing, [entry({ type: "file", target: "   " })]), { ok: false, code: "invalid" });

  const nearlyFull = Array.from({ length: 63 }, (_, index) => entry({ id: "x" + index, type: "file", target: `C:\\files\\${index}.txt` }));
  assert.deepEqual(
    prepareWorkspaceAdditions(nearlyFull, [entry({ type: "file", target: "C:\\files\\a.txt" }), entry({ type: "file", target: "C:\\files\\b.txt" })]),
    { ok: false, code: "limit" },
  );
  assert.equal(prepareWorkspaceAdditions(nearlyFull, [entry({ type: "file", target: "C:\\files\\a.txt" })]).ok, true);
});

test("commit draft persists once and restores the previous entries when saving fails", async () => {
  const previous = [entry({ id: "old", type: "url", target: "https://old.example", name: "Old" })];
  const draft = [entry({ id: "new", type: "url", target: "https://New.example/Path", name: "New" })];
  let stored: WorkspaceEntry[] | undefined = structuredClone(previous);
  const baseline = structuredClone(previous);
  const writes: WorkspaceEntry[][] = [];
  let persistCalls = 0;
  let cleared = 0;

  const target = (shouldSucceed: boolean) => ({
    readEntries: () => stored ? structuredClone(stored) : undefined,
    writeEntries: (entries: WorkspaceEntry[]) => {
      writes.push(structuredClone(entries));
      stored = structuredClone(entries);
    },
    persist: () => {
      persistCalls += 1;
      return Promise.resolve(shouldSucceed);
    },
    hasUnsavedChanges: () => JSON.stringify(stored) !== JSON.stringify(baseline),
    clearSaveFailure: () => { cleared += 1; },
  });

  const ok = await commitWorkspaceDraft(draft, 64, target(true));
  assert.deepEqual(ok, { ok: true, added: 1 });
  assert.equal(persistCalls, 1);
  assert.equal(writes.length, 1);
  assert.equal(stored?.at(-1)?.target, "https://New.example/Path");
  assert.equal(stored?.at(-1)?.name, "New");

  stored = structuredClone(previous);
  writes.length = 0;
  persistCalls = 0;
  cleared = 0;
  const fail = await commitWorkspaceDraft(draft, 64, target(false));
  assert.deepEqual(fail, { ok: false, code: "save-failed" });
  assert.equal(persistCalls, 1);
  assert.deepEqual(writes[0]?.at(-1)?.target, "https://New.example/Path");
  assert.deepEqual(writes[1], previous);
  assert.deepEqual(stored, previous);
  assert.equal(cleared, 1);
  assert.deepEqual(draft, [entry({ id: "new", type: "url", target: "https://New.example/Path", name: "New" })]);

  writes.length = 0;
  persistCalls = 0;
  const duplicate = await commitWorkspaceDraft(previous, 64, target(true));
  assert.deepEqual(duplicate, { ok: false, code: "duplicate" });
  assert.equal(persistCalls, 0);
  assert.equal(writes.length, 0);
});
