import { IconPackManager, invoke, SeelenCommand } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";
import { useComputed } from "@preact/signals";
import type { WidgetId } from "@seelen-ui/lib/types";
import { convertFileSrc } from "@tauri-apps/api/core";
import { dialog } from "@seelen-ui/lib/tauri";
import { Button, Dropdown, Modal, Popconfirm, Select, Switch, message } from "antd";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LuSettings, LuSearch, LuCheck,
  LuCopy,
  LuFile,
  LuFolderOpen,
  LuGlobe,
  LuPlus,
  LuTrash2,
} from "react-icons/lu";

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
  const icon = icons?.getIcon({path: entry.iconPath || entry.target, umid: entry.umid});
  const src = entry.iconPath && /\.(ico|png|jpe?g)$/i.test(entry.iconPath)
    ? convertFileSrc(entry.iconPath) : icon?.base || icon?.light || icon?.dark;
  useEffect(() => {
    if (icons && !src && entry.type === "app" && entry.target) {
      void IconPackManager.requestIconExtraction({ path: entry.iconPath || entry.target, umid: entry.umid }).catch(() => undefined);
    }
  }, [icons, src, entry.type, entry.iconPath, entry.target, entry.umid]);
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) return <img alt="" src={src} width={24} height={24} draggable={false} onError={() => setFailed(src)} />;
  if (entry.type === "url") return <LuGlobe size={22} />;
  if (entry.type === "folder") return <LuFolderOpen size={22} />;
  return entry.type === "file" ? <LuFile size={22} /> : <span>{entry.name.slice(0, 1)}</span>;
}

function searchKey(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[\s._-]+/g, "");
}

function appEntry(app: StartMenuItem): WorkspaceEntry {
  const target = app.path || "shell:AppsFolder\\" + app.umid;
  return {
    id: target, type: "app", target, name: app.display_name,
    iconPath: app.target || undefined, umid: app.umid || undefined,
  };
}

function AppSearch({ apps, icons, zh, searching, selected, setSelected, remaining, add }: {
  apps: StartMenuItem[];
  icons?: IconPackManager;
  zh: boolean;
  searching: boolean;
  selected: number[];
  setSelected: (ids: number[]) => void;
  remaining: number;
  add: (items: WorkspaceEntry[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [limit, setLimit] = useState(16);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => input.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);
  const index = useMemo(() => apps.map((app, id) => ({
    id, name: searchKey(app.display_name),
    alias: searchKey(baseName(app.target || app.path)),
    initials: searchKey(app.display_name.split(/[\s._-]+/).map(word => word[0]).join("")),
  })), [apps]);
  const matches = useMemo(() => {
    const q = searchKey(query);
    if (!q) return index.map(item => item.id);
    return index.map(({id,name,alias,initials}) => ({
      id, rank: name === q ? 0 : name.startsWith(q) ? 1 : alias === q ? 2 :
        name.includes(q) ? 3 : alias.startsWith(q) || initials === q ? 4 : alias.includes(q) ? 5 : 6,
    })).filter(item => item.rank < 6).sort((a,b) => a.rank - b.rank).map(item => item.id);
  }, [index,query]);
  const current = matches[cursor];
  const active = current === undefined ? undefined : apps[current];
  function toggle(id: number) {
    if (selected.includes(id)) setSelected(selected.filter(value => value !== id));
    else if (selected.length < remaining) setSelected([...selected,id]);
    else message.warning(zh ? "已达到工作区入口上限" : "Workspace is full");
  }
  function submit() {
    const ids = selected.length ? selected : current === undefined ? [] : [current];
    add(ids.flatMap(i => {
      const app = apps[i];
      return app ? [{ ...appEntry(app), id: crypto.randomUUID() }] : [];
    }));
  }
  return <>
    <label className={cs.appQuery}>
      <LuSearch size={17} />
      <input ref={input} type="search" autoFocus placeholder={zh ? "搜索本机应用" : "Search installed apps"}
        value={query} onInput={event => {
          setQuery(event.currentTarget.value);
          setCursor(0);
          setLimit(16);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={event => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter") {
            event.preventDefault();
            if (event.ctrlKey && current !== undefined) toggle(current);
            else if (active || selected.length) submit();
          } else if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const next = Math.max(0, Math.min(matches.length - 1, cursor + (event.key === "ArrowDown" ? 1 : -1)));
            setCursor(next);
            setLimit(Math.max(limit,next+1));
            requestAnimationFrame(() => list.current?.querySelector('[data-current="true"]')?.scrollIntoView({block:"nearest"}));
          }
        }}/>
    </label>
    <div className={cs.appLookup}>
      <div className={cs.appMatches} ref={list} onScroll={event => {
        const el = event.currentTarget;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48 && limit < matches.length) setLimit(limit+16);
      }}>
        <b>{searching ? (zh ? "正在查找应用…" : "Searching…") : !matches.length ?
          (zh ? "未找到应用，可从下方浏览" : "No results. Browse below.") :
          query ? (zh ? "最佳匹配" : "Best match") : (zh ? "本机应用" : "Installed apps")}</b>
        {matches.slice(0,limit).map((id,pos) => {
          const app = apps[id];
          if (!app) return null;
          return <div key={id}>
            {pos === 1 && query && <b>{zh ? "其他应用" : "Other apps"}</b>}
            <button type="button" data-current={cursor === pos} aria-pressed={selected.includes(id)}
              onClick={() => { setCursor(pos); toggle(id); input.current?.focus(); }}>
              <EntryIcon entry={appEntry(app)} icons={icons}/>
              <span>{app.display_name}</span>
              {selected.includes(id) && <LuCheck size={16}/>}
            </button>
          </div>;
        })}
      </div>
      <div className={cs.appDetail}>
        {active && <><span><EntryIcon entry={appEntry(active)} icons={icons}/></span><strong>{active.display_name}</strong></>}
        <Button type="primary" disabled={!active && !selected.length} onClick={submit}>
          {zh ? "添加到工作区" : "Add to workspace"}{selected.length ? " (" + selected.length + ")" : ""}
        </Button>
        <small>{zh ? "点击多选 · 回车添加" : "Click to select · Enter to add"}</small>
      </div>
    </div>
  </>;
}

