/**
 * Where a car's paint colour comes from: a photo of the car (estimated on the phone, pure code,
 * pixels decoded by photo.ts), the colour word on the registration (field R) or what the user
 * types, or a pick from realistic paint swatches.
 */
import { boxDownscale } from '@/features/pixelart/quantize';
import { rgbToHex } from '@/sprites/rects';

const PAINT = {
  black: '#17181C',
  white: '#F3F4F1',
  silver: '#BCC1C7',
  grey: '#80868F',
  anthracite: '#3E434B',
  darkBlue: '#1F3866',
  blue: '#2F6CC9',
  lightBlue: '#86BCE3',
  red: '#C42A2F',
  bordeaux: '#6D1C2C',
  green: '#2E7A4B',
  darkGreen: '#1E4632',
  yellow: '#F0C231',
  orange: '#EC7A26',
  brown: '#6A4A33',
  beige: '#D6C6A2',
  gold: '#B5974F',
  purple: '#5A3D8A',
  turquoise: '#2A9D96',
  bronze: '#8E6B45',
  copper: '#B06238',
} as const;

const PAINT_WORDS: Record<keyof typeof PAINT, string> = {
  black: 'black',
  white: 'white',
  silver: 'silver',
  grey: 'grey',
  anthracite: 'anthracite',
  darkBlue: 'dark blue',
  blue: 'blue',
  lightBlue: 'light blue',
  red: 'red',
  bordeaux: 'bordeaux',
  green: 'green',
  darkGreen: 'dark green',
  yellow: 'yellow',
  orange: 'orange',
  brown: 'brown',
  beige: 'beige',
  gold: 'gold',
  purple: 'purple',
  turquoise: 'turquoise',
  bronze: 'bronze',
  copper: 'copper',
};

/** Spoken names of the paints, by hex, for screen readers. */
export const PAINT_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  (Object.keys(PAINT) as (keyof typeof PAINT)[]).map((k) => [PAINT[k], PAINT_WORDS[k]]),
);

/** Realistic car paints for the colour picker, most common first. */
export const PAINT_SWATCHES: readonly string[] = [
  PAINT.black,
  PAINT.white,
  PAINT.silver,
  PAINT.grey,
  PAINT.anthracite,
  PAINT.darkBlue,
  PAINT.blue,
  PAINT.lightBlue,
  PAINT.red,
  PAINT.bordeaux,
  PAINT.green,
  PAINT.darkGreen,
  PAINT.yellow,
  PAINT.orange,
  PAINT.brown,
  PAINT.beige,
  PAINT.gold,
  PAINT.purple,
];

// ---------------------------------------------------------------------------------------------
// Colour words
// ---------------------------------------------------------------------------------------------

/** Lower-case ASCII keys (umlauts spelt out) → paint. Longer keys win over the words inside them. */
const WORDS: readonly (readonly [string, string])[] = [
  ['dunkelblau', PAINT.darkBlue],
  ['darkblue', PAINT.darkBlue],
  ['navy', PAINT.darkBlue],
  ['marine', PAINT.darkBlue],
  ['hellblau', PAINT.lightBlue],
  ['lightblue', PAINT.lightBlue],
  ['dunkelgruen', PAINT.darkGreen],
  ['dunkelgrun', PAINT.darkGreen],
  ['darkgreen', PAINT.darkGreen],
  ['dunkelrot', PAINT.bordeaux],
  ['bordeaux', PAINT.bordeaux],
  ['weinrot', PAINT.bordeaux],
  ['burgundy', PAINT.bordeaux],
  ['maroon', PAINT.bordeaux],
  ['dunkelgrau', PAINT.anthracite],
  ['anthrazit', PAINT.anthracite],
  ['anthracite', PAINT.anthracite],
  ['graphit', PAINT.anthracite],
  ['hellgrau', PAINT.silver],
  ['schwarz', PAINT.black],
  ['black', PAINT.black],
  ['weiss', PAINT.white],
  ['weis', PAINT.white],
  ['white', PAINT.white],
  ['silber', PAINT.silver],
  ['silver', PAINT.silver],
  ['grau', PAINT.grey],
  ['grey', PAINT.grey],
  ['gray', PAINT.grey],
  ['blau', PAINT.blue],
  ['blue', PAINT.blue],
  ['rot', PAINT.red],
  ['red', PAINT.red],
  ['gruen', PAINT.green],
  ['grun', PAINT.green],
  ['green', PAINT.green],
  ['gelb', PAINT.yellow],
  ['yellow', PAINT.yellow],
  ['orange', PAINT.orange],
  ['braun', PAINT.brown],
  ['brown', PAINT.brown],
  ['beige', PAINT.beige],
  ['creme', PAINT.beige],
  ['cream', PAINT.beige],
  ['elfenbein', PAINT.beige],
  ['gold', PAINT.gold],
  ['violett', PAINT.purple],
  ['violet', PAINT.purple],
  ['lila', PAINT.purple],
  ['purple', PAINT.purple],
  ['tuerkis', PAINT.turquoise],
  ['turkis', PAINT.turquoise],
  ['turquoise', PAINT.turquoise],
  ['bronze', PAINT.bronze],
  ['kupfer', PAINT.copper],
  ['copper', PAINT.copper],
];

