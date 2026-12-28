/** Serialize persistent snapshots, collapsing rapid edits to the latest value.
 * A failed final write stays pending for an explicit retry. */
export class LatestSaveQueue<T> {
  #pending: { value: T } | null = null;
  #running = false;

  constructor(
    private readonly write: (value: T) => Promise<void>,
    private readonly changed: (state: "saving" | "saved" | "error", error?: unknown) => void,
  ) {}

  submit(value: T): void {
    this.#pending = { value };
    this.retry();
  }

  retry(): void {
    if (this.#running || !this.#pending) return;
    this.#running = true;
    this.changed("saving");
    void this.#drain();
  }

  async #drain(): Promise<void> {
    try {
      while (this.#pending) {
        const current = this.#pending;
        this.#pending = null;
        try {
          await this.write(current.value);
        } catch (error) {
          // A newer edit is more important than retrying an old failed write.
          if (this.#pending) continue;
          this.#pending = current;
          this.changed("error", error);
          return;
        }
      }
      this.changed("saved");
    } finally {
      this.#running = false;
    }
  }
}
