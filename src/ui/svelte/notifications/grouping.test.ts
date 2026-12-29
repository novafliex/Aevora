import assert from "node:assert/strict";
import test from "node:test";
import type { AppNotification } from "@seelen-ui/lib/types";
import { groupNotifications } from "./grouping.ts";

function notification(id: number, appUmid: string, appName: string, date: number): AppNotification {
  return {
    id,
    appUmid,
    appName,
    appDescription: appName,
    date,
    content: { visual: { binding: { "@template": "ToastText01", $value: [] } } } as any,
  };
}

test("notifications are grouped per app with newest groups and items first", () => {
  const groups = groupNotifications([
    notification(1, "wechat", "微信", 100),
    notification(2, "mail", "邮件", 300),
    notification(3, "wechat", "微信", 200),
    notification(4, "", "无 UMID", 150),
  ]);
  assert.deepEqual(groups.map((group) => group.appName), ["邮件", "微信", "无 UMID"]);
  assert.deepEqual(groups[1]!.notifications.map((item) => item.id), [3, 1]);
  assert.equal(groups[2]!.key, "无 UMID");
});

test("empty list has no groups", () => {
  assert.deepEqual(groupNotifications([]), []);
});