function normaliseWord(word: string): string {
  return word
    .normalize('NFC')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/g, '');
}

/**
 * German or English colour words, from the registration (field R) or typed by the user, to a
 * paint hex. Case, umlaut spelling, "metallic"/"met." and compounds ("SCHWARZ METALLIC",
 * "Blau-Met.", "dunkelgrün") are fine; null when no colour word is found.
 */
export function colourFromWord(word: string): string | null {
  if (typeof word !== 'string') return null;
  const text = normaliseWord(word);
  if (!text) return null;
  let best: { at: number; len: number; hex: string } | null = null;
  for (const [key, hex] of WORDS) {
    const at = text.indexOf(key);
    if (at < 0) continue;
    if (!best || key.length > best.len || (key.length === best.len && at < best.at)) {
      best = { at, len: key.length, hex };
    }
  }
  return best?.hex ?? null;
}

// ---------------------------------------------------------------------------------------------
// Paint from a photo
// ---------------------------------------------------------------------------------------------

type Sample = { r: number; g: number; b: number; w: number; hue: number; luma: number };

const HUE_BINS = 24;
/** Neutral lightness bands: black, anthracite, grey, silver, white. */
const NEUTRAL_EDGES = [0, 60, 110, 165, 212, 256] as const;
const FALLBACK = { hex: PAINT.silver, confidence: 0 };

function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const c = max - min;
  if (c === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / c) % 6;
  else if (max === g) h = (b - r) / c + 2;
  else h = (r - g) / c + 4;
  return (h * 60 + 360) % 360;
}

const gauss = (v: number, centre: number, sigma: number) =>
  Math.exp(-((v - centre) ** 2) / (2 * sigma * sigma));

/**
 * Weighted average of the samples' middle band by lightness: drops glare (the brightest part)
 * and shadows (the darkest part), so a reflection or a wheel arch doesn't skew the paint.
 */
function trimmedMean(samples: Sample[], low = 0.2, high = 0.75): [number, number, number] {
  const sorted = samples.slice().sort((a, b) => a.luma - b.luma);
  const total = sorted.reduce((sum, s) => sum + s.w, 0);
  let acc = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let w = 0;
  for (const s of sorted) {
    const mid = acc + s.w / 2;
    acc += s.w;
    if (mid < total * low || mid > total * high) continue;
    r += s.r * s.w;
    g += s.g * s.w;
    b += s.b * s.w;
    w += s.w;
  }
  if (w === 0) {
    // Very few samples: plain weighted mean.
    for (const s of sorted) {
      r += s.r * s.w;
      g += s.g * s.w;
      b += s.b * s.w;
      w += s.w;
    }
  }
  return w > 0 ? [r / w, g / w, b / w] : [128, 128, 128];
}

/** Scale the colour's distance from its own grey (saturation), then clamp. */
function saturate([r, g, b]: [number, number, number], amount: number): string {
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  return rgbToHex(
    grey + (r - grey) * amount,
    grey + (g - grey) * amount,
    grey + (b - grey) * amount,
  );
}

/**
 * Estimate the paint colour from a decoded photo of the car (RGBA, row-major, e.g. 192×128
 * from decodePhoto). The centre and lower middle count most (the car is usually there), the
 * top fifth (sky) and bottom tenth (road) least. A clearly coloured paint wins when its hue
 * cluster covers enough of that weighted area; otherwise the dominant neutral of the middle
 * (black, anthracite, grey, silver, white) is returned. `confidence` is the chosen cluster's
 * share of the weighted pixels.
 */
