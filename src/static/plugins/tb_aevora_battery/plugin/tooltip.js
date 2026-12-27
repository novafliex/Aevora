if (!batteries.length) {
  return power?.acLineStatus === 1 ? t("plugged") : t("battery.unavailable");
}

const batteriesText = batteries
  .map((battery, index) => {
    let content = "";
    if (batteries.length > 1) {
      content += `${index + 1}. ${battery.model || ""} `;
    }
    content += t("battery.remaining", { 0: Math.round(battery.percentage) });
    if (battery.state?.toLowerCase() === "charging") content += " · " + t("battery.charging");
    if (battery.state?.toLowerCase() === "full") content += " · " + t("battery.full");
    if (battery.smartCharging) {
      content += ` - ${t("battery.smart_charge")}`;
    }
    return content;
  })
  .join("\n");

return powerMode && powerMode !== "Unknown" ? batteriesText + "\n\n" + powerMode : batteriesText;
