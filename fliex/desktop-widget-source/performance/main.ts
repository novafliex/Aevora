import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import type { Core, Memory } from "@seelen-ui/lib/types";
import { cpuSummary, memorySummary } from "../model.ts";
import { initDesktop } from "../shared.ts";

const widget = await initDesktop("performance");
const status = document.getElementById("perf-status")!;
const valid = { cpu: false, mem: false };
const revision = { cpu: 0, mem: 0 };
const updated = { cpu: 0, mem: 0 };

function show(key: "cpu" | "mem", usage: number | undefined, detail: string) {
  updated[key] = Date.now();
  valid[key] = usage != null;
  const value = document.getElementById(`perf-${key}-val`)!;
  const bar = document.getElementById(`perf-${key}-bar`)!;
  const sub = document.getElementById(`perf-${key}-sub`)!;
  value.textContent = usage == null ? "—" : Math.round(usage) + "%";
  bar.style.width = (usage ?? 0).toFixed(1) + "%";
  sub.textContent = detail;
  status.textContent = valid.cpu && valid.mem ? "实时" : valid.cpu || valid.mem ? "部分可用" : "不可用";
}

function updateCores(cores: Core[]) {
  const info = cpuSummary(cores || []);
  const mhz = info?.mhz || 0;
  const speed = mhz > 0 ? " · " + (mhz >= 1000 ? (mhz / 1000).toFixed(1) + " GHz" : Math.round(mhz) + " MHz") : "";
  show("cpu", info?.usage, info ? info.count + " 个逻辑处理器" + speed : "无 CPU 数据");
}

function updateMemory(memory: Memory | null) {
  const info = memorySummary(memory);
  const gb = (n: number) => (n / 1024 ** 3).toFixed(1);
  show("mem", info?.usage, info ? `${gb(info.used)} / ${gb(info.total)} GB` : "无内存数据");
}

// A late response must never replace an event received after the request.
function refresh() {
  if (Date.now() - updated.cpu >= 15000) {
    const token = ++revision.cpu;
    void invoke(SeelenCommand.GetSystemCores).catch(() => []).then((cores) => {
      if (revision.cpu === token) updateCores(cores);
    });
  }
  if (Date.now() - updated.mem >= 15000) {
    const token = ++revision.mem;
    void invoke(SeelenCommand.GetSystemMemory).catch(() => null).then((memory) => {
      if (revision.mem === token) updateMemory(memory);
    });
  }
}
void subscribe(SeelenEvent.SystemCoresChanged, ({ payload }) => {
  revision.cpu++;
  updateCores(payload);
});
void subscribe(SeelenEvent.SystemMemoryChanged, ({ payload }) => {
  revision.mem++;
  updateMemory(payload);
});
refresh();
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
window.setInterval(() => { if (!document.hidden) refresh(); }, 15000);
await widget.ready();
