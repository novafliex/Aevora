import { localDay, monthDays, objectValue } from "../model.ts";
import { bindEditor, bindStore, initDesktop, onNewDay, readError, readObject } from "../shared.ts";

const widget = await initDesktop("calendar");
const month = document.getElementById("cal-month")!;
const grid = document.getElementById("cal-grid")!;
const input = document.querySelector<HTMLInputElement>("#cal-note")!;
const status = document.querySelector<HTMLButtonElement>("#cal-status")!;
const file = "calendar.json";
let today = new Date();
let selected = today;
let notes: Record<string, string> = {};

function render() {
  const year = selected.getFullYear();
  const view = selected.getMonth();
  month.textContent = `${year}年${view + 1}月`;
  grid.replaceChildren();
  for (const date of monthDays(year, view)) {
    const key = localDay(date);
    const cell = document.createElement("button");
    cell.className = "cal-day";
    cell.classList.toggle("muted", date.getMonth() !== view);
    cell.classList.toggle("weekend", [0, 6].includes(date.getDay()));
    cell.classList.toggle("today", key === localDay(today));
    cell.classList.toggle("has-note", !!notes[key]);
    cell.setAttribute("aria-pressed", String(key === localDay(selected)));
    cell.setAttribute("aria-label", key);
    cell.textContent = String(date.getDate());
    cell.title = notes[key] || key;
    cell.onclick = () => select(date);
    grid.append(cell);
  }
  input.value = notes[localDay(selected)] || "";
  input.placeholder = `${view + 1}月${selected.getDate()}日 · 添加日程`;
  input.setAttribute("aria-label", input.placeholder);
}
function select(date: Date) {
  selected = date;
  render();
}
function shift(delta: number) {
  const next = new Date(selected.getFullYear(), selected.getMonth() + delta, 1);
  next.setDate(Math.min(selected.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  select(next);
}
document.getElementById("cal-prev")!.onclick = () => shift(-1);
document.getElementById("cal-next")!.onclick = () => shift(1);
document.getElementById("cal-today")!.onclick = () => select(new Date());
document.getElementById("cal-weekdays")!.innerHTML = [..."一二三四五六日"].map((day) => `<span>${day}</span>`).join("");

try {
  const data = await readObject(file);
  if (data && (!objectValue(data.notes) || !Object.values(data.notes).every((value) => typeof value === "string"))) {
    throw new Error("Invalid calendar");
  }
  if (data) notes = data.notes as Record<string, string>;
  bindEditor(document.getElementById("calendar-root")!);
  const store = bindStore(file, () => ({ ...data, notes }), status);
  input.oninput = () => {
    const key = localDay(selected);
    if (input.value.trim()) notes[key] = input.value;
    else delete notes[key];
    const cell = grid.querySelector<HTMLElement>('[aria-pressed="true"]')!;
    cell.classList.toggle("has-note", !!notes[key]);
    cell.title = notes[key] || key;
    store.save(350);
  };
  input.onblur = store.flush;
  input.onkeydown = (event) => {
    if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) input.blur();
  };
} catch (error) {
  input.disabled = true;
  readError(status, error);
}
onNewDay(() => {
  const now = new Date();
  if (localDay(now) === localDay(today)) return;
  if (localDay(selected) === localDay(today) && document.activeElement !== input) selected = now;
  today = now;
  render();
});
render();
await widget.ready();
