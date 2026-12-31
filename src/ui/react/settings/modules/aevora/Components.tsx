import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { DockPreview } from "./DockPreview.tsx";
import { useComputed } from "@preact/signals";
import { invoke } from "@seelen-ui/lib";
import type { Widget, WidgetId } from "@seelen-ui/lib/types";
import { Button, Input, Popconfirm, Switch, message } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation } from "react-router";
import {
  LuBox,
  LuExternalLink,
  LuLayoutDashboard,
  LuPuzzle,
  LuRotateCcw,
  LuTrash2,
} from "react-icons/lu";
import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";

import { AevoraComponents } from "../aevoraComponents/index.tsx";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { saveSettingsUntilClean, settings } from "../../state/mod.ts";
import { widgets } from "../../state/resources.ts";
import { patchWidgetConfig, removeWidgetInstance, resetWidgetConfig } from "../resources/Widget/application.ts";
import { PluginsView } from "../resources/Plugins.tsx";
import { MediaSettingsSection } from "./MediaSettingsSection.tsx";
import { WorkspaceManager, WORKSPACE_WIDGET_ID, normalizeWorkspaceConfig } from "./WorkspaceManager.tsx";
import cs from "./aevora.module.css";

const SYSTEM_IDS = new Set<string>([
  "@seelen/settings",
  "@seelen/dialog",
  "@seelen/context-menu",
  "@seelen/tooltip",
  "@seelen/flyouts",
  "@seelen/popups",
  "@seelen/apps-menu",
  "@seelen/quick-settings",
  "@seelen/network-popup",
  "@seelen/bluetooth-popup",
  "@seelen/media-popup",
  "@seelen/notifications",
  "@seelen/system-tray",
  "@seelen/task-switcher",
  "@seelen/power-menu",
  "@seelen/keyboard-selector",
  "@seelen/user-menu",
  "@seelen/calendar-popup",
  "@seelen/icon-editor",
  "@seelen/weg-preview",
  "@seelen/workspaces-viewer",
]);
const EXTENSION_IDS = new Set<string>(["@seelen/window-manager"]);

function componentLibrary() {
  return widgets.value.filter(widget => !widget.hidden && !SYSTEM_IDS.has(widget.id) && !EXTENSION_IDS.has(widget.id));
}

function widgetEnabled(widget: Widget) {
  return settings.value.byWidget[widget.id]?.enabled ?? (widget.id.startsWith("@seelen/") && widget.loader !== "Legacy");
}

export function enabledWidgetCount() {
  return componentLibrary().filter(widgetEnabled).length;
}

function kindLabel(widget: Widget, zh: boolean): string {
  if (widget.id === WORKSPACE_WIDGET_ID) return zh ? "特色组件" : "Featured";
  if (widget.id === "@seelen/weg" || widget.id === "@seelen/fancy-toolbar" || widget.id === "@seelen/wallpaper-manager") {
    return zh ? "核心组件" : "Core";
  }
  if (widget.id.startsWith("@local/")) return zh ? "可选组件" : "Optional";
  return zh ? "内置组件" : "Built-in";
}

function shapePreview(id: string): { kind: string; glyph: string } | null {
  if (id === "@seelen/fancy-toolbar") return { kind: "bar", glyph: "···" };
  if (id === "@seelen/wallpaper-manager") return { kind: "wall", glyph: "" };
  if (id.endsWith("aevora-notes")) return { kind: "note", glyph: "" };
  if (id.endsWith("aevora-todo")) return { kind: "todo", glyph: "" };
  if (id.endsWith("aevora-calendar")) return { kind: "calendar", glyph: "" };
  if (id.endsWith("aevora-performance")) return { kind: "performance", glyph: "" };
  if (id.endsWith("aevora-focus")) return { kind: "focus", glyph: "" };
  return null;
}

