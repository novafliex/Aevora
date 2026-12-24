import { Icon } from "libs/ui/react/components/Icon";
import type React from "react";

export enum RoutePath {
  Home = "/",
  General = "/general",
  Security = "/security",
  Resource = "/resources",
  AevoraComponents = "/aevora_components",
  Shortcuts = "/shortcuts",
  SettingsByMonitor = "/monitors",
  SettingsByApplication = "/specific_apps",
  DevTools = "/developer",
  Extras = "/extras",
  // Aevora settings center (independent information architecture)
  Dock = "/dock",
  Components = "/components",
  Common = "/common",
  System = "/system",
  Performance = "/performance",
  About = "/about",
}

export const RouteIcons: { [key in RoutePath]?: React.ReactNode } = {
  [RoutePath.Home]: <Icon iconName="TbHome" />,
  [RoutePath.General]: <Icon iconName="RiSettings3Fill" />,
  [RoutePath.Security]: <Icon iconName="MdSecurity" />,
  [RoutePath.Resource]: <Icon iconName="IoColorPalette" />,
  [RoutePath.AevoraComponents]: <Icon iconName="IoIosApps" />,
  [RoutePath.SettingsByMonitor]: <Icon iconName="PiMonitorBold" />,
  [RoutePath.SettingsByApplication]: <Icon iconName="IoIosApps" />,
  [RoutePath.Shortcuts]: <Icon iconName="MdLaunch" />,
  [RoutePath.Extras]: <Icon iconName="PiInfoFill" />,
  [RoutePath.DevTools]: <Icon iconName="PiCodeBold" />,
  [RoutePath.Dock]: <Icon iconName="TbApps" />,
  [RoutePath.Components]: <Icon iconName="BiSolidWidget" />,
  [RoutePath.Common]: <Icon iconName="RiSettings3Fill" />,
  [RoutePath.System]: <Icon iconName="RiSettings3Fill" />,
  [RoutePath.Performance]: <Icon iconName="MdSpeed" />,
  [RoutePath.About]: <Icon iconName="PiInfoFill" />,
};
