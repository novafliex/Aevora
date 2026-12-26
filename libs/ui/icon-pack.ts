// Preserve all icon names while keeping Tauri's embedded file count bounded.
export function iconPack(name: string): string {
  let code = 0;
  for (let i = 0; i < name.length; i++) code = (code * 31 + name.charCodeAt(i)) & 1023;
  return code + ".json";
}

const pending = new Map<string, Promise<Record<string, string>>>();

export async function loadIcon(src: string): Promise<string> {
  const name = /^\/icons\/([a-zA-Z0-9_]+)\.svg$/.exec(src)?.[1];
  if (!name) throw new Error("Invalid built-in icon path");
  const pack = iconPack(name);
  let request = pending.get(pack);
  if (!request) {
    request = fetch("/icons/" + pack).then((response) => {
      if (!response.ok) throw new Error("Unable to fetch icon pack " + pack);
      return response.json();
    }).finally(() => pending.delete(pack));
    pending.set(pack, request);
  }
  const data = await request;
  const svg = data[name];
  if (!Object.hasOwn(data, name) || !svg?.startsWith("<svg")) throw new Error("Missing icon " + name);
  return svg;
}
