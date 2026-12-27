import { SerialWorkQueue } from "libs/ui/svelte/utils/serialWorkQueue.ts";

const glassWrites = new SerialWorkQueue();
export const flushGlass = () => glassWrites.drain();
export function queueGlass(write: () => Promise<void>) {
  void glassWrites.enqueue(write).catch((error) => console.error("Glass setting write failed", error));
}
