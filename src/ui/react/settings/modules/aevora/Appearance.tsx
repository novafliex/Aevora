import { Modes } from "../../mode.tsx";
import { GlassSection } from "./GlassSection.tsx";
import { ThemeSection } from "./ThemeSection.tsx";
import { useLocation } from "react-router";
import { Colors } from "../general/infra/Colors.tsx";
import { ResourcesView } from "../resources/infra.tsx";

/** Aevora Appearance: accent colors plus the existing theme/wallpaper/icon resources. */
export function Appearance() {
  return (
    <>
      {useLocation().pathname === "/resources" && (
        <>
          <div className="pair">
            <Modes />
            <GlassSection />
          </div>
          <div className="pair appearanceDetails">
            <Colors />
            <ThemeSection />
          </div>
        </>
      )}
      <ResourcesView />
    </>
  );
}
