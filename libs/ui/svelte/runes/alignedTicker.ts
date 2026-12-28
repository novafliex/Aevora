interface TimerDriver<Handle> {
  now: () => number;
  schedule: (callback: () => void, delay: number) => Handle;
  clear: (handle: Handle) => void;
}

/** One boundary-aligned timeout, active only while a consumer needs a clock. */
export class AlignedTicker<Handle> {
  #timer: Handle | null = null;
  #generation = 0;

  constructor(private readonly driver: TimerDriver<Handle>, private readonly onTime: (time: number) => void) {}

  start(period: number): void {
    this.stop();
    if (!Number.isFinite(period) || period <= 0) throw new Error("Invalid clock period");
    const generation = this.#generation;
    this.onTime(this.driver.now());
    this.#schedule(period, generation);
  }

  stop(): void {
    this.#generation++;
    if (this.#timer !== null) this.driver.clear(this.#timer);
    this.#timer = null;
  }

  #schedule(period: number, generation: number): void {
    if (generation !== this.#generation) return;
    const delay = period - (this.driver.now() % period);
    this.#timer = this.driver.schedule(() => {
      if (generation !== this.#generation) return;
      this.#timer = null;
      this.onTime(this.driver.now());
      this.#schedule(period, generation);
    }, delay);
  }
}
