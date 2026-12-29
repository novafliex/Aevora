import { useComputed } from "@preact/signals";
import type { Widget, WidgetId } from "@seelen-ui/lib/types";
import { Button, Popconfirm, Switch } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation, useNavigate } from "react-router";
import {
  LuBox,
  LuExternalLink,
  LuPuzzle,
  LuRotateCcw,
  LuTrash2,
} from "react-icons/lu";
import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";

import { AevoraComponents } from "../aevoraComponents/index.tsx";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { widgets } from "../../state/resources.ts";
import { patchWidgetConfig, removeWidgetInstance, resetWidgetConfig } from "../resources/Widget/application.ts";
import { PluginsView } from "../resources/Plugins.tsx";
import { LayoutTools } from "./Desktop.tsx";
import { MediaSettingsSection } from "./MediaSettingsSection.tsx";
import { WorkspaceManager, WORKSPACE_WIDGET_ID } from "./WorkspaceManager.tsx";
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

function kindLabel(widget: Widget, zh: boolean): string {
  if (widget.id === WORKSPACE_WIDGET_ID) return zh ? "特色组件" : "Featured";
  if (widget.id === "@seelen/weg" || widget.id === "@seelen/fancy-toolbar" || widget.id === "@seelen/wallpaper-manager") {
    return zh ? "核心组件" : "Core";
  }
  if (widget.id.startsWith("@local/")) return zh ? "可选组件" : "Optional";
  return zh ? "内置组件" : "Built-in";
}

function ComponentRow({ widget, enabled }: { widget: Widget; enabled: boolean }) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [showInstances, setShowInstances] = useState(false);
  const current = useComputed(() => settings.value.byWidget[widget.id]);
  const instances = Object.keys((current.value?.$instances as Record<string, unknown> | undefined) || {});
  const canConfigure = widget.id !== WORKSPACE_WIDGET_ID;
  const query = new URLSearchParams({ id: widget.id });

  return (
    <div className={cs.componentCard} data-enabled={enabled}>
      <div className={cs.componentHead}>
        <span className={cs.componentIcon}>
          <Icon iconName={(widget.icon as any) || "BiSolidWidget"} />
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
          aria-label={label("启用或关闭组件", "Enable or disable component")}
          onChange={(value) => patchWidgetConfig(widget.id, { enabled: value })}
        />
      </div>
      <div className={cs.componentActions}>
        {canConfigure && (
          <NavLink
            className={cs.link}
            to={
              widget.id === "@seelen/weg"
                ? "/dock"
                : widget.id === "@seelen/wallpaper-manager"
                ? "/desktop"
                : `/widget?${query}`
            }
          >
            {label("配置", "Configure")}
            <LuExternalLink size={12} />
          </NavLink>
        )}
        {widget.id === WORKSPACE_WIDGET_ID && (
          <button
            type="button"
            className={cs.linkButton}
            onClick={() => document.getElementById("workspace-manager")?.scrollIntoView({ behavior: "smooth", block: "start" })}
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
                <Button size="small" danger icon={<LuTrash2 size={12} />} />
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
          <div className={cs.componentGrid}>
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
  const { hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (hash === "#component-library" || hash === "#media-settings") {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
      void navigate({ hash: "" }, { replace: true });
    }
  }, [hash, navigate]);
  useEffect(() => {
    const anchors = ["component-library", "media-settings"];
    const locate = (explicitAnchor?: string) => {
      const raw = window.location.hash;
      const trailing = anchors.find((name) => raw.endsWith(`#${name}`));
      let anchor = explicitAnchor || trailing || "";
      try {
        const stored = sessionStorage.getItem("aevora.routeAnchor") || "";
        if (!anchor && anchors.includes(stored)) anchor = stored;
        if (anchors.includes(anchor)) sessionStorage.removeItem("aevora.routeAnchor");
      } catch {
        // Storage can be unavailable in isolated previews.
      }
      if (!anchors.includes(anchor)) return;
      document.getElementById(anchor)?.scrollIntoView({ block: "start" });
      if (trailing) {
        const base = raw.slice(0, -(trailing.length + 1));
        if (base.startsWith("#/")) window.history.replaceState(null, "", base);
      }
    };
    locate();
    const onRoute = (event: Event) => {
      const detail = (event as CustomEvent<{ anchor?: string }>).detail;
      locate(detail?.anchor);
    };
    const onHash = () => locate();
    window.addEventListener("aevora:navigate-route", onRoute);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("aevora:navigate-route", onRoute);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const byWidget = useComputed(() => settings.value.byWidget);
  const list = widgets.value.filter(
    (widget) => !widget.hidden && !SYSTEM_IDS.has(widget.id) && !EXTENSION_IDS.has(widget.id),
  );

  const isEnabled = (widget: Widget) => {
    const config = byWidget.value[widget.id];
    return config?.enabled ?? (widget.id.startsWith("@seelen/") && widget.loader !== "Legacy");
  };
  const enabledList = list.filter(isEnabled);
  const libraryList = list.filter((widget) => !isEnabled(widget));
  const extensions = widgets.value.filter((widget) => EXTENSION_IDS.has(widget.id) && !widget.hidden);
  const wm = extensions[0];

  return (
    <>
      <LayoutTools />
      <ComponentSection
        label={label("已启用组件", "Enabled components")}
        widgets={enabledList}
        enabled
        empty={label("暂无已启用组件", "No components enabled yet")}
      />

      <div id="component-library">
        <ComponentSection
          label={label("组件库", "Component library")}
          widgets={libraryList}
          enabled={false}
          empty={label("组件库中的组件均已启用", "Every library component is enabled")}
        />
      </div>

      <div id="workspace-manager">
        <WorkspaceManager />
      </div>

      <MediaSettingsSection />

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
                <Switch
                  size="small"
                  checked={isEnabled(wm)}
                  onChange={(enabled) => patchWidgetConfig(wm.id, { enabled })}
                />
              </div>
              {isEnabled(wm) && (
                <div className={cs.componentActions}>
                  <NavLink className={cs.link} to={`/widget?${new URLSearchParams({ id: wm.id })}`}>
                    {label("配置窗口管理", "Configure window manager")}
                    <LuExternalLink size={12} />
                  </NavLink>
                </div>
              )}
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
          <details className={cs.advanced}>
            <summary>{label("管理工具栏与 Dock 插件", "Manage toolbar & Dock plugins")}</summary>
            <PluginsView />
          </details>
        </SettingsSubGroup>
      </SettingsGroup>

      <details className={cs.advanced}>
        <summary>{label("原生时钟与高级布局配置", "Native clock and advanced layout configuration")}</summary>
        <AevoraComponents />
      </details>
    </>
  );
}
