// Nominatim reverse geocoding. One request per second at most,
// generic User-Agent, no personal data. GEOCODE=off disables the job via
// geocodeEnabled() (called before enqueue and in the handler).
import type { Point } from "@trespass/shared/geo/types";
import { getEnv } from "../env";

type ReverseResult = { country: string | null; adminArea: string | null };

const USER_AGENT = "trespass/0.1";
const NOMINATIM_HOST = "nominatim.openstreetmap.org";

export const geocodeEnabled = (): boolean => getEnv().GEOCODE === "on";

// Module-level throttle shared by every job in the process.
let nextAllowedAt = 0;

async function throttle(): Promise<void> {
  const t = Date.now();
  const wait = Math.max(0, nextAllowedAt - t);
  nextAllowedAt = Math.max(t, nextAllowedAt) + 1000;
  if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
}

function reverseGeocodeUrl(point: Point): string {
  const url = new URL(`https://${NOMINATIM_HOST}/reverse`);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("zoom", "10");
  url.searchParams.set("lat", String(point.lat));
  url.searchParams.set("lon", String(point.lon));
  return url.toString();
}

export async function reverseGeocode(point: Point, signal?: AbortSignal): Promise<ReverseResult> {
  await throttle();

  const response = await fetch(reverseGeocodeUrl(point), {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "de" },
    signal,
  });
  if (!response.ok) throw new Error(`Nominatim returned ${response.status}`);
  const body = (await response.json()) as {
    address?: { country?: string; state?: string };
  };
  return {
    country: body.address?.country ?? null,
    adminArea: body.address?.state ?? null,
  };
}
