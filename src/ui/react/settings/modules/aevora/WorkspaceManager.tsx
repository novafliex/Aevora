import { IconPackManager, invoke, SeelenCommand } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";
import { useComputed } from "@preact/signals";
import type { WidgetId } from "@seelen-ui/lib/types";
import { dialog } from "@seelen-ui/lib/tauri";
import { Button, Popconfirm, Select, Switch, message } from "antd";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LuArrowDown,
  LuArrowUp,
  LuCopy,
  LuFile,
  LuGripVertical,
  LuFolderOpen,
  LuGlobe,
  LuPlus,
  LuTrash2,
} from "react-icons/lu";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import {
  patchWidgetConfig,
  patchWidgetInstanceConfig,
  removeWidgetInstance,
} from "../resources/Widget/application.ts";
import cs from "./aevora.module.css";

export const WORKSPACE_WIDGET_ID = "@local/aevora-workspace" as WidgetId;

export type WorkspaceEntryType = "app" | "folder" | "file" | "url";
export type WorkspaceLayout = "grid" | "horizontal" | "vertical";
export type WorkspaceMaterial = "glass" | "solid" | "none";

export interface WorkspaceEntry {
  id: string;
  type: WorkspaceEntryType;
  name: string;
  target: string;
  umid?: string;
  iconPath?: string;
}

export interface WorkspaceInstanceConfig {
  title: string;
  showTitle: boolean;
  hidden?: boolean;
  slot?: number;
  signature?: boolean;
  columns?: number;
  symbol?: string;
  layout: WorkspaceLayout;
  iconSize: number;
  gap: number;
  material: WorkspaceMaterial;
  opacity: number;
  radius: number;
  entries: WorkspaceEntry[];
}

