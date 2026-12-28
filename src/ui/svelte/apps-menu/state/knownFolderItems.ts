import type { StartMenuItem } from "@seelen-ui/lib/types";

export function uniqueFolderItems(folders: readonly (readonly string[])[]): StartMenuItem[] {
  const seen = new Set<string>();
  const items: StartMenuItem[] = [];
  for (const paths of folders) {
    for (const path of paths) {
      // Windows paths are case-insensitive; keep the first original path
      // instead of returning duplicate results from overlapping known folders.
      const key = path.replaceAll("\\", "/").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        path,
        umid: null,
        display_name: path.split(/[\\/]/g).pop() || "",
        target: null,
        toast_activator: null,
      });
    }
  }
  return items;
}
