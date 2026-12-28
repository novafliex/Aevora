import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { saveSettings, saveSettingsUntilClean } from "../../state/mod.ts";
import { $virtual_desktops } from "../shared/signals.ts";
import { getWallpaperCollections } from "../resources/Widget/Wall/application.ts";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { dialog } from "@seelen-ui/lib/tauri";
import {
  LuGrid2X2,
  LuImage,
  LuImages,
  LuMaximize,
  LuMonitor,
  LuRectangleHorizontal,
  LuScan,
  LuShrink,
  LuSlidersHorizontal,
  LuUndo2,
} from "react-icons/lu";
import { NavLink } from "react-router";
import { useRef } from "react";
import { Select, Switch } from "antd";
import { getWallConfig, patchWallConfig, setDefaultWallpaperCollection } from "../resources/Widget/Wall/application.ts";
import { WallpaperCollectionSelector } from "../resources/Widget/Wall/WallpaperCollectionSelector.tsx";
import { useEffect, useState } from "react";

import cs from "./aevora.module.css";

interface WallpaperInfo {
  path: string;
  position: string;
  hasBackup: boolean;
  backupPath?: string | null;
  error?: string | null;
}

const call = (command: string, args?: Record<string, unknown>) => (invoke as any)(command, args);

const POSITIONS = [
  { value: "fill", zh: "填充", en: "Fill" },
  { value: "fit", zh: "适应", en: "Fit" },
  { value: "stretch", zh: "拉伸", en: "Stretch" },
  { value: "center", zh: "居中", en: "Center" },
  { value: "tile", zh: "平铺", en: "Tile" },
  { value: "span", zh: "跨屏", en: "Span" },
];

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function fitStyle(position: string): React.CSSProperties["objectFit"] {
  if (position === "fit" || position === "center") return "contain";
  if (position === "stretch") return "fill";
  return "cover";
}

