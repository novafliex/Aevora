if (!brightnessSupported) {
  return Icon({ name: "TbBrightnessDown" });
}

const brightnessIconName = brightness >= 30 ? "TbBrightnessUp" : "TbBrightnessDown";
return [Icon({ name: brightnessIconName }), " ", Math.round(brightness), "%"];
