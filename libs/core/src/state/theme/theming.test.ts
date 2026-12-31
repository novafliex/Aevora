import assert from "node:assert/strict";
import test, { type Mock, type TestContext } from "node:test";
import type { Settings as RawSettings, ThemeId } from "@seelen-ui/types";
import { UIColors } from "../../system_state/ui_colors.ts";
import { RuntimeStyleSheet } from "../../utils/DOM.ts";
import { Settings } from "../settings/mod.ts";
import { ThemeList } from "./mod.ts";
import { startThemingTool } from "./theming.ts";

function setup(t: TestContext): {
  page: EventTarget & { hidden: boolean };
  sheets: Map<string, { textContent: string }>;
  timers: Map<number, number>;
  stopped: Mock<() => void>;
  apply: Mock<typeof ThemeList.prototype.applyToDocument>;
  update: (settings: Settings) => void;
  reload: () => void;
} {
  const { document, window } = globalThis;
  t.after(() => { Object.assign(globalThis, { document, window }); });
  const sheets = new Map<string, { textContent: string }>();
  const page = Object.assign(new EventTarget(), {
    hidden: false,
    getElementById: (id: string) => sheets.get(id),
    createElement: () => ({ textContent: "" }),
    head: { appendChild: (el: HTMLStyleElement) => sheets.set(el.id, el) },
  });
  const timers = new Map<number, number>();
  let next = 0;
  Object.assign(globalThis, {
    document: page,
    window: {
      setTimeout: (_fn: () => void, delay: number) => { timers.set(++next, delay); return next; },
      clearTimeout: (id: number) => timers.delete(id),
    },
  });
  const stopped = t.mock.fn<() => void>();
  const stop = (): (() => void) => (): void => { stopped(); };
  let settings!: (value: Settings) => void;
  let themes!: (value: ThemeList) => void;
  t.mock.method(Settings, "onChange", (cb: typeof settings): Promise<() => void> => {
    settings = cb;
    return Promise.resolve(stop());
  });
  t.mock.method(ThemeList, "onChange", (cb: typeof themes): Promise<() => void> => {
    themes = cb;
    return Promise.resolve(stop());
  });
  t.mock.method(UIColors, "onChange", (): Promise<() => void> => Promise.resolve(stop()));
  t.mock.method(Settings, "getAsync", (): Promise<Settings> => Promise.resolve(snapshot()));
  t.mock.method(ThemeList, "getAsync", (): Promise<ThemeList> => Promise.resolve(new ThemeList([])));
  t.mock.method(UIColors, "getAsync", (): Promise<UIColors> => Promise.resolve(new UIColors({} as UIColors["inner"])));
  const apply = t.mock.method(ThemeList.prototype, "applyToDocument", (): void => {});
  return {
    page,
    sheets,
    timers,
    stopped,
    apply,
    update: (s: Settings): void => { settings(s); },
    reload: (): void => { themes(new ThemeList([])); },
  };
}

const a = "@test/a" as ThemeId;
const b = "@test/b" as ThemeId;
function snapshot(activeThemes = [a], color = "red", inactive = "blue"): Settings {
  return new Settings({
    activeThemes,
    byTheme: { [a]: { "--color": color }, [b]: { "--color": inactive } },
  } as unknown as RawSettings);
}

test("only active settings, cascade order and theme resource changes reapply styles", async (t) => {
  const { apply, update, reload } = setup(t);
  await startThemingTool();
  update(snapshot());
  update(snapshot([a], "red", "purple"));
  assert.equal(apply.mock.callCount(), 1);
  update(snapshot([a], "green"));
  update(snapshot([a, b]));
  update(snapshot([b, a]));
  reload();
  update(snapshot([]));
  assert.equal(apply.mock.callCount(), 6);
  assert.deepEqual(apply.mock.calls[1]?.arguments, [[a], { [a]: { "--color": "green" } }]);
  assert.deepEqual(apply.mock.calls[4]?.arguments[0], [b, a]);
  assert.deepEqual(apply.mock.calls[5]?.arguments, [[], {}]);
});

test("a settings event beats a stale initial read and is applied once", async (t) => {
  const { apply, update } = setup(t);
  t.mock.method(Settings, "getAsync", (): Promise<Settings> => {
    update(snapshot([b]));
    return Promise.resolve(snapshot([a]));
  });
  await startThemingTool();
  assert.equal(apply.mock.callCount(), 1);
  assert.deepEqual(apply.mock.calls[0]?.arguments[0], [b]);
});

test("failed startup releases subscriptions and does not leave a clock running", async (t) => {
  const { stopped, timers } = setup(t);
  t.mock.method(UIColors, "getAsync", (): Promise<UIColors> => Promise.reject(new Error("colors unavailable")));
  await assert.rejects(startThemingTool(), /colors unavailable/);
  assert.equal(stopped.mock.callCount(), 3);
  assert.equal(timers.size, 0);
});

test("date CSS sleeps while hidden and catches up across midnight on resume", async (t) => {
  const { page, timers, sheets } = setup(t);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 31, 23, 59, 55) });
  await startThemingTool();
  assert.deepEqual([...timers.values()], [5000]);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(timers.size, 0);
  t.mock.timers.tick(65_000);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  const css = sheets.get("@runtime/date-variables")!.textContent;
  assert.match(css, /--date-year: 2027;/);
  assert.match(css, /--date-minute: 1;/);
  assert.deepEqual([...timers.values()], [60_000]);
});

test("runtime CSS is written atomically and identical content is skipped", (t) => {
  const { sheets } = setup(t);
  const sheet = new RuntimeStyleSheet("test");
  const writes: string[] = [];
  Object.defineProperty(sheets.get("test")!, "textContent", {
    get: () => writes.at(-1),
    set: (css: string): void => {
      writes.push(css);
    },
  });
  sheet.addVariable("--size", "10px");
  sheet.addStyle("p { margin: var(--size); }");
  sheet.applyToDocument();
  sheet.applyToDocument();
  assert.deepEqual(writes, [":root {\n--size: 10px;\n}\n\np { margin: var(--size); }"]);
});