export function defaultWorkspaceConfig(title = "工作区"): WorkspaceInstanceConfig {
  return {
    title,
    showTitle: true,
    hidden: false,
    columns: 4,
    symbol: "✧",
    layout: "grid",
    iconSize: 48,
    gap: 12,
    material: "glass",
    opacity: 82,
    radius: 18,
    entries: [],
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function normalizeWorkspaceConfig(raw: unknown): WorkspaceInstanceConfig {
  const value = record(raw) ? raw : {};
  const layout: WorkspaceLayout = value.layout === "horizontal" || value.layout === "vertical"
    ? value.layout
    : "grid";
  const material: WorkspaceMaterial = value.material === "solid" || value.material === "none"
    ? value.material
    : value.background === false
    ? "none"
    : "glass";
  const rawEntries = Array.isArray(value.entries) ? value.entries : [];
  const seen = new Set<string>();
  const entries: WorkspaceEntry[] = [];
  for (const [index, item] of rawEntries.slice(0, 64).entries()) {
    if (!record(item)) continue;
    const type = item.type;
    if (type !== "app" && type !== "folder" && type !== "file" && type !== "url") continue;
    const target = typeof item.target === "string" ? item.target.trim() : "";
    let id = typeof item.id === "string" && item.id ? item.id : "legacy-" + index;
    while (seen.has(id)) id += "-";
    seen.add(id);
    entries.push({
      id,
      type,
      name: typeof item.name === "string" && item.name.trim()
        ? item.name.trim()
        : target.split(/[\\/]/).pop() || "新入口",
      target,
      iconPath: typeof item.iconPath === "string" ? item.iconPath : undefined,
      umid: typeof item.umid === "string" ? item.umid : undefined,
    });
  }
  return {
    title: typeof value.title === "string" && value.title.trim() ? value.title.trim() : "工作区",
    showTitle: value.showTitle !== false,
    hidden: value.hidden === true,
    signature: value.signature === true,
    slot: typeof value.slot === "number" ? value.slot : undefined,
    columns: Math.max(0, Math.min(12, Math.round(Number(value.columns) || 0))),
    symbol: typeof value.symbol === "string" ? value.symbol.slice(0, 4) : "",
    layout,
    iconSize: Math.min(96, Math.max(28, Number(value.iconSize) || 48)),
    gap: Math.min(32, Math.max(2, Number(value.gap) || 12)),
    material,
    opacity: Math.min(100, Math.max(30, Number(value.opacity) || 82)),
    radius: Math.min(32, Math.max(0, Number.isFinite(Number(value.radius)) ? Number(value.radius) : 18)),
    entries,
  };
}

const TYPE_LABELS: Record<WorkspaceEntryType, [string, string]> = {
  app: ["应用", "App"],
  folder: ["文件夹", "Folder"],
  file: ["文件", "File"],
  url: ["网页", "Web"],
};

function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || clean;
}

function defaultEntryName(type: WorkspaceEntryType) {
  return type === "url" ? "新网页" : "新入口";
}

function defaultEntry(type: WorkspaceEntryType, target = ""): WorkspaceEntry {
  return {
    id: crypto.randomUUID(),
    type,
    name: target ? baseName(target) : defaultEntryName(type),
    target,
  };
}

function targetPatch(entry: WorkspaceEntry, target: string): Partial<WorkspaceEntry> {
  const patch: Partial<WorkspaceEntry> = { target, umid: undefined, iconPath: undefined };
  if (entry.type === "url" && target && !entry.target && entry.name === defaultEntryName("url")) {
    try {
      const url = new URL(/^[a-z]+:/i.test(target) ? target : "https://" + target);
      if (url.hostname) patch.name = url.hostname.replace(/^www\./i, "").slice(0, 120);
    } catch {
      // Preserve partially typed addresses and the current label.
    }
  }
  return patch;
}

// Settings readbacks must not replace the active composition or caret.
function DraftInput({ value, commit, focusOnMount, ...props }: {
  value: string;
  commit: (text: string) => void;
  placeholder: string;
  maxLength?: number;
  focusOnMount?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (focusOnMount) input.current?.focus();
  }, [focusOnMount]);

  const [draft, setDraft] = useState<string>();
  const pending = useRef<string | undefined>(undefined);
  const composing = useRef(false);
  const latest = useRef(commit);
  latest.current = commit;

  function flush() {
    const text = pending.current;
    pending.current = undefined;
    if (text !== undefined) latest.current(text);
  }

  // Only the field with uncommitted text needs a close listener.
  const dirty = draft !== undefined;
  useLayoutEffect(() => {
    if (!dirty) return;
    function finish() {
      flush();
      setDraft(undefined);
    }
    window.addEventListener("aevora:flush-settings", finish);
    return () => {
      window.removeEventListener("aevora:flush-settings", finish);
    };
  }, [dirty]);

  useLayoutEffect(() => () => flush(), []);

  return (
    <input {...props} ref={input} className={cs.workspaceText} value={draft ?? value}
      aria-label={props.placeholder}
      onInput={event => {
        pending.current = event.currentTarget.value;
        setDraft(pending.current);
      }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={event => {
        if (composing.current || event.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape" || event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Escape") pending.current = undefined;
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        composing.current = false;
        flush();
        setDraft(undefined);
      }}
    />
  );
}

function readInstance(id: string) {
  const raw = settings.peek().byWidget[WORKSPACE_WIDGET_ID]?.$instances?.[id];
  return raw == null ? undefined : normalizeWorkspaceConfig(raw);
}

function EntryIcon({ entry, icons }: { entry: WorkspaceEntry; icons?: IconPackManager }) {
  const icon = useMemo(() => icons?.getIcon({ path: entry.iconPath || entry.target, umid: entry.umid }),
    [icons, entry.iconPath, entry.target, entry.umid]);
  const src = icon?.base || icon?.light || icon?.dark;
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) return <img alt="" src={src} width={18} height={18} onError={() => setFailed(src)} />;
  if (entry.type === "url") return <LuGlobe size={15} />;
  if (entry.type === "folder") return <LuFolderOpen size={15} />;
  return entry.type === "file" ? <LuFile size={15} /> : <span>{entry.name.slice(0, 1)}</span>;
}

