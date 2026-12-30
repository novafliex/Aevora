/** WCAG relative luminance of a six-digit sRGB color. */
export function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function accentText(hex: string) {
  return luminance(hex) > 0.179 ? "#000000" : "#ffffff";
}

// Limit lightness on filled actions so their white labels stay legible.
export function solidAccent(hex: string) {
  let weight = 100;
  const mix = () => "#" + [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(value * weight / 100).toString(16).padStart(2, "0");
  }).join("");
  while (weight > 0 && luminance(mix()) > 0.183) weight -= 2;
  return mix();
}