function ComponentShape({ widget }: { widget: Widget }) {
  const config = settings.value.byWidget[widget.id];
  if (widget.id === "@seelen/weg" && config?.enabled) {
    const dock = settings.value.byWidget["@seelen/weg"];
    return <DockPreview compact side={dock.position} vertical={["left", "right"].includes(dock.position.toLowerCase())}
      enabled={dock.enabled} padding={dock.padding} size={dock.size} gap={dock.spaceBetweenItems} />;
  }
  if (widget.id === WORKSPACE_WIDGET_ID) {
    const instances = Object.values(config?.$instances || {}).map(normalizeWorkspaceConfig).filter((item) => !item.hidden);
    const workspace = instances[0];
    if (workspace) {
      const count = Math.max(1, workspace.entries.length);
      const columns = workspace.layout === "horizontal" ? count : workspace.layout === "vertical" ? 1
        : workspace.columns || Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / columns);
      const stride = workspace.iconSize + workspace.gap;
      const ratio = Math.min(1, 96 / (columns * stride), 64 / (rows * stride));
      return (
        <span className={cs.workspaceSample} title={workspace.title} data-preview="workspace" style={{
          gridTemplateColumns: "repeat(" + columns + ", minmax(0, 1fr))",
          width: Math.max(24, columns * stride * ratio),
          gap: workspace.gap * ratio,
          "--entry-size": workspace.iconSize * ratio + "px",
          "--workspace-alpha": workspace.opacity + "%",
          borderRadius: workspace.radius * ratio,
        }}>
          {workspace.entries.map((entry) => (
            <span key={entry.id} title={entry.name}>
              {entry.iconPath && /[.](png|jpe?g|webp|ico)$/i.test(entry.iconPath)
                ? <img src={convertFileSrc(entry.iconPath)} alt={entry.name} />
                : Array.from(entry.name)[0]}
            </span>
          ))}
          {!workspace.entries.length && <span>{workspace.title}</span>}
        </span>
      );
    }
  }
  const preview = shapePreview(widget.id);
  if (preview) {
    return (
      <span className={cs.shapePreview} data-preview={preview.kind} aria-hidden="true">
        {preview.kind === "bar" && <><i /><b /><em /></>}
        {preview.kind === "wall" && <><i /><b /></>}
        {preview.kind === "note" && <><i /><i /><i /></>}
        {preview.kind === "todo" && <><span><i /><b /></span><span><i /><b /></span><span><i /><b /></span></>}
        {preview.kind === "calendar" && <><b /><span>{Array.from({ length: 8 }, (_, index) => <i key={index} />)}</span></>}
        {preview.kind === "performance" && <><i /><i /><i /><i /><b /></>}
        {preview.kind === "focus" && <><i /><b /></>}
      </span>
    );
  }
  return <Icon iconName={(widget.icon as any) || "BiSolidWidget"} />;
}