export function WallpaperSection() {
  const zh = navigator.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [info, setInfo] = useState<WallpaperInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");

  const wall = getWallConfig();
  const workspace = wall.enabled ? $virtual_desktops.value : null;
  const request = useRef(0);
  async function refresh() {
    const id = ++request.current;
    try {
      const raw = await call("aevora_wallpaper_get");
      const parsed = JSON.parse(String(raw)) as WallpaperInfo;
      if (id !== request.current) return;
      setInfo(parsed);
      if (parsed.error) setError(parsed.error);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void refresh();
    return () => { request.current++; };
  }, [workspace]);

  // The collection widget covers the Windows wallpaper on every enabled monitor.
  // Commit its removal before writing the native image, also on restore.
  async function manual(command: string, args?: Record<string, unknown>) {
    if (busy) return;
    const rotating = getWallConfig().enabled;
    setBusy(true);
    setError("");
    try {
      if (rotating) patchWallConfig({ enabled: false });
      if (!(await saveSettingsUntilClean())) throw new Error(label("无法保存壁纸设置", "Could not save wallpaper settings"));
      await call(command, args);
      await refresh();
    } catch (e) {
      if (rotating) {
        patchWallConfig({ enabled: true });
        await saveSettingsUntilClean();
      }
      await refresh();
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function apply(path: string, position: string) {
    return manual("aevora_wallpaper_set", { path, position });
  }

  async function choose() {
    const selected = await dialog.open({
      multiple: false,
      title: label("选择壁纸", "Choose wallpaper"),
      filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "bmp", "gif", "webp"] }],
    });
    const path = Array.isArray(selected) ? selected[0] : selected;
    if (path) {
      await apply(String(path), info?.position || "fill");
    }
  }

  const reset = () => manual("aevora_wallpaper_reset");

  const position = info?.position || "fill";
  const photo = useRef<HTMLButtonElement>(null);
  const collection = getWallpaperCollections().find((c) => c.id === wall.defaultCollection);
  const canStep = wall.enabled && (collection?.wallpapers.length ?? 0) > 1;
  async function step(next: boolean) {
    setBusy(true);
    setError("");
    try {
      if (await saveSettings()) await invoke(next ? SeelenCommand.WallpaperNext : SeelenCommand.WallpaperPrev);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let disposed = false;
    const listener = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (disposed || busy || payload.type !== "drop") return;
      const rect = photo.current?.getBoundingClientRect();
      const x = payload.position.x / devicePixelRatio, y = payload.position.y / devicePixelRatio;
      if (!rect || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
      const file = payload.paths[0];
      if (file && payload.paths.length === 1) void apply(file, position);
      else setError(label("请拖入一张图片", "Drop one image"));
    }).catch(() => undefined);
    return () => {
      disposed = true;
      void listener.then((stop) => stop?.());
    };
  }, [busy, position]);

  const preview = useRef<HTMLDialogElement>(null);
  const [resolution, setResolution] = useState("");
  const path = info?.path || "";
  const name = baseName(path);
  const src = path ? convertFileSrc(path) : "";
  const short = name.match(/(?:Shift-)?([a-z]+[0-9]+)#/i)?.[1];
  const ext = name.includes(".") ? name.split(".").pop() : "";
  return (
    <>
      <div className="hero">
        <button
          ref={photo}
          className="photo"
          disabled={!path || busy}
          title={label("放大预览", "Preview")}
          onClick={() => preview.current?.showModal()}
          style={position === "tile" ? { backgroundImage: 'url("' + src + '")', backgroundSize: "33% auto" } : {}}
        >
          {src && (
            <img
              key={src}
              decoding="async"
              src={src}
              alt=""
              style={{
                objectFit: position === "center" ? "none" : fitStyle(position),
                visibility: position === "tile" ? "hidden" : "visible",
              }}
              onLoad={(e) => setResolution(e.currentTarget.naturalWidth + " × " + e.currentTarget.naturalHeight)}
              onError={() => setResolution("")}
            />
          )}
          <LuMaximize />
          {path && resolution && <small>{resolution}{ext && " · " + ext.toUpperCase()}</small>}
        </button>
        <dialog ref={preview} className="full" onClick={() => preview.current?.close()}>
          <img loading="lazy" src={src || undefined} alt={name} />
        </dialog>
        <div className="current">
          <h2>{label("当前壁纸", "Current wallpaper")}</h2>
          {canStep && (
            <div className="wallStep">
              <button title={label("上一张", "Previous")} disabled={busy} onClick={() => step(false)}>
                <LuChevronLeft />
              </button>
              <button title={label("下一张", "Next")} disabled={busy} onClick={() => step(true)}>
                <LuChevronRight />
              </button>
            </div>
          )}
          <p title={path}>
            {name === "TranscodedWallpaper"
              ? label("Windows 桌面壁纸", "Windows wallpaper")
              : short
              ? short + "." + ext
              : wall.enabled ? label("正在使用壁纸合集，手动更换将暂停轮换", "Slideshow active. Choosing a picture pauses it.") : name || label("未设置", "No wallpaper")}
          </p>
          <div className="choices">
            <button disabled={busy} onClick={choose}>
              <LuImage />
              {label("更换", "Change")}
            </button>
            <NavLink to="/widget?id=%40seelen%2Fwallpaper-manager">
              <LuImages />
              {label("轮换", "Slideshow")}
            </NavLink>
            <button
              onClick={() =>
                document.querySelector<HTMLButtonElement>("#fit-options button[aria-pressed=true]")?.focus()}
            >
              <LuSlidersHorizontal />
              {label("调整", "Adjust")}
            </button>
            <button disabled={busy || !info?.hasBackup} onClick={reset}>
              <LuUndo2 />
              {label("恢复", "Restore")}
            </button>
          </div>
        </div>
      </div>
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
      <div className="pair">
        <section className="panel" id="fit-options" tabIndex={-1}>
          <h2>{label("填充方式", "Fit mode")}</h2>
          <div className="choices">
            {POSITIONS.map(({ value, zh: cn, en }, i) => {
              const Glyph = [LuRectangleHorizontal, LuScan, LuMaximize, LuShrink, LuGrid2X2, LuMonitor][i] || LuMonitor;
              return (
                <button
                  key={value}
                  aria-pressed={position === value}
                  disabled={busy || !path || wall.enabled}
                  onClick={() => apply(path, value)}
                >
                  <Glyph />
                  {label(cn, en)}
                </button>
              );
            })}
          </div>
        </section>
        <section className="panel rotation">
          <h2>
            {label("壁纸轮换", "Slideshow")}
            <Switch checked={wall.enabled} disabled={busy || (!wall.enabled && !collection?.wallpapers.length)}
              onChange={async (enabled) => {
                setBusy(true);
                try {
                  patchWallConfig({ enabled });
                  if (await saveSettingsUntilClean()) await refresh();
                  else patchWallConfig({ enabled: !enabled });
                } finally { setBusy(false); }
              }} />
          </h2>
          <div>
            {label("时间间隔", "Interval")}
            <Select
              disabled={!wall.enabled || busy}
              value={wall.interval}
              options={Array.from(new Set([wall.interval, 300, 900, 1800, 3600, 86400])).map((value) => ({
                value,
                label: value / 60 + label(" 分钟", " min"),
              }))}
              onChange={(interval) => patchWallConfig({ interval })}
            />
          </div>
          <div>
            <NavLink title={label("管理壁纸合集", "Manage collections")} to="/resources/wallpaper">
              {label("来源", "Source")} ›
            </NavLink>
            <WallpaperCollectionSelector
              style={{ width: "60%" }}
              value={wall.defaultCollection}
              onChange={setDefaultWallpaperCollection}
              placeholder={label("选择合集", "Collection")}
            />
          </div>
        </section>
      </div>
    </>
  );
}
