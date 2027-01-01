interface WindowIdentity {
  umid: string | null;
  process: { path: string | null };
}

export function executableName(path: string | null): string {
  return path?.replaceAll("\\", "/").split("/").pop()?.toLowerCase() ?? "";
}

/**
 * A window maps to a media session only when that mapping is unambiguous.
 * Several browser tabs/profiles can expose sessions with the same app id; never
 * guess the first one or the system default, and never match by window title.
 */
export function matchingSession<T extends { umid: string }>(window: WindowIdentity, sessions: T[]): T | undefined {
  if (window.umid) {
    const umid = window.umid.toLowerCase();
    const exact = sessions.filter((session) => session.umid.toLowerCase() === umid);
    if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  }
  const exe = executableName(window.process.path);
  if (!exe.endsWith(".exe")) return undefined;
  const matches = sessions.filter((session) => executableName(session.umid) === exe);
  return matches.length === 1 ? matches[0] : undefined;
}
