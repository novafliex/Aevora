export function chord(keys: string[]) {
  return keys.map(k => k.trim().toLowerCase().replace(/^control$/, "ctrl").replace(/^meta$/, "win")).sort().join("+");
}

const reserved = new Set([
  "Ctrl Win D", "Ctrl Win F4", "Ctrl Win Left", "Ctrl Win Right", "Win Tab", "Alt Tab", "Alt F4",
  "Ctrl Shift Esc", "Ctrl Alt Delete", "Ctrl Esc", "Win Shift S", "Win Shift Left", "Win Shift Right",
].map(x => chord(x.split(" "))));

export function protectedChord(keys: string[]) {
  const normalized = chord(keys);
  return reserved.has(normalized) || (keys.length === 2 && normalized.split("+").includes("win"));
}

// An empty array disables a binding. Removing its override follows future defaults.
export function withBinding<T>(current: Record<string, T>, id: string, value: T | undefined) {
  const result = { ...current };
  if (value === undefined) delete result[id];
  else result[id] = value;
  return result;
}

export function bindingId(entry: { widgetId: string | null; id: string }) {
  return JSON.stringify([entry.widgetId, entry.id]);
}
