if (!brightnessSupported) {
  return t("display.unavailable");
}
return monitorsWithBrightness
  .map((monitor) => `${monitor.name || "Display"}: ${Math.round(monitor.brightness)}%`)
  .join("\n");
