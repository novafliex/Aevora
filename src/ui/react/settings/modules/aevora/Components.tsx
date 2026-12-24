import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { NavLink } from "react-router";

import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { widgets } from "../../state/resources.ts";
import cs from "./aevora.module.css";

/** Manage every optional desktop component from one place. */
export function Components() {
  const zh = navigator.language.startsWith("zh");
  const list = widgets.value.filter((widget) => !widget.hidden);

  return (
    <SettingsGroup>
      <SettingsSubGroup label={zh ? "桌面组件" : "Desktop components"}>
        <div className={cs.grid}>
          {list.map((widget) => (
            <NavLink
              key={widget.id}
              to={`/widget?${new URLSearchParams({ id: widget.id })}`}
              className={cs.card}
            >
              <Icon iconName={(widget.icon as any) || "BiSolidWidget"} />
              <span>
                <ResourceText text={widget.metadata.displayName} />
              </span>
            </NavLink>
          ))}
        </div>
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
