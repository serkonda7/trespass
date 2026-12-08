// TanStack Query options for photo lists (loaders warm them, pages read them).
import { queryOptions, useQueries } from "@tanstack/solid-query";
import { listPhotosFn } from "@trespass/server/photos/functions";
import type { ListPhotosInput } from "@trespass/shared/photos/inputs";
import type { SerializedPhoto } from "@trespass/shared/photos/types";
import { type Accessor, createMemo } from "solid-js";

export const photosQueryKey = (input: ListPhotosInput) => ["photos", "list", input] as const;

export const photosQuery = (input: ListPhotosInput) =>
  queryOptions({
    queryKey: photosQueryKey(input),
    queryFn: () => listPhotosFn({ data: input }),
    refetchOnWindowFocus: false,
  });

export const unsortedPhotosQuery = () => photosQuery({ unsorted: true, limit: 2000 });

const VISIT_CHUNK = 20;

/**
 * Photos of many visits with one request per chunk of 20 visit ids (stable
 * chunks, so a feed that grows page by page only fetches the new page).
 * Returns the photos grouped by visit id.
 */
export function useVisitPhotos(visitIds: Accessor<readonly string[]>) {
  const chunks = createMemo(() => {
    const ids = visitIds();
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += VISIT_CHUNK) out.push(ids.slice(i, i + VISIT_CHUNK));
    return out;
  });
  const results = useQueries(() => ({
    queries: chunks().map((visitIds) => photosQuery({ visitIds })),
  }));
  return createMemo(() => {
    const byVisit = new Map<string, SerializedPhoto[]>();
    for (const r of results) {
      for (const p of r.data?.photos ?? []) {
        if (!p.visitId) continue;
        const list = byVisit.get(p.visitId);
        if (list) list.push(p);
        else byVisit.set(p.visitId, [p]);
      }
    }
    return byVisit;
  });
}
