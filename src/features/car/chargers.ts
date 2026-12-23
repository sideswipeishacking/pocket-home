/**
 * Charging stations from the official Austrian register (E-Control, ladestellen.at). Each
 * household registers its own free key at admin.ladestellen.at; it stays on this phone (secure
 * storage) and is never synced. The register binds a key to the domain given at registration
 * and checks the Referer header against it. Requests only happen when the person searches.
 *
 * E-Control's own API description needs a key to read, so the response shape here comes from
 * public clients of this API and must be checked with a real key: the parsing below is tolerant
 * and drops anything it doesn't recognise.
 */
import * as SecureStore from 'expo-secure-store';

export const CHARGERS_API = 'https://api.e-control.at/charge/1.0';
export const REGISTER_URL = 'https://admin.ladestellen.at/#/api/registrieren';
export const ATTRIBUTION = 'Datenquelle: E-Control';

const KEY_STORE = 'ladestellen.key';
const DOMAIN_STORE = 'ladestellen.domain';

export type ChargerAccess = { key: string; domain: string };

export async function readAccess(): Promise<ChargerAccess | null> {
  const [key, domain] = await Promise.all([
    SecureStore.getItemAsync(KEY_STORE),
    SecureStore.getItemAsync(DOMAIN_STORE),
  ]);
  return key && domain ? { key, domain } : null;
}

export async function saveAccess(access: ChargerAccess | null): Promise<void> {
  if (!access) {
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_STORE),
      SecureStore.deleteItemAsync(DOMAIN_STORE),
    ]);
    return;
  }
  await SecureStore.setItemAsync(KEY_STORE, access.key.trim());
  await SecureStore.setItemAsync(DOMAIN_STORE, cleanDomain(access.domain));
}

/** "https://My.Home.local/" → "my.home.local" */
export function cleanDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

// Places ----------------------------------------------------------------------------------------

export type Place = { lat: number; lon: number };

/** Austria's bounding box (with a margin): results outside it are empty anyway. */
export function inAustria(p: Place): boolean {
  return p.lat >= 46.2 && p.lat <= 49.1 && p.lon >= 9.4 && p.lon <= 17.3;
}

function dms(deg: string, min?: string, sec?: string, hemi?: string): number {
  let v = Number(deg) + Number(min ?? 0) / 60 + Number(sec ?? 0) / 3600;
  if (hemi && /[SW]/i.test(hemi)) v = -v;
  return v;
}

/**
 * Coordinates from what people paste: "48.2082, 16.3738", "geo:48.2,16.37", a Google or Apple
 * Maps link ("@48.2082,16.3738,15z", "?q=48.2,16.37", "ll=48.2,16.37"), or degrees, minutes and
 * seconds ("48°12'29.5\"N 16°22'25.7\"E").
 */
export function parsePlace(text: string): Place | null {
  const t = text.trim();
  const d =
    /(\d{1,2})°\s*(\d{1,2})?['′]?\s*([\d.]+)?["″]?\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})?['′]?\s*([\d.]+)?["″]?\s*([EOW])/i.exec(
      t,
    );
  if (d) {
    const p = { lat: dms(d[1]!, d[2], d[3], d[4]), lon: dms(d[5]!, d[6], d[7], d[8]) };
    return valid(p) ? p : null;
  }
  const decoded = (() => {
    try {
      return decodeURIComponent(t);
    } catch {
      return t;
    }
  })();
  const m =
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(decoded) ??
    /(?:[?&](?:q|ll|query|center|destination)=|geo:)(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(
      decoded,
    ) ??
    /^(-?\d{1,2}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)$/.exec(decoded);
  if (!m) return null;
  const p = { lat: Number(m[1]!.replace(',', '.')), lon: Number(m[2]!.replace(',', '.')) };
  return valid(p) ? p : null;
}

const valid = (p: Place) =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lon) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lon) <= 180;

// Stations --------------------------------------------------------------------------------------

export type PointStatus = 'free' | 'busy' | 'out' | 'unknown';

export type ChargePoint = {
  id: string;
  kw: number | null;
  plugs: string[];
  status: PointStatus;
  price: string | null;
};

export type Station = {
  id: string;
  name: string;
  operator: string | null;
  address: string | null;
  lat: number | null;
  lon: number | null;
  distanceKm: number | null;
  points: ChargePoint[];
  maxKw: number | null;
  free: number;
  open247: boolean;
  website: string | null;
};

const PLUGS: Record<string, string> = {
  STYPE2: 'Type 2',
  CTYPE2: 'Type 2 cable',
  IEC_62196_T2: 'Type 2',
  CCCS2: 'CCS',
  IEC_62196_T2_COMBO: 'CCS',
  CCCS1: 'CCS1',
  CG105: 'CHAdeMO',
  CTESLA: 'Tesla',
  CTYPE1: 'Type 1',
  DOMESTIC_F: 'Schuko',
  'SCEE-7-8': 'Schuko',
};

