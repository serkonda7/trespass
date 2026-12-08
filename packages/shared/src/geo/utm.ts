// UTM on WGS84 with latitude bands, e.g. "32U 502603 5466378" (zone, band,
// easting, northing in metres). Krüger series to third order (mm accuracy
// inside a zone). Band letters C–M are south, N–X north.
import type { Point } from "./types";

const A_AXIS = 6378137;
const FLATTENING = 1 / 298.257223563;
const K0 = 0.9996;
const FALSE_EASTING = 500_000;
const FALSE_NORTHING_SOUTH = 10_000_000;
const BANDS = "CDEFGHJKLMNPQRSTUVWX";
const LAT_MIN = -80;
const LAT_MAX = 84;
/** Allowed overshoot (degrees) of a decoded point past its band edges. */
const BAND_TOLERANCE = 0.5;

const n = FLATTENING / (2 - FLATTENING);
const n2 = n * n;
const n3 = n2 * n;
const RECTIFYING = (A_AXIS / (1 + n)) * (1 + n2 / 4 + (n2 * n2) / 64);
const ALPHA = [
  n / 2 - (2 * n2) / 3 + (5 * n3) / 16,
  (13 * n2) / 48 - (3 * n3) / 5,
  (61 * n3) / 240,
];
const BETA = [n / 2 - (2 * n2) / 3 + (37 * n3) / 96, n2 / 48 + n3 / 15, (17 * n3) / 480];
const DELTA = [2 * n - (2 * n2) / 3 - 2 * n3, (7 * n2) / 3 - (8 * n3) / 5, (56 * n3) / 15];
const ECC = (2 * Math.sqrt(n)) / (1 + n);

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const centralMeridian = (zone: number) => zone * 6 - 183;

export type Utm = { zone: number; band: string; easting: number; northing: number };

/** Zone incl. the Norway (32V) and Svalbard (31X–37X) exceptions. */
function zoneFor(lat: number, lon: number): number {
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) return 32;
  if (lat >= 72) {
    if (lon >= 0 && lon < 9) return 31;
    if (lon >= 9 && lon < 21) return 33;
    if (lon >= 21 && lon < 33) return 35;
    if (lon >= 33 && lon < 42) return 37;
  }
  return Math.min(60, Math.floor((lon + 180) / 6) + 1);
}

function bandRange(band: string): [number, number] | null {
  const i = BANDS.indexOf(band);
  if (i < 0) return null;
  const south = LAT_MIN + i * 8;
  return [south, band === "X" ? LAT_MAX : south + 8];
}

/** WGS84 → UTM, or null outside 80°S–84°N (UPS territory). */
export function toUtm({ lat, lon }: Point): Utm | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < LAT_MIN || lat > LAT_MAX || lon < -180 || lon > 180) return null;
  const zone = zoneFor(lat, lon);
  const band = BANDS[Math.min(BANDS.length - 1, Math.floor((lat - LAT_MIN) / 8))];
  const phi = rad(lat);
  const dLambda = rad(lon - centralMeridian(zone));
  const sinPhi = Math.sin(phi);
  const t = Math.sinh(Math.atanh(sinPhi) - ECC * Math.atanh(ECC * sinPhi));
  const xiP = Math.atan2(t, Math.cos(dLambda));
  const etaP = Math.atanh(Math.sin(dLambda) / Math.sqrt(1 + t * t));
  let xi = xiP;
  let eta = etaP;
  for (let j = 1; j <= 3; j++) {
    xi += ALPHA[j - 1] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += ALPHA[j - 1] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  const easting = FALSE_EASTING + K0 * RECTIFYING * eta;
  const northing = (lat < 0 ? FALSE_NORTHING_SOUTH : 0) + K0 * RECTIFYING * xi;
  return { zone, band, easting, northing };
}

/** UTM → WGS84, or null when the values are out of range or off their band. */
export function fromUtm({ zone, band, easting, northing }: Utm): Point | null {
  const range = bandRange(band.toUpperCase());
  if (!range || !Number.isInteger(zone) || zone < 1 || zone > 60) return null;
  if (!(easting >= 100_000 && easting < 1_000_000)) return null;
  if (!(northing >= 0 && northing <= FALSE_NORTHING_SOUTH)) return null;
  const south = range[0] < 0;
  const xi = (northing - (south ? FALSE_NORTHING_SOUTH : 0)) / (K0 * RECTIFYING);
  const eta = (easting - FALSE_EASTING) / (K0 * RECTIFYING);
  let xiP = xi;
  let etaP = eta;
  for (let j = 1; j <= 3; j++) {
    xiP -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  let phi = chi;
  for (let j = 1; j <= 3; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi);
  const lat = deg(phi);
  let lon = centralMeridian(zone) + deg(Math.atan2(Math.sinh(etaP), Math.cos(xiP)));
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < range[0] - BAND_TOLERANCE || lat > range[1] + BAND_TOLERANCE) return null;
  return { lat, lon };
}

const METRES = "(\\d{6,7}(?:[.,]\\d+)?)";
/** Zone+band, easting, northing; optional "E"/"N" (or "O"/"m") unit suffixes. */
const UTM_SOURCE = `(\\d{1,2})\\s*([C-HJ-NP-X])\\s+${METRES}\\s*(?:m\\s*)?[EO]?[\\s,;]+${METRES}\\s*(?:m\\s*)?N?`;
const UTM_EXACT = new RegExp(`^${UTM_SOURCE}$`, "i");
export const UTM_PATTERN = new RegExp(`\\b${UTM_SOURCE}(?!\\d|[.,]\\d)`, "gi");

const metres = (s: string) => Number(s.replace(",", "."));

/** Parses "32U 502603 5466378" (case-insensitive), or null. */
export function parseUtm(input: string): Point | null {
  const m = UTM_EXACT.exec(input.trim());
  if (!m) return null;
  return fromUtm({
    zone: Number(m[1]),
    band: m[2].toUpperCase(),
    easting: metres(m[3]),
    northing: metres(m[4]),
  });
}

/** Formats as "32U 502603 5466378" (whole metres), or null outside UTM. */
export function formatUtm(point: Point): string | null {
  const u = toUtm(point);
  if (!u) return null;
  return `${u.zone}${u.band} ${Math.round(u.easting)} ${Math.round(u.northing)}`;
}
