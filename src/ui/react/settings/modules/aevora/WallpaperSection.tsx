import { enabledWidgetCount } from "./Components.tsx";
import { EditDesktop } from "./EditDesktop.tsx";
import { DesktopLayers, visibleBounds } from "./DesktopLayers.tsx";
import { Curation } from "./Curation.tsx";

import { openWindowsSettings, patchAppearance } from "../../state/appearance.ts";
import { monitors } from "../../state/system.ts";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { saveSettings, saveSettingsUntilClean } from "../../state/mod.ts";
import { $virtual_desktops } from "../shared/signals.ts";
import { wallpapers } from "../../state/resources.ts";
import { getWallpaperCollections } from "../resources/Widget/Wall/application.ts";
import {
  LuArrowRight,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuCirclePlay,
  LuLayoutGrid,
  LuMonitor,
  LuPanelsTopLeft,
  LuPlay,
} from "react-icons/lu";
import { invoke, SeelenCommand } from "@seelen-ui/lib";
import { dialog } from "@seelen-ui/lib/tauri";
import { LuImage, LuImages, LuMaximize, LuUndo2 } from "react-icons/lu";
import { NavLink } from "react-router";
import { useRef } from "react";
import { Select, Switch } from "antd";
import { getWallConfig, patchWallConfig, setDefaultWallpaperCollection } from "../resources/Widget/Wall/application.ts";
import { WallpaperCollectionSelector } from "../resources/Widget/Wall/WallpaperCollectionSelector.tsx";
import { useEffect, useState } from "react";

import cs from "./aevora.module.css";

export interface ScreenImage {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  path: string;
  primary: boolean;
  restore: boolean;
  managed: boolean;
}

