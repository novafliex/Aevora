import assert from "node:assert/strict";
import test from "node:test";
import type { PluginId, ToolbarItem2, WegItem } from "@seelen-ui/lib/types";
import {
  advanceTimer, type Card, cardRect, cpuSummary, localDay, memorySummary, monthDays, readTodos, restoreTimer,
} from "../../fliex/desktop-widget-source/model.ts";
import { placeInHost, pluginPositions } from "./pluginPlacement.ts";

test("timer resumes a paused break and reads legacy sessions", () => {
  const t = Date.now();
  const timer = restoreTimer({ mode: "break", sessions: 2 }, t);
  assert.equal(timer.remaining, 300);
  timer.remaining = 121.4;
  const paused = restoreTimer(JSON.parse(JSON.stringify(timer)), t + 10000);
  advanceTimer(paused, t + 10000);
  assert.equal(paused.remaining, 121.4);
  assert.equal(paused.sessions, 2);
  assert.throws(() => restoreTimer({ mode: "other" }, t));
});

test("a stored deadline completes exactly once, on the day it elapsed", () => {
  const t = new Date(2026, 11, 31, 23, 59).getTime();
  const timer = restoreTimer({ mode: "focus", sessions: 4, endAt: t + 90000 }, t);
  assert.equal(advanceTimer(timer, t + 5000), false);
  assert.equal(timer.remaining, 85);
  assert.equal(advanceTimer(timer, t + 95000), true);
  assert.equal(timer.day, "2027-01-01");
  assert.equal(timer.sessions, 1);
  assert.equal(timer.mode, "break");
  assert.equal(timer.endAt, null);
  assert.equal(advanceTimer(timer, t + 100000), false);
  assert.equal(timer.sessions, 1);
  advanceTimer(timer, t + 2 * 86400000);
  assert.equal(timer.sessions, 0);
  const slept = restoreTimer({ mode: "focus", sessions: 4, endAt: t + 10000 }, t);
  advanceTimer(slept, t + 90000);
  assert.equal(slept.sessions, 0);
});

test("month grid uses local dates, Mondays, and leap days across year boundaries", () => {
  const leap = monthDays(2024, 1);
  assert.equal(leap.length, 42);
  assert.equal(leap[0]!.getDay(), 1);
  assert.ok(leap.some((day) => localDay(day) === "2024-02-29"));
  assert.equal(localDay(monthDays(2025, 0)[0]!), "2024-12-30");
});

test("tasks survive legacy IDs and duplicated IDs without truncating or dropping data", () => {
  const long = "记录".repeat(250);
  const items = readTodos({ items: [{ text: long, id: "1", tag: true }, { text: "b", id: "1" }, { text: "c" }] });
  assert.equal(new Set(items.map((i) => i.id)).size, 3);
  assert.deepEqual(items[0], { id: "1", text: long, tag: true, done: false });
  assert.throws(() => readTodos({ items: [{ text: "valid" }, { body: "invalid" }] }));
});

test("default widget slots stay on screen and apart at common scales", () => {
  const cards: Card[] = ["notes", "todo", "calendar", "focus", "performance"];
  for (const [w, h, scale] of [[1920, 1080, 1], [1536, 816, 1.25], [1280, 672, 1.5], [1024, 600, 2], [900, 560, 1], [860, 600, 1.5]] as const) {
    const rects = cards.map((card) => cardRect(card, { availWidth: w, availHeight: h, availLeft: -w }, scale));
    rects.forEach((a, i) => {
      assert.ok(a.left >= -w * scale && a.top >= 0 && a.right <= 0 && a.bottom <= h * scale);
      for (const b of rects.slice(i + 1)) {
        assert.ok(a.right <= b.left || a.left >= b.right || a.top >= b.bottom || a.bottom <= b.top);
      }
    });
  }
});

