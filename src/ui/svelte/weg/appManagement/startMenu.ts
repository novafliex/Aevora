import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { StartMenuItem } from "@seelen-ui/lib/types";

let snapshot: StartMenuItem[] | null = null;
let initialRequest: Promise<StartMenuItem[]> | null = null;
let listening: Promise<void> | null = null;
const observers = new Set<(items: StartMenuItem[]) => void>();

function setSnapshot(items: StartMenuItem[]): void {
  snapshot = items;
  for (const observer of observers) {
    try {
      observer(items);
    } catch (error) {
      console.error("Failed to update a Dock shortcut observer", error);
    }
  }
}

/** Share one initial lookup. A later backend event wins over a delayed initial response. */
export function getStartMenuItems(): Promise<StartMenuItem[]> {
  if (snapshot !== null) return Promise.resolve(snapshot);
  if (!initialRequest) {
    initialRequest = invoke(SeelenCommand.GetStartMenuItems).then((items) => {
      if (snapshot === null) setSnapshot(items);
      return snapshot ?? items;
    }).catch((error) => {
      console.error("Failed to read the Start Menu, shortcuts will not be resolved", error);
      return snapshot ?? [];
    }).finally(() => {
      initialRequest = null;
    });
  }
  return initialRequest;
}

/** All Dock identity consumers share one event-driven shortcut cache. */
export function watchStartMenuItems(observer: (items: StartMenuItem[]) => void): () => void {
  observers.add(observer);
  if (!listening) {
    listening = subscribe(SeelenEvent.StartMenuItemsChanged, ({ payload }) => setSnapshot(payload)).then(() => {}).catch((error) => {
      listening = null;
      console.error("Failed to subscribe to Start Menu changes", error);
    });
  }
  if (snapshot !== null) observer(snapshot);
  else {
    // Register the event subscription before fetching the initial snapshot so
    // a shortcut change in the startup gap cannot go unnoticed.
    void listening.then(() => getStartMenuItems());
  }
  return () => { observers.delete(observer); };
}