function WorkspaceInstanceEditor({
  instanceId,
  config,
  zh,
  onDelete,
  onDuplicate,
  icons,
  apps,
  options,
  searching,
  listApps,
}: {
  instanceId: string;
  config: WorkspaceInstanceConfig;
  zh: boolean;
  onDelete: () => void;
  onDuplicate: () => void;
  icons?: IconPackManager;
  apps: StartMenuItem[];
  options: { value: number; label: string }[];
  searching: boolean;
  listApps: () => Promise<void>;
}) {
  const label = (cn: string, en: string) => (zh ? cn : en);
  function update(patch: Partial<WorkspaceInstanceConfig>) {
    if (!settings.peek().byWidget[WORKSPACE_WIDGET_ID]?.$instances?.[instanceId]) return;
    patchWidgetInstanceConfig(WORKSPACE_WIDGET_ID, instanceId, patch);
  }

  const newLink = useRef<string | undefined>(undefined);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  async function chooseIcon(index: number) {
    try {
      const icon = await dialog.open({
        multiple: false,
        title: label("选择图标或应用", "Choose icon or application"),
        filters: [{ name: "Icon or application", extensions: ["ico", "png", "jpg", "jpeg", "exe", "lnk"] }],
      });
      if (typeof icon === "string") updateEntry(index, { iconPath: icon });
    } catch (error) {
      message.error(String(error));
    }
  }

  function updateEntry(index: number, patch: Partial<WorkspaceEntry>) {
    const id = config.entries[index]?.id;
    const entries = readInstance(instanceId)?.entries;
    if (!entries) return;
    const position = entries.findIndex(entry => entry.id === id);
    const current = entries[position];
    if (!current) return;
    entries[position] = { ...current, ...patch };
    update({ entries });
  }

  function removeEntry(index: number) {
    const entries = readInstance(instanceId)?.entries;
    if (entries) update({ entries: entries.filter(entry => entry.id !== config.entries[index]?.id) });
  }

  function moveEntry(index: number, delta: number) {
    const entries = readInstance(instanceId)?.entries;
    if (!entries) return;
    const from = entries.findIndex(entry => entry.id === config.entries[index]?.id);
    if (from === -1) return;
    const next = Math.max(0, Math.min(entries.length - 1, from + delta));
    if (next === from) return;
    const [item] = entries.splice(from, 1);
    if (!item) return;
    entries.splice(next, 0, item);
    update({ entries });
  }

  function append(entry: WorkspaceEntry) {
    const entries = readInstance(instanceId)?.entries;
    if (entries && entries.length < 64) update({ entries: [...entries, entry] });
  }

  async function pickTarget(type: WorkspaceEntryType, index?: number) {
    if (type === "url") {
      if (index === undefined) {
        const entry = defaultEntry("url");
        newLink.current = entry.id;
        append(entry);
      }
      return;
    }
    try {
      const title = type === "folder"
        ? label("选择文件夹", "Choose folder")
        : type === "app"
        ? label("选择应用或快捷方式", "Choose application or shortcut")
        : label("选择文件", "Choose file");
      const selected = await dialog.open({
        multiple: false,
        directory: type === "folder",
        title,
        filters: type === "app"
          ? [{ name: "Applications", extensions: ["exe", "lnk", "bat", "cmd"] }]
          : undefined,
      });
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (!path) return;
      const target = String(path);
      if (index === undefined) {
        append(defaultEntry(type, target));
      } else {
        const current = readInstance(instanceId)?.entries.find(item => item.id === config.entries[index]?.id);
        if (!current) return;
        const autoName = !current.name.trim() || current.name === "新入口" || current.name === baseName(current.target);
        updateEntry(index, {
          target, umid: undefined, iconPath: undefined,
          name: autoName ? baseName(target) : current.name,
        });
      }
    } catch (error) {
      message.error(String(error));
    }
  }

  return (
    <div className={cs.workspaceCard}>
      <div className={cs.workspaceCardHead}>
        <div>
          <small>
            {label(
              `${config.entries.length} 个入口 · ${config.layout === "grid" ? "网格" : config.layout === "horizontal" ? "横向" : "纵向"}布局`,
              `${config.entries.length} entries · ${config.layout} layout`,
            )}
          </small>
        </div>
        <div className={cs.workspaceCardActions}>
          <Button size="small" icon={<LuCopy size={13} />} onClick={onDuplicate} title={label("复制工作区", "Duplicate workspace")} />
          <Popconfirm
            title={label("删除这个工作区实例？", "Delete this workspace instance?")}
            description={label("只会删除这一个工作区，不影响其他实例。", "Only this workspace instance is removed.")}
            onConfirm={onDelete}
          >
            <Button size="small" danger icon={<LuTrash2 size={13} />} title={label("删除工作区", "Delete workspace")} />
          </Popconfirm>
        </div>
      </div>

      <label className={cs.field}>
        <span>{label("工作区名称", "Workspace name")}</span>
        <DraftInput
          value={config.title}
          maxLength={60}
          placeholder={label("例如：开发、学习、办公", "e.g. Development, Study, Office")}
          commit={text => {
            const title = text.trim();
            if (title && title !== config.title) update({ title });
          }}
        />
      </label>
      <Select showSearch optionFilterProp="label" loading={searching} value={null}
        style={{width:"100%"}} disabled={config.entries.length >= 64}
        placeholder={label("搜索本机应用并添加…","Search installed applications…")}
        onOpenChange={open => { if (open) void listApps(); }}
        options={options}
        onChange={(index:number) => {
          const app = apps[index];
          if (app) append({
            ...defaultEntry("app",app.path),name:app.display_name,umid:app.umid || undefined,
            iconPath:app.target || undefined,
          });
        }} />
      <div className={cs.workspaceEntriesHeader}>
        <b>{label("入口", "Entries")} · {config.entries.length}</b>
        <fieldset className={cs.workspaceAddButtons} disabled={config.entries.length >= 64}>
          <Button size="small" icon={<LuPlus size={13} />} onClick={() => void pickTarget("app")}>{label("应用", "App")}</Button>
          <Button size="small" icon={<LuFolderOpen size={13} />} onClick={() => void pickTarget("folder")}>{label("文件夹", "Folder")}</Button>
          <Button size="small" icon={<LuFile size={13} />} onClick={() => void pickTarget("file")}>{label("文件", "File")}</Button>
          <Button size="small" icon={<LuGlobe size={13} />} onClick={() => void pickTarget("url")}>{label("网页", "Web")}</Button>
        </fieldset>
      </div>

      {config.entries.length === 0 ? (
        <div className={cs.workspaceEmpty}>
          {label(
            "还没有入口，可搜索应用或使用上方按钮添加。",
            "No entries yet. Search for an app or add a target above.",
          )}
        </div>
      ) : (
        <div className={cs.workspaceEntries}>
          {config.entries.map((entry, index) => (
            <div className={cs.workspaceEntryRow} key={entry.id}
              onDragOver={event => {
                if (!event.dataTransfer?.types.includes("application/x-workspace-id")) return;
                event.preventDefault();
                setDropIndex(index);
              }}
              style={{outline: dropIndex === index ? "1px solid currentColor" : undefined}}
              onDrop={event => {
                if (!event.dataTransfer?.types.includes("application/x-workspace-id")) return;
                event.preventDefault();
                const [source, raw] = (event.dataTransfer?.getData("application/x-workspace-id") ?? "").split(":");
                if (source === instanceId && raw && /^\d+$/.test(raw) && Number(raw) < config.entries.length) moveEntry(Number(raw),index - Number(raw));
                setDropIndex(null);
              }}>
              <span draggable onDragEnd={() => setDropIndex(null)} className={cs.workspaceGrip} title={label("拖动排序", "Drag to reorder")}
                onDragStart={event => event.dataTransfer?.setData("application/x-workspace-id", instanceId + ":" + index)}>
                <LuGripVertical size={14} />
              </span>
              <Button size="small" title={label("更换图标","Change icon")} onClick={() => void chooseIcon(index)}>
                <EntryIcon entry={entry} icons={icons} />
              </Button>
              <Select
                size="small"
                aria-label={label("入口类型", "Entry type")}
                style={{ width: "100%" }}
                value={entry.type}
                options={(Object.keys(TYPE_LABELS) as WorkspaceEntryType[]).map((type) => ({
                  value: type,
                  label: zh ? TYPE_LABELS[type][0] : TYPE_LABELS[type][1],
                }))}
                onChange={(type: WorkspaceEntryType) =>
                  updateEntry(index, {
                    type, umid: undefined, iconPath: undefined,
                    target: type === "url" && !/^[a-z]+:/i.test(entry.target) ? "" : entry.target,
                  })}
              />
              <DraftInput
                value={entry.name}
                placeholder={label("显示名称", "Display name")}
                maxLength={120}
                commit={text => {
                  const name = text.trim();
                  if (name && name !== entry.name) updateEntry(index, { name });
                }}
              />
              <DraftInput
                value={entry.target}
                focusOnMount={newLink.current === entry.id}
                placeholder={entry.type === "url" ? "https://example.com" : label("应用、文件或文件夹路径", "Application, file or folder path")}
                commit={text => {
                  const target = text.trim();
                  if (target !== entry.target) updateEntry(index, targetPatch(entry, target));
                }}
              />
              {entry.type !== "url" && (
                <Button
                  size="small"
                  icon={<LuFolderOpen size={13} />}
                  className={cs.browseEntry}
                  title={label("选择目标", "Browse target")}
                  onClick={() => {
                    const type = entry.type;
                    void pickTarget(type, index);
                  }}
                />
              )}
              <Button
                size="small"
                icon={<LuArrowUp size={13} />}
                disabled={index === 0}
                title={label("上移", "Move up")}
                onClick={() => moveEntry(index, -1)}
              />
              <Button
                size="small"
                icon={<LuArrowDown size={13} />}
                disabled={index === config.entries.length - 1}
                title={label("下移", "Move down")}
                onClick={() => moveEntry(index, 1)}
              />
              <Button
                size="small"
                danger
                icon={<LuTrash2 size={13} />}
                title={label("删除入口", "Delete entry")}
                onClick={() => removeEntry(index)}
              />
            </div>
          ))}
        </div>
      )}
      <details className={cs.workspaceAppearance} onToggle={event => setAppearanceOpen(event.currentTarget.open)}>
        <summary>{label("布局与外观", "Layout and appearance")}</summary>
        {appearanceOpen && <div className={cs.workspaceGrid}>
          <label className={cs.field}>
            <span>{label("分组图标", "Group symbol")}</span>
            <DraftInput maxLength={4} value={config.symbol ?? ""} placeholder="✧  {}  ◆"
              commit={text => update({ symbol: text })} />
          </label>
          <label className={cs.field}>
            <span>{label("每行数量", "Columns")}</span>
            <Select size="small" value={config.columns || 0}
              options={Array.from({length:13}, (_,value) => ({value,label:value || label("自动","Auto")}))}
              onChange={columns => update({columns})} />
          </label>
          <label className={cs.field}>
            <span>{label("排列方式", "Arrangement")}</span>
            <Select
              size="small"
              value={config.layout}
              options={[
                { value: "grid", label: label("网格", "Grid") },
                { value: "horizontal", label: label("横向", "Horizontal") },
                { value: "vertical", label: label("纵向", "Vertical") },
              ]}
              onChange={(layout: WorkspaceLayout) => update({ layout })}
            />
          </label>
          <label className={cs.field}>
            <span>{label("背景材质", "Background material")}</span>
            <Select
              size="small"
              value={config.material}
              options={[
                { value: "glass", label: label("玻璃", "Glass") },
                { value: "solid", label: label("纯色", "Solid") },
                { value: "none", label: label("无背景", "None") },
              ]}
              onChange={(material: WorkspaceMaterial) => update({ material, background: material !== "none" } as Partial<WorkspaceInstanceConfig>)}
            />
          </label>
          <label className={cs.field}>
            <span>{label("显示标题", "Show title")}</span>
            <Switch size="small" checked={config.showTitle} onChange={(showTitle) => update({ showTitle })} />
          </label>
          <label className={cs.field}>
            <span>{label("在桌面显示", "Show on desktop")}</span>
            <Switch size="small" checked={!config.hidden} onChange={(shown) => update({ hidden: !shown })} />
          </label>
          <div className={cs.field}>
            <span>{label("图标大小", "Icon size")} <em>{config.iconSize}px</em></span>
            <input
              type="range"
              className={cs.rangeInput}
              aria-label={label("图标大小", "Icon size")}
              min={28}
              max={96}
              step={1}
              value={config.iconSize}
              onChange={(event) => update({ iconSize: Number(event.currentTarget.value) })}
            />
          </div>
          <div className={cs.field}>
            <span>{label("图标间距", "Icon spacing")} <em>{config.gap}px</em></span>
            <input
              type="range"
              className={cs.rangeInput}
              aria-label={label("图标间距", "Icon spacing")}
              min={2}
              max={32}
              step={1}
              value={config.gap}
              onChange={(event) => update({ gap: Number(event.currentTarget.value) })}
            />
          </div>
          <div className={cs.field}>
            <span>{label("背景不透明度", "Background opacity")} <em>{config.opacity}%</em></span>
            <input
              type="range"
              className={cs.rangeInput}
              aria-label={label("背景不透明度", "Background opacity")}
              min={30}
              max={100}
              step={2}
              disabled={config.material === "none"}
              value={config.opacity}
              onChange={(event) => update({ opacity: Number(event.currentTarget.value) })}
            />
          </div>
          <div className={cs.field}>
            <span>{label("圆角", "Corner radius")} <em>{config.radius}px</em></span>
            <input
              type="range"
              className={cs.rangeInput}
              aria-label={label("圆角", "Corner radius")}
              min={0}
              max={32}
              step={1}
              value={config.radius}
              onChange={(event) => update({ radius: Number(event.currentTarget.value) })}
            />
          </div>
        </div>}
      </details>
    </div>
  );
}

