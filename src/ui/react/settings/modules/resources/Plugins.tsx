import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { type Plugin, type PluginId, ResourceKind, type WidgetId } from "@seelen-ui/lib/types";
import { pluginPositions, positions, type Placement } from "libs/ui/pluginPlacement.ts";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Input } from "antd";
import { LuCheck, LuSearch } from "react-icons/lu";
import { NavLink } from "react-router";

import cs from "./infra.module.css";
import { plugins, widgets } from "../../state/resources.ts";
import { saveSettings } from "../../state/mod.ts";
import { resolveDisplayName, ResourceCard } from "./ResourceCard.tsx";
import { isWidgetEnabled } from "./Widget/application.ts";
import { getWmConfig, setWmDefaultLayout } from "./Widget/WindowManager/application.ts";

const toolbar = "@seelen/fancy-toolbar";
const dock = "@seelen/weg";
const wm = "@seelen/window-manager";

const summaries: Record<string, [string, string]> = {
  "@default/cpu-usage": ["查看所有逻辑处理器的平均占用率", "Average CPU usage across logical processors"],
  "@default/memory-usage": ["查看已用内存和总容量", "Used and total memory"],
  "@default/network-usage": ["查看网络下载和上传速率", "Download and upload speeds"],
  "@default/disk-usage": ["查看磁盘读写速率和各盘容量", "Disk activity and storage by drive"],
  "@default/gpu-usage": ["查看图形负载和显存占用", "GPU and video memory usage"],
  "@default/focused-app": ["显示当前应用的图标和名称", "Icon and name of the active app"],
  "@default/focused-app-title": ["显示当前窗口的标题", "Title of the active window"],
  "@default/workspaces-named": ["按名称切换工作区", "Switch workspaces by name"],
  "@default/workspaces-numbered": ["按编号切换工作区", "Switch workspaces by number"],
  "@default/workspaces-dotted": ["用圆点显示和切换工作区", "Switch workspaces using dots"],
};