interface WallpaperInfo {
  screens?: ScreenImage[];
  bounds?: Array<Pick<ScreenImage, "x" | "y" | "width" | "height"> & { widget: string }>;
  path: string;
  bytes?: number;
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

function aspectRatio(width: number, height: number): string {
  if (!width || !height) return "";
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const divisor = gcd(width, height);
  const w = width / divisor;
  const h = height / divisor;
  return w <= 32 && h <= 32 ? `${w}:${h}` : `${(width / height).toFixed(2)}:1`;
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

  const [display, setDisplay] = useState("");
  const screens = info?.screens ?? [];
  const screen = screens.find((item) => item.id === display) ?? screens.find((item) => item.primary) ?? screens[0];
  const multiple = screens.length > 1;
  const targeted = multiple || !!screen?.restore;
  const monitor = targeted ? screen?.id : null;
  const wall = getWallConfig();
  const workspace = wall.enabled ? $virtual_desktops.value : null;
  const topology = monitors.value;
  const request = useRef(0);
  async function refresh() {
    const id = ++request.current;
    try {
      const raw = await call("aevora_wallpaper_get");
      const parsed = JSON.parse(String(raw)) as WallpaperInfo;
      if (id !== request.current) return;
      setInfo(parsed);
      if (parsed.screens?.length) setDisplay((last) => parsed.screens!.some((item) => item.id === last) ? last : "");
      setError(parsed.error || "");
    } catch (e) {
      if (id === request.current) {
        setInfo(null);
        setError(String(e));
      }
    }
  }

  useEffect(() => {
    void refresh();
    return () => {
      request.current++;
    };
  }, [workspace, wall.enabled, topology]);

  // The collection widget covers the Windows wallpaper on every enabled monitor.
  // Commit its removal before writing the native image, also on restore.
  async function manual(command: string, args?: Record<string, unknown>) {
    if (busy) return false;
    if (multiple && screen?.managed) {
      setError(
        label(
          "请先在多屏布局中关闭该屏的壁纸管理，再更换 Windows 壁纸。",
          "Disable the wallpaper manager for this display first.",
        ),
      );
      return false;
    }
    const rotating = !multiple && getWallConfig().enabled;
    setBusy(true);
    setError("");
    try {
      if (rotating) patchWallConfig({ enabled: false });
      if (!(await saveSettingsUntilClean())) {
        throw new Error(label("无法保存壁纸设置", "Could not save wallpaper settings"));
      }
      // A targeted edit must never fall back to the global Windows wallpaper.
      if (targeted && !monitor) throw new Error(label("请重新选择显示器", "Select a connected display."));
      await call(command, { ...args, monitor });
      await refresh();
      return true;
    } catch (e) {
      if (rotating) patchWallConfig({ enabled: true });
      const restored = !rotating || await saveSettingsUntilClean();
      await refresh();
      setError(
        restored ? String(e) : label(
          "未能恢复壁纸轮换，请重试保存设置。",
          "Slideshow recovery failed. Retry saving settings.",
        ) + " " + String(e),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  function apply(path: string, position: string) {
    return manual("aevora_wallpaper_set", { path, position });
  }

  async function choose() {
    try {
      const selected = await dialog.open({
        multiple: false,
        title: label("选择壁纸", "Choose wallpaper"),
        filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "bmp", "gif", "webp"] }],
      });
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (path) {
        await apply(String(path), info?.position || "fill");
      }
    } catch (e) {
      setError(String(e));
    }
  }

  const reset = () => manual("aevora_wallpaper_reset");

  const position = info?.position || "fill";
  const photo = useRef<HTMLButtonElement>(null);
  const collection = getWallpaperCollections().find((c) => c.id === wall.defaultCollection);
  const canStep = !multiple && wall.enabled && (collection?.wallpapers.length ?? 0) > 1;
  async function step(next: boolean) {
    setBusy(true);
    setError("");
    try {
      if (await saveSettings()) {
        await invoke(next ? SeelenCommand.WallpaperNext : SeelenCommand.WallpaperPrev);
        await refresh();
      } else {
        setError(label("设置未保存，无法切换壁纸。", "Save settings before switching wallpapers."));
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (busy) return;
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
  }, [busy, position, monitor, multiple, screen?.managed]);

  const preview = useRef<HTMLDialogElement>(null);
  const [image, setImage] = useState({ src: "", resolution: "", failed: false });
  const path = screen && (multiple || screen.managed) ? screen.path : info?.path || "";
  const name = baseName(path);
  const src = path ? convertFileSrc(path) : "";
  const samples = (collection?.wallpapers ?? []).slice(0, 5).flatMap((id) => {
    const item = wallpapers.value.find((entry) => entry.id === id);
    return item?.thumbnailFilename ? [convertFileSrc(item.metadata.path + "\\" + item.thumbnailFilename)] : [];
  });
  const unavailable = image.src === src && image.failed;
  const resolution = image.src === src ? image.resolution : "";

  const displayRatio = screen?.width && screen.height ? `${screen.width} / ${screen.height}` : "16 / 9";
  const systemWallpaper = name === "TranscodedWallpaper" || /^Shift-.*UID/i.test(name);
  const boxes = visibleBounds(screen, info?.bounds);

  const count = enabledWidgetCount();
  const [candidate, setCandidate] = useState("");
  const [zoom, setZoom] = useState(false);
  const [failedPreview, setFailedPreview] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [presetAccent, setPresetAccent] = useState("");
  const show = (url = "", accent = "") => {
    setPresetAccent(accent);
    setCandidate(url);
    setLoaded("");
    setFailedPreview(false);
    setZoom(true);
    preview.current?.showModal();
  };
  const managed = multiple && screen?.managed;
  const validCandidate = candidate && (candidate === path ? !unavailable : loaded === convertFileSrc(candidate));
  const zoomSrc = candidate ? convertFileSrc(candidate) : src;
  const tileStyle = (url: string) =>
    position === "tile"
      ? {
        backgroundImage: 'url("' + url + '")',
        backgroundSize: image.src === url && screen && resolution
          ? 100 * parseInt(image.resolution, 10) / screen.width + "% auto"
          : "auto",
      }
      : {};
  useEffect(() => {
    if (zoom) preview.current?.close();
  }, [screen?.id]);
  async function importImage() {
    try {
      const selection = await dialog.open({
        multiple: false,
        filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "bmp", "gif", "webp"] }],
      });
      const file = Array.isArray(selection) ? selection[0] : selection;
      if (file) show(String(file));
    } catch (e) {
      setError(String(e));
    }
  }
  const scene = (url: string) => (
    <>
      {url && (
        <img
          key={url}
          decoding="async"
          src={url}
          alt=""
          style={{
            objectFit: position === "center" ? "none" : fitStyle(position),
            visibility: position === "tile" ? "hidden" : "visible",
          }}
          onLoad={(e) => {
            if (url === zoomSrc) setLoaded(url);
            if (url === src) {
              setImage({
                src,
                failed: false,
                resolution: e.currentTarget.naturalWidth + " × " + e.currentTarget.naturalHeight,
              });
            }
          }}
          onError={() => url === src ? setImage({ src, failed: true, resolution: "" }) : setFailedPreview(true)}
        />
      )}
      {screen && <DesktopLayers screen={screen} boxes={boxes} />}
    </>
  );
  return (
    <>
      <div className="deskGrid">
        <div className="deskLeft">
          <button
            ref={photo}
            className="deskStage"
            disabled={busy}
            title={label("桌面布局预览，部分组件仅显示位置", "Layout preview, some widgets show positions only")}
            aria-label={label("放大预览", "Preview")}
            onClick={() => show()}
            style={{ aspectRatio: displayRatio, ...tileStyle(src) }}
          >
            {scene(src)}
            {(!src || unavailable) && <span>{label("静态壁纸不可用", "Static wallpaper unavailable")}</span>}
            <LuMaximize />
          </button>
          <div className="deskActions">
            <EditDesktop zh={zh} />
            <button onClick={() => show()}>
              <LuCirclePlay />
              {label("预览运行效果", "Preview layout")}
              <LuPlay />
            </button>
          </div>
        </div>
        <dialog
          ref={preview}
          className="deskZoom"
          aria-label={label("桌面预览", "Desktop preview")}
          onClose={() => {
            setZoom(false);
            setCandidate("");
          }}
        >
          {zoom && (
            <div
              className="deskStage"
              style={{
                aspectRatio: displayRatio,
                ...tileStyle(zoomSrc),
                width: screen ? "min(88vw, " + 76 * screen.width / screen.height + "vh)" : "82vw",
              }}
            >
              {scene(zoomSrc)}
            </div>
          )}
          <p>
            {label(
              "桌面布局预览 · 部分第三方组件仅显示位置",
              "Layout preview · Some third-party widgets show placement only",
            )}
          </p>
          {presetAccent && (
            <p>
              <span
                style={{
                  background: presetAccent,
                  display: "inline-block",
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                }}
              />{" "}
              {label("同时应用预设强调色", "Also apply preset accent")}
            </p>
          )}
          {failedPreview && <p role="alert">{label("无法加载预设", "Cannot load preset")}</p>}
          <button onClick={() => preview.current?.close()}>{label("关闭", "Close")}</button>
          {candidate && (
            <button
              disabled={busy || failedPreview || !validCandidate}
              onClick={async () => {
                preview.current?.close();
                if (await apply(candidate, position) && presetAccent) {
                  if (!await patchAppearance({ accent: presetAccent })) {
                    setError(label("壁纸已更换，强调色保存失败。", "Wallpaper updated. Failed to save accent."));
                  }
                }
              }}
            >
              {label("确认更换壁纸", "Apply wallpaper")}
            </button>
          )}
        </dialog>
        <aside className="deskQuick">
          <div className="deskScreen">
            <LuMonitor />
            {screens.length > 0
              ? (
                <select
                  aria-label={label("显示器", "Display")}
                  value={screen?.id}
                  disabled={busy}
                  onChange={(event) => setDisplay(event.currentTarget.value)}
                >
                  {screens.map((item, index) => (
                    <option key={item.id} value={item.id}>
                      {label("显示器", "Display")} {index + 1} · {item.width} × {item.height} ·{" "}
                      {aspectRatio(item.width, item.height)}
                      {item.primary && label("（主屏）", " (Primary)")}
                    </option>
                  ))}
                </select>
              )
              : <button onClick={() => void refresh()}>{label("重新读取显示器", "Reload displays")}</button>}
            <LuChevronDown />
          </div>
          <div className="deskFile">
            {src && !unavailable ? <img src={src} alt="" /> : <LuImage />}
            <div>
              <small>{label("当前壁纸", "Current wallpaper")}</small>
              <strong title={name} dir="auto">
                {systemWallpaper ? label("Windows 桌面壁纸", "Windows wallpaper") : name || label("未设置", "Unset")}
              </strong>
              <small>
                {resolution}
                {!multiple && info?.bytes != null && " · " + (info.bytes / 1e6).toFixed(1) + " MB"}
              </small>
            </div>
          </div>
          <div className="deskMenu">
            {managed
              ? (
                <NavLink to="/monitors">
                  <LuImage />
                  {label("管理壁纸轮换", "Manage slideshow")}
                  <LuArrowRight />
                </NavLink>
              )
              : (
                <button disabled={busy || !info} onClick={choose}>
                  <LuImage />
                  {label("更换壁纸", "Change wallpaper")}
                  <LuArrowRight />
                </button>
              )}
            <NavLink to="/components">
              <LuLayoutGrid />
              {label("管理组件", "Manage widgets")}
              <span>{info && count + label(" 个", "")}</span>
              <LuArrowRight />
            </NavLink>
            <NavLink to="/monitors">
              <LuPanelsTopLeft />
              {label("多屏布局", "Displays")}
              <LuArrowRight />
            </NavLink>
          </div>
        </aside>
      </div>
      <Curation zh={zh} path={path} disabled={busy || !info || !!managed} onPreview={show} onImport={importImage} />
      {error && <div role="alert" className={cs.errorText}>{error}</div>}
      <details className="wallDetails" id="wall-options">
        <summary>
          {label("填充与轮换", "Fit and slideshow")}
          <span>
            {POSITIONS.find((item) => item.value === position)?.[zh ? "zh" : "en"]} ·{" "}
            {(screen?.managed ?? wall.enabled) ? label("轮换中", "On") : label("轮换已关", "Off")}
          </span>
        </summary>
        <div className="choices">
          {canStep && (
            <>
              <button disabled={busy} onClick={() => step(false)}>
                <LuChevronLeft />
                {label("上一张", "Previous")}
              </button>
              <button disabled={busy} onClick={() => step(true)}>
                <LuChevronRight />
                {label("下一张", "Next")}
              </button>
            </>
          )}
          {!managed && (targeted ? screen?.restore : info?.hasBackup) &&
            (
              <button disabled={busy} onClick={reset}>
                <LuUndo2 />
                {label("恢复原壁纸", "Restore wallpaper")}
              </button>
            )}
          {path && <small dir="auto">{path}</small>}
        </div>
        <div className="pair wallOptions">
          <section className="panel" id="fit-options" tabIndex={-1}>
            <h2>{label("填充方式", "Fit mode")}</h2>
            {multiple && (
              <>
                <p>{label("所有显示器共用 Windows 的填充方式。", "Windows uses one fit mode for all displays.")}</p>
                <button className={cs.link} onClick={() => void openWindowsSettings("personalization")}>
                  {label("打开 Windows 个性化设置", "Open Windows personalization")}
                </button>
              </>
            )}
            {!multiple && wall.enabled && (
              <p>{label("暂停轮换后可调整填充方式", "Pause the slideshow to change fit.")}</p>
            )}
            {!multiple && !wall.enabled && (
              <div className="choices">
                {POSITIONS.map(({ value, zh: cn, en }) => {
                  return (
                    <button
                      key={value}
                      aria-pressed={position === value}
                      disabled={busy || !path}
                      onClick={() => apply(path, value)}
                    >
                      <span className="fitMonitor" data-fit={value} aria-hidden="true">
                        <span style={{ backgroundImage: src ? 'url("' + src + '")' : undefined }} />
                      </span>
                      {label(cn, en)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <section className="panel rotation" id="wall-rotation" tabIndex={-1}>
            <h2>
              {label("壁纸轮换", "Slideshow")}
              <Switch
                checked={wall.enabled}
                aria-label={label("壁纸轮换", "Slideshow")}
                disabled={busy || (!wall.enabled && !collection?.wallpapers.length)}
                onChange={async (enabled) => {
                  setBusy(true);
                  try {
                    setError("");
                    patchWallConfig({ enabled });
                    if (await saveSettingsUntilClean()) await refresh();
                    else {
                      patchWallConfig({ enabled: !enabled });
                      setError(label("无法保存壁纸轮换设置", "Could not save slideshow settings"));
                    }
                  } catch (e) {
                    patchWallConfig({ enabled: !enabled });
                    setError(String(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </h2>
            {samples.length > 0 && (
              <div className="wallStrip">
                {samples.map((url, index) => <img key={index} loading="lazy" decoding="async" src={url} alt="" />)}
              </div>
            )}
            {!collection?.wallpapers.length && (
              <NavLink className={cs.link} to="/resources/wallpaper">
                <LuImages /> {label("添加壁纸或选择合集", "Add wallpapers or choose a collection")}
              </NavLink>
            )}
            {wall.enabled && (
              <div>
                {label("时间间隔", "Interval")}
                <Select
                  disabled={!wall.enabled || busy}
                  value={wall.interval}
                  options={Array.from(new Set([wall.interval, 300, 900, 1800, 3600, 86400])).map((value) => ({
                    value,
                    label: value % 3600 === 0
                      ? value / 3600 + label(" 小时", " h")
                      : value / 60 + label(" 分钟", " min"),
                  }))}
                  onChange={(interval) => patchWallConfig({ interval })}
                />
              </div>
            )}
            <div>
              <NavLink title={label("管理壁纸合集", "Manage collections")} to="/resources/wallpaper">
                {label("来源", "Source")} ›
              </NavLink>
              <WallpaperCollectionSelector
                style={{ width: "60%" }}
                value={wall.defaultCollection}
                disabled={busy}
                onChange={setDefaultWallpaperCollection}
                placeholder={label("选择合集", "Collection")}
              />
            </div>
            {wall.enabled && (
              <>
                <label className="rotationOption">
                  {label("随机轮换", "Shuffle")}
                  <Switch
                    size="small"
                    disabled={busy}
                    checked={wall.randomize}
                    onChange={(randomize) => patchWallConfig({ randomize })}
                  />
                </label>
                <label className="rotationOption">
                  {label("强调色跟随壁纸", "Use wallpaper accent color")}
                  <Switch
                    size="small"
                    disabled={busy}
                    checked={wall.useAccentColor}
                    onChange={(useAccentColor) => patchWallConfig({ useAccentColor })}
                  />
                </label>
              </>
            )}
          </section>
        </div>
      </details>
    </>
  );
}
