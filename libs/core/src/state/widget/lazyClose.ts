/** A delayed close must still belong to the hide that scheduled it, including
 * after awaiting the native visibility query. A new show/hide invalidates it.
 */
export async function closeHiddenWindowIfCurrent(
  isCurrent: () => boolean,
  isVisible: () => Promise<boolean>,
  close: () => Promise<void>,
): Promise<void> {
  if (!isCurrent() || await isVisible() || !isCurrent()) return;
  await close();
}

/** Native window operations are asynchronous. Never let a slower old hide
 * finish after a newer show, or a rejected request poison subsequent requests.
 */
export class LatestVisibilityQueue {
  #tail: Promise<void> = Promise.resolve();

  run(isCurrent: () => boolean, operation: () => Promise<void>): Promise<void> {
    const next = this.#tail.then(() => {
      if (isCurrent()) return operation();
    });
    this.#tail = next.catch(() => {});
    return next;
  }
}
