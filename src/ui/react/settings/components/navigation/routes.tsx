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
  // Aevora settings center (unified information architecture)
  Desktop = "/desktop",
  Dock = "/dock",
  Components = "/components",
  Appearance = "/appearance",
  Interaction = "/interaction",
  System = "/system",
  Common = "/common",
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
  [RoutePath.Desktop]: <Icon iconName="TbHome" />,
  [RoutePath.Dock]: <Icon iconName="TbApps" />,
  [RoutePath.Components]: <Icon iconName="BiSolidWidget" />,
  [RoutePath.Appearance]: <Icon iconName="IoColorPalette" />,
  [RoutePath.Interaction]: <Icon iconName="MdLaunch" />,
  [RoutePath.Common]: <Icon iconName="RiSettings3Fill" />,
  [RoutePath.System]: <Icon iconName="RiSettings3Fill" />,
  [RoutePath.Performance]: <Icon iconName="MdSpeed" />,
  [RoutePath.About]: <Icon iconName="PiInfoFill" />,
};
