// GET /api/v1/export: streamed ZIP.
// - Guests 404, signed out 401. `?ticket=` claims a reserved slot; else acquire.
// - Busy 429 EXPORT_BUSY/EXPORT_LIMIT; bad ticket 409 EXPORT_TICKET_INVALID.
// - `export.created` is audited when the stream ends, completed or not.

import type { AuthCtx } from "@trespass/shared/authz/ctx";
import { EXPORT_FORMAT } from "@trespass/shared/export/types";
import { version } from "../../package.json" with { type: "json" };
import { recordEvent } from "../audit";
import { exportScope } from "../authz";
import type { AppDb } from "../db/client";
import type { PhotoStore } from "../photos/storage";
import { type ExportResult, writeExport } from "./build";
import { type ExportSlot, getExportRegistry } from "./registry";
import { createProducerStream, ExportAborted } from "./stream";

const APP_VERSION: string = version;

const json = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });

function fileName(now: Date): string {
  const d = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(now)
    .replace(" ", "_")
    .replace(":", "-");
  return `${EXPORT_FORMAT}_${d}.zip`;
}

export async function handleExportRequest(
  db: AppDb,
  ctx: AuthCtx,
  store: PhotoStore,
  request: Request,
): Promise<Response> {
  if (exportScope(ctx) === "none") return json(404, "NOT_FOUND");
  const registry = getExportRegistry();
  const ticket = new URL(request.url).searchParams.get("ticket");
  let slot: ExportSlot;
  if (ticket) {
    const claimed = registry.claim(ctx.userId, ticket);
    if (!claimed) return json(409, "EXPORT_TICKET_INVALID");
    slot = claimed;
  } else {
    const got = registry.acquire(ctx.userId);
    if (typeof got === "string") return json(429, got);
    slot = got;
  }
  const now = new Date();
  const name = fileName(now);

  const body = createProducerStream(
    async (write) => {
      let result: ExportResult | null = null;
      let reason: string | undefined;
      try {
        result = await writeExport(write, {
          db,
          ctx,
          store,
          now,
          progress: slot.progress,
          appVersion: APP_VERSION,
        });
      } catch (err) {
        reason = err instanceof ExportAborted ? err.reason : "error";
        if (reason === "error") console.error("[export] failed", err);
        throw err;
      } finally {
        const bytes = result?.bytes ?? slot.progress.bytesWritten;
        slot.release({ completed: !!result, bytes });
        try {
          // Counts only: no coordinates, journal text or personal data.
          recordEvent(db, {
            actorId: ctx.userId,
            action: "export.created",
            diff: { counts: result?.counts ?? {} },
          });
        } catch (err) {
          console.error("[export] audit failed", err);
        }
      }
    },
    { signal: request.signal },
  );

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
