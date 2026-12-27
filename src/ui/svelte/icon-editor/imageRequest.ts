/** Owns the fetch/image resources for the most recent editor selection. */
export class LatestImageRequest {
  #generation = 0;
  #cleanup: Array<() => void> = [];

  begin(): number {
    this.cancel();
    return this.#generation;
  }

  isCurrent(generation: number): boolean {
    return generation === this.#generation;
  }

  addCleanup(generation: number, cleanup: () => void): void {
    if (this.isCurrent(generation)) this.#cleanup.push(cleanup);
    else cleanup();
  }

  finish(generation: number): boolean {
    if (!this.isCurrent(generation)) return false;
    this.cancel();
    return true;
  }

  cancel(): void {
    this.#generation++;
    for (const cleanup of this.#cleanup.splice(0)) cleanup();
  }
}