function WorkspaceInstanceEditor({
  instanceId,
  config,
  zh,
  onDelete,
  onDuplicate,
  icons,
  apps,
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
  searching: boolean;
  listApps: () => Promise<void>;
}) {
  const label = (cn: string, en: string) => (zh ? cn : en);
  function update(patch: Partial<WorkspaceInstanceConfig>) {
    if (!settings.peek().byWidget[WORKSPACE_WIDGET_ID]?.$instances?.[instanceId]) return;
    patchWidgetInstanceConfig(WORKSPACE_WIDGET_ID, instanceId, patch);
  }


  const [editing, setEditing] = useState<WorkspaceEntry>();
  const [removing,setRemoving] = useState<WorkspaceEntry>();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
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


  function append(items: WorkspaceEntry[]) {
    const entries = readInstance(instanceId)?.entries;
    if (!entries || !items.length) return;
    if (entries.length + items.length > 64) {
      message.warning(label("每个工作区最多 64 个入口", "Maximum 64 entries"));
      return;
    }
    update({ entries: [...entries, ...items] });
    setAdding(false);
    setSelected([]);
  }

  function saveEntry() {
    if (!editing) return;
    let target = editing.target.trim();
    let name = editing.name.trim();
    if (!target) return;
    if (editing.type === "url") {
      try {
        if (!/^[a-z][a-z0-9+.-]*:/i.test(target)) target = "https://" + target;
        const url = new URL(target);
        if (!/^(https?|mailto|tel):$/.test(url.protocol)) throw Error();
        name ||= url.hostname.replace(/^www\./i, "") || url.pathname;
      } catch {
        message.error(label("请填写有效的网址", "Enter a valid address"));
        return;
      }
    }
    const item = { ...editing, target, name: (name || baseName(target)).slice(0,120) };
    const index = config.entries.findIndex(e => e.id === item.id);
    if (index >= 0) updateEntry(index,item);
    else append([item]);
    setEditing(undefined);
  }

  async function pickTarget(type: WorkspaceEntryType, draft?: WorkspaceEntry) {
    try {
      const title = type === "folder"
        ? label("选择文件夹", "Choose folder")
        : type === "app"
        ? label("选择应用或快捷方式", "Choose application or shortcut")
        : label("选择文件", "Choose file");
      const selected = await dialog.open({
        multiple: !draft,
        directory: type === "folder",
        title,
        filters: type === "app"
          ? [{ name: "Applications", extensions: ["exe", "lnk", "bat", "cmd"] }]
          : undefined,
      });

      const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
      const target = paths[0];
      if (!target) return;
      if (draft) {
        const auto = !draft.name || draft.name === baseName(draft.target);
        setEditing({ ...draft, target, name: auto ? baseName(target) : draft.name, umid: undefined, iconPath: undefined });
      } else append(paths.map(path => defaultEntry(type,path)));
    } catch (error) {
      message.error(String(error));
    }
  }

  return (
    <section className={cs.workspaceShelf}>
      <header>
        <strong>{config.title}</strong>
        <Button type="text" aria-label={config.title+label(" 设置"," settings")} icon={<LuSettings size={17}/>}
          onClick={()=>setAppearanceOpen(true)}/>
      </header>
      <div className={cs.workspaceTiles}>
        {config.entries.map((entry,index)=>(
          <Dropdown key={entry.id} trigger={["contextMenu"]} menu={{items:[
            {key:"edit",label:label("编辑","Edit"),onClick:()=>setEditing({...entry})},
            {key:"icon",label:label("更换图标","Change icon"),onClick:()=>void chooseIcon(index)},
            {key:"remove",danger:true,label:label("移除入口","Remove entry"),onClick:()=>setRemoving(entry)},
          ]}}>
            <button type="button" data-index={index} title={entry.name} data-drop={dropIndex===index}
              onDblClick={()=>setEditing({...entry})}
              onKeyDown={e=>{
                if(e.key==="Enter") setEditing({...entry});
                if(e.altKey && ["ArrowLeft","ArrowRight"].includes(e.key)) {
                  e.preventDefault();
                  moveEntry(index,e.key==="ArrowLeft"?-1:1);
                }
              }}
              onPointerDown={event => {
                if (event.button !== 0 || !event.isPrimary) return;
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={event => {
                const button = event.currentTarget;
                if (!button.hasPointerCapture(event.pointerId)) return;
                const target = document.elementFromPoint(event.clientX,event.clientY)?.closest("button[data-index]");
                const next = target && target.parentElement === button.parentElement && target !== button
                  ? Number(target.getAttribute("data-index")) : null;
                if (next !== dropIndex) setDropIndex(next);
              }}
              onPointerUp={event => {
                if (event.currentTarget.hasPointerCapture(event.pointerId) && dropIndex !== null) {
                  moveEntry(index,dropIndex-index);
                }
                setDropIndex(null);
              }}
              onLostPointerCapture={()=>setDropIndex(null)}>
              <span><EntryIcon entry={entry} icons={icons}/></span>
              <small>{entry.name}</small>
            </button>
          </Dropdown>
        ))}
        <button type="button" className={cs.addTile} disabled={config.entries.length>=64}
          onClick={()=>{setAdding(true);void listApps();}}>
          <span><LuPlus size={22}/></span><small>{label("添加入口","Add entry")}</small>
        </button>
      </div>
      {removing && <Modal open centered width={400} className={cs.workspaceConfirm}
        title={label("移除入口","Remove entry")+" “"+removing.name+"”？"}
        cancelText={label("取消","Cancel")} okText={label("移除","Remove")}
        onCancel={()=>setRemoving(undefined)} onOk={()=>{
          const position = config.entries.findIndex(item=>item.id===removing.id);
          if (position >= 0) removeEntry(position);
          setRemoving(undefined);
        }}>
        {label("仅从此工作区移除，保留原应用或文件。","The original app or file will be kept.")}
      </Modal>}
      {adding && <Modal open width={620} title={label("添加入口","Add entry")} centered footer={null}
        onCancel={()=>{setAdding(false);setSelected([]);}}>
        <div className={cs.workspacePicker}>
          <AppSearch apps={apps} icons={icons} zh={zh} searching={searching} selected={selected}
            setSelected={setSelected} remaining={64-config.entries.length} add={append}/>
          <div className={cs.workspaceSources}>
            {(["app","folder","file","url"] as const).map(type=>
              <Button key={type} type="text" disabled={!!selected.length}
                icon={type==="app" ? <LuPlus /> : type==="folder" ? <LuFolderOpen /> : type==="file" ? <LuFile /> : <LuGlobe />}
                onClick={()=>{
                  if(type==="url"){setAdding(false);setEditing({...defaultEntry(type),name:""});}
                  else void pickTarget(type);
                }}>{type==="app"?label("浏览应用","Browse"):TYPE_LABELS[type][zh?0:1]}</Button>)}
          </div>
        </div>
      </Modal>}
      {editing && <Modal open centered width={440} title={label("入口信息","Entry details")}
        onCancel={()=>setEditing(undefined)} onOk={saveEntry} okButtonProps={{disabled:!editing.target.trim()}}
        cancelText={label("取消","Cancel")} okText={label("保存","Save")}>
        <div className={cs.workspacePicker} onKeyDown={e=>{
          if(e.key==="Enter" && !e.isComposing && e.target instanceof HTMLInputElement) saveEntry();
        }}>
          <Select value={editing.type} options={(Object.keys(TYPE_LABELS) as WorkspaceEntryType[]).map(type=>({
            value:type,label:TYPE_LABELS[type][zh?0:1],
          }))} onChange={(type:WorkspaceEntryType)=>setEditing({...editing,type,target:"",iconPath:undefined,umid:undefined})}/>
          <input className={cs.workspaceText} maxLength={120} placeholder={label("显示名称","Display name")}
            autoFocus={!!editing.target} value={editing.name} onChange={e=>setEditing({...editing,name:e.currentTarget.value})}/>
          {editing.type==="url" ? <input className={cs.workspaceText} placeholder="https://example.com" maxLength={2048}
            autoFocus={!editing.target} value={editing.target} onChange={e=>setEditing({...editing,target:e.currentTarget.value})}/>
            : <Button icon={<LuFolderOpen />} onClick={()=>void pickTarget(editing.type,editing)}>
              {editing.target ? baseName(editing.target) : label("选择目标","Choose target")}
            </Button>}
        </div>
      </Modal>}
      {appearanceOpen && <Modal open centered title={label("工作区设置","Workspace settings")} footer={null}
        onCancel={()=>setAppearanceOpen(false)}>
        <div className={cs.workspacePicker}>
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
        <div className={cs.workspaceCardActions}>
          <Button size="small" icon={<LuCopy size={13} />} onClick={onDuplicate} title={label("复制工作区", "Duplicate workspace")} />
          <Popconfirm
            title={label("删除这个工作区实例？", "Delete this workspace instance?")}
            description={label("只会删除这一个工作区，不影响其他实例。", "Only this workspace instance is removed.")}
            cancelText={label("取消","Cancel")} okText={label("删除","Delete")} onConfirm={onDelete}
          >
            <Button size="small" danger icon={<LuTrash2 size={13} />} title={label("删除工作区", "Delete workspace")} />
          </Popconfirm>
        </div>

        </div>
      </Modal>}
    </section>
  );
}

export function WorkspaceManager() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const widget = useComputed(() => settings.value.byWidget[WORKSPACE_WIDGET_ID]);
  const root = widget.value as { enabled?: boolean; $instances?: Record<string, unknown> } | undefined;
  const enabled = root?.enabled === true;
  const instances = Object.entries(root?.$instances || {}).sort((a,b) => (Number((a[1] as WorkspaceInstanceConfig)?.slot) || 0) - (Number((b[1] as WorkspaceInstanceConfig)?.slot) || 0));
  const [apps, setApps] = useState<StartMenuItem[]>([]);
  const [searching, setSearching] = useState(false);
  async function listApps() {
    if (searching) return;
    setSearching(true);
    try {
      const list = await invoke(SeelenCommand.GetStartMenuItems);
      setApps(list.filter(item => (item.path || item.umid) && item.display_name && !/uninstall|卸载|remove software/i.test(item.display_name))
        .sort((a,b) => a.display_name.localeCompare(b.display_name)));
    } catch (error) {
      message.error(String(error));
    } finally {
      setSearching(false);
    }
  }


  const needsIcons = instances.length > 0;
  const [,refreshIcons] = useState(0);
  const [icons, setIcons] = useState<IconPackManager>();
  useEffect(() => {
    if (!needsIcons) {
      setIcons(undefined);
      return;
    }
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void IconPackManager.create().then(async manager => {
      if (!active) return;
      setIcons(manager);
      const stop = await manager.onChange(() => {
        if (active) refreshIcons(n => n + 1);
      });
      if (active) unsubscribe = stop;
      else stop();
    }).catch(console.error);
    return () => { active = false; unsubscribe?.(); };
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

  }

  return (
    <div className={cs.workspaceManager}>
      {instances.map(([id,raw])=>{
        const config=normalizeWorkspaceConfig(raw);
        return (

                <WorkspaceInstanceEditor key={id}
                  instanceId={id}
                  icons={icons}
                  apps={apps}
                  searching={searching}
                  listApps={listApps}
                  config={config}
                  zh={zh}
                  onDelete={() => removeWidgetInstance(WORKSPACE_WIDGET_ID, id)}
                  onDuplicate={() => addInstance(readInstance(id) ?? config)} />

        );
      })}
      <div className={cs.workspaceFooter}>
        <Button type="text" icon={<LuPlus />} onClick={()=>addInstance()}>{label("新建工作区","New workspace")}</Button>
        <label>{label("在桌面显示","Show on desktop")} <Switch size="small" checked={enabled}
          onChange={value=>patchWidgetConfig(WORKSPACE_WIDGET_ID,{enabled:value})}/></label>
      </div>
    </div>
  );
}
