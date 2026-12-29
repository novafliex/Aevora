import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read = file => readFileSync(new URL("../../src/background/" + file, import.meta.url), "utf8");
const desktop = read("aevora_desktop.rs");
const tray = read("aevora_tray.rs");

test("normal desktop never installs a mouse hook or injects input", () => {
  for (const token of ["WH_MOUSE_LL","SetWindowsHookExW","sync_menu_hook","AevoraDesktopMenuHost",
    "keybd_event","SendInput(","WindowFromPoint(","WM_APP_SHOW_DESKTOP_MENU","WM_APP_SHOW_EDIT_MENU"]) {
    assert.equal((desktop + tray).includes(token),false,token);
  }
});

test("only the editor window handles desktop right-clicks", () => {
  assert.equal((desktop.match(/WM_RBUTTONUP/g)||[]).length,1);
  assert.match(desktop,/WM_RBUTTONUP => \{\s*unsafe \{ show_edit_menu\(hwnd\)/);
  assert.equal((desktop.match(/CreateWindowExW\(/g)||[]).length,1);
  assert.ok(desktop.includes("!crate::aevora_tray::is_aevora_desktop_active()"));
});

test("tray provides direct edit, component and settings actions", () => {
  for(const cmd of ["MENU_EDIT_DESKTOP","MENU_ADD_COMPONENT","MENU_OPEN_SETTINGS"]) {
    assert.equal(tray.split(cmd).length-1,3,cmd);
  }
  assert.ok(tray.includes('show_settings_at("/components#component-library")'));
  assert.ok(tray.includes('crate::aevora_desktop::start_edit_mode()'));
});

