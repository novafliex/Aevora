import { invoke } from "@tauri-apps/api/core";
import { Alert, Button, ColorPicker, Input, InputNumber, Popconfirm, Select, Space, Switch, Tag } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsGroup, SettingsOption } from "../../components/SettingsBox/index.tsx";

type Rect = { x: number; y: number; w: number; h: number };
type Item = {
  instanceId: string;
  component: string;
  enabled: boolean;
  pinned: boolean;
  rect: Rect;
  settings: Record<string, unknown>;
};
type Zone = { id: string; monitors: string[]; items: Item[] };
type Layout = { id: string; name: string; builtin: boolean; locked: boolean; zones: Zone[] };
type Document = { revision: number; activeLayoutId: string; layouts: Layout[] };
type Component = { id: string; label: string; kind: string; legacyManaged: boolean; available: boolean };
type Snapshot = { document: Document | null; catalog: Component[]; nativeClockReady: boolean };
const CLASSIC = "aevora-classic";
const CLOCK = "@aevora/clock";
const LEGACY_CLOCK = "@local/fliex-clock";
const fields = ["x", "y", "w", "h"] as const;

async function state(command = "aevora_layout_state", args?: Record<string, unknown>) {
  return JSON.parse(await invoke<string>(command, args)) as Snapshot;
}

function validRect(rect: Partial<Rect> | undefined): rect is Rect {
  return !!rect && fields.every((key) => Number.isInteger(rect[key])) && rect.w! > 0 && rect.h! > 0;
}

function RectEditor({ value, onChange, disabled }: {
  value: Partial<Rect>;
  onChange: (rect: Partial<Rect>) => void;
  disabled?: boolean;
}) {
  return (
    <Space wrap>
      {fields.map((key) => (
        <label key={key}>
          <span style={{ display: "block", fontSize: 12, marginBottom: 3 }}>{key.toUpperCase()}</span>
          <InputNumber
            precision={0}
            min={key === "w" || key === "h" ? 1 : undefined}
            value={value[key]}
            disabled={disabled}
            onChange={(number) => onChange({ ...value, [key]: number ?? undefined })}
            style={{ width: 82 }}
          />
        </label>
      ))}
    </Space>
  );
}

