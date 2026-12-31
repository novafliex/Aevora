import type { IconPackManager } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";
import { Modal, message } from "antd";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  LuCheck,
  LuFile,
  LuFolderOpen,
  LuGlobe,
  LuSearch,
  LuX,
} from "react-icons/lu";
import { WorkspaceEntryIcon } from "./WorkspaceEntryIcon.tsx";
import {
  WORKSPACE_ENTRY_LIMIT,
  buildWorkspaceAppSearch,
  collectWorkspaceEntryKeys,
  filterWorkspaceApps,
  validateWorkspaceUrl,
  workspaceEntryFromPath,
  workspaceEntryFromStartMenu,
  workspaceEntryFromUrl,
  workspaceEntryIdentityKeys,
  type WorkspaceEntry,
} from "./workspaceEntries.ts";
import cs from "./aevora.module.css";

const PAGE_SIZE = 24;

type PickTargetType = "app" | "folder" | "file";

export interface AddEntryDialogProps {
  zh: boolean;
  apps: StartMenuItem[];
  appsLoading: boolean;
  appsError?: string;
  icons?: IconPackManager;
  existingEntries: WorkspaceEntry[];
  onRetryApps: () => void;
  onCancel: () => void;
  onPickPaths: (type: PickTargetType, multiple: boolean) => Promise<string[]>;
  onConfirm: (draft: WorkspaceEntry[]) => Promise<string | null>;
}

function isImeKeyboardEvent(event: { isComposing?: boolean; keyCode?: number }) {
  return Boolean(event.isComposing || event.keyCode === 229);
}

function intersects(left: readonly string[], right: readonly string[]) {
  return left.some((key) => right.includes(key));
}

