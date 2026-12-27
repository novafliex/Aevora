import { readTodos, type TodoItem } from "../model.ts";
import { bindEditor, bindStore, initDesktop, readError, readObject } from "../shared.ts";

const widget = await initDesktop("todo");
const root = document.getElementById("todo-root")!;
const list = document.getElementById("todo-list")!;
const input = document.querySelector<HTMLInputElement>("#todo-input")!;
const add = document.querySelector<HTMLButtonElement>("#todo-add-btn")!;
const count = document.getElementById("todo-count")!;
const status = document.querySelector<HTMLButtonElement>("#todo-status")!;
const undo = document.querySelector<HTMLButtonElement>("#todo-undo")!;
const file = "todo.json";

function button(label: string, className: string, content: string, click: () => void) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.textContent = content;
  btn.onclick = click;
  return btn;
}

function setup(data: Record<string, unknown> | null) {
  const items = data ? readTodos(data) : [];
  const store = bindStore(file, () => ({ ...data, items }), status);
  status.textContent = data ? "已保存" : "自动保存";
  bindEditor(root);

  const removed: { item: TodoItem; index: number }[] = [];
  function render() {
    list.replaceChildren();
    count.textContent = items.length ? `${items.filter((i) => i.done).length}/${items.length}` : "0 项";
    undo.hidden = !removed.length;
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "todo-empty";
      empty.textContent = "暂无待办，添加一项吧";
      list.append(empty);
      return;
    }
    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = item.done ? "todo-item done" : "todo-item";
      const toggle = () => {
        item.done = !item.done;
        render();
        list.children[index]?.querySelector<HTMLButtonElement>(".todo-check")?.focus({ preventScroll: true });
        store.save();
      };
      const check = button(item.done ? "标记为未完成" : "标记为已完成", "todo-check", item.done ? "✓" : "", toggle);
      check.setAttribute("aria-pressed", String(item.done));
      const text = button(item.text, "todo-text", item.text, toggle);
      const edit = button("编辑待办", "todo-del todo-edit", "✎", () => {
        const field = document.createElement("input");
        field.className = "todo-input";
        field.maxLength = Math.max(240, item.text.length);
        field.value = item.text;
        field.setAttribute("aria-label", "编辑待办内容");
        text.replaceWith(field);
        edit.hidden = true;
        let cancelled = false;
        field.onkeydown = (event) => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape" || event.key === "Enter") {
            event.preventDefault();
            cancelled = event.key === "Escape";
            field.blur();
          }
        };
        field.onblur = () => {
          const next = field.value.trim();
          if (!cancelled && next && next !== item.text) {
            item.text = next;
            text.textContent = text.title = next;
            text.setAttribute("aria-label", next);
            store.save();
          }
          field.replaceWith(text);
          edit.hidden = false;
        };
        field.focus();
        field.select();
        void widget.focus();
      });
      const del = button("删除待办", "todo-del", "×", () => {
        removed.push({ index, item });
        if (removed.length > 20) removed.shift();
        items.splice(index, 1);
        render();
        store.save();
      });
      row.append(check, text, edit, del);
      list.append(row);
    });
  }

  undo.onclick = () => {
    const entry = removed.pop();
    if (!entry) return;
    items.splice(entry.index, 0, entry.item);
    render();
    store.save();
  };
  function addItem() {
    const value = input.value.trim();
    if (!value) return;
    items.push({ id: crypto.randomUUID(), text: value, done: false });
    input.value = "";
    render();
    list.scrollTop = list.scrollHeight;
    store.save();
    input.focus();
  }
  input.onkeydown = (event) => {
    if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      addItem();
    }
  };
  add.onclick = addItem;
  render();
}

try {
  setup(await readObject(file));
} catch (error) {
  input.disabled = add.disabled = true;
  readError(status, error);
}
await widget.ready();
