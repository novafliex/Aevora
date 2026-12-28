if (!batteries.length) {
  return null;
}

const averagePercentage = batteries.reduce((total, battery) => total + battery.percentage, 0) / batteries.length;

return [
  Icon({
    name: averagePercentage > 66
      ? "LuBatteryFull"
      : averagePercentage > 33
      ? "LuBatteryMedium"
      : averagePercentage > 5
      ? "LuBatteryLow"
      : "LuBatteryWarning",
  }),
  `${Math.round(averagePercentage)}%`,
];