export function AddEntryDialog({
  zh,
  apps,
  appsLoading,
  appsError,
  icons,
  existingEntries,
  onRetryApps,
  onCancel,
  onPickPaths,
  onConfirm,
}: AddEntryDialogProps) {
  const label = (cn: string, en: string) => (zh ? cn : en);
  const remaining = Math.max(0, WORKSPACE_ENTRY_LIMIT - existingEntries.length);
  const limitMessage = label("每个工作区最多 64 个入口", "A workspace can hold up to 64 entries");

  const [inputValue, setInputValue] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [draft, setDraft] = useState<WorkspaceEntry[]>([]);
  const [tabStopId, setTabStopId] = useState<number | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [error, setError] = useState<string>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const [urlError, setUrlError] = useState<string>();

  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const webButtonRef = useRef<HTMLButtonElement>(null);
  const composingRef = useRef(false);
  const interactedRef = useRef(false);
  const submittingRef = useRef(false);
  const pickerRef = useRef(false);
  const pendingFocusRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const existingKeys = useMemo(() => collectWorkspaceEntryKeys(existingEntries), [existingEntries]);
  const appEntries = useMemo(() => apps.map((app, index) => workspaceEntryFromStartMenu(app, `candidate-${index}`)), [apps]);
  const appKeys = useMemo(() => appEntries.map((entry) => workspaceEntryIdentityKeys(entry)), [appEntries]);
  const appKeySet = useMemo(() => new Set(appKeys.flat()), [appKeys]);
  const selectedKeys = useMemo(() => collectWorkspaceEntryKeys(draft), [draft]);
  const searchIndex = useMemo(() => buildWorkspaceAppSearch(apps), [apps]);
  const matches = useMemo(() => filterWorkspaceApps(searchIndex, query), [searchIndex, query]);
  const extras = useMemo(
    () => draft.filter((item) => !workspaceEntryIdentityKeys(item).some((key) => appKeySet.has(key))),
    [draft, appKeySet],
  );

  const firstSelectable = matches.find((id) => !appKeys[id]?.some((key) => existingKeys.has(key))) ?? null;
  const effectiveTabStop = tabStopId !== null && matches.includes(tabStopId)
    && !appKeys[tabStopId]?.some((key) => existingKeys.has(key))
    ? tabStopId
    : firstSelectable;

  const focusSearchIfIdle = useCallback(() => {
    const input = searchRef.current;
    if (!input) return;
    const dialog = input.closest('[role="dialog"]');
    const active = document.activeElement as HTMLElement | null;
    const container = dialog?.querySelector<HTMLElement>(".ant-modal-container");
    const activeIsInteractive = active !== null
      && active !== document.body
      && active !== dialog
      && active !== container
      && dialog?.contains(active);
    // AntD may focus the close button while opening. Once the user has not
    // interacted yet, the search field must win that initial focus race.
    if (!interactedRef.current || !activeIsInteractive) {
      input.focus({ preventScroll: true });
      setTabStopId(null);
    }
  }, []);

  useLayoutEffect(() => {
    focusSearchIfIdle();
  }, [focusSearchIfIdle]);

  useEffect(() => {
    mountedRef.current = true;
    const frame = requestAnimationFrame(focusSearchIfIdle);
    const settle = window.setTimeout(focusSearchIfIdle, 180);
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [focusSearchIfIdle]);

  useLayoutEffect(() => {
    if (urlOpen) urlInputRef.current?.focus({ preventScroll: true });
  }, [urlOpen]);

  useEffect(() => {
    function onDocumentKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (isImeKeyboardEvent(event) || composingRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        if (!submittingRef.current) onCancelRef.current();
        return;
      }
      if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
      const dialog = searchRef.current?.closest<HTMLElement>('[role="dialog"]');
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
      if (!focusables.length) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (!active || !dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      }
    }
    document.addEventListener("keydown", onDocumentKeyDown, true);
    return () => document.removeEventListener("keydown", onDocumentKeyDown, true);
  }, []);

  useEffect(() => {
    const targetId = pendingFocusRef.current;
    if (targetId === null) return;
    const row = listRef.current?.querySelector<HTMLButtonElement>(`[data-app-id="${targetId}"]`);
    if (!row) return;
    pendingFocusRef.current = null;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  }, [focusTick, limit, matches]);

  function resetListScroll() {
    setLimit(PAGE_SIZE);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function commitSearchValue(value: string) {
    setQuery(value);
    resetListScroll();
  }

  function clearSearch() {
    setInputValue("");
    setQuery("");
    resetListScroll();
    searchRef.current?.focus({ preventScroll: true });
  }

  function requestFocusRow(id: number) {
    const position = matches.indexOf(id);
    if (position >= limit) setLimit(position + 1);
    pendingFocusRef.current = id;
    setTabStopId(id);
    setFocusTick((value) => value + 1);
  }

  function selectableMatchIds() {
    return matches.filter((id) => !appKeys[id]?.some((key) => existingKeys.has(key)));
  }

  function focusBoundary(direction: 1 | -1) {
    const selectable = selectableMatchIds();
    if (!selectable.length) return;
    requestFocusRow(direction === 1 ? selectable[0]! : selectable[selectable.length - 1]!);
  }

  function moveRow(currentId: number, direction: 1 | -1) {
    const selectable = selectableMatchIds();
    const position = selectable.indexOf(currentId);
    if (position === -1) {
      focusBoundary(direction);
      return;
    }
    const next = selectable[position + direction];
    if (next !== undefined) requestFocusRow(next);
  }

  function clearError() {
    setError(undefined);
    setSaveFailed(false);
  }

  function toggleApp(id: number) {
    if (submittingRef.current) return;
    const app = apps[id];
    const keys = appKeys[id];
    if (!app || !keys?.length) return;
    if (intersects(keys, [...selectedKeys])) {
      setDraft((current) => current.filter((item) => !intersects(workspaceEntryIdentityKeys(item), keys)));
      clearError();
      return;
    }
    if (draft.length >= remaining) {
      setError(limitMessage);
      setSaveFailed(false);
      return;
    }
    setDraft((current) => [...current, workspaceEntryFromStartMenu(app)]);
    clearError();
  }

  function removeDraft(id: string) {
    if (submittingRef.current) return;
    setDraft((current) => current.filter((item) => item.id !== id));
    clearError();
  }

  function clearDraft() {
    if (submittingRef.current) return;
    setDraft([]);
    clearError();
  }

  function handleRowKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, id: number) {
    if (isImeKeyboardEvent(event) || composingRef.current) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (draft.length && !submittingRef.current) void handleConfirm();
      return;
    }
    if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      event.stopPropagation();
      toggleApp(id);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveRow(id, event.key === "ArrowDown" ? 1 : -1);
    }
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (isImeKeyboardEvent(event) || composingRef.current) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (draft.length && !submittingRef.current) void handleConfirm();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (selectableMatchIds().length) {
        event.preventDefault();
        focusBoundary(event.key === "ArrowDown" ? 1 : -1);
      }
    }
  }

  function handleConfirm() {
    if (submittingRef.current || !draft.length) return;
    submittingRef.current = true;
    setSubmitting(true);
    clearError();
    void (async () => {
      let failure: string | null = null;
      try {
        failure = await onConfirm(draft);
      } catch (reason) {
        failure = String(reason) || label("保存失败，请重试", "Couldn't save. Try again.");
      }
      if (!mountedRef.current) return;
      if (failure) {
        setError(failure);
        setSaveFailed(true);
        setSubmitting(false);
        submittingRef.current = false;
      } else {
        setSubmitting(false);
        submittingRef.current = false;
      }
    })();
  }

  async function choosePaths(type: PickTargetType, multiple: boolean, trigger: HTMLElement | null) {
    if (pickerRef.current || submittingRef.current) return;
    pickerRef.current = true;
    setPickerBusy(true);
    clearError();
    try {
      const paths = await onPickPaths(type, multiple);
      if (!paths.length) return;
      const seen = new Set<string>([...existingKeys, ...selectedKeys]);
      const additions: WorkspaceEntry[] = [];
      let skipped = 0;
      let overflow = 0;
      let count = draft.length;
      for (const path of paths) {
        const item = workspaceEntryFromPath(type, path);
        const keys = workspaceEntryIdentityKeys(item);
        if (!keys.length || keys.some((key) => seen.has(key))) {
          skipped += 1;
          continue;
        }
        if (count >= remaining) {
          overflow += 1;
          continue;
        }
        for (const key of keys) seen.add(key);
        additions.push(item);
        count += 1;
      }
      if (additions.length) {
        setDraft((current) => [...current, ...additions]);
        setError(overflow ? limitMessage : undefined);
      } else if (overflow) {
        setError(limitMessage);
      } else if (skipped) {
        setError(label("所选入口已存在或已选择", "The selected entries are already added or selected"));
      }
    } catch (reason) {
      message.error(String(reason));
    } finally {
      pickerRef.current = false;
      setPickerBusy(false);
      requestAnimationFrame(() => {
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        else searchRef.current?.focus({ preventScroll: true });
      });
    }
  }

  function toggleUrlEditor() {
    if (submittingRef.current) return;
    if (urlOpen) {
      setUrlOpen(false);
      setUrlError(undefined);
      webButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    setUrlOpen(true);
    setUrlError(undefined);
    clearError();
  }

  function addUrl() {
    if (submittingRef.current) return;
    if (!urlValue.trim()) {
      setUrlError(label("请输入网址", "Enter an address"));
      return;
    }
    const parsed = validateWorkspaceUrl(urlValue);
    const candidate = workspaceEntryFromUrl(urlValue);
    if (!parsed.ok || !candidate) {
      setUrlError(label("请输入有效的网址", "Enter a valid address"));
      return;
    }
    const keys = workspaceEntryIdentityKeys(candidate);
    if (keys.some((key) => existingKeys.has(key) || selectedKeys.has(key))) {
      setUrlError(label("此网页已添加或已选择", "This address is already added or selected"));
      return;
    }
    if (draft.length >= remaining) {
      setUrlError(limitMessage);
      return;
    }
    setDraft((current) => [...current, candidate]);
    setUrlOpen(false);
    setUrlValue("");
    setUrlError(undefined);
    clearError();
    requestAnimationFrame(() => webButtonRef.current?.focus({ preventScroll: true }));
  }

  const visibleMatches = matches.slice(0, limit);
  const hasApps = apps.length > 0;
  const countLabel = zh ? `已选 ${draft.length} 项` : `${draft.length} selected`;
  const confirmLabel = submitting
    ? label("正在添加…", "Adding…")
    : saveFailed
    ? label("重试添加", "Retry")
    : label("确认添加", "Add");
  const closeConfig = {
    closeIcon: <LuX className={cs.addIcon} size={18} aria-hidden="true" />,
    "aria-label": label("关闭", "Close"),
    afterClose: () => undefined,
  };

  return (
    <Modal
      open
      centered
      width={560}
      title={<span className={cs.addTitle}>{label("添加入口", "Add entry")}</span>}
      footer={null}
      closable={closeConfig}
      keyboard={false}
      maskClosable={false}
      className={cs.addEntryModal}
      onCancel={() => { if (!submittingRef.current) onCancel(); }}
      afterOpenChange={(visible) => { if (visible) focusSearchIfIdle(); }}
    >
      <div
        className={cs.addDialog}
        onPointerDownCapture={() => { interactedRef.current = true; }}
        onKeyDownCapture={() => { interactedRef.current = true; }}
      >
        <div className={cs.addSearchWrap}>
          <div className={cs.addSearch} data-busy={submitting}>
            <LuSearch className={cs.addIcon} size={16} aria-hidden="true" />
            <input
              ref={searchRef}
              className={cs.addSearchInput}
              type="search"
              autoFocus
              autoComplete="off"
              aria-label={label("搜索本机应用", "Search installed apps")}
              placeholder={label("搜索本机应用", "Search installed apps")}
              value={inputValue}
              onInput={(event) => {
                const value = event.currentTarget.value;
                setInputValue(value);
                if (!composingRef.current) commitSearchValue(value);
              }}
              onCompositionStart={() => { composingRef.current = true; }}
              onCompositionEnd={(event) => {
                composingRef.current = false;
                const value = event.currentTarget.value;
                setInputValue(value);
                commitSearchValue(value);
              }}
              onKeyDown={handleSearchKeyDown}
            />
            {inputValue && (
              <button
                type="button"
                className={cs.addSearchClear}
                aria-label={label("清空搜索", "Clear search")}
                disabled={submitting}
                onClick={clearSearch}
              >
                <LuX className={cs.addIcon} size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          ref={listRef}
          id="workspace-add-app-list"
          className={cs.addList}
          role="listbox"
          aria-label={label("应用列表", "Applications")}
          aria-multiselectable="true"
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48 && limit < matches.length) {
              setLimit((current) => Math.min(matches.length, current + PAGE_SIZE));
            }
          }}
        >
          {appsLoading && !hasApps ? (
            <div className={cs.addEmpty}>
              <span>{label("正在查找应用…", "Searching installed apps…")}</span>
            </div>
          ) : appsError && !hasApps ? (
            <div className={cs.addEmpty} role="alert">
              <span>{label("无法读取应用列表", "Couldn't load installed apps")}</span>
              <button type="button" className={cs.addInlineAction} onClick={onRetryApps}>
                {label("重试", "Retry")}
              </button>
            </div>
          ) : !visibleMatches.length ? (
            <div className={cs.addEmpty}>
              <span>{query.trim() ? label("未找到匹配的应用", "No matching apps") : label("暂无可添加的应用", "No apps available")}</span>
              {query.trim() && (
                <button type="button" className={cs.addInlineAction} onClick={clearSearch}>
                  {label("清空搜索", "Clear search")}
                </button>
              )}
            </div>
          ) : (
            visibleMatches.map((id) => {
              const app = apps[id];
              const entry = appEntries[id];
              if (!app || !entry) return null;
              const keys = appKeys[id] ?? [];
              const alreadyAdded = keys.some((key) => existingKeys.has(key));
              const selected = keys.some((key) => selectedKeys.has(key));
              const disabled = alreadyAdded || submitting;
              return (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-disabled={disabled || undefined}
                  disabled={disabled}
                  data-app-id={id}
                  data-selected={selected}
                  data-added={alreadyAdded}
                  tabIndex={disabled ? -1 : effectiveTabStop === id ? 0 : -1}
                  className={cs.addRow}
                  onClick={() => {
                    setTabStopId(id);
                    toggleApp(id);
                  }}
                  onFocus={() => setTabStopId(id)}
                  onKeyDown={(event) => handleRowKeyDown(event, id)}
                >
                  <span className={cs.addRowIcon}><WorkspaceEntryIcon entry={entry} icons={icons} /></span>
                  <span className={cs.addRowName}>{app.display_name}</span>
                  {alreadyAdded ? (
                    <span className={cs.addAdded}>{label("已添加", "Added")}</span>
                  ) : (
                    <span className={cs.addCheck} data-checked={selected} aria-hidden="true">
                      {selected && <LuCheck className={cs.addIcon} size={12} strokeWidth={2.5} />}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className={cs.addListFooter}>
          <button
            type="button"
            className={cs.addManualLink}
            disabled={pickerBusy || submitting}
            onClick={(event) => void choosePaths("app", true, event.currentTarget)}
          >
            {label("找不到应用？手动选择", "Can't find an app? Choose manually")}
          </button>
        </div>

        {extras.length > 0 && (
          <div className={cs.addExtras} aria-label={label("已选文件夹、文件和网页", "Selected folders, files and links")}>
            {extras.map((item) => (
              <div key={item.id} className={cs.addExtra}>
                <span className={cs.addExtraIcon}><WorkspaceEntryIcon entry={item} icons={icons} /></span>
                <span className={cs.addExtraName}>{item.name}</span>
                <button
                  type="button"
                  className={cs.addExtraRemove}
                  aria-label={label(`移除 ${item.name}`, `Remove ${item.name}`)}
                  disabled={submitting}
                  onClick={() => removeDraft(item.id)}
                >
                  <LuX className={cs.addIcon} size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {urlOpen && (
          <div className={cs.addUrlForm}>
            <div className={cs.addUrlField}>
              <LuGlobe className={cs.addIcon} size={15} aria-hidden="true" />
              <input
                ref={urlInputRef}
                className={cs.addSearchInput}
                type="text"
                autoComplete="off"
                maxLength={2048}
                aria-label={label("网址", "Address")}
                placeholder={label("输入网址，例如 example.com", "Enter an address, e.g. example.com")}
                value={urlValue}
                onInput={(event) => {
                  setUrlValue(event.currentTarget.value);
                  setUrlError(undefined);
                }}
                onCompositionStart={() => { composingRef.current = true; }}
                onCompositionEnd={(event) => {
                  composingRef.current = false;
                  setUrlValue(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (isImeKeyboardEvent(event) || composingRef.current) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addUrl();
                  }
                }}
              />
            </div>
            <button
              type="button"
              className={cs.addSecondary}
              disabled={submitting}
              onClick={addUrl}
            >
              {label("加入", "Add")}
            </button>
            {urlError && <span className={cs.addUrlError} role="alert">{urlError}</span>}
          </div>
        )}

        {error && <div className={cs.addError} role="alert">{error}</div>}

        <div className={cs.addFooter}>
          <div className={cs.addSources}>
            <button
              type="button"
              className={cs.addSource}
              disabled={pickerBusy || submitting}
              onClick={(event) => void choosePaths("folder", true, event.currentTarget)}
            >
              <LuFolderOpen className={cs.addIcon} size={15} aria-hidden="true" />
              {label("文件夹", "Folder")}
            </button>
            <button
              type="button"
              className={cs.addSource}
              disabled={pickerBusy || submitting}
              onClick={(event) => void choosePaths("file", true, event.currentTarget)}
            >
              <LuFile className={cs.addIcon} size={15} aria-hidden="true" />
              {label("文件", "File")}
            </button>
            <button
              ref={webButtonRef}
              type="button"
              className={cs.addSource}
              data-active={urlOpen}
              aria-expanded={urlOpen}
              disabled={pickerBusy || submitting}
              onClick={toggleUrlEditor}
            >
              <LuGlobe className={cs.addIcon} size={15} aria-hidden="true" />
              {label("网页", "Web")}
            </button>
          </div>
          <div className={cs.addActions}>
            <span className={cs.addCount} aria-live="polite">{countLabel}</span>
            {draft.length > 0 && (
              <button type="button" className={cs.addClear} disabled={submitting} onClick={clearDraft}>
                {label("清空", "Clear")}
              </button>
            )}
            <button
              type="button"
              className={cs.addSecondary}
              disabled={submitting}
              onClick={() => { if (!submittingRef.current) onCancel(); }}
            >
              {label("取消", "Cancel")}
            </button>
            <button
              type="button"
              className={cs.addPrimary}
              disabled={!draft.length || submitting}
              aria-busy={submitting}
              onClick={handleConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