function ComponentRow({ widget, enabled }: { widget: Widget; enabled: boolean }) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [showInstances, setShowInstances] = useState(false);
  const [editing, setEditing] = useState(false);
  const current = useComputed(() => settings.value.byWidget[widget.id]);
  const instances = Object.keys((current.value?.$instances as Record<string, unknown> | undefined) || {});
  const canConfigure = widget.id !== WORKSPACE_WIDGET_ID;
  const query = new URLSearchParams({ id: widget.id });

  async function editPosition() {
    setEditing(true);
    try {
      if (!(await saveSettingsUntilClean())) {
        message.error(label("设置未保存，请重试后再编辑桌面位置。", "Settings could not be saved. Retry before editing desktop positions."));
        setEditing(false);
        return;
      }
      await (invoke as any)("aevora_desktop_edit_start");
      await getCurrentWebviewWindow().close();
    } catch (error) {
      message.error(String(error));
      setEditing(false);
    }
  }

  return (
    <div className={cs.componentCard} data-enabled={enabled} data-kind={widget.id}>
      <div className={cs.componentHead}>
        <span className={cs.componentIcon}>
          <ComponentShape widget={widget} />
        </span>
        <div className={cs.componentInfo}>
          <div className={cs.componentName}>
            <ResourceText text={widget.metadata.displayName} />
            <em>{kindLabel(widget, zh)}</em>
          </div>
          <p>
            <ResourceText text={widget.metadata.description} />
          </p>
        </div>
        <Switch
          size="small"
          checked={enabled}
          aria-label={label("启用或关闭组件", "Enable or disable component") + " " + widget.id}
          onChange={(value) => patchWidgetConfig(widget.id, { enabled: value })}
        />
      </div>
      <div className={cs.componentActions}>
        {canConfigure && (
          <NavLink
            className={cs.link}
            to={
              widget.id === "@seelen/weg"
                ? "/dock#dock-layout"
                : widget.id === "@seelen/wallpaper-manager"
                ? "/desktop#wall-rotation"
                : `/widget?${query}`
            }
          >
            {label("配置", "Configure")}
            <LuExternalLink size={12} />
          </NavLink>
        )}
        {enabled && (
          <button type="button" className={cs.linkButton} disabled={editing} onClick={() => void editPosition()}>
            <LuLayoutDashboard size={12} />
            {editing ? label("正在打开…", "Opening…") : label("编辑位置", "Edit position")}
          </button>
        )}
        {widget.id === WORKSPACE_WIDGET_ID && (
          <button
            type="button"
            className={cs.linkButton}
            onClick={() => {
              const manager = document.getElementById("workspace-manager");
              const details = manager?.closest("details");
              if (details) details.open = true;
              manager?.scrollIntoView({ block: "start" });
            }}
          >
            {label("管理工作区", "Manage workspaces")}
          </button>
        )}
        {instances.length > 0 && (
          <button type="button" className={cs.linkButton} onClick={() => setShowInstances((value) => !value)}>
            {showInstances ? label("收起实例", "Hide instances") : label(`实例 (${instances.length})`, `Instances (${instances.length})`)}
          </button>
        )}
        <Popconfirm
          title={label("恢复此组件的默认配置？", "Reset this component's default configuration?")}
          description={label("保留启用状态、实例和快捷键，恢复组件默认参数。", "Keeps the enabled state, instances and shortcuts.")}
          onConfirm={() => resetWidgetConfig(widget.id)}
        >
          <button type="button" className={cs.linkButton}>
            <LuRotateCcw size={12} />
            {label("恢复默认", "Reset")}
          </button>
        </Popconfirm>
      </div>
      {showInstances && instances.length > 0 && (
        <div className={cs.instanceList}>
          {instances.map((instanceId, index) => (
            <div key={instanceId} className={cs.instanceRow}>
              <span>{label("实例", "Instance")} {index + 1}</span>
              <code title={instanceId}>{instanceId.slice(0, 8)}</code>
              <Popconfirm
                title={label("删除这个组件实例？", "Delete this component instance?")}
                onConfirm={() => removeWidgetInstance(widget.id as WidgetId, instanceId)}
              >
                <Button size="small" aria-label={label("删除实例", "Delete instance") + " " + (index + 1)} danger icon={<LuTrash2 size={12} />} />
              </Popconfirm>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ComponentSection({
  label,
  widgets: list,
  enabled,
  empty,
}: {
  label: string;
  widgets: Widget[];
  enabled: boolean;
  empty: string;
}) {
  return (
    <SettingsGroup>
      <SettingsSubGroup label={`${label} · ${list.length}`}>
        {list.length === 0 ? (
          <div className={cs.componentEmpty}>{empty}</div>
        ) : (
          <div className={cs.componentGrid} data-library={!enabled}>
            {list.map((widget) => (
              <ComponentRow key={widget.id} widget={widget} enabled={enabled} />
            ))}
          </div>
        )}
      </SettingsSubGroup>
    </SettingsGroup>
  );
}

export function Components() {
  const { hash, key } = useLocation();
  const [mediaOpen, setMediaOpen] = useState(hash === "#media-settings");
  const scrollFrame = useRef<number | undefined>(undefined);

  function scrollToAnchor(anchor: string) {
    if (!anchor) return;
    const options = document.getElementById("component-options");
    if (anchor !== "workspace-manager" && options instanceof HTMLDetailsElement) options.open = true;
    if (anchor === "media-settings") setMediaOpen(true);
    if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current);
    // Wait for React to open the target <details> and for Layout's scroll-to-top
    // to settle before moving the canvas to the anchor.
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = requestAnimationFrame(() => {
        scrollFrame.current = undefined;
        document.getElementById(anchor)?.scrollIntoView({ block: "start" });
      });
    });
  }

  useEffect(() => {
    const anchors = ["component-library", "media-settings", "workspace-manager"];
    const locate = (explicitAnchor?: string) => {
      let anchor = explicitAnchor || "";
      try {
        const stored = sessionStorage.getItem("aevora.routeAnchor") || "";
        if (!anchor && anchors.includes(stored)) anchor = stored;
        if (anchors.includes(anchor)) sessionStorage.removeItem("aevora.routeAnchor");
      } catch {
        // Storage can be unavailable in isolated previews.
      }
      if (!anchors.includes(anchor)) return;
      scrollToAnchor(anchor);
    };
    locate(hash.slice(1));
    const onRoute = (event: Event) => {
      const { path, anchor } = (event as CustomEvent<{ path: string; anchor?: string }>).detail;
      if (path === "#/components") locate(anchor);
    };
    window.addEventListener("aevora:navigate-route", onRoute);
    return () => {
      window.removeEventListener("aevora:navigate-route", onRoute);
    };
  }, [hash, key]);

  useEffect(() => () => {
    if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current);
  }, []);

  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [query, setQuery] = useState("");
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);

  const list = componentLibrary();
  const isEnabled = widgetEnabled;
  const search = query.trim().toLocaleLowerCase();
  const results = !search ? list : list.filter((widget) =>
    [widget.id, widget.metadata.displayName, widget.metadata.description].some((field) =>
      (typeof field === "string" ? field : Object.values(field || {}).join(" ")).toLocaleLowerCase().includes(search)
    )
  );
  const enabledList = results.filter(isEnabled);
  const libraryList = results.filter((widget) => !isEnabled(widget));
  const extensions = widgets.value.filter((widget) => EXTENSION_IDS.has(widget.id) && !widget.hidden);
  const wm = extensions[0];

  return (
    <>
      <div id="workspace-manager"><WorkspaceManager /></div>
      <details className={cs.advanced} id="component-options">
        <summary>{label("组件库与其他设置","Library and other settings")}</summary>
      <div className={cs.libraryBar}>
        <Input allowClear placeholder={label("搜索组件", "Find components")}
          aria-label={label("搜索组件", "Search components")}
          value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        <NavLink to="#component-library" onClick={() => scrollToAnchor("component-library")}>{label("组件库", "Library")} · {libraryList.length}</NavLink>
        <NavLink to="#workspace-manager" onClick={() => scrollToAnchor("workspace-manager")}>{label("工作区", "Workspaces")}</NavLink>
        <NavLink to="#media-settings" onClick={() => scrollToAnchor("media-settings")}>{label("媒体设置", "Media settings")}</NavLink>
        <button type="button" aria-controls="plugin-settings" aria-expanded={pluginsOpen} onClick={() => {
          setPluginsOpen(true);
          const group = document.getElementById("plugin-settings");
          if (group instanceof HTMLDetailsElement) group.open = true;
          group?.scrollIntoView({ block: "start" });
        }}>{label("插件管理", "Plugins")}</button>
      </div>
      <ComponentSection
        label={label("已启用组件", "Enabled components")}
        widgets={enabledList}
        enabled
        empty={search ? label("没有匹配的已启用组件", "No enabled matches") : label("暂无已启用组件", "No components enabled yet")}
      />

      <div id="component-library">
        <ComponentSection
          label={label("组件库", "Component library")}
          widgets={libraryList}
          enabled={false}
          empty={search ? label("没有匹配的可用组件", "No available matches") : label("组件库中的组件均已启用", "Every library component is enabled")}
        />
      </div>



      <details id="media-settings" open={mediaOpen} className={cs.advanced}
        onToggle={(e) => setMediaOpen(e.currentTarget.open)}>
        <summary>{label("媒体设置", "Media settings")}</summary>
        {mediaOpen && <MediaSettingsSection />}
      </details>

      <SettingsGroup>
        <SettingsSubGroup label={label("扩展插件", "Extensions")}>
          {wm && (
            <div className={cs.componentCard} data-enabled={isEnabled(wm)}>
              <div className={cs.componentHead}>
                <span className={cs.componentIcon}>
                  <LuBox size={18} />
                </span>
                <div className={cs.componentInfo}>
                  <div className={cs.componentName}>
                    <ResourceText text={wm.metadata.displayName} />
                    <em>{label("高级 · 默认关闭", "Advanced · off by default")}</em>
                  </div>
                  <p>
                    {label(
                      "可选平铺窗口管理，不属于 Aevora 默认体验。启用前请确认你希望由 Aevora 接管普通窗口布局；关闭后恢复 Windows 原生窗口拖动、贴靠与最大化。",
                      "Optional tiled window management, not part of the default Aevora experience. Enable only if you want Aevora to manage regular windows; turning it off restores native Windows dragging, snapping and maximizing.",
                    )}
                  </p>
                </div>
                <NavLink className={cs.link} to="/interaction#windows">
                  {isEnabled(wm) ? label("已启用 · 管理", "Enabled · Manage") : label("未启用 · 管理", "Disabled · Manage")}
                </NavLink>
              </div>
            </div>
          )}
          <div className={cs.componentHint}>
            <LuPuzzle size={17} />
            <p>
              {label(
                "工具栏与 Dock 插件也在这里管理：可搜索、选择放置位置或隐藏单个插件；窗口管理布局插件仅在启用高级窗口管理后生效。",
                "Toolbar and Dock plugins are managed here too: search, choose placement or hide individual plugins. Window layout plugins only apply when advanced window management is enabled.",
              )}
            </p>
          </div>
          <details id="plugin-settings" className={cs.advanced} open={pluginsOpen}
            onToggle={(e) => setPluginsOpen(e.currentTarget.open)}>
            <summary>{label("管理工具栏与 Dock 插件", "Manage toolbar & Dock plugins")}</summary>
            {pluginsOpen && <PluginsView />}
          </details>
        </SettingsSubGroup>
      </SettingsGroup>

      <details className={cs.advanced} onToggle={(e) => setLayoutOpen(e.currentTarget.open)}>
        <summary>{label("原生时钟与高级布局配置", "Native clock and advanced layout configuration")}</summary>
        {layoutOpen && <AevoraComponents />}
      </details>
      </details>
    </>
  );
}
