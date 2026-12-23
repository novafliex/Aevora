"""End-to-end interaction test for the Aevora Workspaces widget (browser harness).

Runs against the local harness page bundled from the same ui.ts/model.ts/launch.ts as the real
widget. Native Tauri integration (file persistence, icon extraction, window activation, native
file drops) is verified separately against the deployed widget.

Usage:
    python tests/ui_harness_test.py [base_url]
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765"
ARTIFACTS = Path(r"D:\Software\Aevora\backup\v3")
ARTIFACTS.mkdir(parents=True, exist_ok=True)
TEMP_FILE = ARTIFACTS / "workspace-drop-test-file.txt"


def cfg(page: Page) -> dict:
    return page.evaluate("JSON.parse(JSON.stringify(window.__workspaceHarness.app.config))")


def group_id(page: Page, name: str) -> str:
    for group in cfg(page)["groups"]:
        if group["name"] == name:
            return group["id"]
    raise AssertionError(f"group not found: {name}")


def item_id(page: Page, group_name: str, item_name: str) -> str:
    gid = group_id(page, group_name)
    group = next(g for g in cfg(page)["groups"] if g["id"] == gid)
    for item in group["items"]:
        if item["name"] == item_name:
            return item["id"]
    raise AssertionError(f"item not found: {group_name}/{item_name}")


def wait_idle(page: Page, ms: int = 120) -> None:
    page.wait_for_timeout(ms)


def open_root_menu(page: Page) -> None:
    page.locator(".workspace-root").dispatch_event(
        "contextmenu", {"clientX": 430, "clientY": 420, "button": 2}
    )
    page.wait_for_selector(".context-menu")


def click_menu(page: Page, text: str) -> None:
    page.locator(".context-menu .menu-item").filter(has_text=text).first.click()
    wait_idle(page)


def open_item_menu(page: Page, gid: str, iid: str) -> None:
    page.locator(f'.item-wrap[data-group-id="{gid}"][data-item-id="{iid}"]').dispatch_event(
        "contextmenu", {"clientX": 220, "clientY": 360, "button": 2}
    )
    page.wait_for_selector(".context-menu")


def open_group_menu(page: Page, gid: str) -> None:
    page.locator(f'.workspace-group[data-group-id="{gid}"] .group-head').first.dispatch_event(
        "contextmenu", {"clientX": 220, "clientY": 310, "button": 2}
    )
    page.wait_for_selector(".context-menu")


def add_item_via_modal(
    page: Page,
    gid: str,
    *,
    name: str,
    item_type: str,
    target: str,
    icon_text: str = "",
    args: str = "",
    working_dir: str = "",
    column_override: str | None = None,
) -> None:
    page.locator(f'.workspace-group[data-group-id="{gid}"] .add-item-tile').click()
    modal = page.locator(".workspace-modal")
    modal.wait_for()
    modal.locator('select[name="type"]').select_option(item_type)
    modal.locator('input[name="name"]').fill(name)
    modal.locator('input[name="target"]').fill(target)
    modal.locator('input[name="args"]').fill(args)
    modal.locator('input[name="workingDir"]').fill(working_dir)
    if icon_text:
        modal.locator('input[name="iconText"]').fill(icon_text)
    modal.locator('button[type="submit"]').click()
    wait_idle(page)
    assert page.locator(".workspace-modal").count() == 0, "item modal should close after submit"


def run() -> None:
    console_errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1600, "height": 900},
            device_scale_factor=1,
            accept_downloads=True,
            permissions=["clipboard-read", "clipboard-write"],
        )
        page = context.new_page()
        page.on("pageerror", lambda error: console_errors.append(f"pageerror: {error}"))
        page.on(
            "console",
            lambda msg: console_errors.append(f"console.{msg.type}: {msg.text}")
            if msg.type == "error"
            else None,
        )
        page.goto(f"{BASE_URL}/harness.html", wait_until="networkidle")
        page.wait_for_selector(".workspace-group")
        wait_idle(page, 300)

        # 1. Default layout restored from the real legacy data.
        config = cfg(page)
        assert [g["name"] for g in config["groups"]] == ["AI Workspace", "Development"]
        assert [i["name"] for i in config["groups"][0]["items"]] == ["OpenCode", "Orca", "Codex"]
        assert [i["name"] for i in config["groups"][1]["items"]] == ["Course", "Personal", "VS Code", "Terminal"]
        assert page.locator(".workspace-group").count() == 2
        assert page.locator(".item-wrap").count() == 7
        assert page.locator(".edit-bar").count() == 0, "normal desktop mode must stay clean"
        page.screenshot(path=str(ARTIFACTS / "workspaces-01-default.png"))

        # 2. Normal click launches the entry (harness records it).
        page.locator(".item-wrap").filter(has_text="OpenCode").locator(".workspace-item").click()
        wait_idle(page)
        launch = page.evaluate("window.__workspaceHarness.state.lastLaunch")
        assert launch["name"] == "OpenCode" and launch["type"] == "application"
        assert launch["target"].endswith(r"\opencode.exe")

        # 3. Right-click root -> enter edit mode; no modal focus leak in normal mode.
        assert page.evaluate("window.__workspaceHarness.state.editing") is False
        open_root_menu(page)
        menu_texts = page.locator(".context-menu .menu-item").all_inner_texts()
        assert any("进入编辑模式" in t for t in menu_texts)
        assert any("新建工作区" in t for t in menu_texts)
        click_menu(page, "进入编辑模式")
        assert page.locator(".edit-bar").count() == 1
        assert page.locator(".add-group-btn").count() == 1
        assert page.locator(".group-tools").count() == 2
        assert page.locator(".add-item-tile").count() == 2
        assert page.evaluate("window.__workspaceHarness.state.editing") is True

        # 4. Create a new arbitrary workspace.
        page.locator(".add-group-btn").click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        # Modal enlarges the simulated window so the form fits comfortably.
        assert page.evaluate("window.__workspaceHarness.state.lastRect.right - window.__workspaceHarness.state.lastRect.left") >= 460
        modal.locator('input[name="name"]').fill("游戏")
        modal.locator('input[name="icon"]').fill("🎮")
        modal.locator('input[name="columns"]').fill("2")
        modal.locator('input[name="gap"]').fill("12")
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        game_gid = group_id(page, "游戏")
        assert cfg(page)["groups"][-1]["name"] == "游戏"
        assert cfg(page)["groups"][-1]["icon"] == "🎮"
        assert cfg(page)["groups"][-1]["columns"] == 2
        assert page.locator(f'.workspace-group[data-group-id="{game_gid}"]').count() == 1

        # 5. Add all five entry types.
        add_item_via_modal(
            page,
            game_gid,
            name="计算器",
            item_type="application",
            target=r"C:\Windows\System32\calc.exe",
            icon_text="🧮",
            working_dir=r"C:\Windows\System32",
        )
        add_item_via_modal(
            page, game_gid, name="项目资料", item_type="folder", target=r"D:\Projects", icon_text="📁"
        )
        add_item_via_modal(
            page, game_gid, name="资料.pdf", item_type="file", target=r"D:\Docs\资料.pdf", icon_text="📄"
        )
        add_item_via_modal(
            page, game_gid, name="Example", item_type="url", target="https://example.com", icon_text="🌐"
        )
        add_item_via_modal(
            page,
            game_gid,
            name="Git 状态",
            item_type="command",
            target="git status",
            icon_text=">_",
            working_dir=r"D:\Repo",
        )
        game = next(g for g in cfg(page)["groups"] if g["id"] == game_gid)
        assert [i["type"] for i in game["items"]] == ["application", "folder", "file", "url", "command"]
        assert game["items"][4]["workingDir"] == r"D:\Repo"
        assert page.locator(f'.workspace-group[data-group-id="{game_gid}"] .item-wrap').count() == 5
        # Grid auto-wraps at 2 columns and stays above the dock reserve (788 px in 900 px viewport).
        rect = page.evaluate("window.__workspaceHarness.state.lastRect")
        assert rect["bottom"] <= 900 - 112, f"widget bottom {rect['bottom']} overruns dock reserve"
        assert rect["left"] >= 0 and rect["right"] <= 1600

        # 6. Edit a shortcut: name, icon, args, working directory.
        calc_iid = item_id(page, "游戏", "计算器")
        page.locator(f'.item-wrap[data-item-id="{calc_iid}"] .workspace-item').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        modal.locator('input[name="name"]').fill("系统计算器")
        modal.locator('input[name="iconText"]').fill("🧮")
        modal.locator('input[name="args"]').fill("--test")
        modal.locator('input[name="workingDir"]').fill(r"D:\Windows")
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        edited = next(i for i in next(g for g in cfg(page)["groups"] if g["id"] == game_gid)["items"] if i["id"] == calc_iid)
        assert edited["name"] == "系统计算器" and edited["args"] == "--test" and edited["workingDir"] == r"D:\Windows"

        # 7. Move an entry to another workspace via the item context menu.
        open_item_menu(page, game_gid, calc_iid)
        item_menu = page.locator(".context-menu .menu-item").all_inner_texts()
        for expected in ["打开", "编辑", "更换图标", "移动至其他工作区", "移除快捷入口"]:
            assert any(expected in text for text in item_menu), f"missing item menu entry: {expected}"
        click_menu(page, "移动至其他工作区")
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        dev_gid = group_id(page, "Development")
        modal.locator('select[name="targetGroupId"]').select_option(dev_gid)
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        dev = next(g for g in cfg(page)["groups"] if g["id"] == dev_gid)
        game = next(g for g in cfg(page)["groups"] if g["id"] == game_gid)
        assert dev["items"][-1]["id"] == calc_iid
        assert all(i["id"] != calc_iid for i in game["items"])

        # 8. Drag reorder within a group: move Terminal before Course.
        terminal_iid = item_id(page, "Development", "Terminal")
        course_iid = item_id(page, "Development", "Course")
        source = page.locator(f'.item-wrap[data-item-id="{terminal_iid}"]')
        target = page.locator(f'.item-wrap[data-item-id="{course_iid}"]')
        source.drag_to(target, target_position={"x": 8, "y": 34})
        wait_idle(page, 250)
        dev = next(g for g in cfg(page)["groups"] if g["id"] == dev_gid)
        assert [i["name"] for i in dev["items"]] == ["Terminal", "Course", "Personal", "VS Code", "系统计算器"], [i["name"] for i in dev["items"]]

        # 9. Drag across groups: move OpenCode before Terminal in Development (both groups visible).
        opencode_iid = item_id(page, "AI Workspace", "OpenCode")
        ai_gid = group_id(page, "AI Workspace")
        terminal_iid = item_id(page, "Development", "Terminal")
        page.locator(f'.item-wrap[data-item-id="{opencode_iid}"]').drag_to(
            page.locator(f'.item-wrap[data-item-id="{terminal_iid}"]'),
            target_position={"x": 8, "y": 34},
        )
        wait_idle(page, 250)
        ai = next(g for g in cfg(page)["groups"] if g["id"] == ai_gid)
        dev = next(g for g in cfg(page)["groups"] if g["id"] == dev_gid)
        assert [i["name"] for i in ai["items"]] == ["Orca", "Codex"], [i["name"] for i in ai["items"]]
        assert dev["items"][0]["id"] == opencode_iid, [i["name"] for i in dev["items"]]
        assert [i["name"] for i in dev["items"]] == ["OpenCode", "Terminal", "Course", "Personal", "VS Code", "系统计算器"]
        page.screenshot(path=str(ARTIFACTS / "workspaces-02-editing-drag.png"))

        # 10. Group rename/icon/columns/gap via header edit control.
        page.locator(f'.workspace-group[data-group-id="{game_gid}"] .group-tools [data-action="edit-group"]').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        modal.locator('input[name="name"]').fill("我的游戏")
        modal.locator('input[name="icon"]').fill("🕹")
        modal.locator('input[name="columns"]').fill("3")
        modal.locator('input[name="gap"]').fill("14")
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        game = next(g for g in cfg(page)["groups"] if g["id"] == game_gid)
        assert game["name"] == "我的游戏" and game["icon"] == "🕹" and game["columns"] == 3 and game["gap"] == 14

        # 11. Group ordering (up/down) and hide/show.
        page.locator(f'.workspace-group[data-group-id="{game_gid}"] [data-action="move-group-up"]').click()
        wait_idle(page)
        assert [g["name"] for g in cfg(page)["groups"]] == ["AI Workspace", "我的游戏", "Development"]
        page.locator(f'.workspace-group[data-group-id="{game_gid}"] [data-action="move-group-up"]').click()
        wait_idle(page)
        assert [g["name"] for g in cfg(page)["groups"]] == ["我的游戏", "AI Workspace", "Development"]
        page.locator(f'.workspace-group[data-group-id="{game_gid}"] [data-action="move-group-down"]').click()
        wait_idle(page)
        assert [g["name"] for g in cfg(page)["groups"]] == ["AI Workspace", "我的游戏", "Development"]

        open_group_menu(page, game_gid)
        group_menu = page.locator(".context-menu .menu-item").all_inner_texts()
        for expected in ["添加快捷入口", "重命名工作区", "上移工作区", "下移工作区", "隐藏工作区", "删除工作区"]:
            assert any(expected in text for text in group_menu), f"missing group menu entry: {expected}"
        click_menu(page, "隐藏工作区")
        assert next(g for g in cfg(page)["groups"] if g["id"] == game_gid)["visible"] is False
        assert page.locator(f'.workspace-group[data-group-id="{game_gid}"] .hidden-badge').count() == 1
        # Exit edit mode: hidden group disappears from the clean desktop.
        page.locator('.edit-bar [data-action="exit-edit"]').click()
        wait_idle(page)
        assert page.locator(f'.workspace-group[data-group-id="{game_gid}"]').count() == 0
        assert page.locator(".edit-bar").count() == 0
        assert page.evaluate("window.__workspaceHarness.state.editing") is False
        # Show it again via root menu -> edit -> group menu.
        open_root_menu(page)
        click_menu(page, "进入编辑模式")
        open_group_menu(page, game_gid)
        click_menu(page, "显示工作区")
        page.locator('.edit-bar [data-action="exit-edit"]').click()
        wait_idle(page)
        assert page.locator(f'.workspace-group[data-group-id="{game_gid}"]').count() == 1

        # 12. Layout settings dialog: changes are applied and window stays on-screen.
        open_root_menu(page)
        click_menu(page, "进入编辑模式")
        page.locator('.edit-bar [data-action="settings"]').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        modal.locator('input[name="iconSize"]').fill("40")
        modal.locator('input[name="iconGap"]').fill("10")
        modal.locator('input[name="groupGap"]').fill("24")
        modal.locator('select[name="anchor"]').select_option("right")
        modal.locator('input[name="offsetX"]').fill("-20")
        modal.locator('input[name="offsetY"]').fill("30")
        modal.locator('[data-opacity-input]').fill("0.6")
        assert modal.locator("[data-opacity-output]").inner_text() == "60%"
        modal.locator('input[name="showDividers"]').uncheck()
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        settings = cfg(page)["settings"]
        assert settings["iconSize"] == 40 and settings["iconGap"] == 10 and settings["groupGap"] == 24
        assert settings["anchor"] == "right" and settings["offsetX"] == -20 and settings["offsetY"] == 30
        assert settings["cardOpacity"] == 0.6 and settings["showDividers"] is False
        assert page.locator(".group-divider").count() == 0
        rect = page.evaluate("window.__workspaceHarness.state.lastRect")
        assert rect["right"] <= 1600 and rect["bottom"] <= 900 - 112
        tile_width = page.evaluate(
            "getComputedStyle(document.querySelector('.workspace-group .workspace-item')).width"
        )
        assert float(tile_width.replace("px", "")) >= 90, tile_width
        page.screenshot(path=str(ARTIFACTS / "workspaces-03-settings.png"))

        # 13. Export configuration (download + clipboard).
        page.locator('.edit-bar [data-action="export"]').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        exported_text = modal.locator('textarea[name="exportText"]').input_value()
        exported = json.loads(exported_text)
        assert exported == cfg(page)
        with page.expect_download() as download_info:
            modal.locator('[data-action="export-download"]').click()
        download = download_info.value
        assert download.suggested_filename == "aevora-workspaces.json"
        downloaded_path = download.path()
        assert json.loads(Path(downloaded_path).read_text(encoding="utf-8")) == exported
        modal.locator('[data-action="export-copy"]').click()
        wait_idle(page)
        clipboard = page.evaluate("navigator.clipboard.readText()")
        assert json.loads(clipboard) == exported
        modal.locator('.modal-footer [data-action="modal-close"]').click()
        wait_idle(page)

        # 14. Import: invalid JSON rejected, valid JSON replaces configuration.
        page.locator('.edit-bar [data-action="import"]').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        modal.locator('textarea[name="importText"]').fill("{broken")
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        assert "无效" in modal.locator(".form-error").inner_text() or "JSON" in modal.locator(".form-error").inner_text()
        assert cfg(page)["groups"][0]["name"] == "AI Workspace"
        custom = {
            "version": 1,
            "settings": cfg(page)["settings"],
            "groups": [
                {
                    "id": "imported-group",
                    "name": "导入的工作区",
                    "icon": "★",
                    "visible": True,
                    "items": [
                        {
                            "id": "imported-item",
                            "name": "导入文件",
                            "type": "file",
                            "target": r"D:\Docs\imported.pdf",
                            "icon": "📄",
                            "args": "",
                            "workingDir": "",
                        }
                    ],
                }
            ],
        }
        modal.locator('textarea[name="importText"]').fill(json.dumps(custom, ensure_ascii=False))
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        config = cfg(page)
        assert [g["name"] for g in config["groups"]] == ["导入的工作区"]
        assert config["groups"][0]["items"][0]["name"] == "导入文件"
        assert json.loads(page.evaluate("localStorage.getItem('aevora-workspaces-harness-backup')"))["groups"][0]["name"] == "AI Workspace"

        # 15. Reset to default layout (with confirm) restores the original AI/Development entries.
        page.locator('.edit-bar [data-action="reset"]').click()
        modal = page.locator(".workspace-modal")
        modal.wait_for()
        modal.locator('button[type="submit"]').click()
        wait_idle(page)
        config = cfg(page)
        assert [g["name"] for g in config["groups"]] == ["AI Workspace", "Development"]
        assert len(config["groups"][0]["items"]) == 3 and len(config["groups"][1]["items"]) == 4
        assert config["settings"]["iconSize"] == 34 and config["settings"]["anchor"] == "left"

        # 16. Exit edit mode before native OS drop tests (normal clean desktop).
        page.locator('.edit-bar [data-action="exit-edit"]').click()
        wait_idle(page)

        # 17. External drop (native Tauri drag-drop simulation) with real file path.
        TEMP_FILE.write_text("do not delete me", encoding="utf-8")
        ai_gid = group_id(page, "AI Workspace")
        box = page.locator(f'.workspace-group[data-group-id="{ai_gid}"]').bounding_box()
        drop_x = box["x"] + box["width"] / 2
        drop_y = box["y"] + box["height"] / 2
        page.evaluate(
            "([x, y]) => window.__workspaceHarness.externalHover(x, y)",
            [drop_x, drop_y],
        )
        assert page.locator(f'.workspace-group[data-group-id="{ai_gid}"]').evaluate(
            "el => el.classList.contains('external-drop-target')"
        )
        page.evaluate(
            "([x, y, paths]) => window.__workspaceHarness.externalDrop(paths, x, y)",
            [drop_x, drop_y, [r"C:\Apps\NewApp.exe", r"D:\NewFolder", str(TEMP_FILE), "https://example.org/docs"]],
        )
        # Wait for async icon extraction to finish for the added application/folder/file entries.
        page.wait_for_function(
            """() => {
                const group = window.__workspaceHarness.app.config.groups.find(g => g.name === 'AI Workspace');
                const added = group.items.filter(i => ['NewApp', 'NewFolder', 'workspace-drop-test-file.txt', 'docs'].includes(i.name));
                return added.length === 4 && added.filter(i => i.type !== 'url').every(i => i.icon.startsWith('data:image/svg+xml'));
            }""",
            timeout=5000,
        )
        wait_idle(page)
        ai = next(g for g in cfg(page)["groups"] if g["name"] == "AI Workspace")
        added_by_name = {i["name"]: i for i in ai["items"]}
        assert added_by_name["NewApp"]["type"] == "application"
        assert added_by_name["NewFolder"]["type"] == "folder"
        assert added_by_name["workspace-drop-test-file.txt"]["type"] == "file"
        assert added_by_name["workspace-drop-test-file.txt"]["target"] == str(TEMP_FILE)
        assert added_by_name["docs"]["type"] == "url"
        assert added_by_name["NewApp"]["icon"].startswith("data:image/svg+xml")
        assert TEMP_FILE.exists()

        # 18. Open location + remove shortcut must not delete the original file.
        file_iid = added_by_name["workspace-drop-test-file.txt"]["id"]
        open_item_menu(page, ai_gid, file_iid)
        item_menu = page.locator(".context-menu .menu-item").all_inner_texts()
        assert any("打开文件所在位置" in t for t in item_menu)
        click_menu(page, "打开文件所在位置")
        wait_idle(page)
        assert page.evaluate("window.__workspaceHarness.state.lastLocation") == str(TEMP_FILE)
        open_item_menu(page, ai_gid, file_iid)
        click_menu(page, "移除快捷入口")
        wait_idle(page)
        ai = next(g for g in cfg(page)["groups"] if g["name"] == "AI Workspace")
        assert all(i["id"] != file_iid for i in ai["items"])
        assert TEMP_FILE.exists(), "removing a shortcut must never delete the original file"

        # 19. Persistence across reload (simulates widget restart).
        before_reload = cfg(page)
        stored = page.evaluate("localStorage.getItem('aevora-workspaces-harness-config')")
        assert json.loads(stored) == before_reload, "config must be saved after edits"
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".workspace-group")
        wait_idle(page, 300)
        after_reload = cfg(page)
        assert after_reload == before_reload, "custom configuration must survive a reload"
        page.screenshot(path=str(ARTIFACTS / "workspaces-04-after-drops.png"))

        # 20. Corrupt stored config falls back to defaults without overwriting the broken backup.
        page.evaluate("localStorage.setItem('aevora-workspaces-harness-config', '{broken json')")
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".workspace-group")
        wait_idle(page, 300)
        fallback = cfg(page)
        assert [g["name"] for g in fallback["groups"]] == ["AI Workspace", "Development"]
        assert page.evaluate("localStorage.getItem('aevora-workspaces-harness-backup')") == "{broken json"

        # 21. Dropping onto an empty configuration creates a new default workspace.
        page.evaluate("localStorage.removeItem('aevora-workspaces-harness-config')")
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".workspace-group")
        # Delete both groups through the UI (edit -> group delete confirm).
        open_root_menu(page)
        click_menu(page, "进入编辑模式")
        for name in ["Development", "AI Workspace"]:
            gid = group_id(page, name)
            open_group_menu(page, gid)
            click_menu(page, "删除工作区")
            modal = page.locator(".workspace-modal")
            modal.wait_for()
            modal.locator('button[type="submit"]').click()
            wait_idle(page)
        assert len(cfg(page)["groups"]) == 0
        page.locator('.edit-bar [data-action="exit-edit"]').click()
        wait_idle(page)
        # Drop over the empty workspace-root: creates "我的工作区".
        page.evaluate(
            "(paths) => window.__workspaceHarness.externalDrop(paths, 200, 350)",
            [r"D:\Docs\empty-drop.pdf"],
        )
        wait_idle(page, 300)
        created = cfg(page)["groups"]
        assert len(created) == 1 and created[0]["name"] == "我的工作区"
        assert created[0]["items"][0]["name"] == "empty-drop.pdf"

        browser.close()

    # The harness intentionally logs no errors; real console.* errors are failures.
    serious = [line for line in console_errors if line.startswith("pageerror") or line.startswith("console.error")]
    assert not serious, f"browser errors: {serious}"
    print("UI harness acceptance passed: 21 scenarios, 0 browser errors.")
    print("Artifacts:", ARTIFACTS)


if __name__ == "__main__":
    run()
