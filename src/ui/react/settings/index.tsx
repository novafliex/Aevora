import { getRootContainer } from "libs/ui/react/utils/index.ts";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { HashRouter } from "react-router";
import { Widget } from "@seelen-ui/lib";
import { LogicalSize } from "@seelen-ui/lib/tauri";

import { App } from "./app.tsx";
import { onboardingOpen } from "./state/appearance.ts";

import i18n from "./i18n/index.ts";

import "./styles/design-tokens.css";
import "./styles/variables.css";
import "@seelen-ui/lib/styles/reset.css";
import "./styles/global.css";
import "./styles/RichText.css";

const { window } = Widget.self;

await Promise.all([
  window.setDecorations(false),
  window.setResizable(true),
  window.setSizeConstraints({ minWidth: 600, minHeight: 400 }),
  window.setSize(
    new LogicalSize(
      Math.min(1160, Math.floor(screen.availWidth * .94)),
      Math.min(740, Math.floor(screen.availHeight * .92)),
    ),
  ),
]);
await window.center();

await Widget.self.init({ useThemes: false });
await Widget.self.show();

function openRoute(route: string) {
  // HashRouter owns the first `#`; an extra anchor such as
  // `/components#component-library` must not be written into the hash path.
  const [rawPath = "", anchor = ""] = route.split("#");
  const path = `#${rawPath.replace(/^#/, "")}`;
  try {
    if (anchor) sessionStorage.setItem("aevora.routeAnchor", anchor);
    else sessionStorage.removeItem("aevora.routeAnchor");
  } catch {
    // sessionStorage is only a fallback for a freshly opened window.
  }
  globalThis.location.hash = path;
  globalThis.dispatchEvent(new CustomEvent("aevora:navigate-route", { detail: { path, anchor } }));
}

Widget.self.onTrigger((payload) => {
  if (payload.customArgs?.["firstRunGuide"] === true) onboardingOpen.value = true;
  window.unminimize();
  window.setFocus();
  const route = payload.customArgs?.["route"] as string | undefined;
  if (route) openRoute(route);
});

const container = getRootContainer();
createRoot(container).render(
  <I18nextProvider i18n={i18n}>
    <HashRouter>
      <App />
    </HashRouter>
  </I18nextProvider>,
);
