import { UIColors } from "../../system_state/ui_colors.ts";
import { RuntimeStyleSheet } from "../../utils/DOM.ts";
import { Settings } from "../settings/mod.ts";
import { ThemeList } from "./mod.ts";
import { registerPerformanceStyles } from "../widget/performance.ts";

// Subscribe first: a change during the initial IPC read supersedes its snapshot.
async function watch<T>(
  source: { getAsync(): Promise<T>; onChange(cb: (value: T) => void): Promise<() => void> },
  signal: AbortSignal,
  update: (value: T) => void,
): Promise<void> {
  let received = false;
  const stop = await source.onChange((value) => {
    if (signal.aborted) return;
    received = true;
    update(value);
  });
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  if (received) return;
  const snapshot = await source.getAsync();
  if (!received && !signal.aborted) update(snapshot);
}

/** Keep the widget's active themes and system colors in sync. */
export async function startThemingTool(): Promise<void> {
  const startup = new AbortController();
  let themes: ThemeList;
  let selection: Pick<Settings, "activeThemes" | "byTheme">;
  let selectionKey: string | undefined;
  let ready = false;

  function apply(): void {
    themes.applyToDocument(selection.activeThemes, selection.byTheme);
  }

  try {
    registerPerformanceStyles();
    const dateSheet = new RuntimeStyleSheet("@runtime/date-variables");
    await Promise.all([
      watch(Settings, startup.signal, ({ activeThemes, byTheme }) => {
        // Keep cascade order without retaining the full settings or rebuilding
        // styles for edits to unrelated widgets and inactive themes.
        const entries = activeThemes.map((id) => [id, byTheme[id]] as const);
        const key = JSON.stringify(entries);
        if (key === selectionKey) return;
        selection = { activeThemes, byTheme: Object.fromEntries(entries) };
        selectionKey = key;
        if (ready) apply();
      }),
      watch(ThemeList, startup.signal, (list) => {
        themes = list;
        if (ready) apply();
      }),
      watch(UIColors, startup.signal, (colors) => colors.setAsCssVariables()),
    ]);
    // Apply only once at startup, after system colors, regardless of IPC order.
    apply();
    ready = true;
    startDateCssVariables(dateSheet);
  } catch (error) {
    startup.abort();
    throw error;
  }
}

function startDateCssVariables(sheet: RuntimeStyleSheet): void {
  let timer: number | undefined;
  let lastDate: string | undefined;
  let dayName: string;
  let monthName: string;

  function refresh(): void {
    const now = new Date();
    const locale = navigator.language;
    const date = `${locale}:${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (date !== lastDate) {
      dayName = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(now);
      monthName = new Intl.DateTimeFormat(locale, { month: "long" }).format(now);
      lastDate = date;
    }

    sheet.clear();
    sheet.addVariable("--date-hour", String(now.getHours()));
    sheet.addVariable("--date-minute", String(now.getMinutes()));
    sheet.addVariable("--date-day-name", dayName);
    sheet.addVariable("--date-month-name", monthName);
    sheet.addVariable("--date-day", String(now.getDate()));
    sheet.addVariable("--date-month", String(now.getMonth() + 1));
    sheet.addVariable("--date-year", String(now.getFullYear()));
    sheet.applyToDocument();

    if (!document.hidden) {
      timer = window.setTimeout(refresh, 60_000 - (now.getTime() % 60_000));
    }
  }

  refresh();
  document.addEventListener("visibilitychange", () => {
    window.clearTimeout(timer);
    if (!document.hidden) refresh();
  });
}
