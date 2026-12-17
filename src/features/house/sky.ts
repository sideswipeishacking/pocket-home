/**
 * The sky over the house follows the device clock: sunrise and sunset move with the season
 * (a mid-latitude estimate, flipped for the southern hemisphere when the time zone shows it),
 * with dawn and dusk colours in between, the sun or moon on an arc and stars at night.
 */
import { mixHex } from '@/sprites/rects';

export type SkyPhase = 'night' | 'dawn' | 'day' | 'dusk';

type Palette = { bands: readonly string[]; cloud: string; hills: readonly [string, string] };

/** Sky colours top → horizon. */
const palettes: Record<SkyPhase, Palette> = {
  night: {
    bands: ['#070B24', '#0B1233', '#111A45', '#172357', '#1E2C66', '#283875'],
    cloud: '#3A4680',
    hills: ['#1A2A55', '#13204A'],
  },
  dawn: {
    bands: ['#2D3A85', '#5A4FA8', '#9A62B6', '#E07FA8', '#FFA38F', '#FFD08A'],
    cloud: '#FFC4C9',
    hills: ['#5E6FB0', '#46559A'],
  },
  day: {
    bands: ['#2F8FF0', '#45A3F7', '#5CB6FB', '#76C6FD', '#94D5FF', '#B8E5FF'],
    cloud: '#FFFFFF',
    hills: ['#7FD39A', '#58B97C'],
  },
  dusk: {
    bands: ['#2A2470', '#5A2E86', '#9C3F8E', '#E0567A', '#FF8A5C', '#FFC15E'],
    cloud: '#FFB3A1',
    hills: ['#7C4C8C', '#5C3A78'],
  },
};

export type SkyState = {
  phase: SkyPhase;
  /** Colours top → horizon. */
  bands: string[];
  cloud: string;
  hills: [string, string];
  /** 1 in full daylight, 0 at night. */
  daylight: number;
  /** How bright the lights indoors glow (0 by day, 1 at night). */
  lights: number;
  /** Star visibility 0..1. */
  stars: number;
  /** Sun or moon position: x 0..1 across the sky, altitude 0 (horizon) .. 1 (high). */
  body: { kind: 'sun' | 'moon'; x: number; altitude: number } | null;
  sunrise: number;
  sunset: number;
};

const DAY_MS = 86_400_000;

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.floor((date.getTime() - start.getTime()) / DAY_MS) + 1;
}

/** Local sunrise and sunset, in hours. */
export function sunTimes(date: Date): { sunrise: number; sunset: number } {
  const year = date.getFullYear();
  const january = new Date(year, 0, 1).getTimezoneOffset();
  const july = new Date(year, 6, 1).getTimezoneOffset();
  // Clocks go forward in January only in the southern hemisphere.
  const southern = january < july;
  const summerTime = date.getTimezoneOffset() < Math.max(january, july);
  const angle = (2 * Math.PI * (dayOfYear(date) - 172)) / 365;
  const length = 12 + 3.6 * Math.cos(angle) * (southern ? -1 : 1);
  const noon = 12.5 + (summerTime ? 1 : 0);
  return { sunrise: noon - length / 2, sunset: noon + length / 2 };
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function mixPalette(a: Palette, b: Palette, t: number) {
  return {
    bands: a.bands.map((c, i) => mixHex(c, b.bands[i]!, t)),
    cloud: mixHex(a.cloud, b.cloud, t),
    hills: [mixHex(a.hills[0], b.hills[0], t), mixHex(a.hills[1], b.hills[1], t)] as [
      string,
      string,
    ],
  };
}

export function skyAt(date: Date): SkyState {
  const { sunrise, sunset } = sunTimes(date);
  const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  let phase: SkyPhase;
  let colours: ReturnType<typeof mixPalette>;
  if (h < sunrise - 1 || h >= sunset + 1) {
    phase = 'night';
    colours = mixPalette(palettes.night, palettes.night, 0);
  } else if (h < sunrise) {
    phase = 'dawn';
    colours = mixPalette(palettes.night, palettes.dawn, smooth(h - (sunrise - 1)));
  } else if (h < sunrise + 1) {
    phase = 'dawn';
    colours = mixPalette(palettes.dawn, palettes.day, smooth(h - sunrise));
  } else if (h < sunset - 1) {
    phase = 'day';
    colours = mixPalette(palettes.day, palettes.day, 0);
  } else if (h < sunset) {
    phase = 'dusk';
    colours = mixPalette(palettes.day, palettes.dusk, smooth(h - (sunset - 1)));
  } else {
    phase = 'dusk';
    colours = mixPalette(palettes.dusk, palettes.night, smooth(h - sunset));
  }

  const daylight =
    h < sunrise - 0.5 || h >= sunset + 0.5
      ? 0
      : h < sunrise + 0.5
        ? smooth(h - (sunrise - 0.5))
        : h < sunset - 0.5
          ? 1
          : 1 - smooth(h - (sunset - 0.5));
  // Lights come on over the hour around sunset and go off around sunrise.
  let lights: number;
  if (h >= sunset - 0.75 && h < sunset + 0.25) lights = smooth(h - (sunset - 0.75));
  else if (h >= sunrise - 0.75 && h < sunrise + 0.25) lights = 1 - smooth(h - (sunrise - 0.75));
  else if (h >= sunrise + 0.25 && h < sunset - 0.75) lights = 0;
  else lights = 1;
  const stars = 1 - smooth(daylight * 3);

  let body: SkyState['body'] = null;
  if (h >= sunrise - 0.2 && h <= sunset + 0.2) {
    const p = (h - sunrise) / (sunset - sunrise);
    body = {
      kind: 'sun',
      x: 0.08 + 0.84 * p,
      altitude: Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, p)))),
    };
  } else {
    const nightLength = 24 - (sunset - sunrise);
    const since = (h - sunset + 24) % 24;
    const p = since / nightLength;
    body = { kind: 'moon', x: 0.08 + 0.84 * p, altitude: Math.max(0, Math.sin(Math.PI * p)) };
  }

  return {
    phase,
    bands: colours.bands,
    cloud: colours.cloud,
    hills: colours.hills,
    daylight,
    lights,
    stars,
    body,
    sunrise,
    sunset,
  };
}
