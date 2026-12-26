import { loadIcon } from "../../../icon-pack.ts";
export const svgs = $state<Record<string, string>>({});

export async function fetchSVG(src: string) {
  try {
    if (!svgs[src]) svgs[src] = await loadIcon(src);
  } catch (e) {
    console.error(e);
  }
}
