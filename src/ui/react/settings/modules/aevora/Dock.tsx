import type { WidgetId } from "@seelen-ui/lib/types";
import { SeelenWegSettings } from "../resources/Widget/seelenweg/infra.tsx";
import { WidgetConfiguration } from "../resources/Widget/View.tsx";

/** Aevora Dock settings, reusing the existing dock configuration components. */
export function Dock() {
  return (
    <WidgetConfiguration widgetId={"@seelen/weg" as WidgetId}>
      <SeelenWegSettings />
    </WidgetConfiguration>
  );
}
