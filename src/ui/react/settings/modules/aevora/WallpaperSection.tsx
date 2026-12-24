import { convertFileSrc } from "@tauri-apps/api/core";
import { invoke } from "@seelen-ui/lib";
import { dialog } from "@seelen-ui/lib/tauri";
import { Button, Select } from "antd";
import { useEffect, useState } from "react";

import { SettingsGroup, SettingsOption, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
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

  async function refresh() {
    try {
      const raw = await call("aevora_wallpaper_get");
      const parsed = JSON.parse(String(raw)) as WallpaperInfo;
      setInfo(parsed);
      if (parsed.error) setError(parsed.error);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function apply(path: string, position: string) {
    setBusy(true);
    setError("");
    try {
      await call("aevora_wallpaper_set", { path, position });
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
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

  async function reset() {
    setBusy(true);
    setError("");
    try {
      await call("aevora_wallpaper_reset");
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const position = info?.position || "fill";

  return (
    <SettingsGroup>
      <SettingsSubGroup label={label("壁纸", "Wallpaper")}>
        {info?.path && (
          <div className={cs.wallpaperPreviewWrap}>
            <img
              className={cs.wallpaperPreview}
              src={convertFileSrc(info.path)}
              style={{ objectFit: fitStyle(position) }}
              alt=""
            />
            <div className={cs.wallpaperMeta} title={info.path}>
              <span>{baseName(info.path)}</span>
              <span className={cs.wallpaperPath}>{info.path}</span>
            </div>
          </div>
        )}
        <SettingsOption
          label={label("本地图片", "Local image")}
          description={label("选择图片后立即应用到 Windows 桌面壁纸。", "Picked images apply to the Windows desktop wallpaper immediately.")}
          action={
            <Button size="small" loading={busy} onClick={() => void choose()}>
              {label("选择图片", "Choose image")}
            </Button>
          }
        />
        <SettingsOption
          label={label("填充方式", "Fill mode")}
          action={
            <Select
              size="small"
              style={{ width: 130 }}
              value={position}
              options={POSITIONS.map((item) => ({ value: item.value, label: zh ? item.zh : item.en }))}
              disabled={busy || !info?.path}
              onChange={(value) => info?.path && void apply(info.path, value)}
            />
          }
        />
        <SettingsOption
          label={label("恢复默认", "Restore default")}
          description={
            info?.hasBackup && info.backupPath
              ? label(`备份：${baseName(info.backupPath)}`, `Backup: ${baseName(info.backupPath)}`)
              : label("尚未修改过壁纸", "Wallpaper has not been changed by Aevora")
          }
          action={
            <Button size="small" disabled={busy || !info?.hasBackup} onClick={() => void reset()}>
              {label("恢复默认", "Restore")}
            </Button>
          }
        />
        {error && <div className={cs.errorText}>{error}</div>}
      </SettingsSubGroup>
    </SettingsGroup>
  );
}
