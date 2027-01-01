import { getAllWindows } from "@tauri-apps/api/window";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { IconPackManager } from "@seelen-ui/lib";
import { SeelenWegSide } from "@seelen-ui/lib/types";
import { useEffect, useState, type CSSProperties } from "react";
import { settings } from "../../state/mod.ts";
import { widgets } from "../../state/resources.ts";
import { DockPreview } from "./DockPreview.tsx";
import { workspacePreviewGeometry } from "./previewGeometry.ts";
import { normalizeWorkspaceConfig, WORKSPACE_WIDGET_ID } from "./WorkspaceManager.tsx";
import type { ScreenImage } from "./WallpaperSection.tsx";

type Bounds = Pick<ScreenImage, "x" | "y" | "width" | "height"> & { widget: string };
export function visibleBounds(screen?: ScreenImage, bounds: Bounds[] = []) {
  if (!screen) return [];
  return bounds.filter((b) =>
    b.x < screen.x + screen.width && b.y < screen.y + screen.height &&
    b.x + b.width > screen.x && b.y + b.height > screen.y
  );
}

function clockDate(date: Date, locale: string, format: string) {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const tokens: Record<string, string> = {
    yyyy: String(date.getFullYear()),
    yy: String(date.getFullYear()).slice(-2),
    MMMM: date.toLocaleString(locale, { month: "long" }),
    MMM: date.toLocaleString(locale, { month: "short" }),
    MM: pad(month),
    M: String(month),
    dd: pad(day),
    d: String(day),
    EEEE: date.toLocaleString(locale, { weekday: "long" }),
    EEE: date.toLocaleString(locale, { weekday: "short" }),
  };
  return format.replace(
    /\[[^\]]*\]|EEEE|EEE|yyyy|yy|MMMM|MMM|MM|M|dd|d/g,
    (token) => tokens[token] ?? token.slice(1, -1),
  );
}

function ClockLayer({ screen }: { screen: ScreenImage }) {
  const [now, setNow] = useState(() => new Date());
  const [clock, setClock] = useState<
    { rect: { x: number; y: number; w: number; h: number }; settings: Record<string, unknown> }
  >();
  useEffect(() => {
    let active = true;
    void invoke<string>("aevora_layout_state").then((raw) => {
      const { document: doc, nativeClockReady } = JSON.parse(raw);
      if (!active || !nativeClockReady || !doc) return;
      const current = doc.layouts.find((item: { id: string }) => item.id === doc.activeLayoutId);
      const clocks = current?.zones.flatMap((zone: { items: unknown[] }) => zone.items)
        .filter((item: { component: string; enabled: boolean }) => item.enabled && item.component === "@aevora/clock");
      if (clocks?.length === 1) setClock(clocks[0]);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!clock) return;
    const period = clock.settings.showSeconds ? 1000 : 60000;
    const timeout = setTimeout(() => setNow(new Date()), period - Date.now() % period);
    return () => clearTimeout(timeout);
  }, [clock, now]);
  if (!clock) return null;
  const { rect, settings: config } = clock;
  // Mirror the native host's signature anchor. Custom rectangles are logical pixels.
  const signature = rect.x === 103 && rect.y === 121 && rect.w === 394 && rect.h === 116;
  const scale = signature ? Math.min(screen.width / 2560, screen.height / 1440) : window.devicePixelRatio;
  const left = signature ? 150 / 2560 : rect.x * scale / screen.width;
  const top = signature ? 196 / 1440 : rect.y * scale / screen.height;
  const size = Number(config.timeSize || (signature ? 100 : 56));
  const dateSize = Number(config.dateSize || (signature ? 26 : 14));
  const language = String(config.dateLanguage || "auto").toLowerCase();
  const locale = language.startsWith("zh") ? "zh-CN" : language.startsWith("en") ? "en-GB" : navigator.language;
  const time = now.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: config.showSeconds ? "2-digit" : undefined,
    hour12: config.use24Hour === false,
  });
  const date = clockDate(now, locale, String(config.dateFormat || "EEEE, d MMMM yyyy"));
  return (
    <span
      className="stageClock"
      style={{
        left: 100 * left + "%",
        top: 100 * top + "%",
        fontWeight: Number(config.timeWeight || 650),
        fontFamily: String(config.fontFamily || "Segoe UI Variable Display"),
        color: String(config.timeColor || "white"),
        fontSize: 100 * size * scale / screen.width + "cqw",
      }}
    >
      {time}
      {config.showDate !== false && (
        <small
          style={{
            fontSize: dateSize / size + "em",
            color: String(config.dateColor || "inherit"),
            borderLeft: config.showAccent
              ? "0.15em solid " + String(config.accentColor || "var(--aevora-accent)")
              : "none",
          }}
        >
          {date}
        </small>
      )}
    </span>
  );
}

