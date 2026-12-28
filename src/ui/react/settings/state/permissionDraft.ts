export type PermissionDraft<V> = Record<string, Record<string, V | undefined> | undefined>;
interface Edit<V> { widget: string; permission: string; value: V | undefined; token: number }
export interface PermissionWrite<V> { expected: PermissionDraft<V>; permissions: PermissionDraft<V>; edits: Edit<V>[] }

const keyOf = (widget: string, permission: string) => JSON.stringify([widget, permission]);

/** Track user edits independently of server notifications and in-flight writes.
 * In particular, undoing a grant while it is in flight is still a new intent. */
export class PermissionDraftModel<V> {
  #baseline: PermissionDraft<V>;
  #edits = new Map<string, Edit<V>>();
  #active = new Map<string, Edit<V>>();
  #seq = 0;

  constructor(initial: PermissionDraft<V>) {
    this.#baseline = initial;
  }

  get dirty(): boolean { return this.#edits.size > 0; }
  get persisted(): PermissionDraft<V> { return this.#baseline; }

  get value(): PermissionDraft<V> {
    const result: PermissionDraft<V> = Object.create(null);
    for (const [widget, permissions] of Object.entries(this.#baseline)) {
      result[widget] = Object.assign(Object.create(null), permissions);
    }
    for (const {widget, permission, value} of this.#edits.values()) {
      const permissions = result[widget] ?? (result[widget] = Object.create(null));
      if (value === undefined) delete permissions[permission];
      else permissions[permission] = value;
      if (Object.keys(permissions).length === 0) delete result[widget];
    }
    return result;
  }

  set(widget: string, permission: string, value: V | undefined): void {
    const key = keyOf(widget, permission);
    const baseline = this.#baseline[widget]?.[permission];
    const active = this.#active.get(key);
    if (baseline === value && (!active || active.value === value)) {
      this.#edits.delete(key);
    } else {
      this.#edits.set(key, {widget, permission, value, token: ++this.#seq});
    }
  }

  accept(incoming: PermissionDraft<V>): void {
    this.#baseline = incoming;
    for (const [key, edit] of this.#edits) {
      const pendingWrite = this.#active.get(key);
      // A pending older write can still overwrite a user's newer reversal.
      if (pendingWrite && pendingWrite.token !== edit.token && pendingWrite.value !== edit.value) continue;
      if (incoming[edit.widget]?.[edit.permission] === edit.value) this.#edits.delete(key);
    }
  }

  prepare(): PermissionWrite<V> | null {
    if (!this.dirty) return null;
    const edits = [...this.#edits.values()];
    this.#active = new Map(edits.map((edit) => [keyOf(edit.widget,edit.permission),edit]));
    return {expected: this.#baseline, permissions: this.value, edits};
  }

  acknowledge(write: PermissionWrite<V>, actual: PermissionDraft<V>): void {
    for (const edit of write.edits) {
      const key = keyOf(edit.widget, edit.permission);
      if (this.#edits.get(key)?.token === edit.token) this.#edits.delete(key);
    }
    this.#active.clear();
    this.accept(actual);
  }

  fail(): void {
    this.#active.clear();
    this.accept(this.#baseline);
  }

  restore(): void {
    this.#edits.clear();
    // If an earlier change is already being written, restoring the current
    // persisted value is a newer explicit reversal, not an empty draft.
    for (const edit of this.#active.values()) {
      this.set(edit.widget, edit.permission, this.#baseline[edit.widget]?.[edit.permission]);
    }
  }
}
