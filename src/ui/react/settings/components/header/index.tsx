import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Button } from "antd";
import React from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation, useSearchParams } from "react-router";

import { RouteExtraInfo } from "./ExtraInfo.tsx";
import { pages } from "../navigation/index.tsx";
import { LuArrowLeft, LuMinus, LuSquare, LuX } from "react-icons/lu";
import { useNavigate } from "react-router";
import { themes as themeList, widgets as widgetList } from "../../state/resources.ts";
import { needRestart, saveSettingsUntilClean } from "../../state/mod.ts";

const AEVORA_HEADER: Record<string, [string, string]> = {
  resources: ["外观", "Appearance"],
  aevora_components: ["桌面", "Desktop"],
  dock: ["Dock", "Dock"],
  components: ["组件", "Components"],
  common: ["通用", "General"],
  system: ["系统", "System"],
  performance: ["性能", "Performance"],
  about: ["关于", "About"],
};

export const Header = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();

  const SaveOrQuit = async () => {
    if (!(await saveSettingsUntilClean())) return;
    await getCurrentWebviewWindow().close();
  };

  const RestartNow = async () => {
    if (!(await saveSettingsUntilClean())) return;
    await invoke(SeelenCommand.AppRestart);
  };

  const saveBtnLabel = needRestart.value ? t("save_and_restart") : t("save");

  let label: React.ReactNode = <span>null!?</span>;
  let parts = location.pathname === "/" ? ["home"] : location.pathname.split("/").filter(Boolean);

  if (parts[0] === "widget") {
    const widgetId = searchParams.get("id");
    const widget = widgetList.value.find((w) => w.id === widgetId);
    label = widget ? <ResourceText text={widget.metadata.displayName} /> : <span>{widgetId}</span>;
  } else if (parts[0] === "theme") {
    const themeId = searchParams.get("id");
    const theme = themeList.value.find((t) => t.id === themeId);
    label = theme ? <ResourceText text={theme.metadata.displayName} /> : <span>{themeId}</span>;
  } else {
    if (parts[0] === "wallpaper") {
      parts = ["resources", "wallpaper", "config"];
    }

    const aevoraLabel = parts.length === 1 && parts[0] ? AEVORA_HEADER[parts[0]] : undefined;
    if (aevoraLabel) {
      label = <span>{i18n.language.startsWith("zh") ? aevoraLabel[0] : aevoraLabel[1]}</span>;
    } else {
      label = parts.map((part, idx) => (
        <React.Fragment key={part}>
          {idx !== parts.length - 1
            ? (
              <NavLink to={`/${parts.slice(0, idx + 1).join("/")}`}>
                {t(`header.labels.${part}`)}
              </NavLink>
            )
            : <span>{t(`header.labels.${part}`)}</span>}
          {++idx < parts.length ? ">" : ""}
        </React.Fragment>
      ));
    }
  }

  const ExtraInfo = RouteExtraInfo[location.pathname];

  const page = pages.find(([path]) => path === location.pathname);
  const zh = i18n.language.startsWith("zh");
  const win = getCurrentWebviewWindow();
  const navigate = useNavigate();
  if (page) label = zh ? page[1] : page[2];
  return (
    <header className="bar" data-tauri-drag-region="">
      {!page && (
        <button title={zh ? "返回" : "Back"} onClick={() => navigate(-1)}>
          <LuArrowLeft />
        </button>
      )}
      <div>
        {zh ? "设置" : "Settings"}　/　<strong>{label}</strong> {ExtraInfo && <ExtraInfo />}
      </div>
      {needRestart.value && <Button onClick={RestartNow}>{saveBtnLabel}</Button>}
      <button title={zh ? "最小化" : "Minimize"} onClick={() => win.minimize()}>
        <LuMinus />
      </button>
      <button title={zh ? "最大化或还原" : "Maximize or restore"} onClick={() => win.toggleMaximize()}>
        <LuSquare size={13} />
      </button>
      <button title={t("close")} onClick={SaveOrQuit}>
        <LuX />
      </button>
    </header>
  );
};
