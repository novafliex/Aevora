import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Sandbox from "@nyariv/sandboxjs";
import yaml from "js-yaml";

const root = fileURLToPath(new URL("../../src/static/", import.meta.url));
const sandbox = new Sandbox();
const sources = [
  ...readdirSync(join(root, "plugins"), { withFileTypes: true }).map((entry) =>
    join(root, "plugins", entry.name, ...(entry.isDirectory() ? ["metadata.yml"] : []))
  ),
  ...readdirSync(join(root, "widgets"), { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const folder = join(root, "widgets", entry.name);
      return readdirSync(folder).filter((path) => /^(toolbar|dock)-plugin\.yml$/.test(path)).map((file) => join(folder, file));
    }),
];

function pluginFile(path: string) {
  const schema = yaml.DEFAULT_SCHEMA.extend(["!include", "!extend"].map((tag) => new yaml.Type(tag, {
    kind: "scalar",
    construct: (file: string) => readFileSync(join(dirname(path), file), "utf8"),
  })));
  return yaml.load(readFileSync(path, "utf8"), { schema }) as {
    id: string;
    target: string;
    plugin: Record<string, string>;
  };
}

const definitions = sources.map(pluginFile);
const component = (props: unknown) => props;
const noop = () => {};
function pluginScope() {
  const context = Object.fromEntries([
    "beginPath", "closePath", "fill", "fillRect", "clearRect", "arc", "arcTo", "moveTo", "lineTo", "stroke",
    "roundRect", "strokeRect", "fillText", "bezierCurveTo", "quadraticCurveTo", "save", "restore", "translate",
    "rotate", "scale", "rect", "clip", "setLineDash",
  ].map((key) => [key, noop]));
  return {
    self: { placement: "right" },
    Icon: component, icon: component, AppIcon: component, Group: component, Image: component, Button: component,
    t: (key: string) => key, invoke: noop, trigger: noop, open: noop, SeelenCommand: {},
    canvas: { width: 48, height: 48, getContext: () => context }, themeTokens: {}, systemTokens: {}, isDarkMode: false,
    cores: [], gpus: [], disks: [], networkStatistics: [], memory: null, batteries: [], power: null, powerMode: null,
    brightnessSupported: false, brightness: null, monitorsWithBrightness: [], focusedApp: { title: "", name: "" },
    trashBinInfo: null, devices: [], date: "2026-12-27", user: { displayName: "User" }, workspaces: [], activeWorkspace: null,
    usingInterface: null, online: false, trayIcons: [], activeLang: null, activeKeyboard: null, activeLangPrefix: "",
    activeKeyboardPrefix: "", imeState: null, dndActive: false, count: 0, volume: 0, isMuted: false,
    defaultOutputDevice: null, toolbar: { position: "Top" }, dock: { position: "Bottom" }, position: "Bottom",
  };
}

function run(code: string, props: Record<string, unknown>) {
  return sandbox.compile(code, true)({ ...pluginScope(), ...props }).run();
}

test("bundled toolbar and dock scripts run in the plugin sandbox with missing and available devices", () => {
  assert.equal(new Set(definitions.map((p) => p.id)).size, definitions.length);
  for (const { id, target, plugin } of definitions) {
    if (target === "@seelen/window-manager") {
      assert.ok("structure" in plugin, id);
      continue;
    }
    assert.ok(plugin.template || plugin.render, id);
    for (const key of ["template", "render", "tooltip", "badge", "onClick", "onClickV2", "onWheelUp", "onWheelDown"]) {
      const source = plugin[key];
      if (!source) continue;
      for (const data of [{}, {
        batteries: [{ state: "Charging", percentage: 62 }], power: { acLineStatus: 1 }, powerMode: "Balanced",
        brightness: 0, brightnessSupported: true, monitorsWithBrightness: [{ name: "Panel", brightness: 0 }],
        memory: { total: 4096, free: 2048 }, cores: [{ usage: 20 }], trashBinInfo: { itemCount: 1 },
        activeLang: { code: "zh-CN", keyboardLayouts: [{}] }, activeKeyboard: { displayName: "IME" }, imeState: { open: true, native: true },
        defaultOutputDevice: { id: "out" }, volume: 0.5, count: 1, online: true, usingInterface: { type: "IEEE80211" },
        workspaces: [[{ id: "ws" }]], activeWorkspace: "ws",
      }]) {
        try {
          const result = run(source, data);
          assert.ok(!JSON.stringify(result)?.includes("NaN"), id);
          if (key === "tooltip") assert.notEqual(result, undefined);
        } catch (err) {
          throw new Error(`${id} / ${key}: ${String(err)}`, { cause: err });
        }
      }
    }
  }
});

test("volume wheel uses the output device and clamps at both ends", () => {
  const media = definitions.find((item) => item.id === "@seelen/dock-media-popup")!.plugin;
  const levels: unknown[] = [];
  const device = { id: "speaker" };
  const invoke = (_: unknown, args: unknown) => levels.push(args);
  run(media.onWheelUp!, { invoke, volume: 1, defaultOutputDevice: device });
  run(media.onWheelDown!, { invoke, volume: 0, defaultOutputDevice: device });
  run(media.onWheelDown!, { invoke, volume: 0.5, defaultOutputDevice: null });
  assert.deepEqual(levels, [1, 0].map((level) => ({ deviceId: device.id, level, sessionId: null })));
});

test("both status plugins open Quick Settings and distinguish charging and zero brightness", () => {
  for (const id of ["@aevora/battery-status", "@aevora/display-status"]) {
    const p = definitions.find((entry) => entry.id === id)!.plugin;
    let opened = "";
    run(p.onClickV2!, { trigger: (name: string) => opened = name });
    assert.equal(opened, "@seelen/quick-settings");
    const result = run(p.template!, { batteries: [{ state: "Charging", percentage: 60 }], brightnessSupported: true, brightness: 0 });
    assert.match(JSON.stringify(result), id.includes("battery") ? /PiBatteryChargingFill/ : /TbBrightnessDown.*0.*%/);
  }
});
