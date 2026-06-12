// Pure color math. Runs in the browser AND in the serverless API (no DOM use).

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function hexToRgb(hex) {
  const h = String(hex).replace("#", "").trim();
  const full =
    h.length === 3
      ? h.split("").map((c) => c + c).join("")
      : h.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [136, 136, 136];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r, g, b) {
  const to = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

/** Shortest distance between two hues, 0-180. */
export function hueDelta(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

const NAMED = [
  { name: "Red", h: 0 },
  { name: "Orange", h: 30 },
  { name: "Amber", h: 45 },
  { name: "Yellow", h: 60 },
  { name: "Lime", h: 90 },
  { name: "Green", h: 130 },
  { name: "Teal", h: 170 },
  { name: "Cyan", h: 190 },
  { name: "Blue", h: 215 },
  { name: "Indigo", h: 250 },
  { name: "Violet", h: 275 },
  { name: "Magenta", h: 305 },
  { name: "Pink", h: 330 },
  { name: "Red", h: 360 },
];

/** Neutrals pair with everything: blacks, whites, grays, beige, deep navy. */
export function isNeutral(s, l) {
  return s <= 14 || l <= 9 || l >= 94 || (s <= 22 && l >= 76);
}

export function nameColor(h, s, l) {
  if (l <= 8) return "Black";
  if (l >= 95 && s <= 12) return "White";
  if (s <= 12) return l < 35 ? "Charcoal" : l < 65 ? "Gray" : "Light Gray";
  if (s <= 28 && l >= 58) return "Beige";
  if (s <= 32 && l < 45 && (h < 40 || h > 330)) return "Brown";
  if (h >= 50 && h <= 115 && s <= 45 && l <= 42) return "Olive";
  if (h >= 200 && h <= 245 && l < 32) return "Navy";

  let best = NAMED[0];
  let bestD = 999;
  for (const c of NAMED) {
    const d = hueDelta(h, c.h);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  const prefix = l < 28 ? "Dark " : l > 74 ? "Light " : "";
  return prefix + best.name;
}

export function makeColorInfo(hex) {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  return {
    hex: rgbToHex(r, g, b),
    h,
    s,
    l,
    name: nameColor(h, s, l),
    neutral: isNeutral(s, l),
  };
}

/**
 * Harmony between two colors, 0-1, based on classic color-wheel relationships.
 * Neutrals are friendly with everything; the awkward in-between hue gap scores low.
 */
export function pairHarmony(a, b) {
  if (a.neutral && b.neutral) return 0.95;
  if (a.neutral || b.neutral) return 0.9;
  const d = hueDelta(a.h, b.h);
  if (d < 14) return 0.96; // monochrome
  if (d < 42) return 0.86; // analogous
  if (d >= 150) return 0.82; // complementary
  if (d >= 100 && d < 145) return 0.78; // split / triadic
  return 0.5; // clash zone
}
