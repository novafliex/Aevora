import { Route, Routes } from "react-router";

import { AppsConfiguration } from "./modules/appsConfigurations/infra/infra.tsx";
import { SettingsByMonitor } from "./modules/ByMonitor/infra/index.tsx";
import { DeveloperTools } from "./modules/developer/infra.tsx";
import { Information } from "./modules/extras/infrastructure.tsx";
import { General } from "./modules/general/infra/index.tsx";
import { Security } from "./modules/security/infra.tsx";

import { Appearance } from "./modules/aevora/Appearance.tsx";
import { Components } from "./modules/aevora/Components.tsx";
import { Desktop } from "./modules/aevora/Desktop.tsx";
import { Dock } from "./modules/aevora/Dock.tsx";
import { Interaction } from "./modules/aevora/Interaction.tsx";
import { System } from "./modules/aevora/System.tsx";

import { Layout } from "./components/layout/index.tsx";
import { RoutePath } from "./components/navigation/routes.tsx";
import { ThemeView } from "./modules/resources/Theme/View.tsx";
import { SingleWallpaperView } from "./modules/resources/Wallpapers/View.tsx";
import { WidgetView } from "./modules/resources/Widget/View.tsx";
import { Navigate } from "react-router";

export function Routing() {
  return (
    <Routes>
      <Route Component={Layout}>
        <Route index element={<Navigate to={RoutePath.Desktop} replace />} />

        <Route path={RoutePath.Desktop} Component={Desktop} />
        <Route path={RoutePath.Components} Component={Components} />
        <Route path={RoutePath.Dock} Component={Dock} />
        <Route path={RoutePath.Appearance} Component={Appearance} />
        <Route path={RoutePath.Interaction} Component={Interaction} />
        <Route path={RoutePath.System} Component={System} />

        {/* Legacy paths stay reachable so old links and settings shortcuts do not break. */}
        <Route path={RoutePath.AevoraComponents} element={<Navigate to={RoutePath.Desktop} replace />} />
        <Route path={RoutePath.Common} element={<Navigate to={RoutePath.System} replace />} />
        <Route path={RoutePath.Performance} element={<Navigate to={RoutePath.System} replace />} />
        <Route path={RoutePath.About} element={<Navigate to={RoutePath.System} replace />} />
        <Route path={RoutePath.Shortcuts} element={<Navigate to={RoutePath.Interaction + "#shortcuts"} replace />} />

        <Route path={RoutePath.Resource + "/*"} Component={Appearance} />
        <Route path={RoutePath.General} Component={General} />
        <Route path={RoutePath.Security} Component={Security} />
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
