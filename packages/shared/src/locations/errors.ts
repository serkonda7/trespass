// Location error codes; AppError messages ("CODE[:detail]")
// survive server-function serialization.

const LOCATIONS_ERROR_CODES = [
  "LOCATION_NOT_FOUND",
  "LOCATION_FORBIDDEN",
  "VERSION_CONFLICT",
  "INVALID_INPUT",
  "CATEGORY_INVALID",
  "COORDS_INVALID",
  "FUZZ_INVALID",
  "GRANT_INVALID",
  "GRANT_ABOVE_CEILING",
  "PRINCIPAL_NOT_FOUND",
  "PRINCIPAL_DISABLED",
  "CURSOR_INVALID",
  "TAG_INVALID",
] as const;
type LocationsErrorCode = (typeof LOCATIONS_ERROR_CODES)[number];

type ParsedLocationsError = { code: LocationsErrorCode | null; detail: string };

export function parseLocationsError(err: unknown): ParsedLocationsError {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const i = raw.indexOf(":");
  const head = i === -1 ? raw : raw.slice(0, i);
  const code = (LOCATIONS_ERROR_CODES as readonly string[]).includes(head)
    ? (head as LocationsErrorCode)
    : null;
  return { code, detail: i === -1 ? "" : raw.slice(i + 1) };
}
