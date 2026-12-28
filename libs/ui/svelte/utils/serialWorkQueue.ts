/** A serial queue in which an individual rejection reaches its caller but
 * cannot permanently poison later work. */
export class SerialWorkQueue {
  #tail = Promise.resolve();

  enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(work);
    this.#tail = result.then(() => undefined, () => undefined);
    return result;
  }

  async drain(): Promise<void> {
    let observed: Promise<void>;
    do {
      observed = this.#tail;
      await observed;
    } while (observed !== this.#tail);
  }
}
