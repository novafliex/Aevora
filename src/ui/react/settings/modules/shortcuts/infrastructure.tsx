import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { Button, Modal, Switch, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import {
  getShortcutsConfig,
  resetShortcuts,
  setShortcutsEnabled,
  type ShortcutEntry,
  shortcutGroups,
  shortcutsError,
  updateShortcut,
} from "./application.ts";
import { settings } from "../../state/mod";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { Note } from "../../components/Note/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { isWidgetEnabled } from "../resources/Widget/application.ts";
import { useState } from "react";
import { bindingId, chord, protectedChord } from "./chord.ts";

export function Shortcuts() {
  const { enabled } = getShortcutsConfig();
  const groups = shortcutGroups.value;

  const { t } = useTranslation();

  function mapEntry(entry: ShortcutEntry) {
    return <Shortcut key={entry.id} entry={entry} onChanged={(keys) => updateShortcut(entry, keys)} />;
  }

  return (
    <>
      {shortcutsError.value.size > 0 && (
        <Note type="error">
          <b>{t("shortcuts.duplicate_error")}:</b>
          {t("shortcuts.duplicate_error_hint")}
        </Note>
      )}

      <SettingsGroup>
        <SettingsOption
          label={t("shortcuts.enable")}
          tip={t("shortcuts.enable_tooltip")}
          action={<Switch value={enabled} onChange={setShortcutsEnabled} />}
        />
        <SettingsOption
          label={t("shortcuts.reset")}
          action={
            <Button aria-label={t("shortcuts.reset")} onClick={() => Modal.confirm({ title: t("shortcuts.reset"), onOk: resetShortcuts })}>
              <Icon iconName="RiResetLeftLine" />
            </Button>
          }
        />
      </SettingsGroup>

      {/* Virtual Desktop */}
      <SettingsGroup>
        <SettingsSubGroup label={t("header.labels.virtual_desk")}>
          {[...groups.system.vdMain, ...groups.system.vdSwitch, ...groups.system.vdMove, ...groups.system.vdSend].map(mapEntry)}
        </SettingsSubGroup>
      </SettingsGroup>

      {/* Widget groups */}
      {Array.from(groups.byWidget.values()).map(({ widget, entries }) => (
        <SettingsGroup key={widget.id}>
          <SettingsSubGroup label={<ResourceText text={widget.metadata.displayName} />}>
            {entries.map(mapEntry)}
          </SettingsSubGroup>
        </SettingsGroup>
      ))}

      {/* Misc */}
      {groups.system.misc.length > 0 && <SettingsGroup>{groups.system.misc.map(mapEntry)}</SettingsGroup>}
    </>
  );
}

interface ShortcutProps {
  entry: ShortcutEntry;
  onChanged: (keys?: string[]) => void;
}

function Shortcut({ entry, onChanged }: ShortcutProps) {
  const { id, label, keys, readonly: sugestedReadonly } = entry;

  const { devTools, unlockShortcuts } = settings.value;
  const readonly = sugestedReadonly && (!!entry.widgetId || !(devTools && unlockShortcuts));

  const isAttachedWidgetEnabled = entry.widgetId ? isWidgetEnabled(entry.widgetId) : true;

  const { t } = useTranslation();
  const hasError = shortcutsError.value.has(bindingId(entry));


  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zh = useTranslation().i18n.language.startsWith("zh");
  const disabled = readonly || !isAttachedWidgetEnabled || busy;

  function apply(next: string[], restoring = false) {
    const groups = shortcutGroups.value;
    const others = [...Object.values(groups.system).flat(), ...Array.from(groups.byWidget.values()).flatMap(g => g.entries)];
    if (next.length && others.some(e => (e.widgetId !== entry.widgetId || e.id !== id) && chord(e.keys) === chord(next))) {
      setError(t("shortcuts.duplicate_error"));
      return;
    }
    if (!restoring && protectedChord(next)) {
      setError(zh ? "该组合由 Windows 使用" : "Reserved by Windows");
      return;
    }
    setError("");
    onChanged(restoring ? undefined : next);
  }

  async function onEdit() {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      const next = await invoke(SeelenCommand.RequestToUserInputShortcut);
      if (!next || next.some(k => /^(esc|escape)$/i.test(k))) return;
      if (next.length < 2) setError(zh ? "请录入组合键" : "Enter a key combination");
      else apply(next);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const hint = !isAttachedWidgetEnabled ? t("shortcuts.disabled_tooltip") : readonly ? t("shortcuts.readonly_tooltip") : undefined;
  return (
    <SettingsOption
      label={<ResourceText text={label} />}
      action={
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end", alignItems: "center", minWidth: 0 }}>
          <Tooltip title={hint}>
            <Button disabled={disabled} danger={hasError} onClick={onEdit}
              style={{ whiteSpace: "normal", height: "auto", minHeight: 32, overflowWrap: "anywhere" }}>
              {busy ? (zh ? "按组合键，Esc 取消" : "Press keys, Esc cancels") : keys.join(" + ") || (zh ? "未设置" : "Unassigned")}
            </Button>
          </Tooltip>
          {!readonly && <>
            <Button size="small" disabled={disabled || !keys.length} onClick={() => apply([])}>{zh ? "清除" : "Clear"}</Button>
            <Button size="small" disabled={disabled || chord(keys) === chord(entry.defaultKeys)}
              onClick={() => apply(entry.defaultKeys, true)}>{zh ? "恢复默认" : "Reset"}</Button>
          </>}
          {error && <span role="alert" style={{ overflowWrap: "anywhere" }}>{error}</span>}
        </div>
      }
    />
  );
}
