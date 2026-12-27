import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { WidgetId, WidgetPerm, WidgetPermState } from "@seelen-ui/lib/types";
import { batch, computed, signal } from "@preact/signals";
import { PermissionDraftModel, type PermissionDraft } from "./permissionDraft.ts";

export type WidgetPermissions = { [key in WidgetId]?: { [key in WidgetPerm]?: WidgetPermState } };

const initial = await invoke(SeelenCommand.GetWidgetPermissions);
const model = new PermissionDraftModel<WidgetPermState>(initial as PermissionDraft<WidgetPermState>);
export const widgetPermissions = signal<WidgetPermissions>(initial);
const dirty = signal(false);
export const permissionEditRevision = signal(0);
let revision = 0;

function publishPermissions() {
  batch(() => {
    widgetPermissions.value = model.value as WidgetPermissions;
    dirty.value = model.dirty;
  });
}

subscribe(SeelenEvent.WidgetPermissionsChanged, ({ payload }) => {
  revision++;
  model.accept(payload as PermissionDraft<WidgetPermState>);
  publishPermissions();
});

export const hasPermissionsChanges = computed(() => dirty.value);

export function setWidgetPermission(widgetId: WidgetId, perm: WidgetPerm, state: WidgetPermState) {
  model.set(widgetId, perm, state);
  publishPermissions();
  permissionEditRevision.value++;
}

export async function savePermissions() {
  // Refresh unrelated decisions, then write only if this baseline is still current.
  const beforeRead = revision;
  const fresh = await invoke(SeelenCommand.GetWidgetPermissions);
  if (revision === beforeRead) model.accept(fresh as PermissionDraft<WidgetPermState>);
  const write = model.prepare();
  publishPermissions();
  if (!write) return;

  const beforeWrite = revision;
  try {
    await invoke(SeelenCommand.SetWidgetPermissionsIfUnchanged, {
      expected: write.expected as WidgetPermissions,
      permissions: write.permissions as WidgetPermissions,
    });
  } catch (error) {
    model.fail();
    publishPermissions();
    throw error;
  }

  // If the server removed an uninstalled identity or another prompt changed
  // unrelated permissions, acknowledge the authoritative state, not an
  // optimistic copy of the outgoing map.
  let actual = revision === beforeWrite ? write.permissions : model.persisted;
  const beforeRefresh = revision;
  try {
    const fresh = await invoke(SeelenCommand.GetWidgetPermissions);
    actual = revision === beforeRefresh ? fresh as PermissionDraft<WidgetPermState> : model.persisted;
  } catch (error) {
    console.error("Failed to refresh saved widget permissions", error);
  }
  model.acknowledge(write, actual);
  publishPermissions();
}

export function restorePermissionsToLastSaved() {
  model.restore();
  publishPermissions();
  permissionEditRevision.value++;
}