test("performance samples distinguish missing values from zero and only average reported frequencies", () => {
  assert.equal(cpuSummary([]), null);
  assert.deepEqual(cpuSummary([{ usage: 0, frequency: 0 }, { usage: 50, frequency: 2400 }]), {
    usage: 25, count: 2, mhz: 2400,
  });
  assert.equal(memorySummary({ total: 0, free: 0 }), null);
  assert.equal(memorySummary({ total: 1, free: 2 }), null);
  assert.equal(memorySummary({ total: 1024, free: 256 })?.usage, 75);
});

test("plugin edits keep unrelated entries on all three parts of a live bar", () => {
  const id = "@aevora/battery-status" as PluginId;
  const inline = { id: "custom" } as ToolbarItem2;
  const left = { id: "hardcoded-separator-1" } as ToolbarItem2;
  const right = { id: "hardcoded-separator-2" } as ToolbarItem2;
  const positions = pluginPositions({ left: [inline], center: [id], right: [], isReorderDisabled: true });
  assert.equal(positions.get(id), "center");
  assert.equal(positions.size, 1);
  const matches = (item: ToolbarItem2) => item === id;
  const items = [inline, left, id, right];
  const moved = placeInHost(items, matches, "left", id);
  assert.deepEqual(moved, [inline, id, left, right]);
  assert.deepEqual(placeInHost(moved, matches, null, id), [inline, left, right]);
  const plugin: WegItem = { type: "Plugin", id: "uuid", plugin: id };
  const media: WegItem = { type: "Media", id: "player" };
  assert.deepEqual(placeInHost<WegItem>([plugin, media], (item) => item.type === "Plugin", "right", plugin), [media, plugin]);
});


test("replayed plugin placement is idempotent and keeps existing toolbar order", () => {
  const plugin = "@aevora/battery-status" as PluginId;
  const follower = "@aevora/display-status" as PluginId;
  const left = { id: "hardcoded-separator-1" } as ToolbarItem2;
  const right = { id: "hardcoded-separator-2" } as ToolbarItem2;
  const items = [plugin, follower, left, right];
  const matches = (item: ToolbarItem2) => item === plugin;
  assert.strictEqual(placeInHost(items, matches, "left", plugin), items);
  assert.deepEqual(placeInHost([plugin, follower, left, plugin, right], matches, "left", plugin), items);
  assert.strictEqual(placeInHost(items, matches, "invalid", plugin), items);
});

test("dock placement preserves its slot, reconciles canonical IDs, and keeps other items", () => {
  const id = "@aevora/battery-status" as PluginId;
  const left: WegItem = { type: "Separator", id: "hardcoded-separator-1" };
  const right: WegItem = { type: "Separator", id: "hardcoded-separator-2" };
  const plugin: WegItem = { type: "Plugin", id: "canonical", plugin: id };
  const duplicate: WegItem = { type: "Plugin", id: "stale", plugin: id };
  const media: WegItem = { type: "Media", id: "player" };
  const matches = (item: WegItem) => item.type === "Plugin" && item.plugin === id;
  const items = [left, right, plugin, media];
  assert.strictEqual(placeInHost(items, matches, "right", { ...plugin }), items);
  assert.deepEqual(placeInHost([duplicate, left, right, duplicate, media], matches, "right", plugin), items);
  assert.deepEqual(placeInHost([left, plugin, media, right], matches, "center", plugin), [left, plugin, media, right]);
});

test("default card layout is translated relative to vertically stacked monitor work areas", () => {
  const cards: Card[] = ["notes", "todo", "calendar", "focus", "performance"];
  for (const scale of [1, 1.25, 1.5]) {
    for (const top of [-1080, 120, 900]) {
      const original = cards.map((card) => cardRect(card, { availWidth: 1536, availHeight: 816 }, scale));
      const translated = cards.map((card) => cardRect(card, { availWidth: 1536, availHeight: 816, availTop: top }, scale));
      translated.forEach((rect, i) => {
        const base = original[i]!;
        assert.equal(rect.top - base.top, top * scale);
        assert.equal(rect.bottom - base.bottom, top * scale);
        assert.ok(rect.top >= top * scale && rect.bottom <= (top + 816) * scale);
      });
    }
  }
});