function ClockRow({ item, disabled, ready, tr, apply }: {
  item: Item;
  disabled: boolean;
  ready: boolean;
  tr: (zh: string, en: string) => string;
  apply: (operation: Record<string, unknown>) => void;
}) {
  const [rect, setRect] = useState<Partial<Rect>>(item.rect);
  useEffect(() => setRect(item.rect), [item.rect.x, item.rect.y, item.rect.w, item.rect.h]);
  const target = { instanceId: item.instanceId };
  const settings = item.settings;
  const set = (patch: Record<string, unknown>) => apply({
    type: "setInstanceSettings", ...target, settings: patch,
  });
  const color = (value: unknown, fallback: string) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return (
    <>
      <SettingsOption
        label={tr("原生时钟", "Native clock")}
        description={item.enabled
          ? (ready ? tr("已绘制", "Rendered") : tr("等待实际绘制 / 旧时钟仍可恢复", "Waiting for a rendered frame"))
          : tr("已禁用", "Disabled")}
        action={<Switch checked={item.enabled} disabled={disabled} onChange={(enabled) => apply({
          type: "setInstanceEnabled", ...target, enabled,
        })} />}
      />
      <SettingsOption label={tr("位置与尺寸（逻辑像素）", "Position and size (logical pixels)")}>
        <Space wrap style={{ width: "100%" }}>
          <RectEditor value={rect} onChange={setRect} disabled={disabled || item.pinned} />
          <Button disabled={disabled || item.pinned || !validRect(rect)} onClick={() => apply({
            type: "moveInstance", ...target, rect, snap: true,
          })}>{tr("保存位置", "Save position")}</Button>
        </Space>
      </SettingsOption>
      <SettingsOption
        label={tr("锁定位置", "Lock position")}
        action={<Switch checked={item.pinned} disabled={disabled} onChange={(pinned) => apply({
          type: "pinInstance", ...target, pinned,
        })} />}
      />
      <SettingsOption
        label={tr("时间格式", "Time format")}
        action={<Switch checked={settings.use24Hour !== false} disabled={disabled} onChange={(use24Hour) => set({ use24Hour })} />}
      />
      <SettingsOption
        label={tr("显示秒数", "Show seconds")}
        action={<Switch checked={settings.showSeconds === true} disabled={disabled} onChange={(showSeconds) => set({ showSeconds })} />}
      />
      <SettingsOption
        label={tr("显示日期", "Show date")}
        action={<Switch checked={settings.showDate !== false} disabled={disabled} onChange={(showDate) => set({ showDate })} />}
      />
      <SettingsOption
        label={tr("红色装饰线", "Red accent line")}
        action={<Switch checked={settings.showAccent !== false} disabled={disabled} onChange={(showAccent) => set({ showAccent })} />}
      />
      <SettingsOption
        label={tr("对齐方式", "Alignment")}
        action={<Select
          style={{ width: 140 }}
          value={String(settings.alignment ?? "left")}
          disabled={disabled}
          options={[
            { value: "left", label: tr("左对齐", "Left") },
            { value: "center", label: tr("居中", "Center") },
            { value: "right", label: tr("右对齐", "Right") },
          ]}
          onChange={(alignment) => set({ alignment })}
        />}
      />
      <SettingsOption label={tr("字体", "Font family")}>
        <Input
          style={{ width: 230 }}
          value={String(settings.fontFamily ?? "Segoe UI Variable Display")}
          disabled={disabled}
          onChange={(event) => set({ fontFamily: event.currentTarget.value })}
        />
      </SettingsOption>
      <SettingsOption label={tr("字重", "Font weight")}>
        <Space wrap>
          <InputNumber
            min={100}
            max={900}
            step={50}
            value={Number(settings.timeWeight ?? 720)}
            disabled={disabled}
            onChange={(timeWeight) => timeWeight !== null && set({ timeWeight })}
          />
          <span>{tr("时间字号", "Time size")}</span>
          <InputNumber
            min={24}
            max={240}
            value={Number(settings.timeSize ?? 86)}
            disabled={disabled}
            onChange={(timeSize) => timeSize !== null && set({ timeSize })}
          />
          <span>{tr("日期字号", "Date size")}</span>
          <InputNumber
            min={10}
            max={72}
            value={Number(settings.dateSize ?? 20)}
            disabled={disabled}
            onChange={(dateSize) => dateSize !== null && set({ dateSize })}
          />
        </Space>
      </SettingsOption>
      <SettingsOption label={tr("日期格式", "Date format")}>
        <Input
          style={{ width: 230 }}
          placeholder="dddd, D MMMM YYYY"
          value={String(settings.dateFormat ?? "")}
          disabled={disabled}
          onChange={(event) => set({ dateFormat: event.currentTarget.value })}
        />
      </SettingsOption>
      <SettingsOption
        label={tr("日期语言", "Date language")}
        description={tr("支持 YYYY、MMMM/MMM/MM/M、DDDD/DDD/DD/D、dddd/ddd", "Supports YYYY, MMMM/MMM/MM/M, DDDD/DDD/DD/D, dddd/ddd")}
        action={<Select
          style={{ width: 140 }}
          value={String(settings.dateLanguage ?? "auto")}
          disabled={disabled}
          options={[
            { value: "auto", label: tr("跟随系统", "System") },
            { value: "zh", label: "简体中文" },
            { value: "en", label: "English" },
          ]}
          onChange={(dateLanguage) => set({ dateLanguage })}
        />}
      />
      <SettingsOption label={tr("文字与强调色", "Text & accent colors")}>
        <Space wrap>
          <ColorPicker
            size="small"
            disabled={disabled}
            value={color(settings.timeColor, "#faf8f5")}
            onChangeComplete={(value) => set({ timeColor: value.toHexString() })}
          />
          <ColorPicker
            size="small"
            disabled={disabled}
            value={color(settings.dateColor, "#faf8f5")}
            onChangeComplete={(value) => set({ dateColor: value.toHexString() })}
          />
          <Select style={{width:130}} disabled={disabled}
            value={String(settings.backgroundColor ?? "#000000")}
            options={[[tr("透明","Transparent"),"#000000"],[tr("石墨黑","Graphite"),"#191a20"],[tr("深蓝","Midnight"),"#151c2c"]].map(([label,value]) => ({label,value}))}
            onChange={(backgroundColor:string) => set({backgroundColor})} />
          <ColorPicker
            size="small"
            disabled={disabled}
            value={color(settings.accentColor, "#ed2638")}
            onChangeComplete={(value) => set({ accentColor: value.toHexString() })}
          />
        </Space>
      </SettingsOption>
      <SettingsOption label={tr("移除原生时钟", "Remove native clock")} action={
        <Popconfirm title={tr("移除当前布局中的此组件？", "Remove this component from the layout?")}
          onConfirm={() => apply({ type: "removeInstance", ...target })} disabled={disabled}>
          <Button danger disabled={disabled}>{tr("移除", "Remove")}</Button>
        </Popconfirm>
      } />
    </>
  );
}

