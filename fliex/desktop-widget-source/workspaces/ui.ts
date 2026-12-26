/**
 * Aevora Workspaces — DOM UI.
 *
 * One renderer component for every workspace group, driven entirely by a JSON document.
 * Normal desktop mode is clean; editing happens through context menus, an edit toolbar and
 * small inline dialogs. No framework and no persistent polling.
 */
import {
  addDroppedPaths,
  addGroup,
  addItem,
  BUILTIN_ICONS,
  cloneConfig,
  configSummary,
  createEmptyConfig,
  createItemFromTarget,
  DEFAULT_GROUP_ICON,
  DEFAULT_SETTINGS,
  DEFAULT_WIDTH_RATIO,
  defaultIconFor,
  inferItemType,
  isValidUrl,
  ITEM_TYPES,
  moveGroup,
  moveItem,
  normalizeConfig,
  parseConfigJson,
  removeGroup,
  removeItem,
  updateGroup,
  updateItem,
  updateSettings,
  type WorkspaceConfig,
  type WorkspaceGroup,
  type WorkspaceItem,
  type WorkspaceItemDraft,
  type WorkspaceItemType,
  type WorkspaceSettings,
} from "./model.ts";
import type { WorkspacePlatform, ScreenMetrics } from "./platform.ts";

const ITEM_TYPE_LABELS: Record<WorkspaceItemType, string> = {
  application: "应用程序",
  folder: "本地文件夹",
  file: "本地文件",
  url: "网页链接",
  command: "终端命令",
};

const TARGET_PLACEHOLDERS: Record<WorkspaceItemType, string> = {
  application: "例如 C:\\Program Files\\App\\app.exe 或 shell:AppsFolder\\包ID!App",
  folder: "例如 E:\\Code\\Personal",
  file: "例如 D:\\Documents\\report.pdf",
  url: "例如 https://example.com",
  command: "例如 git status（在指定工作目录中打开终端执行）",
};

const BUILTIN_GLYPHS: Record<string, string> = {
  grad: "\uE821",
  folder: "\uE8B7",
  file: "\uE7C3",
  url: "\uE774",
  app: "\uE71D",
  command: "\uE756",
};

const MODAL_MIN_WIDTH = 460;
const MODAL_MIN_HEIGHT = 600;
const BOTTOM_RESERVE_PX = 112;

type MenuContext =
  | { kind: "root"; x: number; y: number }
  | { kind: "group"; x: number; y: number; groupId: string }
  | { kind: "item"; x: number; y: number; groupId: string; itemId: string };

interface MenuEntry {
  separator?: boolean;
  label?: string;
  action?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

type ModalState =
  | { type: "group"; mode: "new" | "edit"; groupId?: string }
  | { type: "item"; mode: "new" | "edit"; groupId: string; itemId?: string }
  | { type: "settings" }
  | { type: "import" }
  | { type: "export" }
  | { type: "move"; fromGroupId: string; itemId: string }
  | {
      type: "confirm";
      title: string;
      message: string;
      confirmLabel: string;
      onConfirm: () => void | Promise<void>;
    };

interface LayoutGroup {
  group: WorkspaceGroup;
  columns: number;
  tileWidth: number;
  tileHeight: number;
  gap: number;
  hiddenInEditor: boolean;
}

interface ComputedLayout {
  zoom: number;
  designWidth: number;
  groups: LayoutGroup[];
  screen: ScreenMetrics;
}

interface InternalDrag {
  itemId: string;
  fromGroupId: string;
}

interface ExternalDrag {
  active: boolean;
  overGroupId: string | null;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function builtinHtml(key: string): string {
  if (key === "terminal") {
    return `<span class="item-icon-glyph item-icon-terminal" aria-hidden="true">&gt;_</span>`;
  }
  const glyph = BUILTIN_GLYPHS[key] ?? BUILTIN_GLYPHS.app;
  return `<span class="item-icon-glyph" aria-hidden="true">${glyph}</span>`;
}

function defaultBuiltin(type: WorkspaceItemType): string {
  switch (type) {
    case "folder":
      return "folder";
    case "file":
      return "file";
    case "url":
      return "url";
    case "command":
      return "command";
    default:
      return "app";
  }
}

function iconHtml(icon: string, type: WorkspaceItemType): string {
  const value = (icon || "").trim();
  if (/^(data:|https?:|asset:|blob:)/i.test(value)) {
    return `<img class="item-icon-img" src="${esc(value)}" alt="" draggable="false" />`;
  }
  if (value.startsWith("builtin:")) {
    return builtinHtml(value.slice("builtin:".length));
  }
  if (value) {
    return `<span class="item-icon-text" aria-hidden="true">${esc(value)}</span>`;
  }
  return builtinHtml(defaultBuiltin(type));
}

function isExtractableIcon(icon: string): boolean {
  return !icon || icon.startsWith("builtin:");
}

function isFileSystemTarget(target: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(target.trim()) || target.trim().startsWith("\\\\");
}

function debounceFrame(fn: () => void): () => void {
  let scheduled = false;
  return () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      fn();
    });
  };
}

export class WorkspaceUI {
  readonly platform: WorkspacePlatform;
  readonly defaults: WorkspaceConfig;
  readonly root: HTMLElement;

  config: WorkspaceConfig;
  editing = false;
  modal: ModalState | null = null;
  contextMenu: MenuContext | null = null;
  dragState: InternalDrag | null = null;
  externalDrag: ExternalDrag = { active: false, overGroupId: null };
  layout: ComputedLayout | null = null;
  private loadedRaw: string | null = null;
  private isFirstRun = false;
  private layoutSequence = 0;
  private lastLayout: Promise<void> = Promise.resolve();
  private saveRunning = false;
  private saveDirty = false;
  private toastTimer: number | null = null;
  private toastMessage = "";
  private unlistenWindow: Array<() => void> = [];
  private disposers: Array<() => void> = [];
  private destroyed = false;

  constructor(root: HTMLElement, platform: WorkspacePlatform, defaults: WorkspaceConfig) {
    this.root = root;
    this.platform = platform;
    this.defaults = normalizeConfig(defaults);
    this.config = createEmptyConfig();
  }

  async init(): Promise<void> {
    this.root.classList.add("workspace-host");
    let raw: string | null = null;
    try {
      raw = await this.platform.readConfig();
    } catch (error) {
      console.warn("failed to read workspace config", error);
    }
    if (raw != null && raw.trim()) {
      const parsed = parseConfigJson(raw, this.defaults);
      if (parsed.ok) {
        this.config = parsed.config;
        this.loadedRaw = raw;
      } else {
        // Never silently overwrite a corrupt/newer config. Keep a backup copy first.
        this.config = cloneConfig(this.defaults);
        this.isFirstRun = true;
        await this.platform.writeBackup(raw);
        this.showToast("工作区配置无法读取，已载入默认布局（原配置已备份）");
      }
    } else {
      this.config = cloneConfig(this.defaults);
      this.isFirstRun = true;
    }

    this.bindRootEvents();
    this.bindWindowEvents();
    try {
      const unlisten = await this.platform.subscribeExternalDrop({
        onHover: (x, y) => this.handleExternalHover(x / window.devicePixelRatio, y / window.devicePixelRatio),
        onDrop: (paths, x, y) =>
          this.handleExternalDrop(paths, x / window.devicePixelRatio, y / window.devicePixelRatio),
        onLeave: () => this.clearExternalDrag(),
      });
      if (typeof unlisten === "function") this.disposers.push(unlisten);
    } catch (error) {
      console.warn("external drop subscription failed", error);
    }
    await this.platform.setEditing(false).catch(() => {});
    this.render();
    if (this.isFirstRun) {
      this.scheduleSave();
    } else if (this.loadedRaw) {
      // Keep the session-start document as a light backup for manual recovery.
      await this.platform.writeBackup(this.loadedRaw);
    }
    if (this.toastMessage) this.showToast(this.toastMessage);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    for (const off of this.unlistenWindow) off();
    for (const off of this.disposers) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    this.unlistenWindow = [];
    this.disposers = [];
    this.root.innerHTML = "";
  }

  /** Wait for the pending layout/window-position calculation (used by tests). */
  settle(): Promise<void> {
    return this.lastLayout;
  }

