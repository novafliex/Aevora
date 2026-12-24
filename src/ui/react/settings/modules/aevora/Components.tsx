import { useComputed } from "@preact/signals";
import { Switch } from "antd";
import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { NavLink } from "react-router";

import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import { widgets } from "../../state/resources.ts";
import { patchWidgetConfig } from "../resources/Widget/application.ts";
import cs from "./aevora.module.css";

/** Component library: enable/disable real components and open their configuration. */
export function Components() {
  const zh = navigator.language.startsWith("zh");
  const list = widgets.value.filter((widget) => !widget.hidden);
  const byWidget = useComputed(() => settings.value.byWidget);

  return (
    <SettingsGroup>
      <SettingsSubGroup label={zh ? "组件库" : "Component library"}>
        <div className={cs.list}>
          {list.map((widget) => {
            const config = byWidget.value[widget.id];
            const enabled = config?.enabled ?? (widget.loader !== "Legacy" && !!widget.metadata.bundled);
            return (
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
                  {zh ? "配置" : "Configure"}
                </NavLink>
                <Switch
                  size="small"
                  checked={enabled}
                  onChange={(value) => patchWidgetConfig(widget.id, { enabled: value })}
                />
              </div>
            );
          })}
        </div>
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
