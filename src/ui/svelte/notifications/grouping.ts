import type { AppNotification } from "@seelen-ui/lib/types";

export interface NotificationGroup {
  key: string;
  appUmid: string;
  appName: string;
  notifications: AppNotification[];
}

/** Group notifications by application, newest group and newest notification first. */
export function groupNotifications(list: AppNotification[]): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>();
  for (const notification of list) {
    const key = notification.appUmid || notification.appName || "unknown";
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        appUmid: notification.appUmid,
        appName: notification.appName || notification.appDescription || "Aevora",
        notifications: [],
      };
      groups.set(key, group);
    }
    group.notifications.push(notification);
  }
  const result = [...groups.values()];
  for (const group of result) {
    group.notifications.sort((a, b) => b.date - a.date);
  }
  result.sort((a, b) => (b.notifications[0]?.date ?? 0) - (a.notifications[0]?.date ?? 0));
  return result;
}