  /** Apply paths dropped by Tauri's native drag-drop handler. Coordinates are CSS viewport px. */
  handleExternalDrop(paths: string[], clientX: number, clientY: number): void {
    const clean = (paths || []).map((path) => String(path).trim()).filter(Boolean);
    if (!clean.length) {
      this.clearExternalDrag();
      return;
    }
    const groupId = this.groupIdAtPoint(clientX, clientY);
    const result = addDroppedPaths(this.config, groupId, clean);
    this.externalDrag = { active: false, overGroupId: null };
    if (!result.added.length) {
      this.render();
      return;
    }
    this.applyConfig(result.config);
    this.render();
    const groupName = this.config.groups.find((group) => group.id === result.groupId)?.name ?? "工作区";
    this.showToast(`已添加 ${result.added.length} 个快捷入口到「${groupName}」`);
    void this.extractIconsForItems(result.groupId, result.added);
  }

  handleExternalHover(clientX: number, clientY: number): void {
    if (this.modal) return;
    const groupId = this.groupIdAtPoint(clientX, clientY);
    if (this.externalDrag.active && this.externalDrag.overGroupId === groupId) return;
    this.externalDrag = { active: true, overGroupId: groupId };
    this.applyDropHighlight();
  }

  clearExternalDrag(): void {
    if (!this.externalDrag.active && !this.externalDrag.overGroupId) return;
    this.externalDrag = { active: false, overGroupId: null };
    this.applyDropHighlight();
  }

  private groupIdAtPoint(clientX: number, clientY: number): string | null {
    const element = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const groupEl = element?.closest<HTMLElement>(".workspace-group");
    if (groupEl?.dataset.groupId) return groupEl.dataset.groupId;
    const visible = this.config.groups.find((group) => group.visible) || this.config.groups[0];
    return visible?.id ?? null;
  }

