// Error codes of the visit server functions. The server
// throws AppError with message "CODE" or "CODE:detail".

const VISITS_ERROR_CODES = [
  "VISIT_NOT_FOUND",
  "VISIT_FORBIDDEN",
  "VISIT_DATE_INVALID",
  "VISIT_PERSON_INVALID",
  "VERSION_CONFLICT",
  "INVALID_INPUT",
  "CURSOR_INVALID",
] as const;
type VisitsErrorCode = (typeof VISITS_ERROR_CODES)[number];

type ParsedVisitsError = { code: VisitsErrorCode | null; detail: string };

export function parseVisitsError(err: unknown): ParsedVisitsError {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const i = raw.indexOf(":");
  const head = i === -1 ? raw : raw.slice(0, i);
  const code = (VISITS_ERROR_CODES as readonly string[]).includes(head)
    ? (head as VisitsErrorCode)
    : null;
  return { code, detail: i === -1 ? "" : raw.slice(i + 1) };
}
