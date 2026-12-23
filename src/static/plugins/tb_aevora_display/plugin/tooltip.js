if (!brightnessSupported) {
  return "N/A";
}
return monitorsWithBrightness
  .map((monitor) => `${monitor.name || "Display"}: ${Math.round(monitor.brightness)}%`)
  .join("\n");
