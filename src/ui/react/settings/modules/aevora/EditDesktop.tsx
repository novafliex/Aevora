import { invoke } from "@seelen-ui/lib";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { message } from "antd";
import { useState } from "react";
import { LuSquarePen, LuArrowUpRight } from "react-icons/lu";

import { saveSettingsUntilClean } from "../../state/mod.ts";

export function EditDesktop({ zh }: { zh: boolean }) {
  const [busy, setBusy] = useState(false);
  const label = (cn: string, en: string) => zh ? cn : en;
  async function startEdit() {
    setBusy(true);

    try {
      if (!(await saveSettingsUntilClean())) {
        message.error(label("请先重试保存设置，再编辑桌面。", "Retry saving settings before editing."));
        setBusy(false);
        return;
      }
      await (invoke as any)("aevora_desktop_edit_start");
      await getCurrentWebviewWindow().close();
    } catch (e) {
      message.error(String(e));
      setBusy(false);
    }
  }

  return (
    <button className="editDesktop" type="button" disabled={busy} onClick={() => void startEdit()}>
      <LuSquarePen />
      {busy ? label("正在打开…", "Opening…") : label("编辑桌面", "Edit desktop")}<LuArrowUpRight />
    </button>
  );
}
