export function shouldSwitchOutput(id: string, current: string | undefined, busy: boolean): boolean {
  return !!id && id !== current && !busy;
}

/** The UI exposes the previous multimedia default, but not the independent
 * console default. Roll back the changed multimedia role if the console update
 * fails; don't guess the user's previous console routing. */
export async function switchOutputRoles(
  id: string,
  previous: string | undefined,
  setDefault: (id: string, role: "multimedia" | "console") => Promise<void>,
): Promise<void> {
  await setDefault(id, "multimedia");
  try {
    await setDefault(id, "console");
  } catch (error) {
    if (previous) {
      try {
        await setDefault(previous, "multimedia");
      } catch (rollback) {
        throw new AggregateError([error, rollback], `Output device switch and rollback failed: ${String(error)}; ${String(rollback)}`);
      }
    }
    throw error;
  }
}
