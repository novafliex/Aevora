/** JS timers above this value are coerced to a near-zero delay by the runtime. */
const MAX_TIMER_MS = 2_147_483_647;
const REQUEST_TIMEOUT_MS = 30_000;

export function pollingDelayMs(seconds: number | null | undefined): number | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(MAX_TIMER_MS, Math.max(1000, Math.ceil(seconds * 1000)));
}

/** Metadata keys become properties on the widget's resolved data object. */
export function isSafeRemoteDataKey(key: string): boolean {
  return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}

interface PollTimer<Handle> {
  schedule(callback: () => void, delay: number): Handle;
  clear(handle: Handle): void;
}

/** One in-flight fetch per data key, repeated only after settlement. Teardown
 * aborts the request, clears all timers, and suppresses late writes. */
export function startRemotePolling<T, Handle>(options: {
  intervalSeconds: number | null | undefined;
  timer: PollTimer<Handle>;
  fetch: (signal: AbortSignal) => Promise<T>;
  onValue: (value: T) => void;
  onError: (error: unknown) => void;
}): () => void {
  const delay = pollingDelayMs(options.intervalSeconds);
  let stopped = false;
  let timer: Handle | null = null;
  let deadline: Handle | null = null;
  let controller: AbortController | null = null;

  async function run(): Promise<void> {
    if (stopped) return;
    timer = null;
    const request = new AbortController();
    controller = request;
    deadline = options.timer.schedule(() => request.abort(), REQUEST_TIMEOUT_MS);
    try {
      const value = await options.fetch(request.signal);
      if (!stopped && !request.signal.aborted) options.onValue(value);
    } catch (error) {
      if (!stopped) options.onError(error);
    } finally {
      if (deadline !== null) options.timer.clear(deadline);
      deadline = null;
      controller = null;
      if (!stopped && delay !== null) {
        timer = options.timer.schedule(() => { void run(); }, delay);
      }
    }
  }

  void run();
  return () => {
    stopped = true;
    if (timer !== null) options.timer.clear(timer);
    if (deadline !== null) options.timer.clear(deadline);
    timer = deadline = null;
    controller?.abort();
  };
}