export function WorkspaceManager() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const widget = useComputed(() => settings.value.byWidget[WORKSPACE_WIDGET_ID]);
  const root = widget.value as { enabled?: boolean; $instances?: Record<string, unknown> } | undefined;
  const enabled = root?.enabled === true;
  const instances = Object.entries(root?.$instances || {});
  const [apps, setApps] = useState<StartMenuItem[]>([]);
  const [searching, setSearching] = useState(false);
  const options = useMemo(() => apps.map((app, index) => ({
    value: index, label: app.display_name,
  })), [apps]);

  async function listApps() {
    if (apps.length || searching) return;
    setSearching(true);
    try {
      const list = await invoke(SeelenCommand.GetStartMenuItems);
      setApps(list.filter(item => item.path && !/uninstall|卸载|remove software/i.test(item.display_name))
        .sort((a,b) => a.display_name.localeCompare(b.display_name)));
    } catch (error) {
      message.error(String(error));
    } finally {
      setSearching(false);
    }
  }

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const isClosed = (id: string) => collapsed[id] ?? (id !== instances[0]?.[0]);
  const needsIcons = instances.some(([id, raw]) => !isClosed(id) && record(raw)
    && Array.isArray(raw.entries) && raw.entries.length > 0);
  const [icons, setIcons] = useState<IconPackManager>();
  useEffect(() => {
    if (!needsIcons) {
      setIcons(undefined);
      return;
    }
    let active = true;
    void IconPackManager.create().then(manager => {
      if (active) setIcons(manager);
    }).catch(console.error);
    return () => { active = false; };
  }, [needsIcons]);

  function addInstance(copyFrom?: WorkspaceInstanceConfig) {
    const id = crypto.randomUUID();
    const config = copyFrom
      ? { ...copyFrom, hidden: false, title: `${copyFrom.title || "工作区"} ${label("副本", "copy")}`, entries: copyFrom.entries.map((entry) => ({ ...entry, id: crypto.randomUUID() })) }
      : defaultWorkspaceConfig();
    const occupied = new Set(instances.map(([,item],index) => record(item) && typeof item.slot === "number" ? item.slot : index));
    let slot = 0;
    while (occupied.has(slot)) slot++;
    config.slot = slot;
    config.signature = instances.some(([,item]) => record(item) && item.signature === true);
    patchWidgetConfig(WORKSPACE_WIDGET_ID, { enabled: true });
    patchWidgetInstanceConfig(WORKSPACE_WIDGET_ID, id, config);
    setCollapsed((current) => ({ ...current, [id]: false }));
  }

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("工作区组件", "Workspace component")}>
        <SettingsOption
          label={label("显示工作区", "Show workspaces")}
          description={label(
            "在桌面显示工作区，集中打开常用应用、文件和网页。",
            "Open apps, files and links from desktop workspaces.",
          )}
          action={
            <Switch
              size="small"
              checked={enabled}
              onChange={(value) => patchWidgetConfig(WORKSPACE_WIDGET_ID, { enabled: value })}
            />
          }
        />
        <SettingsOption
          label={label("我的工作区", "Workspaces")}
          description={label(
            "每组可独立命名、排序和调整外观。",
            "Edit each group’s name, order and appearance independently.",
          )}
          action={
            <Button size="small" icon={<LuPlus size={13} />} onClick={() => addInstance()}>
              {label("新建工作区", "New workspace")}
            </Button>
          }
        />
        {instances.length === 0 && (
          <div className={cs.workspaceEmpty}>
            {label(
              "还没有工作区实例。点击“新建工作区”创建一个，然后添加应用、文件夹、文件或网页入口。",
              "No workspace instances yet. Use “New workspace” and add apps, folders, files or web links.",
            )}
          </div>
        )}
        {instances.map(([id, raw]) => {
          const config = normalizeWorkspaceConfig(raw);
          const isCollapsed = isClosed(id);
          return (
            <div key={id} className={cs.workspaceInstance}>
              <button
                type="button"
                className={cs.workspaceInstanceToggle}
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((current) => ({ ...current, [id]: !isCollapsed }))}
              >
                <b>{config.title || label("未命名工作区", "Untitled workspace")}</b>
                <small>{isCollapsed ? label("展开编辑", "Expand") : label("收起", "Collapse")}</small>
              </button>
              {!isCollapsed && (
                <WorkspaceInstanceEditor
                  instanceId={id}
                  icons={icons}
                  apps={apps}
                  options={options}
                  searching={searching}
                  listApps={listApps}
                  config={config}
                  zh={zh}
                  onDelete={() => removeWidgetInstance(WORKSPACE_WIDGET_ID, id)}
                  onDuplicate={() => addInstance(readInstance(id) ?? config)}
                />
              )}
            </div>
          );
        })}
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
