let glassWrites = Promise.resolve();
export const flushGlass = () => glassWrites;
export function queueGlass(write: () => Promise<void>) {
  glassWrites = glassWrites.then(write);
}
