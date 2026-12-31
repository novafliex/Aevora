import assert from "node:assert";
import { test } from "node:test";
import { constrainToWorkArea, isExclusiveContextAction, musicMenuItems, nextMenuIndex, placePopup } from "./menuGeometry.ts";

test("popup is centered and stays above a bottom Dock with an 8 DIP gap", () => {
  const screen = { left: 0, top: 0, width: 2560, height: 1440 };
  const dock = { left: 600, top: 1310, width: 1300, height: 80 };
  assert.deepEqual(placePopup({ x: 1280, y: 1310, width: 300, height: 80 }, dock, { width: 212, height: 254 }, screen, 1), { x: 1174, y: 1048 });
});
test("popup flips below a top Dock and escapes neither screen edge", () => {
  const screen = { left: -1920, top: 0, width: 1920, height: 1080 };
  assert.deepEqual(placePopup({ x: -20, y: 10, width: 80, height: 50 }, { left: -1920, top: 0, width: 1920, height: 50 }, { width: 212, height: 254 }, screen, 1), { x: -220, y: 58 });
  assert.deepEqual(placePopup({ x: 10, y: 10, width: 80, height: 50 }, { left: 0, top: 0, width: 1920, height: 50 }, { width: 212, height: 254 }, screen, 1).x, -220);
});
test("hidden menu never clamps off a tiny/clipped work area", () => {
  const a = constrainToWorkArea(-100, -100, 212, 254, { left: 0, top: 0, right: 100, bottom: 100 });
  assert.deepEqual(a, { x: 8, y: 8 });
});
test("mode rows are radio groups with exact order and icons", () => {
  const make = (key: string, label: string, icon: string, checked?: boolean) => ({ type: "Item", key, label, icon, checked, callbackEvent: "test" });
  const rows = musicMenuItems({ mode: "song" }, "test", true, make as never);
  assert.deepEqual(rows.map(x => x.type === "Item" ? x.key : x.type === "Header" ? "Header" : "|"), ["open", "|", "Header", "song", "lyrics", "|", "details", "hide"]);
  assert.equal(rows[2]?.type, "Header");
  assert.deepEqual(musicMenuItems({ mode: "song" }, "test", true, make as never)[2], { type: "Header", label: "显示模式" });
    assert.equal(rows[2]?.type, "Header"); assert.deepEqual(rows[3], { type: "Item", key: "song", label: "歌曲信息", icon: "RiMusic2Line", checked: true, callbackEvent: "test" }); assert.equal((rows[4] as any).checked, false);
  assert.deepEqual((rows[4] as unknown as { checked:boolean }).checked, false);
  assert.ok(rows.filter(x => x.type === "Item").every(x => x.icon?.match(/^Ri/) && "checked" in x));
});
test("lyrics row is only offered for sessions with a synchronized lyrics source", () => {
  const make = (key: string, label: string, icon: string, checked?: boolean) => ({ type: "Item", key, label, icon, checked, callbackEvent: "test" });
  const noLyrics = musicMenuItems({ mode: "song" }, "test", true, make as never, { canLyrics: false });
  const keys = noLyrics.map(x => x.type === "Item" ? x.key : x.type === "Header" ? "Header" : "|");
  assert.deepEqual(keys, ["open", "|", "Header", "song", "|", "details", "hide"]);
  assert.equal(noLyrics.some(x => x.type === "Item" && x.key === "lyrics"), false);
  const withLyrics = musicMenuItems({ mode: "song" }, "test", true, make as never, { canLyrics: true });
  assert.ok(withLyrics.some(x => x.type === "Item" && x.key === "lyrics"));
  // Unknown session info falls back to showing the lyrics row, matching existing callers.
  assert.ok(musicMenuItems({ mode: "song" }, "test", true, make as never).some(x => x.type === "Item" && x.key === "lyrics"));
});
test("keyboard navigation skips disabled items and wraps", () => {
  const enabled = [0, 2, 4];
  assert.equal(nextMenuIndex(0, 1, enabled), 2);
  assert.equal(nextMenuIndex(4, 1, enabled), 0);
  assert.equal(nextMenuIndex(0, -1, enabled), 4);
  assert.equal(nextMenuIndex(-1, 1, enabled), 0);
  assert.equal(nextMenuIndex(9, -1, enabled), 4);
});
test("dock width and max-visible choices are exclusive menu actions", () => {
  assert.equal(isExclusiveContextAction("dock-width-90", "weg::bar_menu_click"), true);
  assert.equal(isExclusiveContextAction("dock-max-visible-12", "weg::bar_menu_click"), true);
  assert.equal(isExclusiveContextAction("dock-animation-subtle", "weg::bar_menu_click"), true);
  assert.equal(isExclusiveContextAction("dock-hover-scale-1.2", "weg::bar_menu_click"), true);
  assert.equal(isExclusiveContextAction("dock-stack-windows", "weg::bar_menu_click"), true);
  assert.equal(isExclusiveContextAction("toggle-media-module", "weg::bar_menu_click"), false);
  assert.equal(isExclusiveContextAction("reorder", "weg::bar_menu_click"), false);
});



