import { IconPackManager } from "@seelen-ui/lib";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { LuFile, LuFolderOpen, LuGlobe } from "react-icons/lu";
import type { WorkspaceEntry } from "./workspaceEntries.ts";

const pendingIconRequests = new Map<string, Promise<void>>();

function requestIcon(entry: WorkspaceEntry) {
  const path = entry.iconPath || entry.target;
  if (!path) return;
  const key = `${entry.umid ?? ""}|${path}`;
  if (pendingIconRequests.has(key)) return;
  const pending = IconPackManager.requestIconExtraction({ path, umid: entry.umid }).catch(() => undefined);
  pendingIconRequests.set(key, pending);
  void pending.finally(() => {
    if (pendingIconRequests.get(key) === pending) pendingIconRequests.delete(key);
  });
}

export function WorkspaceEntryIcon({ entry, icons }: { entry: WorkspaceEntry; icons?: IconPackManager }) {
  const icon = icons?.getIcon({ path: entry.iconPath || entry.target, umid: entry.umid });
  const src = entry.iconPath && /\.(ico|png|jpe?g)$/i.test(entry.iconPath)
    ? convertFileSrc(entry.iconPath)
    : icon?.base || icon?.light || icon?.dark;
  useEffect(() => {
    if (icons && !src && entry.type === "app") requestIcon(entry);
  }, [icons, src, entry.type, entry.iconPath, entry.target, entry.umid]);
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) {
    return <img alt="" src={src} width={24} height={24} draggable={false} onError={() => setFailed(src)} />;
  }
  if (entry.type === "url") return <LuGlobe size={22} aria-hidden="true" />;
  if (entry.type === "folder") return <LuFolderOpen size={22} aria-hidden="true" />;
  return entry.type === "file"
    ? <LuFile size={22} aria-hidden="true" />
    : <span aria-hidden="true">{(entry.name || "?").slice(0, 1)}</span>;
}
