/** Shared event stream with an explicit lifetime. One native subscription and
 * one initial fetch serve all current consumers; late replies from an old
 * lifetime cannot repopulate a released or restarted scope.
 */
export class ScopedFeed<T> {
  #refs = 0;
  #generation = 0;
  #unsubscribe: (() => void) | null = null;

  constructor(private readonly options: {
    subscribe: (onValue: (value: T) => void) => Promise<() => void>;
    fetch: () => Promise<T>;
    onValue: (value: T) => void;
    onReset: () => void;
    onError: (kind: "subscribe" | "fetch" | "unsubscribe", error: unknown) => void;
  }) {}

  retain(): () => void {
    this.#refs++;
    if (this.#refs === 1) this.#start();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#refs--;
      if (this.#refs === 0) {
        this.#generation++;
        const unsubscribe = this.#unsubscribe;
        this.#unsubscribe = null;
        this.#dispose(unsubscribe);
        this.options.onReset();
      }
    };
  }

  #dispose(unsubscribe: (() => void) | null): void {
    try {
      unsubscribe?.();
    } catch (error) {
      this.options.onError("unsubscribe", error);
    }
  }

  #start(): void {
    const generation = ++this.#generation;
    const current = (): boolean => this.#refs > 0 && generation === this.#generation;
    let receivedEvent = false;
    // Start both tasks without waiting for the WebSocket ack: a slow event
    // connection must not prevent the initial snapshot from rendering.
    void (async () => {
      try {
        const unsubscribe = await this.options.subscribe((value) => {
          if (!current()) return;
          receivedEvent = true;
          this.options.onValue(value);
        });
        if (current()) this.#unsubscribe = unsubscribe;
        else this.#dispose(unsubscribe);
      } catch (error) {
        if (current()) this.options.onError("subscribe", error);
      }
    })();
    void (async () => {
      try {
        const value = await this.options.fetch();
        if (current() && !receivedEvent) this.options.onValue(value);
      } catch (error) {
        if (current() && !receivedEvent) this.options.onError("fetch", error);
      }
    })();
  }
}
