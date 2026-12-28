interface TimerDriver<H> {
  now(): number;
  schedule(callback: () => void, delay: number): H;
  clear(handle: H): void;
}
interface Pending {
  value: number;
  sequence: number;
}
interface Slot<H> {
  sequence: number;
  pending: Pending | null;
  active: boolean;
  lastStart: number | null;
  timer: H | null;
}

/** Rate-limit a hardware slider independently per device/monitor. Serialize
 * writes for that target and preserve its last requested value while a slow
 * native operation is still running. No unrelated target loses its trailing update. */
export class KeyedControlWriter<H> {
  #slots = new Map<string, Slot<H>>();
  #disposed = false;

  constructor(
    private readonly interval: number,
    private readonly write: (key: string, value: number) => Promise<void>,
    private readonly onError: (key: string, error: unknown) => void,
    private readonly timer: TimerDriver<H>,
  ) {}

  set(key: string, value: number): void {
    if (this.#disposed || !key || !Number.isFinite(value)) return;
    // Retire inactive targets (e.g. songs and disconnected devices) without
    // introducing a permanent timer. Retain only the current rate-limit window.
    const now = this.timer.now();
    for (const [id, old] of this.#slots) {
      if (!old.active && !old.pending && old.timer === null &&
          old.lastStart !== null && now - old.lastStart >= this.interval) {
        this.#slots.delete(id);
      }
    }
    let slot = this.#slots.get(key);
    if (!slot) {
      slot = { sequence: 0, pending: null, active: false, lastStart: null, timer: null };
      this.#slots.set(key, slot);
    }
    slot.pending = { value, sequence: ++slot.sequence };
    this.#drain(key, slot);
  }

  isPending(key: string): boolean {
    const slot = this.#slots.get(key);
    return !!slot && (slot.active || slot.pending !== null);
  }

  #drain(key: string, slot: Slot<H>): void {
    if (slot.active || slot.timer !== null || !slot.pending) return;
    const now = this.timer.now();
    const wait = this.#disposed || slot.lastStart === null ? 0 : Math.max(0, this.interval - (now - slot.lastStart));
    if (wait > 0) {
      slot.timer = this.timer.schedule(() => {
        slot.timer = null;
        this.#drain(key, slot);
      }, wait);
      return;
    }
    const pending = slot.pending;
    slot.pending = null;
    slot.lastStart = now;
    slot.active = true;
    void this.#send(key, slot, pending);
  }

  async #send(key: string, slot: Slot<H>, pending: Pending): Promise<void> {
    try {
      await this.write(key, pending.value);
    } catch (error) {
      // Do not replace a newer slider action with the result of an older one.
      if (!this.#disposed && slot.sequence === pending.sequence) this.onError(key, error);
      else if (this.#disposed) console.error("Final hardware slider write failed", error);
    } finally {
      slot.active = false;
      this.#drain(key, slot);
      if (this.#disposed && !slot.active && slot.pending === null) this.#slots.delete(key);
    }
  }

  /** The last value is a user action: flush it rather than discard it when a
   * panel closes, but stop scheduling timers and stop publishing UI errors. */
  flushAndDispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const [key, slot] of this.#slots) {
      if (slot.timer !== null) this.timer.clear(slot.timer);
      slot.timer = null;
      this.#drain(key, slot);
      if (!slot.active && slot.pending === null) this.#slots.delete(key);
    }
  }
}

export function createControlWriter(
  interval: number,
  write: (key: string, value: number) => Promise<void>,
  onError: (key: string, error: unknown) => void,
): KeyedControlWriter<ReturnType<typeof setTimeout>> {
  return new KeyedControlWriter(interval, write, onError, {
    now: () => performance.now(),
    schedule: (callback, delay) => setTimeout(callback, delay),
    clear: (handle) => clearTimeout(handle),
  });
}