export function pointStatus(raw: unknown): PointStatus {
  const s = String(raw ?? '')
    .toUpperCase()
    .replace(/[_\s-]/g, '');
  if (s === 'AVAILABLE') return 'free';
  if (['CHARGING', 'OCCUPIED', 'RESERVED', 'BLOCKED'].includes(s)) return 'busy';
  if (['OUTOFORDER', 'FAULTED', 'INOPERATIVE', 'UNAVAILABLE', 'REMOVED', 'PLANNED'].includes(s)) {
    return 'out';
  }
  return 'unknown';
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function plugName(raw: unknown): string | null {
  if (typeof raw === 'string') return PLUGS[raw] ?? raw;
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const key = text(o.key);
    return (key && PLUGS[key]) ?? text(o.description) ?? key;
  }
  return null;
}

function priceText(o: Record<string, unknown>): string | null {
  if (o.freeOfCharge === true) return 'Free';
  const parts: string[] = [];
  const kwh = number(o.priceCentKwh);
  const min = number(o.priceCentMin);
  const start = number(o.startFeeCent);
  const euro = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
  if (kwh != null) parts.push(`€${euro(kwh)}/kWh`);
  if (min != null) parts.push(`€${euro(min)}/min`);
  if (start != null && start > 0) parts.push(`€${euro(start)} start`);
  return parts.length > 0 ? parts.join(' + ') : null;
}

function open247(hours: unknown): boolean {
  if (!Array.isArray(hours) || hours.length !== 1) return false;
  const h = hours[0] as Record<string, unknown>;
  return (
    h.fromWeekday === 'MONDAY' &&
    h.toWeekday === 'SUNDAY' &&
    h.fromTime === '00:00' &&
    (h.toTime === '24:00' || h.toTime === '23:59')
  );
}

/** The /search response (an array of stations) → stations, nearest first. */
export function parseStations(json: unknown): Station[] {
  if (!Array.isArray(json)) return [];
  const out: Station[] = [];
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if (o.stationStatus && o.stationStatus !== 'ACTIVE') continue;
    const loc = (o.location ?? {}) as Record<string, unknown>;
    const points: ChargePoint[] = (Array.isArray(o.points) ? o.points : [])
      .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
      .map((p, i) => ({
        id: text(p.evseId) ?? `${i}`,
        kw: number(p.capacityKw) ?? number(p.energyInKw),
        plugs: [
          ...new Set(
            (Array.isArray(p.connectorType)
              ? p.connectorType
              : Array.isArray(p.connectorTypes)
                ? p.connectorTypes
                : []
            )
              .map(plugName)
              .filter((x): x is string => !!x),
          ),
        ],
        status: pointStatus(p.status),
        price: priceText(p),
      }));
    const kws = points.map((p) => p.kw).filter((k): k is number => k != null);
    const address = [text(o.street), [text(o.postCode), text(o.city)].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join(', ');
    out.push({
      id:
        [text(o.countryId), text(o.operatorId), text(o.stationId)].filter(Boolean).join('*') ||
        `${out.length}`,
      name: text(o.label) ?? text(o.description) ?? 'Charging station',
      operator: text(o.operatorName) ?? text(o.owner),
      address: address || null,
      lat: number(loc.lat) ?? number(o.latitude),
      lon: number(loc.lon) ?? number(o.longitude),
      distanceKm: number(o.distance),
      points,
      maxKw: kws.length > 0 ? Math.max(...kws) : null,
      free: points.filter((p) => p.status === 'free').length,
      open247: open247(o.openingHours),
      website: text(o.website),
    });
  }
  return out.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
}

export class ChargerError extends Error {
  constructor(
    message: string,
    readonly kind: 'key' | 'domain' | 'limit' | 'network' | 'other',
  ) {
    super(message);
    this.name = 'ChargerError';
  }
}

const cache = new Map<string, { at: number; stations: Station[] }>();
const CACHE_MS = 5 * 60_000;

/** Stations near a place (the register returns about the 100 nearest). */
export async function findChargers(place: Place, access: ChargerAccess): Promise<Station[]> {
  const lat = place.lat.toFixed(4);
  const lon = place.lon.toFixed(4);
  const cacheKey = `${lat},${lon}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.stations;
  let res: Response;
  try {
    res = await fetch(`${CHARGERS_API}/search?latitude=${lat}&longitude=${lon}`, {
      headers: {
        Apikey: access.key,
        Referer: `https://${cleanDomain(access.domain)}`,
        Accept: 'application/json',
      },
    });
  } catch {
    throw new ChargerError(
      'No connection to the charging register. Try again when online.',
      'network',
    );
  }
  if (res.status === 401) throw new ChargerError('The register did not accept the key.', 'key');
  if (res.status === 403) {
    throw new ChargerError(
      'The register refused the domain. Enter exactly the domain you gave when registering the key.',
      'domain',
    );
  }
  if (res.status === 429) throw new ChargerError('Too many searches. Wait a few minutes.', 'limit');
  if (!res.ok)
    throw new ChargerError(`The register answered with an error (${res.status}).`, 'other');
  const stations = parseStations(await res.json());
  cache.set(cacheKey, { at: Date.now(), stations });
  return stations;
}
