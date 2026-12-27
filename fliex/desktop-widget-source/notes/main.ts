import { bindEditor, bindStore, initDesktop, readError, readObject } from "../shared.ts";

const widget = await initDesktop("notes");
const title = document.querySelector<HTMLInputElement>("#note-title")!;
const body = document.querySelector<HTMLTextAreaElement>("#note-body")!;
const status = document.querySelector<HTMLButtonElement>("#note-status")!;
const root = document.getElementById("notes-root")!;
const file = "notes.json";

try {
  const data = await readObject(file);
  if (data && (typeof data.body !== "string" || (data.title != null && typeof data.title !== "string"))) {
    throw new Error("Invalid note");
  }
  title.value = String(data?.title ?? "便签");
  body.value = String(data?.body ?? "");
  status.textContent = data ? "已保存" : "自动保存";
  const store = bindStore(file, () => ({ ...data, title: title.value, body: body.value }), status);
  bindEditor(root);
  for (const input of [title, body]) {
    input.addEventListener("input", () => store.save(350));
    input.addEventListener("blur", store.flush);
  }
  root.addEventListener("keydown", (event) => {
    if (event.ctrlKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void store.flush();
    }
  });
} catch (error) {
  title.readOnly = body.readOnly = true;
  readError(status, error);
}
await widget.ready();
