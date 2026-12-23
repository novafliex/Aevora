"""Generate the default Aevora Workspaces document from the legacy FLIEX apps.json.

The legacy source is the real record of the user's previous AI Workspace / Development
widget: paths and cached PNG icons are reused, never invented. Course/Personal/Terminal
use the same built-in glyphs that the old widget rendered via CSS.

Usage (from source/fliex/desktop-widget-source):
    python workspaces/generate-defaults.py
"""
from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
LEGACY = HERE.parent / "apps.json"
OUTPUT = HERE / "default-workspaces.json"

OPENCODE_EXE = r"D:\Environment\npm\node_modules\@opencode\cli\bin\opencode.exe"
OPENCODE_ARGS = r'"E:\Code\In-ClassExercise"'
OPENCODE_CWD = r"E:\Code\In-ClassExercise"


def main() -> None:
    legacy = json.loads(LEGACY.read_text(encoding="utf-8"))
    groups = [
        {
            "id": "ai-workspace",
            "name": "AI Workspace",
            "icon": "✦",
            "visible": True,
            "columns": 3,
            "gap": 15,
            "widthRatio": 87 / 34,
            "items": [],
        },
        {
            "id": "development",
            "name": "Development",
            "icon": "{ }",
            "visible": True,
            "columns": 4,
            "gap": 11,
            "widthRatio": 80 / 34,
            "items": [],
        },
    ]
    by_group = {"ai": groups[0], "dev": groups[1]}
    counters = {"ai": 0, "dev": 0}
    for app in legacy:
        group_key = app["group"]
        target_group = by_group[group_key]
        counters[group_key] += 1
        name = app["name"]
        target = app["path"]
        icon = app.get("icon", "")
        args = ""
        cwd = ""
        if group_key == "ai":
            kind = "application"
            if name == "OpenCode":
                target = OPENCODE_EXE
                args = OPENCODE_ARGS
                cwd = OPENCODE_CWD
        else:
            if name == "Coursework":
                name = "Course"
                kind = "folder"
                icon = "builtin:grad"
            elif target.lower().startswith("e:\\code\\"):
                kind = "folder"
                icon = "builtin:folder"
            elif name == "Terminal":
                kind = "application"
                icon = "builtin:terminal"
            else:
                kind = "application"
        item = {
            "id": f"{group_key}-{counters[group_key]}-{name.lower().replace(' ', '-')}",
            "name": name,
            "type": kind,
            "target": target,
            "icon": icon,
            "args": args,
            "workingDir": cwd,
        }
        target_group["items"].append(item)

    config = {
        "version": 1,
        "settings": {
            "columns": 4,
            "iconSize": 34,
            "iconGap": 14,
            "groupGap": 33,
            "cardOpacity": 1,
            "anchor": "left",
            "offsetX": 0,
            "offsetY": 0,
            "showTitles": True,
            "showDividers": True,
        },
        "groups": groups,
    }
    OUTPUT.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
