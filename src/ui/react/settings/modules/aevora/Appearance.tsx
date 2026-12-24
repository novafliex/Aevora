import { Colors } from "../general/infra/Colors.tsx";
import { ResourcesView } from "../resources/infra.tsx";

/** Aevora Appearance: accent colors plus the existing theme/wallpaper/icon resources. */
export function Appearance() {
  return (
    <>
      <Colors />
      <ResourcesView />
    </>
  );
}
