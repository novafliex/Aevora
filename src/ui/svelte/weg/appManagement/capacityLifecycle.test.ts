import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeDockWidth, planDockCapacity, snapScrollOffset, ARROW_WIDTH, DEFAULT_MAX_VISIBLE_APPS, MAX_VISIBLE_OPTIONS, countCapacityItems, normalizeMaxVisibleApps, readPersistedMaxVisible, serializeMaxVisible, normalizeHoverScale, readPersistedHoverScale, serializeHoverScale, normalizeAnimationMode, readPersistedAnimationMode, animationDurationMs, readPersistedBoolean, serializeBoolean } from "./capacity.ts";
import { reconcileDockItems } from "./lifecycle.ts";
import { isSameAppItem, isWindowOfItem } from "./appIdentity.ts";
import type { UserAppWindow, WegItem } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

const planFor = (itemCount: number, screenWidth = 1707, percent = 80, mediaVisible = true, maxVisible = DEFAULT_MAX_VISIBLE_APPS) =>
  planDockCapacity({ screenWidth, percent, itemCount, maxVisible, mediaVisible, margin: 16, padding: 7, preferredSize: 43, gap: 9 });

test("5/10/20/30 icons use growth, bounded shrink and whole-slot overflow", () => {
  const plans = [5,10,20,30].map(count => planFor(count));
  assert.equal(plans[0]!.itemSize, 43);
  assert.equal(plans[1]!.itemSize, 43);
  assert.ok(plans[1]!.viewportWidth > plans[0]!.viewportWidth);
  assert.ok(plans[2]!.itemSize <= 43);
  assert.ok(plans[2]!.itemSize >= 35);
  assert.equal(plans[3]!.overflowing, true);
  assert.ok(plans[3]!.slots < 30);
  for (const p of plans) {
    assert.equal(p.mediaWidth, 426);
    assert.equal(p.viewportWidth, p.slots * p.itemSize + Math.max(0,p.slots-1) * 9);
    assert.ok(p.viewportWidth + p.mediaWidth + p.mediaGap + (p.overflowing ? ARROW_WIDTH*2 : 0) <= p.contentWidth);
  }
});

test("compact media on a smaller monitor preserves app space and width setting", () => {
  const p = planFor(30, 580, 80);
  assert.ok(p.mediaWidth < 426);
  assert.ok(p.mediaWidth >= 200);
  assert.ok(p.slots >= 1);
  assert.equal(p.maximumWidth, 464);
  assert.ok(p.viewportWidth + p.mediaWidth + p.mediaGap + ARROW_WIDTH*2 <= p.contentWidth);
  assert.equal(planFor(30, 1707, 60).maximumWidth, 1024);
  assert.ok(planFor(30, 1707, 80, false, 30).slots > planFor(30, 1707, 80, true, 30).slots);
});

test("default max visible is 10: 10 fits, 11th starts scrolling", () => {
  const ten = planFor(10);
  assert.equal(ten.overflowing, false);
  assert.equal(ten.slots, 10);
  assert.equal(ten.viewportWidth, 10 * ten.itemSize + 9 * 9);
  const eleven = planFor(11);
  assert.equal(eleven.overflowing, true);
  assert.equal(eleven.slots, 10);
  assert.equal(eleven.viewportWidth, ten.viewportWidth);
  assert.ok(even(eleven));
  // Hidden apps beyond the limit must not shrink the visible icons.
  for (const count of [11, 18, 20, 30]) {
    const plan = planFor(count);
    assert.equal(plan.itemSize, ten.itemSize);
    assert.equal(plan.viewportWidth, ten.viewportWidth);
    assert.equal(plan.slots, 10);
  }
  assert.equal(countCapacityItems([{ type: "AppOrFile" }, { type: "Separator" }, { type: "Plugin" }, { type: "Separator" }]), 2);
});

function even(p: ReturnType<typeof planFor>) {
  return p.viewportWidth + p.mediaWidth + p.mediaGap + ARROW_WIDTH * 2 <= p.contentWidth;
}

test("configured max visible limits 8/10/12/14/16/20, independent of width and media", () => {
  for (const limit of MAX_VISIBLE_OPTIONS) {
    const fits = planFor(limit, 2560, 80, true, limit);
    assert.equal(fits.overflowing, false);
    assert.equal(fits.slots, limit);
    const overflow = planFor(limit + 1, 2560, 80, true, limit);
    assert.equal(overflow.overflowing, true);
    assert.equal(overflow.slots, limit);
    assert.ok(even(overflow));
    const noMedia = planFor(limit + 1, 2560, 80, false, limit);
    assert.equal(noMedia.overflowing, true);
    assert.equal(noMedia.slots, limit);
  }
});

test("narrow screen scrolls before reaching the configured max visible", () => {
  const narrow = planFor(10, 580, 80, true, 10);
  assert.equal(narrow.overflowing, true);
  assert.ok(narrow.slots >= 1 && narrow.slots < 10);
  assert.ok(even(narrow));
  const noMedia = planFor(10, 580, 80, false, 10);
  assert.equal(noMedia.overflowing, true);
  assert.ok(noMedia.slots >= narrow.slots);
  assert.ok(noMedia.slots < 10);
  assert.equal(planFor(0, 580, 80, true, 10).overflowing, false);
});

test("max visible configuration persists, validates and defaults safely", () => {
  assert.equal(DEFAULT_MAX_VISIBLE_APPS, 10);
  assert.deepEqual([...MAX_VISIBLE_OPTIONS], [8, 10, 12, 14, 16, 20]);
  assert.equal(readPersistedMaxVisible(null), 10);
  assert.equal(readPersistedMaxVisible(""), 10);
  assert.equal(readPersistedMaxVisible("garbage"), 10);
  assert.equal(normalizeMaxVisibleApps(11), 10);
  for (const limit of MAX_VISIBLE_OPTIONS) {
    assert.equal(readPersistedMaxVisible(serializeMaxVisible(limit)), limit);
  }
  assert.equal(serializeMaxVisible(999), "10");
});

