import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { ResourceText } from "libs/ui/react/components/ResourceText/index.tsx";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Button } from "antd";
import React from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation, useSearchParams } from "react-router";
import { useNavigate } from "react-router";
import { LuArrowLeft, LuMinus, LuSquare, LuX } from "react-icons/lu";

import { RouteExtraInfo } from "./ExtraInfo.tsx";
import { pages } from "../navigation/index.tsx";
import { themes as themeList, widgets as widgetList } from "../../state/resources.ts";
import { needRestart, saveSettingsUntilClean } from "../../state/mod.ts";

export const Header = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");

  const SaveOrQuit = async () => {
    if (!(await saveSettingsUntilClean())) return;
    await getCurrentWebviewWindow().close();
  };

  const RestartNow = async () => {
    if (!(await saveSettingsUntilClean())) return;
    await invoke(SeelenCommand.AppRestart);
  };

  let label: React.ReactNode = null;
  let parts = location.pathname === "/" ? [] : location.pathname.split("/").filter(Boolean);

  if (parts[0] === "widget") {
    const widgetId = searchParams.get("id");
    const widget = widgetList.value.find((w) => w.id === widgetId);
    label = widget ? <ResourceText text={widget.metadata.displayName} /> : <span>{widgetId}</span>;
  } else if (parts[0] === "theme") {
    const themeId = searchParams.get("id");
    const theme = themeList.value.find((t) => t.id === themeId);
    label = theme ? <ResourceText text={theme.metadata.displayName} /> : <span>{themeId}</span>;
  } else if (parts.length > 0 && !pages.some(([path]) => path === location.pathname)) {
    if (parts[0] === "wallpaper") parts = ["resources", "wallpaper", "config"];
    label = parts.map((part, idx) => (
      <React.Fragment key={part}>
        {idx > 0 && <span className="crumb-separator">/</span>}
        {idx !== parts.length - 1 ? (
          <NavLink to={`/${parts.slice(0, idx + 1).join("/")}`}>
            {t(`header.labels.${part}`, { defaultValue: part })}
          </NavLink>
        ) : (
          <span>{t(`header.labels.${part}`, { defaultValue: part })}</span>
        )}
      </React.Fragment>
    ));
  }

  const ExtraInfo = RouteExtraInfo[location.pathname];
  const win = getCurrentWebviewWindow();
  const navigate = useNavigate();

  return (
    <header className="bar" data-tauri-drag-region="">
      {parts.length > 0 && !pages.some(([path]) => path === location.pathname) && (
        <button title={zh ? "返回" : "Back"} onClick={() => navigate(-1)}>
          <LuArrowLeft />
        </button>
      )}
      <div className="bar-crumbs">
        {label} {ExtraInfo && <ExtraInfo />}
      </div>
      {needRestart.value && (
        <Button size="small" type="primary" onClick={RestartNow}>
          {t("save_and_restart")}
        </Button>
      )}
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
