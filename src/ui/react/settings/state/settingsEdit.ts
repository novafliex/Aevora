function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Settings are JSON values; compare recursively without relying on key order. */
function isEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => isEqual(value, right[index]));
  }
  if (!isObject(left) || !isObject(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && isEqual(left[key], right[key]));
}

/** Reapply only edits between two drafts onto a new baseline. Arrays are
 * atomic (their ordering is meaningful). Null-prototype maps avoid interpreting
 * user resource IDs as prototype setters. */
export function applyLocalEdits<T>(base: unknown, edited: unknown, target: T): T {
  if (isEqual(base, edited)) return target;
  if (!isObject(base) || !isObject(edited) || !isObject(target)) return edited as T;

  const result: Record<string, unknown> = Object.assign(Object.create(null), target);
  for (const key of new Set([...Object.keys(base), ...Object.keys(edited)])) {
    const had = Object.hasOwn(base, key);
    const has = Object.hasOwn(edited, key);
    if (had === has && isEqual(base[key], edited[key])) continue;
    if (!has) delete result[key];
    else if (!had || !Object.hasOwn(target, key)) result[key] = edited[key];
    else result[key] = applyLocalEdits(base[key], edited[key], target[key]);
  }
  return result as T;
}