export function paintFromPhoto(
  rgba: Uint8Array,
  width: number,
  height: number,
): { hex: string; confidence: number } {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (!(w > 0 && h > 0) || !rgba || rgba.length < w * h * 4) return FALLBACK;

  // Average small cells first: it calms noise, sensor grain and tiny highlights.
  const gw = Math.min(w, 64);
  const gh = Math.max(1, Math.min(h, Math.round((h * gw) / w)));
  const rgb = boxDownscale(rgba, w, h, gw, gh, 4);

  const saturated: Sample[] = [];
  const neutral: Sample[] = [];
  const hueWeight = new Float64Array(HUE_BINS);
  let total = 0;
  for (let y = 0; y < gh; y += 1) {
    const v = (y + 0.5) / gh;
    let wy = gauss(v, 0.56, 0.15);
    if (v < 0.2) wy *= 0.15;
    else if (v > 0.9) wy *= 0.2;
    for (let x = 0; x < gw; x += 1) {
      const u = (x + 0.5) / gw;
      const weight = wy * gauss(u, 0.5, 0.17);
      const i = (y * gw + x) * 3;
      const r = rgb[i]!;
      const g = rgb[i + 1]!;
      const b = rgb[i + 2]!;
      const max = Math.max(r, g, b);
      const chroma = max - Math.min(r, g, b);
      const sample: Sample = {
        r,
        g,
        b,
        w: weight,
        hue: hueOf(r, g, b),
        luma: 0.299 * r + 0.587 * g + 0.114 * b,
      };
      total += weight;
      if (chroma >= 32 && chroma / Math.max(1, max) >= 0.2) {
        saturated.push(sample);
        hueWeight[Math.floor(sample.hue / (360 / HUE_BINS)) % HUE_BINS]! += weight;
      } else {
        neutral.push(sample);
      }
    }
  }
  if (total <= 0) return FALLBACK;

  // The strongest hue, smoothed over neighbouring bins (a paint spans a few degrees of hue).
  let peak = 0;
  let peakScore = -1;
  for (let b = 0; b < HUE_BINS; b += 1) {
    const score =
      hueWeight[(b + HUE_BINS - 1) % HUE_BINS]! + hueWeight[b]! + hueWeight[(b + 1) % HUE_BINS]!;
    if (score > peakScore) {
      peak = b;
      peakScore = score;
    }
  }
  const peakHue = (peak + 0.5) * (360 / HUE_BINS);
  const cluster = saturated.filter((s) => {
    const d = Math.abs(s.hue - peakHue);
    return Math.min(d, 360 - d) <= 30;
  });
  const clusterWeight = cluster.reduce((sum, s) => sum + s.w, 0);
  const satShare = clusterWeight / total;

  // The dominant neutral band.
  const bands: Sample[][] = NEUTRAL_EDGES.slice(1).map(() => []);
  for (const s of neutral) {
    const band = NEUTRAL_EDGES.findIndex((edge, i) => i > 0 && s.luma < edge) - 1;
    bands[Math.max(0, band)]!.push(s);
  }
  let bestBand: Sample[] = [];
  let bestBandWeight = 0;
  for (const band of bands) {
    const weight = band.reduce((sum, s) => sum + s.w, 0);
    if (weight > bestBandWeight) {
      bestBand = band;
      bestBandWeight = weight;
    }
  }
  const neutralShare = bestBandWeight / total;

  const colourWins =
    cluster.length > 0 && (satShare >= 0.3 || (satShare >= 0.12 && satShare >= neutralShare * 0.7));
  if (colourWins) {
    // Photos come out a little washed out next to paint: give the colour back some depth.
    return { hex: saturate(trimmedMean(cluster), 1.12), confidence: round2(satShare) };
  }
  if (bestBand.length === 0) return FALLBACK;
  // Neutral paints keep only a hint of their tint (a warm or cool cast is usually the light).
  return {
    hex: saturate(trimmedMean(bestBand, 0.25, 0.8), 0.35),
    confidence: round2(neutralShare),
  };
}

const round2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
