import { dockGeometry } from "./dockGeometry.ts";
import { appearance } from "../../state/appearance.ts";
import { IconPackManager, invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { MediaPlayer, UserAppWindow, WegItems } from "@seelen-ui/lib/types";
import { chooseSource, loadPrefs, preferenceEvent, type MusicPrefs } from "libs/ui/music/policy";
import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import cs from "./aevora.module.css";

interface PreviewProps {
  side: string;
  vertical: boolean;
  size: number;
  gap: number;
  padding: number;
  enabled: boolean;
  compact?: boolean;
}

export function DockPreview({ side, vertical, size, gap, padding = 0, enabled, compact = false }: PreviewProps) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const [items, setItems] = useState<WegItems>();
  const [windows, setWindows] = useState<UserAppWindow[]>([]);
  const [sessions, setSessions] = useState<MediaPlayer[]>([]);
  const [icons, setIcons] = useState<IconPackManager>();
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState(loadPrefs);
  const [wallpaper, setWallpaper] = useState("");

  useEffect(() => {
    if (compact || !enabled) return;
    let disposed = false;
    // Real wallpaper behind the capsules keeps the preview faithful to the live desktop.
    void invoke(SeelenCommand.AevoraWallpaperGet).then((raw: string) => {
      try {
        const parsed = JSON.parse(raw) as { path?: string };
        if (!disposed && parsed.path) setWallpaper(convertFileSrc(parsed.path));
      } catch {
        // Windows may be using a solid color or the wallpaper path may be unavailable.
      }
    }).catch(() => {});
    return () => {
      disposed = true;
    };
  }, [compact, enabled]);

  useEffect(() => {
    if (!enabled) return;
    setError("");
    setPrefs(loadPrefs());
    let disposed = false;
    const release: Array<() => void> = [];
    function fail(reason: unknown) {
      if (!disposed) setError(String(reason));
    }
    async function watch<T>(
      listen: (receive: (data: T) => void) => Promise<() => void>,
      read: () => Promise<T>,
      set: (data: T) => void,
    ) {
      let received = false;
      const stop = await listen((payload) => {
        received = true;
        if (!disposed) set(payload);
      });
      if (disposed) return stop();
      release.push(stop);
      const initial = await read();
      if (!disposed && !received) set(initial);
    }
    void watch<WegItems>(
      (receive) => subscribe(SeelenEvent.WegItemsChanged, ({ payload }) => receive(payload)),
      () => invoke(SeelenCommand.StateGetWegItems), setItems,
    ).catch(fail);
    void watch<UserAppWindow[]>(
      (receive) => subscribe(SeelenEvent.UserAppWindowsChanged, ({ payload }) => receive(payload)),
      () => invoke(SeelenCommand.GetUserAppWindows), setWindows,
    ).catch(fail);
    if (!compact) void watch<MediaPlayer[]>(
      (receive) => subscribe(SeelenEvent.MediaSessions, ({ payload }) => receive(payload)),
      () => invoke(SeelenCommand.GetMediaSessions), setSessions,
    ).catch(fail);
    if (!compact) void listen<MusicPrefs>(preferenceEvent, ({ payload }) => {
      if (!disposed) setPrefs(payload);
    }).then((stop) => {
      if (disposed) stop();
      else release.push(stop);
    }).catch(fail);
    void IconPackManager.create().then((manager) => {
      if (!disposed) setIcons(manager);
    }).catch(fail);
    return () => {
      disposed = true;
      release.forEach((stop) => stop());
    };
  }, [enabled, compact]);

  const entries = enabled && items ? [...items.left, ...items.center, ...items.right] : [];
  const apps = entries.filter((item) => item.type === "AppOrFile");
  const hasMedia = entries.some((entry) => entry.type === "Media");
  const media = hasMedia && !compact && !prefs.hidden && chooseSource(sessions, prefs);
  const frame = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailable(Math.floor(entry.contentRect.width));
    });
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const showMedia = hasMedia && !prefs.hidden && !compact;
  const mediaWidth = showMedia ? Math.min(appearance.value.media.width, Math.max(120, (available || 320) * 0.65)) : 0;
  const { visible: limit, scale } = dockGeometry(
    size, gap, padding, apps.length, vertical, compact, available || 320,
    mediaWidth,
  );

  const dark = document.documentElement.dataset.aevoraTheme === "dark";
  return (
    <div ref={frame} className={cs.dockPreviewScene} data-side={side.toLowerCase()}
      data-compact={compact} style={{ "--preview-scale": String(scale) }}>
      {!compact && enabled && wallpaper && (
        <img className={cs.dockWallpaper} src={wallpaper} alt="" decoding="async" onError={() => setWallpaper("")} />
      )}
      {enabled && error && <span role="alert" className={cs.errorText}>{error}</span>}
      {enabled && apps.length > 0 && (
        <div className={cs.dockPreviewApps} style={{ flexDirection: vertical ? "column" : "row", gap: gap * scale, padding: padding * scale }}>
          {apps.slice(0, limit).map((item) => {
            const icon = icons?.getIcon({ path: item.relaunch?.icon || item.path, umid: item.umid });
            const src = (dark ? icon?.dark : icon?.light) || icon?.base;
            const running = windows.some((win) => item.umid
              ? win.umid === item.umid
              : !!item.path && win.process.path?.toLowerCase() === item.path.toLowerCase());
            return (
              <span key={item.id} className={cs.dockPreviewIcon} title={item.displayName} aria-label={item.displayName} role="img"
                data-running={running} style={{ width: size * scale, height: size * scale }}>
                {src ? <img src={src} alt={item.displayName} /> : item.displayName.slice(0, 1)}
              </span>
            );
          })}
        </div>
      )}
      {enabled && showMedia && (
        <div className={cs.dockPreviewMedia} style={media ? { width: mediaWidth * scale } : { maxWidth: mediaWidth * scale }}>
          {media ? <>
            <strong>{media.title}</strong>
            <small>{media.author}</small>
          </> : <small>{zh ? "无媒体会话" : "No media session"}</small>}
        </div>
      )}
      {!compact && (!enabled || !error && !apps.length && !showMedia) && (
        <span className={cs.dockPreviewStatus}>{!enabled ? (zh ? "Dock 已关闭" : "Dock disabled") :
          items ? (zh ? "暂无应用或媒体会话" : "No apps or media session") : (zh ? "正在读取…" : "Loading…")}</span>
      )}
      {!compact && enabled && <span className={cs.dockPreviewHint}>
        {apps.length > limit && "+" + (apps.length - limit) + " · "}
        {zh ? "图标" : "Size"} {size}px · {zh ? "间距" : "Gap"} {gap}px · {zh ? "内边距" : "Padding"} {padding}px
      </span>}
    </div>
  );
}