export function PluginsView() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => zh ? cn : en;
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [placed, setPlaced] = useState<Map<PluginId, Placement> | null>(null);
  const [busy, setBusy] = useState<PluginId | null>(null);
  const [error, setError] = useState("");
  const version = useRef(0);
  const layout = getWmConfig().layout;

  async function refresh() {
    const token = ++version.current;
    try {
      const [bar, weg] = await Promise.all([
        invoke(SeelenCommand.StateGetToolbarItems),
        invoke(SeelenCommand.StateGetWegItems),
      ]);
      if (version.current === token) {
        setPlaced(new Map([...pluginPositions(bar), ...pluginPositions(weg)]));
        setError("");
      }
    } catch (err) {
      if (version.current === token) {
        setPlaced(null);
        setError(String(err));
      }
    }
  }

  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    const off = subscribe(SeelenEvent.WegItemsChanged, refresh);
    const edit = subscribe(SeelenEvent.PluginPlacementChanged, refresh);
    return () => {
      version.current++;
      window.removeEventListener("focus", refresh);
      void off.then((dispose) => dispose());
      void edit.then((dispose) => dispose());
    };
  }, []);

  async function change(plugin: Plugin, side: string | null) {
    if (busy) return;
    setBusy(plugin.id);
    setError("");
    try {
      if (plugin.target === wm) {
        setWmDefaultLayout(plugin.id);
        if (!await saveSettings() && getWmConfig().layout === plugin.id) setWmDefaultLayout(layout);
      } else {
        await invoke(SeelenCommand.StateSetPluginPlacement, { id: plugin.id, placement: side });
        await refresh();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  }

  const names: Record<string, string> = {
    [toolbar]: label("工具栏", "Toolbar"),
    [dock]: "Dock",
    [wm]: label("窗口布局", "Window layouts"),
  };
  const sides = {
    left: label("左侧", "Left"), center: label("中间", "Center"), right: label("右侧", "Right"),
  };
  const query = search.trim().toLowerCase();
  const name = (p: Plugin) => resolveDisplayName(p.metadata.displayName, i18n.language) || p.id;
  const summary = (p: Plugin) => summaries[p.id]?.[zh ? 0 : 1] ?? p.id;
  const active = (p: Plugin) => p.target === wm ? p.id === layout : placed?.has(p.id);
  const selectedCount = plugins.value.filter(active).length;
  const filtered = plugins.value.filter((p) => {
    if (activeOnly && !active(p)) return false;
    return !query || [
      name(p), p.id, p.target, names[p.target], summary(p), resolveDisplayName(p.metadata.description, i18n.language),
      resolveDisplayName(p.metadata.displayName, "en"),
    ].some((text) => text?.toLowerCase().includes(query));
  });
  const groups = Map.groupBy(filtered, (p) => p.target);
  const targets = [...new Set([toolbar, dock, wm, ...groups.keys()])];

  function actions(plugin: Plugin) {
    if (plugin.target === wm) {
      return active(plugin)
        ? <span className={cs.pluginSelected}><LuCheck />{label("默认布局", "Default")}</span>
        : <Button size="small" disabled={!!busy} onClick={() => void change(plugin, null)}>
          {label("设为默认", "Set default")}
        </Button>;
    }
    if (plugin.target !== toolbar && plugin.target !== dock) return null;
    return (
      <select
        className={cs.placement}
        aria-label={name(plugin) + label("显示位置", " position")}
        value={placed?.get(plugin.id) ?? ""}
        disabled={!placed || !!busy}
        data-placed={!!placed?.has(plugin.id)}
        onChange={(e) => void change(plugin, e.currentTarget.value || null)}
      >
        <option value="">{placed ? label("不显示", "Hidden") : "…"}</option>
        {positions.map((side) => <option key={side} value={side}>{sides[side]}</option>)}
      </select>
    );
  }

  return (
    <>
      <div className={cs.searchRow}>
        <Input
          aria-label={label("搜索插件", "Search plugins")}
          prefix={<LuSearch size={16} />}
          placeholder={label("搜索插件名称、功能或 ID", "Search name, description or ID")}
          allowClear
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
        <label className={cs.pluginFilter}>
          <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.currentTarget.checked)} />
          {label("仅看已选", "Selected only")}
        </label>
        {search && <span>{label("匹配", "Matches")} {filtered.length}</span>}
      </div>
      {placed && <div className={cs.pluginStatus} aria-live="polite">
        {label("已安装", "Installed")} {plugins.value.length}
        <span>{label("已选用", "Selected")} {selectedCount}</span>
      </div>}
      {error && <div role="alert" className={cs.pluginError}>
        {label("插件设置未能同步", "Plugin settings could not be synced")} · {error}
        <Button size="small" onClick={() => void refresh()}>{label("重新读取", "Reload")}</Button>
      </div>}
      {!filtered.length && <p>{plugins.value.length === 0
        ? label("暂无已安装的插件", "No installed plugins")
        : label("没有匹配的插件", "No matching plugins")}</p>}
      <div className={cs.list + " " + cs.pluginGrid}>
        {targets.map((target) => {
          const group = groups.get(target as WidgetId);
          if (!group) return null;
          const host = widgets.value.find((w) => w.id === target);
          const title = names[target] || (host && resolveDisplayName(host.metadata.displayName, i18n.language)) || target;
          return [
            <div className={cs.pluginHeading} key={target}>
              <b>{title}</b>
              <span>{group.filter(active).length} / {group.length}</span>
              {host && !isWidgetEnabled(host.id) && <span>{label("组件已关闭，启用后生效", "Host off · changes apply when enabled")}</span>}
              {host && <NavLink to={`/widget?${new URLSearchParams({ id: target })}`}>{label("配置组件", "Configure widget")}</NavLink>}
            </div>,
            ...group.map((plugin) => (
              <ResourceCard
                key={plugin.id}
                resource={plugin}
                kind={ResourceKind.Plugin}
                actions={host ? actions(plugin) : <span>{label("缺少组件", "Host unavailable")}</span>}
                body={!resolveDisplayName(plugin.metadata.description, i18n.language) ? <span title={plugin.id}>{summary(plugin)}</span> : undefined}
              />
            )),
          ];
        })}
      </div>
    </>
  );
}
