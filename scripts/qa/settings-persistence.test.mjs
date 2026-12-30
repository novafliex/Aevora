import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import * as signals from "@preact/signals";
import { SerialWorkQueue } from "../../libs/ui/svelte/utils/serialWorkQueue.ts";
import { applyLocalEdits } from "../../src/ui/react/settings/state/settingsEdit.ts";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const initial = { language:"zh", pollingInterval:2, hardwareAcceleration:true, unstableOptimizations:false, byWidget:{}, byApp:[], monitorsV3:{}, wallpaperCollections:[] };
function fixture() {
  let disk = structuredClone(initial);
  const errors = [], writes = [];
  const host = { errors, writes, disk:()=>structuredClone(disk), beforeWrite:async()=>{} };
  host.open = () => {
    const names = new Proxy({}, {get:(_,name)=>name});
    const invoke = async (cmd,args) => {
      if(cmd==="StateGetSettings") return host.disk();
      if(cmd==="StateGetSettingsByApp") return [];
      if(cmd==="StateGetDefaultSettings" || cmd==="StateGetDefaultMonitorSettings") return {};
      assert.equal(cmd,"StateMergeSettings");
      writes.push(args);
      await host.beforeWrite();
      disk=structuredClone(args.settings); if(host.loseReply) throw Error("reply lost");
      return host.disk();
    };
    const env = { ...signals, invoke, SeelenCommand:names, SeelenEvent:names, subscribe:()=>{},
      SerialWorkQueue, applyLocalEdits, monitors:signals.signal([]), cloneDeep:structuredClone,
      flushGlass:async()=>{}, Modal:{error:e=>errors.push(e)}, i18n:{changeLanguage:()=>{}},
      hasPermissionsChanges:signals.signal(false),permissionEditRevision:signals.signal(0) };
    const source=fs.readFileSync(new URL("../../src/ui/react/settings/state/mod.ts",import.meta.url),"utf8");
    const code=stripTypeScriptTypes(source).replace(/^import .*;$/gm,"").replace(/^export /gm,"");
    return new AsyncFunction(...Object.keys(env),code+"\nreturn {settings,needRestart,saveSettings,saveSettingsUntilClean,hasChanges};")(...Object.values(env));
  };
  return host;
}

test("failure restores confirmed state, then retry persists across module reload", async()=>{
  const host=fixture(), ui=await host.open();
  host.beforeWrite=()=>{throw Error("disk full")};
  ui.settings.value={...ui.settings.value,hardwareAcceleration:false};
  assert.equal(await ui.saveSettings(),false);
  assert.equal(host.errors.length,1);
  assert.equal(ui.settings.value.hardwareAcceleration,true);
  assert.equal(ui.hasChanges.value,false);
  host.beforeWrite=async()=>{};
  ui.settings.value={...ui.settings.value,hardwareAcceleration:false};
  assert.equal(await ui.saveSettingsUntilClean(),true);
  assert.equal((await host.open()).settings.value.hardwareAcceleration,false);
});

for(const fail of [false,true]) test("new edits survive a pending "+(fail?"rejection":"success"),async()=>{
  const host=fixture(), ui=await host.open();
  const gate=Promise.withResolvers(), started=Promise.withResolvers();
  host.beforeWrite=async()=>{started.resolve();await gate.promise};
  ui.settings.value={...ui.settings.value,pollingInterval:5,hardwareAcceleration:false};
  const first=ui.saveSettings();
  await started.promise;
  ui.settings.value={...ui.settings.value,pollingInterval:9};
  if(fail) gate.reject(Error("disk full")); else gate.resolve();
  assert.equal(await first,!fail);
  host.beforeWrite=async()=>{};
  assert.equal(ui.settings.value.pollingInterval,9);
  assert.equal(ui.settings.value.hardwareAcceleration,fail);
  assert.equal(await ui.saveSettingsUntilClean(),true);
  const fresh=await host.open();
  assert.equal(fresh.settings.value.pollingInterval,9);
  assert.equal(fresh.settings.value.hardwareAcceleration,fail);
});

test("automatic save coalesces a burst into one write",async()=>{
  const host=fixture(), ui=await host.open();
  for(const pollingInterval of [4,7,11]) ui.settings.value={...ui.settings.value,pollingInterval};
  await new Promise(resolve=>setTimeout(resolve,650));
  assert.equal(host.writes.length,1);
  assert.equal(host.disk().pollingInterval,11);
});

test("a lost acknowledgement reads back the committed value",async()=>{
  const host=fixture(), ui=await host.open();
  host.loseReply=true;
  ui.settings.value={...ui.settings.value,pollingInterval:12};
  assert.equal(await ui.saveSettings(),false);
  assert.equal(host.disk().pollingInterval,12);
  assert.equal(ui.settings.value.pollingInterval,12);
  assert.equal(ui.hasChanges.value,false);
});

test("restart indicator follows both renderer settings through revert and rollback", async()=>{
  const host=fixture(),ui=await host.open();
  assert.equal(ui.needRestart.value,false);
  ui.settings.value={...ui.settings.value,unstableOptimizations:true};
  assert.equal(ui.needRestart.value,true);
  ui.settings.value={...ui.settings.value,unstableOptimizations:false};
  assert.equal(ui.needRestart.value,false);
  ui.settings.value={...ui.settings.value,hardwareAcceleration:false};
  assert.equal(ui.needRestart.value,true);
  host.beforeWrite=()=>{throw Error("not writable")};
  assert.equal(await ui.saveSettings(),false);
  assert.equal(ui.needRestart.value,false);
});


test("workspace failure keeps edits for explicit retry without an automatic write loop", async () => {
  const host = fixture();
  const ui = await host.open();
  const id = "@local/aevora-workspace";
  const workspace = { enabled: true, $instances: { a: { title: "常用应用" }, b: { title: "AI 工作区" } } };
  ui.settings.value = { ...ui.settings.value, byWidget: { [id]: workspace } };
  host.beforeWrite = () => { throw Error("disk full"); };
  assert.equal(await ui.saveSettingsUntilClean(), false);
  assert.equal(ui.hasChanges.value, true);
  assert.deepEqual(ui.settings.value.byWidget[id], workspace);
  await new Promise(resolve => setTimeout(resolve, 550));
  assert.equal(host.writes.length, 1);
  host.beforeWrite = async () => {};
  assert.equal(await ui.saveSettingsUntilClean(), true);
  assert.deepEqual((await host.open()).settings.value.byWidget[id], workspace);
});
