/** Multiple media components in a WebView share the same native/document
 * visibility subscription and release it after the last component unmounts. */
export class ActivitySubscriptions {
  #refs = 0;
  #dispose: (() => void) | null = null;

  constructor(private readonly start: () => () => void) {}

  retain(): () => void {
    if (++this.#refs === 1) {
      try {
        this.#dispose = this.start();
      } catch (error) {
        this.#refs--;
        throw error;
      }
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.#refs === 0) {
        const dispose = this.#dispose;
        this.#dispose = null;
        dispose?.();
      }
    };
  }
}

export function mediaActivityAllowed(documentHidden: boolean, suspended: boolean, widgetVisible: boolean): boolean {
  return widgetVisible && !documentHidden && !suspended;
}
