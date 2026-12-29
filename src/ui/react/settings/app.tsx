import { useDarkMode } from "libs/ui/react/utils/styling.ts";
import { ConfigProvider, theme } from "antd";
import { useEffect } from "react";
import { Widget } from "@seelen-ui/lib";

import { Routing } from "./router.tsx";
import { ThumbnailGeneratorModal } from "./components/ThumbnailGeneratorModal/index.tsx";
import { WelcomeModal } from "./components/WelcomeModal/infra.tsx";
import { appearance, applyLocalAppearance, loadAppearance } from "./state/appearance.ts";

export function App() {
  const systemDark = useDarkMode();
  const current = appearance.value;
  const isDarkMode = current.themeMode === "system" ? systemDark : current.themeMode === "dark";
  const accent = current.accent || "#e05252";

  useEffect(() => {
    void loadAppearance();
    setTimeout(() => {
      let splashscreen = document.getElementById("splashscreen");
      splashscreen?.classList.add("vanish");
      setTimeout(() => splashscreen?.classList.add("hidden"), 300);
    }, 300);

    Widget.self.ready();
  }, []);

  useEffect(() => {
    applyLocalAppearance(appearance.value);
  }, [appearance.value]);

  useEffect(() => {
    applyLocalAppearance(appearance.value);
  }, [isDarkMode]);

  return (
    <ConfigProvider
      componentSize="small"
      theme={{
        token: {
          colorPrimary: accent,
          colorInfo: accent,
          colorSuccess: "#4caf7a",
          colorWarning: "#e6a23c",
          colorError: "#ff6b6b",
          colorBgContainer: isDarkMode ? "#1c1c1f" : "#ffffff",
          colorBgElevated: isDarkMode ? "#1f2024" : "#ffffff",
          colorBorder: isDarkMode ? "#303034" : "#dfdfe3",
          colorBorderSecondary: isDarkMode ? "#303238" : "#e4e7ed",
          colorText: isDarkMode ? "#ededef" : "#202024",
          colorTextSecondary: isDarkMode ? "#c7c9cf" : "#3f434c",
          colorTextTertiary: isDarkMode ? "#8b8e96" : "#6c707a",
          colorFillSecondary: isDarkMode ? "rgba(255,255,255,0.06)" : "rgba(20,24,32,0.05)",
          colorFillTertiary: isDarkMode ? "rgba(255,255,255,0.04)" : "rgba(20,24,32,0.035)",
          borderRadius: 4,
          fontSize: 14,
          controlHeight: 32,
          controlHeightSM: 32,
          fontFamily: '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", sans-serif',
        },
        algorithm: isDarkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
      }}
    >
      <Routing />
      <ThumbnailGeneratorModal />
      <WelcomeModal />
    </ConfigProvider>
  );
}
