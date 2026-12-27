/** Reconcile the newest visibility/radio intent, one native operation at a time.
 * A late start may never terminate a newer scan or leak discovery after hiding. */
export class ScanLifecycle {
  #desired = false;
  #applied = false;
  #running: Promise<void> | null = null;
  #revision = 0;

  constructor(
    private readonly apply: (enabled: boolean) => Promise<void>,
    private readonly changed: (enabled: boolean) => void,
    private readonly onError: (error: unknown) => void,
  ) {}

  setDesired(enabled: boolean): Promise<void> {
    this.#desired = enabled;
    this.#revision++;
    if (!this.#running) {
      this.#running = Promise.resolve().then(() => this.#reconcile());
    }
    return this.#running;
  }

  async #reconcile(): Promise<void> {
    try {
      while (this.#desired !== this.#applied) {
        const target = this.#desired;
        const revision = this.#revision;
        try {
          await this.apply(target);
          this.#applied = target;
          this.changed(target);
        } catch (error) {
          this.onError(error);
          // Avoid a busy retry loop on a hardware failure. A newer request can
          // still be reconciled; future show/hide/radio transitions retry.
          if (revision === this.#revision) return;
        }
      }
    } finally {
      this.#running = null;
    }
  }
}
