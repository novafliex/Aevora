import { type Plugin, ResourceKind } from "@seelen-ui/lib/types";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { useTranslation } from "react-i18next";
import { useState } from "preact/hooks";
import React from "react";
import { Input } from "antd";
import { LuSearch } from "react-icons/lu";

import cs from "./infra.module.css";

import { plugins, widgets } from "../../state/resources.ts";

import { resolveDisplayName, ResourceCard } from "./ResourceCard.tsx";

export function PluginsView() {
  const { i18n } = useTranslation();
  const [search, setSearch] = useState("");

  function targetLabel(target: string) {
    const widget = widgets.value.find((w) => w.id === target);
    if (widget) {
      return <ResourceText text={widget.metadata.displayName} />;
    }
    return <span>{target}</span>;
  }

  const filtered = search
    ? plugins.value.filter((p) =>
      resolveDisplayName(p.metadata.displayName, i18n.language).toLowerCase().includes(search.toLowerCase())
    )
    : plugins.value;

  const groupedByTarget = filtered.reduce((acc, plugin) => {
    acc[plugin.target] ??= {
      label: targetLabel(plugin.target),
      plugins: [],
    };
    acc[plugin.target]!.plugins.push(plugin);
    return acc;
  }, {} as Record<string, { label: React.ReactNode; plugins: Plugin[] }>);

  Object.values(groupedByTarget).forEach((group) => {
    group.plugins.sort((a, b) => a.id.localeCompare(b.id));
  });

  return (
    <>
      <div className={cs.searchRow}>
        <Input
          aria-label={i18n.language.startsWith("zh") ? "搜索插件" : "Search plugins"}
          prefix={<LuSearch size={16} />}
          placeholder={i18n.language.startsWith("zh") ? "搜索插件" : "Search plugins"}
          allowClear
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
        <span>{filtered.length} / {plugins.value.length}</span>
      </div>
      {!filtered.length && <p>{i18n.language.startsWith("zh") ? "没有匹配的插件" : "No matching plugins"}</p>}
      <div className={cs.list + " " + cs.pluginGrid}>
        {Object.values(groupedByTarget).map((group, idx) => (
          <React.Fragment key={idx}>
            <b>{group.label}</b>
            {group.plugins.map((plugin) => (
              <ResourceCard
                key={plugin.id}
                resource={plugin}
                kind={ResourceKind.Plugin}
              />
            ))}
          </React.Fragment>
        ))}
      </div>
    </>
  );
}