export function AevoraComponents() {
  const { i18n } = useTranslation();
  const tr = (zh: string, en: string) => i18n.language.startsWith("zh") ? zh : en;
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [name, setName] = useState("");
  const [transfer, setTransfer] = useState("");
  const [draft, setDraft] = useState<Partial<Rect>>({});
  const [zoneId, setZoneId] = useState("");
  const doc = snapshot?.document;
  const active = doc?.layouts.find((layout) => layout.id === doc.activeLayoutId);
  const editable = !!active && !active.builtin && !active.locked && !busy;
  const zone = active?.zones.find((entry) => entry.id === zoneId) ?? active?.zones[0];
  const sourceClock = doc?.layouts.find((layout) => layout.id === CLASSIC)
    ?.zones.flatMap((entry) => entry.items).find((item) => item.component === LEGACY_CLOCK);
  const available = snapshot?.catalog.filter((item) => item.available) ?? [];

  useEffect(() => {
    let live = true;
    state().then((value) => { if (live) setSnapshot(value); })
      .catch((reason) => { if (live) setError(String(reason)); });
    return () => { live = false; };
  }, []);

  async function perform(command: string, args?: Record<string, unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      setSnapshot(await state(command, args));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }
  function apply(operation: Record<string, unknown>) {
    if (!doc) return;
    void perform("aevora_layout_apply", {
      expectedRevision: doc.revision,
      operation: JSON.stringify(operation),
    });
  }
  const applyItem = (operation: Record<string, unknown>) => active && apply({ ...operation, layoutId: active.id });
  const title = tr("Aevora 桌面组件", "Aevora components");

  return (
    <>
      <SettingsGroup>
        <SettingsOption
          label={title}
          description={tr("管理原生组件与个人布局。现有桌面、Dock 和音乐设置保留在原配置中。",
            "Manage native components and personal layouts. Existing desktop, Dock and music settings retain their current storage.")}
          action={<Button loading={busy} onClick={() => void perform("aevora_layout_state")}>{tr("刷新状态", "Refresh")}</Button>}
        />
        {error && <Alert type="error" showIcon message={error} />}
        {snapshot && !doc && <SettingsOption
          label={tr("保存当前 Classic 布局", "Capture current Classic layout")}
          description={tr("请在 Aevora 桌面组件可见时捕获实际窗口边界。捕获不会启动新的组件。",
            "Capture existing window bounds when Aevora's desktop components are visible. Capturing starts no new components.")}
          action={<Button type="primary" loading={busy} onClick={() => void perform("aevora_layout_capture")}>{tr("捕获布局", "Capture layout")}</Button>}
        />}
        {doc && (
          <>
            <SettingsOption label={tr("当前布局", "Current layout")} action={<Select
              value={doc.activeLayoutId}
              disabled={busy}
              style={{ minWidth: 170 }}
              options={doc.layouts.map((layout) => ({ label: layout.name, value: layout.id }))}
              onChange={(id) => apply({ type: "select", id })}
            />} />
            <SettingsOption label={tr("新建个人布局", "Create personal layout")} action={<Space>
              <Input placeholder={tr("布局名称", "Layout name")} value={name} onChange={(e) => setName(e.currentTarget.value)} />
              <Button disabled={busy || !name.trim()} onClick={() => {
                apply({ type: "cloneLayout", source: doc.activeLayoutId, id: crypto.randomUUID(), name: name.trim() });
                setName("");
              }}>{tr("创建", "Create")}</Button>
            </Space>} />
            <SettingsOption label={tr("恢复 Classic", "Restore Classic")} action={<Button
              disabled={busy || doc.activeLayoutId === CLASSIC} onClick={() => apply({ type: "restoreClassic" })}
            >{tr("恢复", "Restore")}</Button>} />
            {active && !active.builtin && <SettingsOption
              label={tr("锁定布局", "Lock layout")}
              action={<Space>
                <Switch checked={active.locked} disabled={busy} onChange={(locked) => apply({ type: "setLocked", id: active.id, locked })} />
                <Popconfirm title={tr("删除这份个人布局记录？", "Delete this personal layout?")} onConfirm={() => apply({ type: "deleteLayout", id: active.id })}>
                  <Button danger disabled={busy || active.locked}>{tr("删除", "Delete")}</Button>
                </Popconfirm>
              </Space>}
            />}
          </>
        )}
      </SettingsGroup>
      {doc && active && (
        <SettingsGroup>
          <SettingsOption label={tr("原生时钟", "Native clock")}
            description={tr("仅在显式启用且成功绘制后替换旧时钟。位置需要确认。",
              "The existing clock is replaced only after explicit enablement and a successfully rendered frame. Verify its position.")}
            action={<Tag color={snapshot?.nativeClockReady ? "green" : "default"}>
              {snapshot?.nativeClockReady ? tr("已绘制", "Rendered") : tr("未启用或等待绘制", "Inactive or awaiting frame")}
            </Tag>}
          />
          {available.some((item) => item.id === CLOCK) && !active.builtin && (
            <>
              <SettingsOption label={tr("添加目标区域", "Placement zone")} action={<Select
                value={zone?.id} disabled={!editable} options={active.zones.map((entry) => ({
                  value: entry.id, label: entry.monitors.join(", "),
                }))} onChange={setZoneId} style={{ minWidth: 170 }}
              />} />
              <SettingsOption label={tr("新时钟的实际位置与尺寸", "New clock position and size")}>
                <Space wrap>
                  <RectEditor value={draft} onChange={setDraft} disabled={!editable} />
                  {sourceClock && <Button disabled={!editable} onClick={() => setDraft({ ...sourceClock.rect })}>
                    {tr("使用捕获的窗口边界", "Use captured window bounds")}
                  </Button>}
                  <Button type="primary" disabled={!editable || !zone || !validRect(draft)} onClick={() => {
                    if (!zone || !validRect(draft)) return;
                    applyItem({ type: "addInstance", zoneId: zone.id, instance: {
                      instanceId: crypto.randomUUID(), component: CLOCK, enabled: false,
                      pinned: false, rect: draft, zOrder: 0, settings: {},
                    } });
                  }}>{tr("添加（默认关闭）", "Add (disabled)")}</Button>
                </Space>
              </SettingsOption>
            </>
          )}
          {active.zones.flatMap((entry) => entry.items).filter((item) => item.component === CLOCK).map((item) => (
            <ClockRow key={item.instanceId} item={item} disabled={!editable} ready={!!snapshot?.nativeClockReady} tr={tr} apply={applyItem} />
          ))}
        </SettingsGroup>
      )}
      {snapshot && <SettingsGroup>
        <SettingsOption label={tr("组件目录", "Component catalog")} description={tr("尚未完成实际宿主接入的组件保持不可用。", "Components without a native host remain unavailable.")} />
        {snapshot.catalog.filter((item) => !item.legacyManaged).map((item) => <SettingsOption
          key={item.id}
          label={item.label}
          action={<Tag color={item.available ? "green" : "default"}>{item.available ? tr("可用", "Available") : tr("开发中", "In development")}</Tag>}
        />)}
      </SettingsGroup>}
      {doc && active && <SettingsGroup>
        <SettingsOption label={tr("布局导入与导出", "Import and export layouts")} action={<Button
          disabled={busy} onClick={() => setTransfer(JSON.stringify(active, null, 2))}
        >{tr("导出到文本", "Export to text")}</Button>} />
        <Input.TextArea rows={5} value={transfer} onChange={(e) => setTransfer(e.currentTarget.value)}
          placeholder={tr("粘贴布局 JSON", "Paste layout JSON")} />
        <Button style={{ alignSelf: "flex-start" }} disabled={busy || !transfer.trim()} onClick={() => {
          try {
            const imported = JSON.parse(transfer) as Layout;
            if (!imported || !Array.isArray(imported.zones)) throw new Error(tr("缺少布局区域", "Missing layout zones"));
            apply({ type: "importLayout", layout: { ...imported, id: crypto.randomUUID(), builtin: false, locked: false } });
          } catch (e) {
            setError(String(e));
          }
        }}>{tr("导入个人布局", "Import personal layout")}</Button>
      </SettingsGroup>}
    </>
  );
}
