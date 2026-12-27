if (!batteries.length) {
  return Icon({ name: power?.acLineStatus === 1 ? "TbPlugConnected" : "PiBatteryWarning" });
}

const averagePercentage = batteries.reduce((total, battery) => total + battery.percentage, 0) / batteries.length;

const group = [];

group.push(
  batteries.some((b) => b.state?.toLowerCase() === "charging")
    ? Icon({ name: "PiBatteryChargingFill" })
    : averagePercentage > 90
    ? Icon({ name: "PiBatteryFullFill" })
    : averagePercentage > 66
    ? Icon({ name: "PiBatteryHighFill" })
    : averagePercentage > 33
    ? Icon({ name: "PiBatteryMediumFill" })
    : averagePercentage > 5
    ? Icon({ name: "PiBatteryLowFill" })
    : Icon({ name: "PiBatteryWarning" }),
);

group.push(" ");
group.push(Math.round(averagePercentage));
group.push("%");

return group;
