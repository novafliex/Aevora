import { Icon } from "libs/ui/react/components/Icon/index.tsx";
import { memo, useState } from "react";
import { NavLink, useLocation } from "react-router";

import { cx } from "../../modules/shared/utils/app.ts";

import { RouteIcons, RoutePath } from "./routes.tsx";
import cs from "./index.module.css";

const NAV_ITEMS: { route: RoutePath; zh: string; en: string }[] = [
  { route: RoutePath.Resource, zh: "外观", en: "Appearance" },
  { route: RoutePath.AevoraComponents, zh: "桌面", en: "Desktop" },
  { route: RoutePath.Dock, zh: "Dock", en: "Dock" },
  { route: RoutePath.Components, zh: "组件", en: "Components" },
  { route: RoutePath.System, zh: "系统", en: "System" },
  { route: RoutePath.Performance, zh: "性能", en: "Performance" },
  { route: RoutePath.About, zh: "关于", en: "About" },
];

export const Navigation = memo(() => {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const zh = navigator.language.startsWith("zh");

  return (
    <div
      className={cx(cs.navigation, {
        [cs.collapsed!]: collapsed,
      })}
    >
      <div className={cs.header} onClick={() => setCollapsed(!collapsed)}>
        <img src="./logo.svg" />
        <h1>Aevora</h1>
        <Icon className={cs.chevron} iconName="FaChevronLeft" />
      </div>

      <div className={cs.body}>
        <div className={cs.group}>
          {NAV_ITEMS.map(({ route, zh: zhLabel, en }) => (
            <Item
              key={route}
              route={route}
              isActive={location.pathname.startsWith(route)}
              collapsed={collapsed}
              label={zh ? zhLabel : en}
              icon={RouteIcons[route]}
            />
          ))}
        </div>
      </div>
    </div>
  );
});

interface ItemProps {
  route: string;
  isActive: boolean;
  collapsed: boolean;
  icon?: React.ReactNode;
  label: React.ReactNode;
  badge?: boolean;
}

const Item = ({ route, icon, label, isActive, collapsed, badge }: ItemProps) => {
  return (
    <NavLink
      to={route}
      className={cx(cs.item, {
        [cs.active!]: isActive,
      })}
      title={collapsed ? (label as string) : undefined}
    >
      <div className={cs.iconWrapper}>
        {icon}
        {badge && <span className={cs.badge} />}
      </div>
      <span className={cs.label}>{label}</span>
    </NavLink>
  );
};
