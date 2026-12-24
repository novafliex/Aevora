import { Route, Routes } from "react-router";

import { AppsConfiguration } from "./modules/appsConfigurations/infra/infra.tsx";
import { SettingsByMonitor } from "./modules/ByMonitor/infra/index.tsx";
import { DeveloperTools } from "./modules/developer/infra.tsx";
import { Information } from "./modules/extras/infrastructure.tsx";
import { General } from "./modules/general/infra/index.tsx";
import { ResourcesView } from "./modules/resources/infra.tsx";
import { Security } from "./modules/security/infra.tsx";
import { Shortcuts } from "./modules/shortcuts/infrastructure.tsx";

import { Appearance } from "./modules/aevora/Appearance.tsx";
import { Dock } from "./modules/aevora/Dock.tsx";
import { Components } from "./modules/aevora/Components.tsx";
import { System } from "./modules/aevora/System.tsx";
import { Performance } from "./modules/aevora/Performance.tsx";
import { About } from "./modules/aevora/About.tsx";

import { Layout } from "./components/layout/index.tsx";
import { RoutePath } from "./components/navigation/routes.tsx";
import { AevoraComponents } from "./modules/aevoraComponents/index.tsx";
import { ThemeView } from "./modules/resources/Theme/View.tsx";
import { SingleWallpaperView } from "./modules/resources/Wallpapers/View.tsx";
import { WidgetView } from "./modules/resources/Widget/View.tsx";
import { Navigate } from "react-router";

export function Routing() {
  return (
    <Routes>
      <Route Component={Layout}>
        <Route index element={<Navigate to={RoutePath.Resource} replace />} />

        {/* Aevora settings center */}
        <Route path={RoutePath.Resource + "/*"} Component={Appearance} />
        <Route path={RoutePath.AevoraComponents} Component={AevoraComponents} />
        <Route path={RoutePath.Dock} Component={Dock} />
        <Route path={RoutePath.Components} Component={Components} />
        <Route path={RoutePath.System} Component={System} />
        <Route path={RoutePath.Performance} Component={Performance} />
        <Route path={RoutePath.About} Component={About} />

        {/* Legacy Seelen pages kept reachable for compatibility (not in the Aevora sidebar) */}
        <Route path={RoutePath.General} Component={General} />
        <Route path={RoutePath.Security} Component={Security} />
        <Route path={RoutePath.Shortcuts} Component={Shortcuts} />
        <Route path={RoutePath.SettingsByMonitor} Component={SettingsByMonitor} />
        <Route path={RoutePath.SettingsByApplication} Component={AppsConfiguration} />
        <Route path={RoutePath.Extras} Component={Information} />
        <Route path={RoutePath.DevTools} Component={DeveloperTools} />
        <Route path="widget" Component={WidgetView} />
        <Route path="theme" Component={ThemeView} />
        <Route path="wallpaper" Component={SingleWallpaperView} />
      </Route>
    </Routes>
  );
}