test("hover, animation and stacking preferences validate, persist and default safely", () => {
  assert.equal(readPersistedHoverScale(null), 1.1);
  assert.equal(readPersistedHoverScale("1.2"), 1.2);
  assert.equal(readPersistedHoverScale("1.1"), 1.1);
  assert.equal(readPersistedHoverScale("1"), 1);
  assert.equal(readPersistedHoverScale("2"), 1.1);
  assert.equal(normalizeHoverScale(1.1), 1.1);
  assert.equal(serializeHoverScale(1.3), "1.1");

  assert.equal(readPersistedAnimationMode(null), "full");
  assert.equal(readPersistedAnimationMode("off"), "off");
  assert.equal(readPersistedAnimationMode("subtle"), "subtle");
  assert.equal(readPersistedAnimationMode("bogus"), "full");
  assert.equal(normalizeAnimationMode("full"), "full");
  assert.equal(animationDurationMs("off"), 0);
  assert.ok(animationDurationMs("subtle") > 0 && animationDurationMs("subtle") < animationDurationMs("full"));

  assert.equal(readPersistedBoolean(null, false), false);
  assert.equal(readPersistedBoolean("true", false), true);
  assert.equal(readPersistedBoolean("false", true), false);
  assert.equal(readPersistedBoolean("garbage", false), false);
  assert.equal(serializeBoolean(true), "true");
  assert.equal(serializeBoolean(false), "false");

  // Explicit settings below 32 DIP must not be enlarged by overflow handling.
  const tiny = planDockCapacity({ screenWidth: 1707, percent: 80, itemCount: 20, maxVisible: 10, mediaVisible: true, margin: 16, padding: 7, preferredSize: 28, gap: 9 });
  assert.equal(tiny.itemSize, 28);
});

test("saved width validation and snap never exceed legal boundaries", () => {
  assert.equal(normalizeDockWidth("garbage"),80);
  assert.equal(normalizeDockWidth(30),80);
  assert.equal(normalizeDockWidth(90),90);
  assert.equal(snapScrollOffset(70,52,520),52);
  assert.equal(snapScrollOffset(510,52,520),520);
  assert.equal(snapScrollOffset(-20,52,520),0);
});

function windowFor(n: number, extra: Partial<UserAppWindow> = {}): UserAppWindow {
  return {
    id: `window-${n}`, appName: `Test ${n}`, title: `Window ${n}`,
    umid: `test.app.${n}`, process: { id: n, path: `C:\Apps\App${n}.exe` },
    relaunch: null, isIconic: false, lastForegroundAt: 0,
    preventPinning:false, ...extra,
  } as UserAppWindow;
}

const makeItem = (w: UserAppWindow, pinned = false): AppOrFileWegItem => ({
  type: "AppOrFile", id: "item-" + w.umid, displayName: w.appName,
  path: w.process.path?.toString() ?? "", umid: w.umid, pinned,
  preventPinning:false, relaunch: w.relaunch,
});
const media: WegItem = {type:"Media",id:"media"};
const sep: WegItem = {type:"Separator",id:"right"};
const options = {
  matches: isWindowOfItem, sameApplication: isSameAppItem,
  isInTray: () => false, createItem: (w:UserAppWindow) => makeItem(w),
  insertionBoundary: "right",
};

test("5/10/20/30 real identity fixtures add and remove temporary app entries in stable order", () => {
  const pinned = makeItem(windowFor(90), true);
  let items: WegItem[] = [pinned,sep,media];
  for (const count of [5,10,20,30]) {
    const windows=Array.from({length:count},(_,i)=>windowFor(i+1));
    items=reconcileDockItems(items,windows,options);
    assert.equal(items.filter(x=>x.type==="AppOrFile").length,count+1);
    assert.equal(items[0],pinned);
    assert.equal(items.at(-1),media);
    assert.equal(new Set(items.map(i=>i.id)).size,items.length);
    assert.equal(reconcileDockItems(items,windows,options),items,"unchanged event must not cause new state");
  }
  items=reconcileDockItems(items,[],options);
  assert.deepEqual(items,[pinned,sep,media]);
});

test("same AUMID windows group, minimized windows persist, tray-only survives", () => {
  const first=windowFor(1);
  const second=windowFor(1,{id:"another-window",isIconic:true});
  let items=reconcileDockItems([sep], [first,second], options);
  assert.equal(items.length,2);
  assert.equal(reconcileDockItems(items,[second],options),items);
  const trayOptions={...options,isInTray:(item:AppOrFileWegItem)=>item.umid===first.umid};
  assert.equal(reconcileDockItems(items,[],trayOptions),items);
  assert.deepEqual(reconcileDockItems(items,[],options),[sep]);
});

test("pinned item claims matching temporary entries with case-insensitive AUMIDs", () => {
  const first=windowFor(1);
  const pinned=makeItem(first,true);
  const temporary={...makeItem(first),id:"temp"};
  const items:WegItem[]=[pinned, temporary, sep];
  assert.deepEqual(reconcileDockItems(items,[{...first,umid:first.umid!.toUpperCase()}],options),[pinned,sep]);
});

test("explicit web apps sharing an executable retain distinct stable identities", () => {
  const w1=windowFor(1);
  const w2=windowFor(2,{process:w1.process});
  const items=reconcileDockItems([sep],[w1,w2],options);
  assert.equal(items.length,3);
});