function WorkspaceLayer({ raw, screen, box }: { raw: unknown; screen: ScreenImage; box: Bounds }) {
  const config = normalizeWorkspaceConfig(raw);
  const geometry = workspacePreviewGeometry({
    screen,
    box,
    config,
    devicePixelRatio: window.devicePixelRatio,
  });
  const [icons, setIcons] = useState<IconPackManager>();
  useEffect(() => {
    let active = true;
    void IconPackManager.create().then((pack) => {
      if (active) setIcons(pack);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const columns = config.layout === "horizontal"
    ? Math.max(1, config.entries.length)
    : config.layout === "vertical"
    ? 1
    : config.columns || 4;
  return (
    <span
      className="stageWorkspace"
      style={{
        borderRadius: config.radius,
        background: config.material === "bare"
          ? "transparent"
          : config.material === "minimal"
          ? "rgb(17 18 21 / 0.97)"
          : "color-mix(in srgb,var(--aevora-surface) " + config.opacity + "%,transparent)",
        "--stage-ws-icon": geometry.iconCqw + "cqw",
        "--stage-ws-title": geometry.titleCqw + "cqw",
        "--stage-ws-item-gap": geometry.itemGapCqw + "cqw",
        "--stage-ws-title-gap": geometry.titleGapCqw + "cqw",
        "--stage-ws-padding": geometry.paddingCqw + "cqw",
      } as CSSProperties}
    >
      {config.showTitle && <b>{config.title}</b>}
      <span style={{ display: "grid", gridTemplateColumns: "repeat(" + columns + ",minmax(0,1fr))" }}>
        {config.entries.map((entry) => {
          const icon = icons?.getIcon({ path: entry.iconPath || entry.target, umid: entry.umid });
          const src = entry.iconPath && /[.](ico|png|jpe?g)$/i.test(entry.iconPath)
            ? convertFileSrc(entry.iconPath)
            : icon?.base || icon?.light || icon?.dark;
          return (
            <span key={entry.id} title={entry.name}>{src ? <img src={src} alt="" /> : entry.name.slice(0, 1)}</span>
          );
        })}
      </span>
    </span>
  );
}

// The wallpaper command exposes geometry without instance IDs. Join it to the
// visible workspace windows by exact physical origin, rejecting ambiguous matches.
async function workspacePositions() {
  const ids = new Map<string, string>();
  const windows = await getAllWindows();
  await Promise.allSettled(windows.map(async (view) => {
    const encoded = view.label.replaceAll("-", "+").replaceAll("_", "/");
    const [widget, query] = atob(encoded).split("?");
    if (widget !== WORKSPACE_WIDGET_ID) return;
    const instance = new URLSearchParams(query).get("instanceId");
    if (!instance || !(await view.isVisible())) return;
    const { x, y } = await view.outerPosition();
    const key = x + "," + y;
    ids.set(key, ids.has(key) ? "" : instance);
  }));
  return ids;
}

export function DesktopLayers({ screen, boxes }: { screen: ScreenImage; boxes: Bounds[] }) {
  const config = settings.value.byWidget;
  const dock = config["@seelen/weg"];
  const vertical = dock?.position === SeelenWegSide.Left || dock?.position === SeelenWegSide.Right;
  const workspaces = config[WORKSPACE_WIDGET_ID]?.$instances;
  const [instances, setInstances] = useState<Map<string, string>>(new Map());
  const needsIds = boxes.some((box) => box.widget === WORKSPACE_WIDGET_ID);
  useEffect(() => {
    if (!needsIds) return;
    let active = true;
    void workspacePositions().then((map) => {
      if (active) setInstances(map);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [needsIds, screen.id, workspaces]);
  return (
    <span className="deskLayers" aria-hidden="true">
      {screen.primary && <ClockLayer screen={screen} />}
      {boxes.map((box, index) => {
        const id = instances.get(box.x + "," + box.y);
        const raw = id ? workspaces?.[id] : undefined;
        const widget = widgets.value.find((item) => item.id === box.widget);
        const title = widget?.metadata.displayName;
        return (
          <span
            className="stageWidget"
            key={index}
            style={{
              left: (box.x - screen.x) / screen.width * 100 + "%",
              top: (box.y - screen.y) / screen.height * 100 + "%",
              width: box.width / screen.width * 100 + "%",
              height: box.height / screen.height * 100 + "%",
            }}
          >
            {box.widget === WORKSPACE_WIDGET_ID && raw != null && !normalizeWorkspaceConfig(raw).hidden
              ? <WorkspaceLayer raw={raw} screen={screen} box={box} />
              : typeof title === "string"
              ? title
              : title?.[navigator.language] || title?.en}
          </span>
        );
      })}
      {dock?.enabled && (
        <span className="stageDock" data-side={dock.position.toLowerCase()}>
          <DockPreview
            side={dock.position}
            vertical={vertical}
            size={dock.size}
            gap={dock.spaceBetweenItems}
            padding={dock.padding}
            enabled={dock.enabled}
          />
        </span>
      )}
    </span>
  );
}
