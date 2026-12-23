/**
 * Pure launch/activation decisions shared by the Tauri platform and the browser harness.
 * No Tauri imports here so these helpers can be unit-tested with plain Node.
 */
import type { WorkspaceItem } from "./model.ts";

export interface LaunchWindow {
  id: unknown;
  appName: string;
  title: string;
  umid?: string | null;
  processPath?: string | null;
  lastForegroundAt: number;
  isIconic?: boolean;
  isFullscreen?: boolean;
  monitor?: unknown;
  [key: string]: unknown;
}

export type LaunchSpec =
  | { kind: "open"; target: string }
  | { kind: "run"; program: string; args: string | null; workingDir: string | null };

export const LAUNCH_LOCK_MS = 15_000;

export function cleanPath(value: string): string {
  return value.trim().replace(/^"(.*)"$/, "$1");
}

export function baseName(value: string | null | undefined): string {
  if (!value) return "";
  const cleaned = cleanPath(value).replace(/[\\/]+$/, "");
  return (cleaned.split(/[\\/]/).pop() || "").toLowerCase();
}

export function umidFromAppsFolder(target: string): string | null {
  const match = /^shell:AppsFolder\\(.+)$/i.exec(target.trim());
  return match ? match[1].toLowerCase() : null;
}

/** Returns true when a window belongs to the configured application shortcut. */
export function windowMatchesItem(item: WorkspaceItem, window: LaunchWindow): boolean {
  if (item.type !== "application") return false;
  const target = item.target.trim();
  const targetUmid = umidFromAppsFolder(target);
  const windowUmid = (window.umid || "").toLowerCase();
  if (targetUmid) {
    // A packaged app identity is explicit; never fall back to a loose name match.
    return !!windowUmid && targetUmid === windowUmid;
  }

  const targetBase = baseName(target);
  const windowBase = baseName(window.processPath);
  if (targetBase && !targetBase.startsWith("shell:") && windowBase && targetBase === windowBase) {
    return true;
  }
  if (targetBase.endsWith(".lnk") && windowBase) {
    // A .lnk may point to an executable with the same display name; match by executable stem.
    const stem = targetBase.replace(/\.lnk$/i, "");
    if (stem && windowBase.replace(/\.exe$/i, "") === stem) return true;
  }
  const name = item.name.trim().toLowerCase();
  if (name && window.appName && window.appName.trim().toLowerCase() === name) return true;
  return false;
}

export function matchingWindows(
  item: WorkspaceItem,
  windows: readonly LaunchWindow[],
): LaunchWindow[] {
  return windows
    .filter((window) => windowMatchesItem(item, window))
    .toSorted((a, b) => (b.lastForegroundAt || 0) - (a.lastForegroundAt || 0));
}

export function quoteForCmd(value: string): string {
  // `cmd /k "..."` uses outer quotes; double embedded quotes for cmd's parsing rules.
  return value.replaceAll('"', '""');
}

/** What to do when no existing window was found. */
export function buildLaunchSpec(item: WorkspaceItem): LaunchSpec {
  const workingDir = item.workingDir.trim() || null;
  if (item.type === "folder" || item.type === "file" || item.type === "url") {
    return { kind: "open", target: item.target.trim() };
  }
  if (item.type === "command") {
    const command = item.target.trim();
    return {
      kind: "run",
      program: "cmd.exe",
      args: `/c start "" cmd /k "${quoteForCmd(command)}"`,
      workingDir,
    };
  }
  return {
    kind: "run",
    program: item.target.trim(),
    args: item.args.trim() ? item.args.trim() : null,
    workingDir,
  };
}

/** Key for the pending-launch lock; folders/files/URLs do not need one. */
export function launchLockKey(item: WorkspaceItem): string | null {
  if (item.type !== "application" && item.type !== "command") return null;
  return `${item.type}:${item.target.trim().toLowerCase()}|${item.args.trim()}`;
}
