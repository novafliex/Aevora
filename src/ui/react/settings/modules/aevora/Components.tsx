import { useComputed } from "@preact/signals";
import { Switch } from "antd";
import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { NavLink } from "react-router";

import { LayoutTools } from "./Desktop.tsx";
import { AevoraComponents } from "../aevoraComponents/index.tsx";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { widgets } from "../../state/resources.ts";
import { patchWidgetConfig } from "../resources/Widget/application.ts";
import cs from "./aevora.module.css";

/** Components: enabled components, component library and the advanced native layout config. */
export function Components() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const list = widgets.value.filter((widget) => !widget.hidden);
  const byWidget = useComputed(() => settings.value.byWidget);

  const isEnabled = (widget: (typeof list)[number]) => {
    const config = byWidget.value[widget.id];
    return config?.enabled ?? (widget.id.startsWith("@seelen/") && widget.loader !== "Legacy");
  };
  const enabledList = list.filter(isEnabled);
  const libraryList = list.filter((widget) => !isEnabled(widget));

  const renderRow = (widget: (typeof list)[number], enabled: boolean) => (
    <div key={widget.id} className={cs.row}>
      <Icon iconName={(widget.icon as any) || "BiSolidWidget"} />
      <div className={cs.rowInfo}>
        <span className={cs.rowName}>
          <ResourceText text={widget.metadata.displayName} />
        </span>
        <span className={cs.rowDesc}>
          <ResourceText text={widget.metadata.description} />
        </span>
      </div>
      <NavLink className={cs.link} to={`/widget?${new URLSearchParams({ id: widget.id })}`}>
        {label("配置", "Configure")}
      </NavLink>
      <Switch
        size="small"
        checked={enabled}
        onChange={(value) => patchWidgetConfig(widget.id, { enabled: value })}
      />
    </div>
  );

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <LayoutTools />
      </div>
      <SettingsGroup>
        <SettingsSubGroup label={label("已启用组件", "Enabled components")}>
          {enabledList.length === 0
            ? <div className={cs.rowDesc}>{label("暂无已启用组件", "No components enabled yet")}</div>
            : <div className={cs.list}>{enabledList.map((widget) => renderRow(widget, true))}</div>}
        </SettingsSubGroup>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsSubGroup label={label("组件库", "Component library")}>
          {libraryList.length === 0
            ? <div className={cs.rowDesc}>{label("组件库中的组件均已启用", "Every library component is enabled")}</div>
            : <div className={cs.list}>{libraryList.map((widget) => renderRow(widget, false))}</div>}
        </SettingsSubGroup>
      </SettingsGroup>
      <details className={cs.advanced}>
        <summary>{label("基础配置（原生布局与时钟）", "Basic configuration (native layout & clock)")}</summary>
        <AevoraComponents />
      </details>
    </>
  );
}
