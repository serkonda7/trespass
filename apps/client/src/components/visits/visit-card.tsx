// One visit (timeline and feed). `journalHtml` is server-sanitized (server/markdown.ts).

import { useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { deleteVisitFn } from "@trespass/server/visits/functions";
import { browserTimeZone, formatIsoDay } from "@trespass/shared/format";
import { m } from "@trespass/shared/paraglide/messages";
import type { SerializedPhoto } from "@trespass/shared/photos/types";
import type { SerializedVisit } from "@trespass/shared/visits/types";
import { createMemo, createSignal, For, Show } from "solid-js";
import { CommentThread } from "~/components/comments/comment-thread";
import { ConfirmButton } from "~/components/confirm-dialog";
import { VisitPhotoThumbs } from "~/components/photos/visit-photos";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { IconMessage, IconPencil, IconTrash, IconUsers } from "~/components/ui/icons";
import { runAction } from "~/lib/run-action";
import { conditionBadges } from "~/lib/visits/labels";

export function VisitCard(props: {
  visit: SerializedVisit;
  /** The location's IANA zone, when known to the caller. */
  tz?: string;
  showLocation?: boolean;
  /** This visit's photos (batched by the page). */
  photos?: SerializedPhoto[];
  onChanged?: () => void;
}) {
  const qc = useQueryClient();
  const [comments, setComments] = createSignal(false);
  const badges = createMemo(() => conditionBadges(props.visit.conditions));
  const differentZone = createMemo(() => {
    const zone = props.tz;
    const browser = browserTimeZone();
    return Boolean(zone && browser && zone !== browser);
  });

  const onDelete = async () => {
    const r = await runAction(() => deleteVisitFn({ data: { id: props.visit.id } }), {
      success: m.visits_deleted(),
    });
    if (!r) return;
    await qc.invalidateQueries({ queryKey: ["visits"] });
    await qc.invalidateQueries({ queryKey: ["locations"] });
    props.onChanged?.();
  };

  return (
    <Card data-testid="visit-card">
      <CardContent class="grid gap-3 pt-4">
        <div class="grid gap-1.5">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="kicker text-foreground">{formatIsoDay(props.visit.visitedOn)}</span>
            <Show when={differentZone()}>
              <Badge variant="outline">{m.visits_local_time()}</Badge>
            </Show>
            <span class="kicker">
              {m.logbook_by({ name: props.visit.authorName || m.visit_location_unknown() })}
            </span>
          </div>
          <Show when={props.showLocation && props.visit.location}>
            {(loc) => (
              <Link
                to="/locations/$locationId"
                params={{ locationId: loc().id }}
                class="section-title text-xl hover:text-primary hover:underline"
              >
                {loc().name}
              </Link>
            )}
          </Show>
        </div>

        <Show when={props.visit.people.length > 0}>
          <p class="flex items-start gap-2 text-sm text-muted-foreground">
            <IconUsers class="mt-0.5 size-4 shrink-0" />
            {m.visits_with_people({
              names: props.visit.people.map((p) => p.displayName).join(", "),
            })}
          </p>
        </Show>

        <Show when={badges().length > 0}>
          <ul class="flex flex-wrap gap-1" aria-label={m.visits_condition()}>
            <For each={badges()}>
              {(badge) => (
                <li>
                  <Badge variant="outline">{badge}</Badge>
                </li>
              )}
            </For>
          </ul>
        </Show>

        <VisitPhotoThumbs photos={props.photos ?? []} />

        <Show when={props.visit.journalHtml}>
          <div
            class="prose prose-sm max-w-none break-words"
            data-testid="visit-journal"
            innerHTML={props.visit.journalHtml}
          />
        </Show>

        <div class="-mx-2 flex flex-wrap items-center gap-1 border-t pt-2">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={comments()}
            onClick={() => setComments(!comments())}
          >
            <IconMessage />
            {comments() ? m.comments_hide() : m.comments_show()}
          </Button>
          <Show when={props.visit.permissions.canEdit || props.visit.permissions.canDelete}>
            <span class="ml-auto flex flex-wrap gap-1">
              <Show when={props.visit.permissions.canEdit}>
                <Link
                  to="/visits/$visitId/edit"
                  params={{ visitId: props.visit.id }}
                  class={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  <IconPencil />
                  {m.visits_edit()}
                </Link>
              </Show>
              <Show when={props.visit.permissions.canDelete}>
                <ConfirmButton
                  label={m.visits_delete()}
                  question={m.visits_delete_confirm()}
                  confirmLabel={m.visits_delete()}
                  destructive
                  variant="ghost"
                  onConfirm={onDelete}
                >
                  <IconTrash class="text-destructive" />
                  {m.visits_delete()}
                </ConfirmButton>
              </Show>
            </span>
          </Show>
        </div>
        <Show when={comments()}>
          <CommentThread target={{ kind: "visit", id: props.visit.id }} shared />
        </Show>
      </CardContent>
    </Card>
  );
}
