if (!batteries.length) {
  return power?.acLineStatus === 1 ? t("battery.plugged") : t("battery.unavailable");
}

const batteriesText = batteries
  .map((battery, index) => {
    let content = batteries.length > 1 ? `${index + 1}. ` : "";
    content += `${Math.round(battery.percentage)}%`;
    if (battery.state?.toLowerCase() === "charging") {
      content += " · " + t("battery.charging");
    }
    if (battery.smartCharging) {
      content += " · " + t("battery.smart_charge");
    }
    return content;
  })
  .join("\n");

return batteriesText;
