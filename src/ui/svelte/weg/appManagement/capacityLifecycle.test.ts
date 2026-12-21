import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeDockWidth, planDockCapacity, snapScrollOffset, ARROW_WIDTH } from "./capacity.ts";
import { reconcileDockItems } from "./lifecycle.ts";
import { isSameAppItem, isWindowOfItem } from "./appIdentity.ts";
import type { UserAppWindow, WegItem } from "@seelen-ui/lib/types";
import type { AppOrFileWegItem } from "../types.ts";

const planFor = (itemCount: number, screenWidth = 1707, percent = 80, mediaVisible = true) =>
  planDockCapacity({ screenWidth, percent, itemCount, mediaVisible, margin: 16, padding: 7, preferredSize: 43, gap: 9 });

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
  assert.ok(planFor(30, 1707, 80, false).slots > planFor(30).slots);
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