  private async extractIconsForItems(groupId: string, items: WorkspaceItem[]): Promise<void> {
    let changed = false;
    for (const item of items) {
      if (item.type === "url" || item.type === "command" || !isExtractableIcon(item.icon)) continue;
      let extracted: string | null = null;
      try {
        extracted = await this.platform.extractIcon({ ...item, icon: "" });
      } catch {
        extracted = null;
      }
      if (!extracted || this.destroyed) continue;
      const target = this.config.groups.find((group) => group.id === groupId);
      const current = target?.items.find((entry) => entry.id === item.id);
      if (!current) continue;
      try {
        this.applyConfig(updateItem(this.config, groupId, item.id, { icon: extracted }));
        changed = true;
      } catch {
        /* the item may have been removed while extraction was running */
      }
    }
    if (changed) this.render();
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  private applyConfig(next: WorkspaceConfig, options: { save?: boolean } = {}): void {
    this.config = normalizeConfig(next, this.defaults);
    if (options.save !== false) this.scheduleSave();
  }

  private scheduleSave(): void {
    this.saveDirty = true;
    if (this.saveRunning) return;
    void this.flushSave();
  }

  private async flushSave(): Promise<void> {
    this.saveRunning = true;
    try {
      while (this.saveDirty) {
        this.saveDirty = false;
        const content = JSON.stringify(this.config, null, 2) + "\n";
        try {
          await this.platform.writeConfig(content);
        } catch (error) {
          console.error("failed to save workspace config", error);
          this.showToast("保存工作区配置失败，请检查磁盘权限");
        }
      }
    } finally {
      this.saveRunning = false;
    }
  }

  private async persistNow(): Promise<void> {
    this.saveDirty = true;
    await this.flushSave();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  render(): void {
    if (this.destroyed) return;
    const screen = this.platform.getScreen();
    const layout = this.computeLayout(screen);
    this.layout = layout;
    const settings = this.config.settings;
    const zoom = layout.zoom;
    const shellStyle = [
      `zoom:${zoom}`,
      `width:${layout.designWidth}px`,
      `--group-gap:${settings.groupGap}px`,
      `--icon-size:${settings.iconSize}px`,
      `--tile-radius:${Math.round(settings.iconSize * 0.47)}px`,
      `--glass-alpha:${(0.41 * settings.cardOpacity).toFixed(3)}`,
      `--glass-top-alpha:${(0.06 * settings.cardOpacity).toFixed(3)}`,
      `--glass-line-alpha:${(0.14 * Math.min(1, settings.cardOpacity + 0.2)).toFixed(3)}`,
    ].join(";");

    const displayed = this.displayedGroups();
    const groupsHtml = displayed.length
      ? displayed.map((entry) => this.renderGroup(entry, settings)).join("")
      : `<div class="empty-state">${this.editing ? "还没有工作区，点击下方按钮新建" : "右键可新建工作区"}</div>`;

    const editBar = this.editing
      ? `<div class="edit-bar">
           <div class="edit-bar-title"><span class="edit-dot"></span>工作区编辑</div>
           <div class="edit-bar-actions">
             <button type="button" data-action="settings" title="布局设置">布局</button>
             <button type="button" data-action="import" title="从 JSON 导入配置">导入</button>
             <button type="button" data-action="export" title="导出 JSON 配置">导出</button>
             <button type="button" data-action="reset" title="恢复默认布局">默认</button>
             <button type="button" data-action="exit-edit" class="primary">完成</button>
           </div>
         </div>`
      : "";

    const addGroupHtml = this.editing
      ? `<button type="button" class="add-group-btn" data-action="new-group">＋ 新建工作区</button>`
      : "";

    const overlayHtml = `
      <div class="workspace-overlays">
        ${this.renderContextMenu()}
        ${this.renderModal()}
      </div>
      <div class="toast-host" aria-live="polite"></div>
    `;

    this.root.innerHTML = `
      <div class="workspace-shell ${this.editing ? "is-editing" : ""}" style="${shellStyle}">
        ${editBar}
        <main class="workspace-root" data-editing="${this.editing}" data-anchor="${settings.anchor}">
          ${groupsHtml}
          ${addGroupHtml}
        </main>
      </div>
      ${overlayHtml}
    `;
    if (this.toastMessage) this.showToast(this.toastMessage);
    this.positionContextMenu();
    this.applyDropHighlight();
    this.lastLayout = this.measureAndPosition();
  }

  private displayedGroups(): LayoutGroup[] {
    if (!this.layout) return [];
    return this.layout.groups.filter((entry) => this.editing || entry.group.visible);
  }

  private computeLayout(screen: ScreenMetrics): ComputedLayout {
    const settings = this.config.settings;
    const zoom = screen.zoom || 1;
    const availableCss = Math.max(200, screen.availWidth - screen.width * 0.06 - 24);
    const availableDesign = Math.max(190, availableCss / zoom);
    const groups = [...this.config.groups];
    const layoutGroups: LayoutGroup[] = [];
    let maxGridWidth = 0;

    for (const group of groups) {
      const ratio = group.widthRatio ?? DEFAULT_WIDTH_RATIO;
      const tileWidth = Math.max(56, Math.round(settings.iconSize * ratio));
      const tileHeight = Math.round(tileWidth * (ratio > 2.45 ? 0.954 : 0.975));
      const gap = group.gap ?? settings.iconGap;
      const desired = group.columns ?? settings.columns;
      const fitColumns = Math.max(
        1,
        Math.floor((availableDesign - 16 + gap) / (tileWidth + gap)),
      );
      const columns = Math.max(1, Math.min(desired, fitColumns));
      const gridWidth = columns * tileWidth + (columns - 1) * gap;
      if (group.visible || this.editing) maxGridWidth = Math.max(maxGridWidth, gridWidth);
      layoutGroups.push({
        group,
        columns,
        tileWidth,
        tileHeight,
        gap,
        hiddenInEditor: !group.visible,
      });
    }

    let designWidth = Math.max(180, maxGridWidth + 16);
    if (this.editing) designWidth = Math.max(designWidth, 300);
    return { zoom, designWidth, groups: layoutGroups, screen };
  }

  private renderGroup(entry: LayoutGroup, settings: WorkspaceSettings): string {
    const { group, columns, tileWidth, tileHeight, gap, hiddenInEditor } = entry;
    const index = this.config.groups.findIndex((candidate) => candidate.id === group.id);
    const showHeading = settings.showTitles || this.editing;
    const items = group.items.map((item) => this.renderItem(item, group)).join("");
    const editAdd = this.editing
      ? `<button type="button" class="add-item-tile" data-action="new-item" data-group-id="${esc(group.id)}" style="--tile-w:${tileWidth}px;--tile-h:${tileHeight}px;--tile-radius:${Math.round(settings.iconSize * 0.47)}px" title="添加${esc(group.name)}快捷入口">＋</button>`
      : "";
    const headingHtml = showHeading
      ? `<div class="group-head">
           <h2 class="group-heading">
             <span class="section-icon" aria-hidden="true">${esc(group.icon || DEFAULT_GROUP_ICON)}</span>
             ${settings.showTitles ? `<span class="group-name">${esc(group.name)}</span>` : ""}
             ${settings.showTitles && settings.showDividers ? `<span class="group-divider"></span>` : ""}
             ${hiddenInEditor ? `<span class="hidden-badge">已隐藏</span>` : ""}
           </h2>
           ${this.editing ? this.renderGroupTools(group, index) : ""}
         </div>`
      : "";
    return `<section class="workspace-group ${hiddenInEditor ? "is-hidden-group" : ""}" data-group-id="${esc(group.id)}">
      ${headingHtml}
      <div class="group-grid" style="--cols:${columns};--tile-w:${tileWidth}px;--tile-h:${tileHeight}px;--tile-gap:${gap}px;--tile-radius:${Math.round(settings.iconSize * 0.47)}px">
        ${items}
        ${editAdd}
      </div>
    </section>`;
  }

  private renderGroupTools(group: WorkspaceGroup, index: number): string {
    const total = this.config.groups.length;
    return `<div class="group-tools">
      <button type="button" data-action="new-item" data-group-id="${esc(group.id)}" title="添加快捷入口">＋</button>
      <button type="button" data-action="edit-group" data-group-id="${esc(group.id)}" title="编辑工作区">✎</button>
      <button type="button" data-action="move-group-up" data-group-id="${esc(group.id)}" title="上移工作区" ${index <= 0 ? "disabled" : ""}>↑</button>
      <button type="button" data-action="move-group-down" data-group-id="${esc(group.id)}" title="下移工作区" ${index >= total - 1 ? "disabled" : ""}>↓</button>
      <button type="button" data-action="toggle-group" data-group-id="${esc(group.id)}" title="${group.visible ? "隐藏工作区" : "显示工作区"}">${group.visible ? "◉" : "○"}</button>
      <button type="button" data-action="delete-group" data-group-id="${esc(group.id)}" title="删除工作区" class="danger">✕</button>
    </div>`;
  }

  private renderItem(item: WorkspaceItem, group: WorkspaceGroup): string {
    const title = `${item.name} · ${ITEM_TYPE_LABELS[item.type]}\n${item.target}`;
    return `<div class="item-wrap" data-item-id="${esc(item.id)}" data-group-id="${esc(group.id)}" draggable="${this.editing ? "true" : "false"}">
      <button type="button" class="workspace-item" title="${esc(title)}" aria-label="${esc(item.name)}">
        <span class="item-icon" aria-hidden="true">${iconHtml(item.icon, item.type)}</span>
        <span class="item-label">${esc(item.name)}</span>
      </button>
      ${this.editing ? `<button type="button" class="item-edit-badge" data-action="edit-item" data-group-id="${esc(group.id)}" data-item-id="${esc(item.id)}" title="编辑快捷入口">✎</button>` : ""}
    </div>`;
  }

  private renderContextMenu(): string {
    if (!this.contextMenu) return "";
    const entries = this.menuEntries(this.contextMenu);
    if (!entries.length) return "";
    const items = entries
      .map((entry) => {
        if (entry.separator) return `<div class="menu-separator"></div>`;
        return `<button type="button" class="menu-item ${entry.danger ? "danger" : ""}" data-action="${esc(entry.action)}" ${entry.disabled ? "disabled" : ""}>
          <span class="menu-icon">${entry.checked ? "✓" : ""}</span>
          <span class="menu-label">${esc(entry.label || "")}</span>
        </button>`;
      })
      .join("");
    return `<div class="context-menu" role="menu" style="left:${Math.round(this.contextMenu.x)}px;top:${Math.round(this.contextMenu.y)}px">${items}</div>`;
  }

  private menuEntries(context: MenuContext): MenuEntry[] {
    if (context.kind === "root") {
      return [
        this.editing
          ? { label: "退出编辑模式", action: "exit-edit" }
          : { label: "进入编辑模式", action: "enter-edit" },
        { label: "新建工作区", action: "new-group" },
        { label: "布局设置", action: "settings" },
        { separator: true },
        { label: "导入配置", action: "import" },
        { label: "导出配置", action: "export" },
        { label: "恢复默认布局", action: "reset", danger: true },
      ];
    }
    if (context.kind === "group") {
      const index = this.config.groups.findIndex((group) => group.id === context.groupId);
      const group = this.config.groups[index];
      if (!group) return [];
      return [
        { label: "添加快捷入口", action: "new-item" },
        { label: "重命名工作区 / 修改图标", action: "edit-group" },
        { label: "上移工作区", action: "move-group-up", disabled: index <= 0 },
        { label: "下移工作区", action: "move-group-down", disabled: index >= this.config.groups.length - 1 },
        {
          label: group.visible ? "隐藏工作区" : "显示工作区",
          action: "toggle-group",
          checked: group.visible,
        },
        { separator: true },
        { label: "删除工作区", action: "delete-group", danger: true },
      ];
    }
    const group = this.config.groups.find((entry) => entry.id === context.groupId);
    const item = group?.items.find((entry) => entry.id === context.itemId);
    if (!group || !item) return [];
    const entries: MenuEntry[] = [
      { label: "打开", action: "open-item" },
      { label: "编辑", action: "edit-item" },
      { label: "更换图标", action: "edit-item" },
      { label: "移动至其他工作区", action: "move-item-open", disabled: this.config.groups.length < 2 },
    ];
    if (isFileSystemTarget(item.target)) {
      entries.push({ label: "打开文件所在位置", action: "open-location" });
    }
    entries.push({ separator: true }, { label: "移除快捷入口", action: "delete-item", danger: true });
    return entries;
  }

  private renderModal(): string {
    if (!this.modal) return "";
    const modal = this.modal;
    if (modal.type === "group") return this.renderGroupModal(modal);
    if (modal.type === "item") return this.renderItemModal(modal);
    if (modal.type === "settings") return this.renderSettingsModal();
    if (modal.type === "import") return this.renderImportModal();
    if (modal.type === "export") return this.renderExportModal();
    if (modal.type === "move") return this.renderMoveModal(modal);
    return this.renderConfirmModal(modal);
  }

  private modalShell(title: string, body: string, footer: string, wide = false): string {
    return `<div class="modal-backdrop" data-modal-backdrop>
      <form class="workspace-modal ${wide ? "wide" : ""}" id="workspace-modal-form" autocomplete="off">
        <header class="modal-header">
          <h3>${esc(title)}</h3>
          <button type="button" class="modal-close" data-action="modal-close" title="关闭">✕</button>
        </header>
        <div class="modal-body">${body}</div>
        <footer class="modal-footer">${footer}</footer>
      </form>
    </div>`;
  }

  private renderGroupModal(modal: Extract<ModalState, { type: "group" }>): string {
    const group = modal.mode === "edit"
      ? this.config.groups.find((entry) => entry.id === modal.groupId)
      : undefined;
    if (modal.mode === "edit" && !group) return "";
    const settings = this.config.settings;
    const body = `
      <label class="field">
        <span>工作区名称</span>
        <input name="name" type="text" maxlength="80" required value="${esc(group?.name ?? "")}" placeholder="例如 AI Workspace" />
      </label>
      <label class="field">
        <span>工作区图标</span>
        <input name="icon" type="text" maxlength="32" value="${esc(group?.icon ?? DEFAULT_GROUP_ICON)}" placeholder="例如 ✦、{ }、🎮" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>每行入口数（留空用默认）</span>
          <input name="columns" type="number" min="1" max="12" step="1" value="${group?.columns ?? ""}" placeholder="默认 ${settings.columns}" />
        </label>
        <label class="field">
          <span>入口间距 px（留空用默认）</span>
          <input name="gap" type="number" min="4" max="48" step="1" value="${group?.gap ?? ""}" placeholder="默认 ${settings.iconGap}" />
        </label>
      </div>
      <label class="check-field">
        <input name="visible" type="checkbox" ${group?.visible === false ? "" : "checked"} />
        <span>在桌面显示此工作区</span>
      </label>
      <p class="field-hint">工作区只保存快捷入口配置，不会移动或删除原始文件。</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn primary">${modal.mode === "new" ? "创建工作区" : "保存修改"}</button>
    `;
    return this.modalShell(modal.mode === "new" ? "新建工作区" : "编辑工作区", body, footer);
  }

  private renderItemModal(modal: Extract<ModalState, { type: "item" }>): string {
    const group = this.config.groups.find((entry) => entry.id === modal.groupId);
    const item = modal.mode === "edit"
      ? group?.items.find((entry) => entry.id === modal.itemId)
      : undefined;
    if (modal.mode === "edit" && (!group || !item)) return "";
    const type = item?.type ?? "application";
    const icon = item?.icon ?? "";
    const groupsOptions = this.config.groups
      .map(
        (entry) =>
          `<option value="${esc(entry.id)}" ${entry.id === modal.groupId ? "selected" : ""}>${esc(entry.name)}${entry.visible ? "" : "（已隐藏）"}</option>`,
      )
      .join("");
    const typeOptions = ITEM_TYPES.map(
      (entry) =>
        `<option value="${entry}" ${entry === type ? "selected" : ""}>${ITEM_TYPE_LABELS[entry]}</option>`,
    ).join("");
    const isImage = /^(data:|https?:|asset:|blob:)/i.test(icon);
    const iconText = icon && !isImage && !icon.startsWith("builtin:") ? icon : "";
    const body = `
      <div class="field-row">
        <label class="field">
          <span>所属工作区</span>
          <select name="groupId">${groupsOptions}</select>
        </label>
        <label class="field">
          <span>入口类型</span>
          <select name="type">${typeOptions}</select>
        </label>
      </div>
      <label class="field">
        <span>显示名称</span>
        <input name="name" type="text" maxlength="120" value="${esc(item?.name ?? "")}" placeholder="留空则按目标自动命名" />
      </label>
      <label class="field">
        <span>目标（程序 / 文件夹 / 文件 / 网页 / 命令）</span>
        <input name="target" type="text" required value="${esc(item?.target ?? "")}" placeholder="${esc(TARGET_PLACEHOLDERS[type])}" data-target-input />
      </label>
      <div class="field-row">
        <label class="field">
          <span>启动参数（仅应用 / 命令）</span>
          <input name="args" type="text" value="${esc(item?.args ?? "")}" placeholder='例如 "E:\\Code\\Project"' />
        </label>
        <label class="field">
          <span>默认工作目录</span>
          <input name="workingDir" type="text" value="${esc(item?.workingDir ?? "")}" placeholder="可选，例如 E:\\Code\\Project" />
        </label>
      </div>
      <div class="field">
        <span>图标</span>
        <div class="icon-editor">
          <span class="icon-preview" data-icon-preview>${iconHtml(icon || "", type)}</span>
          <div class="icon-controls">
            <input name="iconText" type="text" maxlength="32" value="${esc(iconText)}" placeholder="表情/符号，如 🎮 或 ✦" data-icon-text />
            <div class="icon-buttons">
              <button type="button" class="btn small" data-action="pick-icon-file">选择图片</button>
              <button type="button" class="btn small" data-action="extract-icon">提取系统图标</button>
              <button type="button" class="btn small" data-action="reset-icon">自动</button>
            </div>
            <input type="file" accept="image/*" class="visually-hidden" data-action="icon-file" />
            <input type="hidden" name="icon" value="${esc(icon)}" data-icon-value />
          </div>
        </div>
      </div>
      <p class="field-hint">应用已运行时会优先恢复最近使用的窗口；图标会按需从 Windows 提取并保存在配置中。</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn primary">${modal.mode === "new" ? "添加快捷入口" : "保存修改"}</button>
    `;
    return this.modalShell(
      modal.mode === "new" ? `添加快捷入口 · ${group?.name ?? ""}` : "编辑快捷入口",
      body,
      footer,
    );
  }

  private renderSettingsModal(): string {
    const s = this.config.settings;
    const body = `
      <div class="field-row">
        <label class="field">
          <span>默认每行入口数</span>
          <input name="columns" type="number" min="1" max="12" step="1" value="${s.columns}" />
        </label>
        <label class="field">
          <span>图标大小 px</span>
          <input name="iconSize" type="number" min="24" max="96" step="1" value="${s.iconSize}" />
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>图标间距 px</span>
          <input name="iconGap" type="number" min="4" max="48" step="1" value="${s.iconGap}" />
        </label>
        <label class="field">
          <span>工作区间距 px</span>
          <input name="groupGap" type="number" min="8" max="96" step="1" value="${s.groupGap}" />
        </label>
      </div>
      <label class="field">
        <span>卡片透明度 <output data-opacity-output>${Math.round(s.cardOpacity * 100)}%</output></span>
        <input name="cardOpacity" type="range" min="0.2" max="1" step="0.05" value="${s.cardOpacity}" data-opacity-input />
      </label>
      <div class="field-row">
        <label class="field">
          <span>桌面显示位置</span>
          <select name="anchor">
            <option value="left" ${s.anchor === "left" ? "selected" : ""}>左侧（时间下方）</option>
            <option value="right" ${s.anchor === "right" ? "selected" : ""}>右侧</option>
          </select>
        </label>
        <label class="field">
          <span>水平偏移 px</span>
          <input name="offsetX" type="number" step="1" min="-2400" max="2400" value="${s.offsetX}" />
        </label>
        <label class="field">
          <span>垂直偏移 px</span>
          <input name="offsetY" type="number" step="1" min="-2400" max="2400" value="${s.offsetY}" />
        </label>
      </div>
      <div class="check-row">
        <label class="check-field"><input name="showTitles" type="checkbox" ${s.showTitles ? "checked" : ""} /><span>显示工作区标题</span></label>
        <label class="check-field"><input name="showDividers" type="checkbox" ${s.showDividers ? "checked" : ""} /><span>显示标题分隔线</span></label>
      </div>
      <p class="field-hint">默认布局为左侧时间下方；入口会自动换行，并限制在 Dock 上方的可用区域内。</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn primary">保存布局设置</button>
    `;
    return this.modalShell("工作区布局设置", body, footer);
  }

  private renderImportModal(): string {
    const body = `
      <p class="field-hint">粘贴 Aevora 工作区 JSON，或从文件读取。导入只会替换快捷入口配置，不会触碰任何原始文件或软件。</p>
      <label class="field">
        <span>选择 JSON 文件</span>
        <input type="file" accept=".json,application/json" data-action="import-file" />
      </label>
      <label class="field">
        <span>配置内容</span>
        <textarea name="importText" rows="10" placeholder='{"version":1,"settings":{...},"groups":[...]}'></textarea>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn primary">导入配置</button>
    `;
    return this.modalShell("导入工作区配置", body, footer, true);
  }

  private renderExportModal(): string {
    const json = JSON.stringify(this.config, null, 2);
    const body = `
      <p class="field-hint">复制或下载以下 JSON 作为备份；在另一台设备或重装后可通过「导入配置」恢复。</p>
      <label class="field">
        <span>工作区配置 JSON</span>
        <textarea name="exportText" rows="12" readonly>${esc(json)}</textarea>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">关闭</button>
      <button type="button" class="btn" data-action="export-copy">复制 JSON</button>
      <button type="button" class="btn primary" data-action="export-download">下载 JSON</button>
    `;
    return this.modalShell("导出工作区配置", body, footer, true);
  }

  private renderMoveModal(modal: Extract<ModalState, { type: "move" }>): string {
    const source = this.config.groups.find((group) => group.id === modal.fromGroupId);
    const item = source?.items.find((entry) => entry.id === modal.itemId);
    if (!source || !item) return "";
    const options = this.config.groups
      .filter((group) => group.id !== modal.fromGroupId)
      .map((group) => `<option value="${esc(group.id)}">${esc(group.name)}${group.visible ? "" : "（已隐藏）"}</option>`)
      .join("");
    const body = `
      <p class="field-hint">将快捷入口「${esc(item.name)}」移动到：</p>
      <label class="field">
        <span>目标工作区</span>
        <select name="targetGroupId">${options}</select>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn primary">移动</button>
    `;
    return this.modalShell("移动至其他工作区", body, footer);
  }

  private renderConfirmModal(modal: Extract<ModalState, { type: "confirm" }>): string {
    const body = `
      <p class="confirm-message">${esc(modal.message)}</p>
      <p class="field-hint">此操作只修改工作区配置，不会删除任何原始文件或软件。</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">取消</button>
      <button type="submit" class="btn danger">${esc(modal.confirmLabel)}</button>
    `;
    return this.modalShell(modal.title, body, footer);
  }

  // ---------------------------------------------------------------------------
  // Layout & positioning
  // ---------------------------------------------------------------------------

  private async measureAndPosition(): Promise<void> {
    const sequence = ++this.layoutSequence;
    const shell = this.root.querySelector<HTMLElement>(".workspace-shell");
    if (!shell) return;
    const screen = this.platform.getScreen();
    const zoom = this.layout?.zoom || screen.zoom || 1;
    const settings = this.config.settings;
    const bottomLimit = screen.availTop + screen.availHeight - BOTTOM_RESERVE_PX;
    // Do not add `availTop` twice: the fractional desktop offset is already relative to the
    // screen origin, and `availTop` changes between startup and later reloads depending on
    // whether the top toolbar reservation has been registered yet.
    const topBase = screen.height * 0.295 + settings.offsetY * zoom;
    const maxTop = Math.max(screen.availTop + 8, bottomLimit - 150);
    const topCss = Math.round(Math.min(Math.max(screen.availTop + 8, topBase), maxTop));
    const availableCss = Math.max(140, bottomLimit - topCss);

    // Cap the widget body so a long workspace scrolls instead of covering the Dock.
    shell.style.maxHeight = `${availableCss / zoom}px`;
    const rect = shell.getBoundingClientRect();
    const contentWidth = Math.max(1, rect.width);
    const contentHeight = Math.min(Math.max(1, rect.height), availableCss);

    const modalActive = this.modal !== null;
    const minModalWidth = Math.min(MODAL_MIN_WIDTH, Math.max(contentWidth, screen.availWidth - 16));
    const minModalHeight = Math.min(MODAL_MIN_HEIGHT, availableCss);
    const windowWidth = Math.min(
      screen.availWidth - 8,
      Math.max(contentWidth, modalActive ? minModalWidth : 0),
    );
    const windowHeight = Math.min(
      availableCss,
      Math.max(contentHeight, modalActive ? minModalHeight : 0),
    );

    const anchorInset = screen.width * 0.06 + settings.offsetX * zoom;
    const rawLeft = settings.anchor === "right"
      ? screen.availLeft + screen.availWidth - anchorInset - contentWidth
      : screen.availLeft + anchorInset;
    const leftCss = Math.min(
      Math.max(screen.availLeft + 4, rawLeft),
      Math.max(screen.availLeft + 4, screen.availLeft + screen.availWidth - windowWidth - 4),
    );
    const dpr = screen.dpr || window.devicePixelRatio || 1;
    const left = Math.round(leftCss * dpr);
    const top = Math.round(topCss * dpr);
    const rectPayload = {
      left,
      top,
      right: left + Math.ceil(windowWidth * dpr),
      bottom: top + Math.ceil(windowHeight * dpr),
    };
    if (sequence !== this.layoutSequence) return;
    try {
      await this.platform.setWindowRect(rectPayload);
    } catch (error) {
      console.warn("failed to position workspace widget", error);
    }
  }

  private async relayout(): Promise<void> {
    this.render();
    await this.settle();
  }

  private bindWindowEvents(): void {
    const onResize = debounceFrame(() => {
      void this.relayout();
    });
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    this.unlistenWindow.push(() => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    });
  }

  // ---------------------------------------------------------------------------
  // Focus & editing mode
  // ---------------------------------------------------------------------------

  private async ensureInteractive(active: boolean): Promise<void> {
    try {
      await this.platform.setEditing(active);
      if (active) await this.platform.requestFocus();
    } catch (error) {
      console.warn("focus switch failed", error);
    }
  }

  async enterEditMode(): Promise<void> {
    if (this.editing) return;
    this.editing = true;
    this.contextMenu = null;
    await this.ensureInteractive(true);
    this.render();
    await this.settle();
  }

  async exitEditMode(): Promise<void> {
    if (this.modal) this.modal = null;
    this.contextMenu = null;
    this.editing = false;
    await this.ensureInteractive(false);
    this.render();
    await this.settle();
  }

  private async openModal(modal: ModalState): Promise<void> {
    if (!this.editing) await this.ensureInteractive(true);
    this.contextMenu = null;
    this.modal = modal;
    this.render();
    await this.settle();
    const firstInput = this.root.querySelector<HTMLElement>(
      ".workspace-modal input:not([type=hidden]):not([type=file]), .workspace-modal textarea, .workspace-modal select",
    );
    firstInput?.focus();
  }

  private async closeModal(): Promise<void> {
    this.modal = null;
    this.contextMenu = null;
    this.render();
    await this.settle();
    if (!this.editing) await this.ensureInteractive(false);
  }

  private openContextMenu(context: MenuContext): void {
    if (this.modal) return;
    this.contextMenu = context;
    this.render();
  }

  private positionContextMenu(): void {
    const menu = this.root.querySelector<HTMLElement>(".context-menu");
    if (!menu) return;
    const viewWidth = window.innerWidth || 460;
    const viewHeight = window.innerHeight || 620;
    menu.style.maxHeight = `${Math.max(120, viewHeight - 8)}px`;
    const rect = menu.getBoundingClientRect();
    const left = Math.max(4, Math.min(rect.left, viewWidth - rect.width - 4));
    const top = Math.max(4, Math.min(rect.top, viewHeight - rect.height - 4));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------

  private bindRootEvents(): void {
    const onClick = (event: MouseEvent) => {
      void this.onClick(event);
    };
    const onContextMenu = (event: MouseEvent) => this.onContextMenu(event);
    const onSubmit = (event: SubmitEvent) => {
      void this.onSubmit(event);
    };
    const onChange = (event: Event) => {
      void this.onChange(event);
    };
    const onInput = (event: Event) => this.onInput(event);
    const onKeyDown = (event: KeyboardEvent) => this.onKeyDown(event);
    const onDragStart = (event: DragEvent) => this.onInternalDragStart(event);
    const onDragOver = (event: DragEvent) => this.onInternalDragOver(event);
    const onDrop = (event: DragEvent) => this.onInternalDrop(event);
    const onDragEnd = () => this.clearInternalDrag();
    this.root.addEventListener("click", onClick);
    this.root.addEventListener("contextmenu", onContextMenu);
    this.root.addEventListener("submit", onSubmit);
    this.root.addEventListener("change", onChange);
    this.root.addEventListener("input", onInput);
    this.root.addEventListener("keydown", onKeyDown);
    this.root.addEventListener("dragstart", onDragStart);
    this.root.addEventListener("dragover", onDragOver);
    this.root.addEventListener("drop", onDrop);
    this.root.addEventListener("dragend", onDragEnd);
    this.disposers.push(() => {
      this.root.removeEventListener("click", onClick);
      this.root.removeEventListener("contextmenu", onContextMenu);
      this.root.removeEventListener("submit", onSubmit);
      this.root.removeEventListener("change", onChange);
      this.root.removeEventListener("input", onInput);
      this.root.removeEventListener("keydown", onKeyDown);
      this.root.removeEventListener("dragstart", onDragStart);
      this.root.removeEventListener("dragover", onDragOver);
      this.root.removeEventListener("drop", onDrop);
      this.root.removeEventListener("dragend", onDragEnd);
    });
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    if (this.contextMenu) {
      event.preventDefault();
      this.contextMenu = null;
      this.render();
      return;
    }
    if (this.modal) {
      event.preventDefault();
      void this.closeModal();
    }
  }

  private onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (this.modal) return;
    const target = event.target as HTMLElement;
    const itemEl = target.closest<HTMLElement>(".item-wrap");
    if (itemEl?.dataset.itemId && itemEl.dataset.groupId) {
      this.openContextMenu({
        kind: "item",
        x: event.clientX,
        y: event.clientY,
        groupId: itemEl.dataset.groupId,
        itemId: itemEl.dataset.itemId,
      });
      return;
    }
    const groupEl = target.closest<HTMLElement>(".workspace-group");
    if (groupEl?.dataset.groupId) {
      this.openContextMenu({
        kind: "group",
        x: event.clientX,
        y: event.clientY,
        groupId: groupEl.dataset.groupId,
      });
      return;
    }
    this.openContextMenu({ kind: "root", x: event.clientX, y: event.clientY });
  }

  private async onClick(event: MouseEvent): Promise<void> {
    const target = event.target as HTMLElement;
    const backdrop = target.closest<HTMLElement>("[data-modal-backdrop]");
    if (backdrop && target === backdrop) {
      await this.closeModal();
      return;
    }

    const actionEl = target.closest<HTMLElement>("[data-action]");
    if (actionEl && !actionEl.hasAttribute("disabled")) {
      const action = actionEl.dataset.action!;
      if (action === "icon-file" || action === "import-file") return; // file inputs handled by change
      event.preventDefault();
      event.stopPropagation();
      await this.handleAction(action, actionEl, event);
      return;
    }

    // Click outside an open context menu dismisses it without triggering anything else.
    if (this.contextMenu) {
      const insideMenu = target.closest(".context-menu");
      if (!insideMenu) {
        this.contextMenu = null;
        this.render();
        return;
      }
    }

    const itemEl = target.closest<HTMLElement>(".item-wrap");
    if (itemEl && !this.modal) {
      const groupId = itemEl.dataset.groupId!;
      const itemId = itemEl.dataset.itemId!;
      if (this.editing) {
        await this.openModal({ type: "item", mode: "edit", groupId, itemId });
      } else {
        const item = this.config.groups.find((group) => group.id === groupId)?.items.find((entry) => entry.id === itemId);
        if (item) await this.launchItem(item, itemEl);
      }
    }
  }

  private async launchItem(item: WorkspaceItem, itemEl?: HTMLElement): Promise<void> {
    const button = itemEl?.querySelector<HTMLElement>(".workspace-item");
    if (button) {
      button.classList.add("is-busy");
      window.setTimeout(() => button.classList.remove("is-busy"), 550);
    }
    try {
      await this.platform.openEntry(item);
    } catch (error) {
      console.error("failed to open workspace item", error);
      this.showToast(`无法打开「${item.name}」：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async handleAction(action: string, element: HTMLElement, _event: MouseEvent): Promise<void> {
    const groupId = element.dataset.groupId || this.contextMenuGroupId();
    const itemId = element.dataset.itemId || this.contextMenuItemId();
    switch (action) {
      case "enter-edit":
        this.contextMenu = null;
        await this.enterEditMode();
        break;
      case "exit-edit":
        this.contextMenu = null;
        await this.exitEditMode();
        break;
      case "new-group":
        await this.openModal({ type: "group", mode: "new" });
        break;
      case "edit-group":
        if (groupId) {
          this.contextMenu = null;
          await this.openModal({ type: "group", mode: "edit", groupId });
        }
        break;
      case "delete-group":
        if (groupId) {
          this.contextMenu = null;
          const group = this.config.groups.find((entry) => entry.id === groupId);
          if (group) {
            await this.openModal({
              type: "confirm",
              title: "删除工作区",
              message: `确定删除工作区「${group.name}」及其 ${group.items.length} 个快捷入口配置吗？`,
              confirmLabel: "删除工作区",
              onConfirm: () => {
                this.applyConfig(removeGroup(this.config, groupId));
                this.showToast(`已删除工作区「${group.name}」，原始文件未受影响`);
              },
            });
          }
        }
        break;
      case "toggle-group":
        if (groupId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          if (group) {
            this.contextMenu = null;
            this.applyConfig(updateGroup(this.config, groupId, { visible: !group.visible }));
            await this.relayout();
            this.showToast(group.visible ? `已隐藏工作区「${group.name}」` : `已显示工作区「${group.name}」`);
          }
        }
        break;
      case "move-group-up":
        if (groupId) {
          this.contextMenu = null;
          this.applyConfig(moveGroup(this.config, groupId, -1));
          await this.relayout();
        }
        break;
      case "move-group-down":
        if (groupId) {
          this.contextMenu = null;
          this.applyConfig(moveGroup(this.config, groupId, 1));
          await this.relayout();
        }
        break;
      case "new-item":
        if (groupId) {
          this.contextMenu = null;
          await this.openModal({ type: "item", mode: "new", groupId });
        }
        break;
      case "edit-item":
        if (groupId && itemId) {
          this.contextMenu = null;
          await this.openModal({ type: "item", mode: "edit", groupId, itemId });
        }
        break;
      case "open-item":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          this.contextMenu = null;
          this.render();
          if (item) await this.launchItem(item);
        }
        break;
      case "open-location":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          this.contextMenu = null;
          this.render();
          if (item) {
            try {
              await this.platform.openLocation(item.target);
            } catch (error) {
              this.showToast(`无法打开所在位置：${error instanceof Error ? error.message : String(error)}`);
            }
          }
        }
        break;
      case "delete-item":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          if (item) {
            this.applyConfig(removeItem(this.config, groupId, itemId));
            this.contextMenu = null;
            await this.relayout();
            this.showToast(`已移除「${item.name}」的快捷入口，原始文件未删除`);
          }
        }
        break;
      case "move-item-open":
        if (groupId && itemId) {
          this.contextMenu = null;
          await this.openModal({ type: "move", fromGroupId: groupId, itemId });
        }
        break;
      case "settings":
        this.contextMenu = null;
        await this.openModal({ type: "settings" });
        break;
      case "import":
        this.contextMenu = null;
        await this.openModal({ type: "import" });
        break;
      case "export":
        this.contextMenu = null;
        await this.openModal({ type: "export" });
        break;
      case "reset":
        this.contextMenu = null;
        await this.openModal({
          type: "confirm",
          title: "恢复默认布局",
          message: "确定将工作区布局、默认工作区和外观设置恢复为默认值吗？当前配置会先备份到 workspace.json.bak。",
          confirmLabel: "恢复默认布局",
          onConfirm: async () => {
            await this.platform.writeBackup(JSON.stringify(this.config, null, 2) + "\n");
            this.applyConfig(cloneConfig(this.defaults));
            this.showToast("已恢复默认工作区布局");
          },
        });
        break;
      case "modal-close":
        await this.closeModal();
        break;
      case "confirm-yes":
        // handled in onSubmit (form submission)
        break;
      case "export-copy":
        await this.copyExport();
        break;
      case "export-download":
        this.downloadExport();
        break;
      case "pick-icon-file":
        this.root.querySelector<HTMLInputElement>('input[data-action="icon-file"]')?.click();
        break;
      case "extract-icon":
        await this.extractIconIntoModal();
        break;
      case "reset-icon":
        this.setModalIconValue("");
        break;
      default:
        break;
    }
  }

  private contextMenuGroupId(): string | undefined {
    if (!this.contextMenu) return undefined;
    return "groupId" in this.contextMenu ? this.contextMenu.groupId : undefined;
  }

  private contextMenuItemId(): string | undefined {
    if (!this.contextMenu) return undefined;
    return this.contextMenu.kind === "item" ? this.contextMenu.itemId : undefined;
  }

  private async onSubmit(event: SubmitEvent): Promise<void> {
    const form = event.target as HTMLFormElement;
    if (!form || form.id !== "workspace-modal-form") return;
    event.preventDefault();
    if (!this.modal) return;
    const modal = this.modal;
    const errorEl = form.querySelector<HTMLElement>(".form-error");
    const data = new FormData(form);
    const str = (name: string): string => String(data.get(name) ?? "");
    const numOrEmpty = (name: string): number | null => {
      const value = str(name).trim();
      if (!value) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };

    try {
      if (modal.type === "group") {
        const name = str("name").trim();
        if (!name) throw new Error("请输入工作区名称");
        const icon = str("icon").trim() || DEFAULT_GROUP_ICON;
        const columns = numOrEmpty("columns");
        const gap = numOrEmpty("gap");
        const visible = data.get("visible") !== null;
        if (modal.mode === "new") {
          const created = addGroup(this.config, {
            name,
            icon,
            columns: columns ?? undefined,
            gap: gap ?? undefined,
          });
          let next = updateGroup(created.config, created.group.id, { visible });
          this.applyConfig(next);
          this.modal = null;
          this.render();
          await this.settle();
          if (!this.editing) await this.enterEditMode();
          this.showToast(`已创建「${name}」工作区`);
        } else if (modal.groupId) {
          this.applyConfig(
            updateGroup(this.config, modal.groupId, {
              name,
              icon,
              visible,
              columns,
              gap,
            }),
          );
          this.modal = null;
          this.render();
          await this.settle();
          this.showToast(`已保存「${name}」`);
        }
        return;
      }

      if (modal.type === "item") {
        const target = str("target").trim();
        if (!target) throw new Error("请输入目标路径、地址或命令");
        const type = str("type") as WorkspaceItemType;
        if (!ITEM_TYPES.includes(type)) throw new Error("入口类型无效");
        if (type === "url" && /^https?:\/\//i.test(target) && !isValidUrl(target)) {
          throw new Error("网页链接格式无效");
        }
        const selectedGroupId = str("groupId") || modal.groupId;
        if (!this.config.groups.some((group) => group.id === selectedGroupId)) {
          throw new Error("目标工作区不存在");
        }
        let icon = str("icon").trim();
        const iconText = str("iconText").trim();
        if (iconText) icon = iconText;
        const draft: WorkspaceItemDraft = {
          name: str("name").trim() || undefined,
          type,
          target,
          args: str("args").trim(),
          workingDir: str("workingDir").trim(),
          icon,
        };
        // A blank icon means "auto": extract the Windows/system icon once and cache it in config.
        // Explicit glyphs (e.g. the default Course cap / Terminal glyph) are preserved on edit.
        if (!draft.icon) {
          const temp = createItemFromTarget(target, {
            name: draft.name,
            type,
            icon: "",
          });
          if (type !== "url" && type !== "command") {
            try {
              const extracted = await this.platform.extractIcon({ ...temp, icon: "" });
              if (extracted) draft.icon = extracted;
            } catch {
              /* fall back to the type glyph */
            }
          }
          if (!draft.icon) {
            draft.icon = defaultIconFor({
              type,
              name: draft.name || temp.name,
              target,
            });
          }
        }

        if (modal.mode === "new") {
          const added = addItem(this.config, selectedGroupId, draft);
          this.applyConfig(added.config);
          this.modal = null;
          this.render();
          await this.settle();
          const group = this.config.groups.find((entry) => entry.id === selectedGroupId);
          this.showToast(`已添加「${added.item.name}」到「${group?.name ?? "工作区"}」`);
        } else if (modal.itemId) {
          if (selectedGroupId !== modal.groupId) {
            const moved = moveItem(this.config, modal.groupId, modal.itemId, selectedGroupId, 1e9);
            this.applyConfig(updateItem(moved, selectedGroupId, modal.itemId, draft));
          } else {
            this.applyConfig(updateItem(this.config, modal.groupId, modal.itemId, draft));
          }
          this.modal = null;
          this.render();
          await this.settle();
          this.showToast("已保存快捷入口");
        }
        return;
      }

      if (modal.type === "settings") {
        const next: WorkspaceSettings = {
          columns: Number(str("columns")),
          iconSize: Number(str("iconSize")),
          iconGap: Number(str("iconGap")),
          groupGap: Number(str("groupGap")),
          cardOpacity: Number(str("cardOpacity")),
          anchor: str("anchor") === "right" ? "right" : "left",
          offsetX: Number(str("offsetX")),
          offsetY: Number(str("offsetY")),
          showTitles: data.get("showTitles") !== null,
          showDividers: data.get("showDividers") !== null,
        };
        this.applyConfig(updateSettings(this.config, next));
        this.modal = null;
        this.render();
        await this.settle();
        this.showToast("已保存布局设置");
        return;
      }

      if (modal.type === "import") {
        const text = str("importText").trim();
        if (!text) throw new Error("请粘贴或选择要导入的 JSON 配置");
        const parsed = parseConfigJson(text, this.defaults);
        if (!parsed.ok) throw new Error(parsed.error || "配置内容无效");
        await this.platform.writeBackup(JSON.stringify(this.config, null, 2) + "\n");
        this.applyConfig(parsed.config);
        this.modal = null;
        this.render();
        await this.settle();
        const summary = configSummary(this.config);
        this.showToast(`已导入配置：${summary.groups} 个工作区 / ${summary.items} 个快捷入口`);
        return;
      }

      if (modal.type === "move") {
        const targetGroupId = str("targetGroupId");
        if (!targetGroupId || targetGroupId === modal.fromGroupId) {
          throw new Error("请选择其他工作区");
        }
        const source = this.config.groups.find((group) => group.id === modal.fromGroupId);
        const item = source?.items.find((entry) => entry.id === modal.itemId);
        if (!source || !item) throw new Error("快捷入口不存在");
        const target = this.config.groups.find((group) => group.id === targetGroupId);
        this.applyConfig(moveItem(this.config, modal.fromGroupId, modal.itemId, targetGroupId, 1e9));
        this.modal = null;
        this.render();
        await this.settle();
        this.showToast(`已将「${item.name}」移动到「${target?.name ?? "工作区"}」`);
        return;
      }

      if (modal.type === "confirm") {
        const callback = modal.onConfirm;
        this.modal = null;
        await callback();
        this.render();
        await this.settle();
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (errorEl) errorEl.textContent = message;
      else console.warn(message);
    }
  }

  // ---------------------------------------------------------------------------
  // Modal input helpers (icons, imports, opacity)
  // ---------------------------------------------------------------------------

  private setModalIconValue(icon: string): void {
    const modal = this.root.querySelector<HTMLElement>(".workspace-modal");
    if (!modal) return;
    const hidden = modal.querySelector<HTMLInputElement>("[data-icon-value]");
    if (hidden) hidden.value = icon;
    const textInput = modal.querySelector<HTMLInputElement>("[data-icon-text]");
    if (textInput) textInput.value = "";
    const preview = modal.querySelector<HTMLElement>("[data-icon-preview]");
    const typeSelect = modal.querySelector<HTMLSelectElement>('select[name="type"]');
    const type = (typeSelect?.value as WorkspaceItemType) || "application";
    if (preview) preview.innerHTML = iconHtml(icon, type);
  }

  private async extractIconIntoModal(): Promise<void> {
    const modal = this.root.querySelector<HTMLElement>(".workspace-modal");
    if (!modal) return;
    const get = (name: string) =>
      modal.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.value?.trim() || "";
    const target = get("target");
    const errorEl = modal.querySelector<HTMLElement>(".form-error");
    if (!target) {
      if (errorEl) errorEl.textContent = "请先填写目标路径或地址";
      return;
    }
    const type = (get("type") as WorkspaceItemType) || inferItemType(target);
    const temp = createItemFromTarget(target, { name: get("name") || undefined, type, icon: "" });
    const button = modal.querySelector<HTMLButtonElement>('[data-action="extract-icon"]');
    if (button) button.disabled = true;
    try {
      const icon = await this.platform.extractIcon({ ...temp, icon: "" });
      if (icon) {
        const hidden = modal.querySelector<HTMLInputElement>('[data-icon-value]');
        if (hidden) hidden.value = icon;
        const text = modal.querySelector<HTMLInputElement>("[data-icon-text]");
        if (text) text.value = "";
        const preview = modal.querySelector<HTMLElement>("[data-icon-preview]");
        if (preview) preview.innerHTML = iconHtml(icon, type);
        if (errorEl) errorEl.textContent = "";
        this.showToast("已提取并缓存系统图标");
      } else if (errorEl) {
        errorEl.textContent = "未找到可用图标，可手动输入表情或选择图片";
      }
    } finally {
      if (button) button.disabled = false;
    }
  }

  private async onChange(event: Event): Promise<void> {
    const target = event.target as HTMLInputElement;
    if (target.matches('input[data-action="icon-file"]')) {
      const file = target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readImageAsIcon(file);
        const modal = this.root.querySelector<HTMLElement>(".workspace-modal");
        const type = (modal?.querySelector<HTMLSelectElement>('select[name="type"]')?.value as WorkspaceItemType) || "application";
        const hidden = modal?.querySelector<HTMLInputElement>("[data-icon-value]");
        if (hidden) hidden.value = dataUrl;
        const text = modal?.querySelector<HTMLInputElement>("[data-icon-text]");
        if (text) text.value = "";
        const preview = modal?.querySelector<HTMLElement>("[data-icon-preview]");
        if (preview) preview.innerHTML = iconHtml(dataUrl, type);
      } catch (error) {
        const errorEl = this.root.querySelector<HTMLElement>(".workspace-modal .form-error");
        if (errorEl) errorEl.textContent = `图片读取失败：${error instanceof Error ? error.message : String(error)}`;
      }
      target.value = "";
      return;
    }
    if (target.matches('input[data-action="import-file"]')) {
      const file = target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const textarea = this.root.querySelector<HTMLTextAreaElement>('textarea[name="importText"]');
        if (textarea) textarea.value = text;
      } catch (error) {
        const errorEl = this.root.querySelector<HTMLElement>(".workspace-modal .form-error");
        if (errorEl) errorEl.textContent = `文件读取失败：${error instanceof Error ? error.message : String(error)}`;
      }
      return;
    }
    if (target.matches('select[name="type"]')) {
      const modal = this.root.querySelector<HTMLElement>(".workspace-modal");
      const type = target.value as WorkspaceItemType;
      const targetInput = modal?.querySelector<HTMLInputElement>("[data-target-input]");
      if (targetInput) targetInput.placeholder = TARGET_PLACEHOLDERS[type] || "";
      const hidden = modal?.querySelector<HTMLInputElement>("[data-icon-value]");
      const preview = modal?.querySelector<HTMLElement>("[data-icon-preview]");
      if (hidden && preview && isExtractableIcon(hidden.value)) {
        preview.innerHTML = iconHtml(hidden.value, type);
      }
    }
  }

  private onInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    const modal = this.root.querySelector<HTMLElement>(".workspace-modal");
    if (!modal) return;
    if (target.matches("[data-icon-text]")) {
      const hidden = modal.querySelector<HTMLInputElement>("[data-icon-value]");
      if (hidden) hidden.value = target.value.trim();
      const preview = modal.querySelector<HTMLElement>("[data-icon-preview]");
      const type = (modal.querySelector<HTMLSelectElement>('select[name="type"]')?.value as WorkspaceItemType) || "application";
      if (preview) preview.innerHTML = iconHtml(target.value.trim(), type);
    } else if (target.matches("[data-opacity-input]")) {
      const output = modal.querySelector<HTMLElement>("[data-opacity-output]");
      if (output) output.textContent = `${Math.round(Number(target.value) * 100)}%`;
    }
  }

  // ---------------------------------------------------------------------------
  // Export helpers
  // ---------------------------------------------------------------------------

  private async copyExport(): Promise<void> {
    const textarea = this.root.querySelector<HTMLTextAreaElement>('textarea[name="exportText"]');
    const errorEl = this.root.querySelector<HTMLElement>(".workspace-modal .form-error");
    const text = textarea?.value || JSON.stringify(this.config, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        textarea?.select();
        const ok = document.execCommand("copy");
        if (!ok) throw new Error("浏览器不允许复制");
      }
      this.showToast("工作区配置已复制到剪贴板");
    } catch {
      textarea?.select();
      if (errorEl) errorEl.textContent = "自动复制失败，请手动全选文本框内容复制";
    }
  }

  private downloadExport(): void {
    const text = JSON.stringify(this.config, null, 2) + "\n";
    try {
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "aevora-workspaces.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      const errorEl = this.root.querySelector<HTMLElement>(".workspace-modal .form-error");
      if (errorEl) errorEl.textContent = "";
      this.showToast("已开始下载 aevora-workspaces.json；若未弹出下载，请使用「复制 JSON」");
    } catch (error) {
      const errorEl = this.root.querySelector<HTMLElement>(".workspace-modal .form-error");
      if (errorEl) errorEl.textContent = `下载失败：${error instanceof Error ? error.message : String(error)}，请使用复制 JSON`;
    }
  }

  // ---------------------------------------------------------------------------
  // Internal drag & drop (items within/across groups)
  // ---------------------------------------------------------------------------

  private onInternalDragStart(event: DragEvent): void {
    if (!this.editing || this.modal) return;
    const target = event.target as HTMLElement;
    const wrap = target.closest<HTMLElement>(".item-wrap");
    if (!wrap || wrap.getAttribute("draggable") !== "true") {
      event.preventDefault();
      return;
    }
    const itemId = wrap.dataset.itemId;
    const fromGroupId = wrap.dataset.groupId;
    if (!itemId || !fromGroupId) return;
    this.dragState = { itemId, fromGroupId };
    wrap.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-aevora-item", JSON.stringify(this.dragState));
      event.dataTransfer.setData("text/plain", itemId);
    }
  }

  private onInternalDragOver(event: DragEvent): void {
    if (!this.editing || !this.dragState || this.modal) return;
    const target = event.target as HTMLElement;
    const groupEl = target.closest<HTMLElement>(".workspace-group");
    if (!groupEl) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    this.clearDropIndicators();
    groupEl.classList.add("is-drop-target");
    const itemWrap = target.closest<HTMLElement>(".item-wrap");
    if (itemWrap && itemWrap.dataset.itemId !== this.dragState.itemId && itemWrap.dataset.groupId) {
      const rect = itemWrap.getBoundingClientRect();
      const before = event.clientX < rect.left + rect.width / 2;
      itemWrap.classList.add(before ? "drop-before" : "drop-after");
    }
  }

  private onInternalDrop(event: DragEvent): void {
    if (!this.editing || !this.dragState || this.modal) return;
    let drag = this.dragState;
    const raw = event.dataTransfer?.getData("application/x-aevora-item");
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as InternalDrag;
        if (parsed.itemId && parsed.fromGroupId) drag = parsed;
      } catch {
        /* ignore malformed internal payload */
      }
    }
    const target = event.target as HTMLElement;
    const groupEl = target.closest<HTMLElement>(".workspace-group");
    if (!groupEl?.dataset.groupId) {
      this.clearInternalDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const toGroupId = groupEl.dataset.groupId;
    const sourceGroup = this.config.groups.find((group) => group.id === drag.fromGroupId);
    if (!sourceGroup?.items.some((item) => item.id === drag.itemId)) {
      this.clearInternalDrag();
      return;
    }
    const destination = this.config.groups.find((group) => group.id === toGroupId);
    if (!destination) {
      this.clearInternalDrag();
      return;
    }
    const itemWrap = target.closest<HTMLElement>(".item-wrap");
    const destinationWithoutDragged = destination.items.filter((item) => item.id !== drag.itemId);
    let targetIndex = destinationWithoutDragged.length;
    if (itemWrap?.dataset.itemId && itemWrap.dataset.itemId !== drag.itemId) {
      const targetItemId = itemWrap.dataset.itemId;
      const targetIndexInDestination = destinationWithoutDragged.findIndex((item) => item.id === targetItemId);
      if (targetIndexInDestination >= 0) {
        const rect = itemWrap.getBoundingClientRect();
        const before = event.clientX < rect.left + rect.width / 2;
        targetIndex = targetIndexInDestination + (before ? 0 : 1);
      }
    }
    const moved = moveItem(this.config, drag.fromGroupId, drag.itemId, toGroupId, targetIndex);
    const changed = moved !== this.config;
    this.clearInternalDrag();
    this.contextMenu = null;
    if (changed) {
      this.applyConfig(moved);
      this.render();
      if (drag.fromGroupId !== toGroupId) {
        const item = sourceGroup.items.find((entry) => entry.id === drag.itemId);
        this.showToast(`已将「${item?.name ?? "快捷入口"}」移动到「${destination.name}」`);
      }
    }
  }

  private clearDropIndicators(): void {
    this.root.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
    this.root.querySelectorAll(".drop-before").forEach((el) => el.classList.remove("drop-before"));
    this.root.querySelectorAll(".drop-after").forEach((el) => el.classList.remove("drop-after"));
  }

  private clearInternalDrag(): void {
    this.dragState = null;
    this.clearDropIndicators();
    this.root.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
  }

  private applyDropHighlight(): void {
    this.root.querySelectorAll(".workspace-group").forEach((el) => {
      const groupId = (el as HTMLElement).dataset.groupId;
      el.classList.toggle(
        "external-drop-target",
        this.externalDrag.active && !!groupId && groupId === this.externalDrag.overGroupId,
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  showToast(message: string): void {
    this.toastMessage = message;
    const host = this.root.querySelector<HTMLElement>(".toast-host");
    if (!host) return;
    host.innerHTML = `<div class="toast">${esc(message)}</div>`;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.toastMessage = "";
      const current = this.root.querySelector<HTMLElement>(".toast-host");
      if (current) current.innerHTML = "";
    }, 2800);
  }
}

/** Read an image chosen by the user, resize it to 96 px and cache it as a compact PNG data URL. */
export async function readImageAsIcon(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件");
  if (file.size > 4 * 1024 * 1024) throw new Error("图片过大（最大 4 MB）");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("无法读取图片"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片格式不受支持"));
    img.src = dataUrl;
  });
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  const scale = Math.min(size / image.width, size / image.height);
  const drawW = Math.max(1, Math.round(image.width * scale));
  const drawH = Math.max(1, Math.round(image.height * scale));
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(image, Math.round((size - drawW) / 2), Math.round((size - drawH) / 2), drawW, drawH);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return dataUrl;
  }
}

export function defaultWorkspacesConfig(): WorkspaceConfig {
  return normalizeConfig({
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    groups: [],
  });
}
