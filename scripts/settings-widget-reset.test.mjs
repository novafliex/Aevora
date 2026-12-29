import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const file = new URL("../src/ui/react/settings/modules/resources/Widget/application.ts", import.meta.url);
const source = stripTypeScriptTypes(readFileSync(file, "utf8"))
  .replace(/^import .*from ".*state\/mod";/m, "export const settings = {}; const DEFAULT_SETTINGS = {byWidget:{clock:{size:12}}};")
  .replace(/^import .*from ".*state\/resources";/m, "const widgets = {value:[]};");
const api = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

test("reset type preserves instances and independent key assignments across JSON reload", () => {
  const initial = { enabled:false, size:40, $shortcuts:{toggle:[]}, $instances:{a:{x:11},b:{x:42}} };
  api.settings.value = {byWidget:{clock:initial}};
  api.resetWidgetConfig("clock");
  api.settings.value = JSON.parse(JSON.stringify(api.settings.value));
  assert.deepEqual(api.getWidgetConfig("clock"), {...initial,size:12});
  api.patchWidgetInstanceConfig("clock","a",{x:19});
  assert.equal(api.getWidgetInstanceConfig("clock","b").x,42);
  api.removeWidgetInstance("clock","a");
  assert.deepEqual(api.getWidgetConfig("clock").$instances,{b:{x:42}});
  assert.equal(initial.$instances.a.x,11);
  assert.equal(api.getWidgetConfig("clock").enabled,false);
});

test("removing final workspace override restores inheritance without touching the monitor", () => {
  const monitor = {byWidget:{clock:{enabled:true,size:33}},byWorkspace:{desk:{byWidget:{}}}};
  api.settings.value = {monitorsV3:{left:monitor},byWidget:{}};
  api.patchWidgetWorkspaceConfig("left","desk","clock",{size:28});
  assert.equal(api.getWorkspaceWidgetConfig("left","desk","clock").size,28);
  api.removeWidgetWorkspaceConfigKey("left","desk","clock","size");
  assert.equal(api.getWorkspaceWidgetConfig("left","desk","clock"),undefined);
  assert.equal(api.getMonitorWidgetConfig("left","clock").size,33);
});
