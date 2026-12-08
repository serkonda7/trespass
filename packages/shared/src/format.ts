const DATE_FORMAT = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatDate(value: Date | string | number): string {
  return DATE_FORMAT.format(toDate(value));
}

export function formatDateTime(value: Date | string | number): string {
  return DATE_TIME_FORMAT.format(toDate(value));
}

const ISO_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar day in Europe/Berlin as 'YYYY-MM-DD' (due dates, "today"). */
export function isoDayInBerlin(value: Date | string | number = new Date()): string {
  return ISO_DAY.format(toDate(value));
}

/** 'YYYY-MM-DD' -> "21.11.2026" (noon UTC keeps the day in every zone). */
export function formatIsoDay(day: string): string {
  return formatDate(`${day}T12:00:00Z`);
}

/** The calendar date in an IANA time zone as 'YYYY-MM-DD'. */
export function todayInTz(tz: string, now: Date | string | number = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(toDate(now))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Interprets a naive local wall time ("YYYY-MM-DDTHH:MM:SS", as read from a
 * camera clock) in an IANA time zone and returns the corresponding UTC instant.
 * DST is handled by probing the zone's offset at the candidate instant.
 */
export function localDateTimeToUtc(local: string, tz: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(local);
  if (!match) return new Date(Number.NaN);
  const [, y, mo, d, h, mi, s] = match;
  const asUtc = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
  if (Number.isNaN(asUtc.getTime())) return asUtc;
  let guess = asUtc;
  for (let i = 0; i < 3; i++) {
    const next = new Date(asUtc.getTime() - tzOffsetMs(tz, guess));
    if (next.getTime() === guess.getTime()) break;
    guess = next;
  }
  return guess;
}

function tzOffsetMs(tz: string, at: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
    }).formatToParts(at);
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(name);
    if (!match) return 0;
    const [, sign, hours, minutes] = match;
    const total = Number(hours) * 60 + Number(minutes ?? 0);
    return (sign === "-" ? -total : total) * 60_000;
  } catch {
    return 0;
  }
}

/** Adds whole calendar days to a 'YYYY-MM-DD' string (noon UTC avoids DST). */
export function addDays(day: string, days: number): string {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** UTC offset of a zone at a moment, e.g. "UTC+9" / "UTC+2". */
export function tzOffsetLabel(tz: string, now: Date | string | number = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    timeZoneName: "longOffset",
  }).formatToParts(toDate(now));
  const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "UTC";
  const match = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return name.replace("GMT", "UTC");
  const [, sign, hours, minutes] = match;
  const suffix = minutes && minutes !== "00" ? `:${Number(minutes)}` : "";
  return `UTC${sign}${Number(hours)}${suffix}`;
}

/** The browser's IANA time zone, or null when the environment has none. */
export function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

export function formatNumber(n: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits }).format(n);
}
