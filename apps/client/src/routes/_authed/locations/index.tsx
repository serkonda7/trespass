import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/solid-router";
import { can } from "@trespass/shared/app-actions";
import type { LocationStatus } from "@trespass/shared/locations/types";
import { m } from "@trespass/shared/paraglide/messages";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { EmptyState, PageColumn, PageHeader } from "~/components/layout/page-header";
import { LocationRow } from "~/components/locations/location-row";
import { Button, buttonVariants } from "~/components/ui/button";
import { IconMap, IconPlus, IconSearch } from "~/components/ui/icons";
import { Input, inputClass } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  activeFilterCount,
  type LocationSort,
  mapListInput,
  parseLocationSearch,
  patchLocationSearch,
} from "~/lib/locations/list-search";
import { categoriesQuery, locationListQuery } from "~/lib/locations/queries";
import { STATUSES, statusLabel } from "~/lib/locations/status";

export const Route = createFileRoute("/_authed/locations/")({
  validateSearch: parseLocationSearch,
  loaderDeps: ({ search }) => search,
  // Same query as the map (sort is client-side), so both share the cache.
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchQuery(locationListQuery(mapListInput(deps)));
    void context.queryClient.prefetchQuery(categoriesQuery());
  },
  head: () => ({ meta: [{ title: `${m.locations_list_title()} · ${m.app_name()}` }] }),
  component: LocationsPage,
});

const collator = new Intl.Collator("de", { sensitivity: "base", numeric: true });

function LocationsPage() {
  const search = Route.useSearch();
  const ctx = Route.useRouteContext();
  const navigate = useNavigate({ from: "/locations/" });
  const categories = useQuery(() => categoriesQuery());
  const [text, setText] = createSignal(search().q ?? "");
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(searchTimer));
  createEffect(() => setText(search().q ?? ""));

  const go = (patch: Parameters<typeof patchLocationSearch>[1]) =>
    void navigate({
      search: (s) => patchLocationSearch(s as never, patch),
      replace: true,
      resetScroll: false,
    });

  const searchLater = (value: string) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => go({ q: value.trim() || undefined }), 350);
  };

  const list = useQuery(() => ({
    ...locationListQuery(mapListInput(search())),
    placeholderData: keepPreviousData,
  }));

  // The server returns rows in id order (UUIDv7 = creation order); sorting a
  // page we already got is presentation only, not filtering.
  const rows = createMemo(() => {
    const all = list.data?.rows ?? [];
    switch (search().sort ?? "name") {
      case "old":
        return all;
      case "new":
        return [...all].reverse();
      default:
        return [...all].sort((a, b) => collator.compare(a.name, b.name));
    }
  });
  const categoryName = (key: string) => categories.data?.find((c) => c.key === key)?.name ?? key;
  const filtered = () => activeFilterCount(search()) > 0 || !!search().q;
  const fieldClass = "grid gap-1.5";

  return (
    <PageColumn>
      <PageHeader
        title={m.locations_list_title()}
        kicker={
          <span role="status">{list.isPending ? "…" : m.map_count({ count: rows().length })}</span>
        }
        actions={
          <Show when={can(ctx().user, "createLocation")}>
            <Link to="/locations/new" class={buttonVariants({})}>
              <IconPlus />
              {m.map_add()}
            </Link>
          </Show>
        }
      />

      <div class="grid gap-3 rounded-lg border bg-card p-3">
        <div class="relative">
          <Label for="locations-q" class="sr-only">
            {m.map_filter_search()}
          </Label>
          <IconSearch class="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="locations-q"
            type="search"
            class="pl-9"
            placeholder={m.map_filter_search()}
            autocomplete="off"
            value={text()}
            onInput={(e) => {
              setText(e.currentTarget.value);
              searchLater(e.currentTarget.value);
            }}
          />
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class={fieldClass}>
            <Label for="locations-status">{m.map_filter_status()}</Label>
            <select
              id="locations-status"
              class={inputClass}
              value={search().status?.[0] ?? ""}
              onChange={(e) =>
                go({
                  status: e.currentTarget.value
                    ? [e.currentTarget.value as LocationStatus]
                    : undefined,
                })
              }
            >
              <option value="">{m.map_filter_all()}</option>
              <For each={STATUSES}>{(s) => <option value={s}>{statusLabel(s)}</option>}</For>
            </select>
          </div>
          <div class={fieldClass}>
            <Label for="locations-category">{m.map_filter_category()}</Label>
            <select
              id="locations-category"
              class={inputClass}
              value={search().category?.[0] ?? ""}
              onChange={(e) =>
                go({ category: e.currentTarget.value ? [e.currentTarget.value] : undefined })
              }
            >
              <option value="">{m.map_filter_all()}</option>
              <For each={categories.data ?? []}>
                {(c) => <option value={c.id}>{c.name}</option>}
              </For>
            </select>
          </div>
          <div class={fieldClass}>
            <Label for="locations-sort">{m.locations_list_sort()}</Label>
            <select
              id="locations-sort"
              class={inputClass}
              value={search().sort ?? "name"}
              onChange={(e) => go({ sort: e.currentTarget.value as LocationSort })}
            >
              <option value="name">{m.locations_list_sort_name()}</option>
              <option value="new">{m.locations_list_sort_new()}</option>
              <option value="old">{m.locations_list_sort_old()}</option>
            </select>
          </div>
        </div>
        <Show when={filtered()}>
          <div class="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                go({
                  q: undefined,
                  status: undefined,
                  category: undefined,
                  tag: undefined,
                  country: undefined,
                })
              }
            >
              {m.map_filter_reset()}
            </Button>
          </div>
        </Show>
      </div>

      <Show when={!list.isPending}>
        <Show
          when={rows().length > 0}
          fallback={
            <EmptyState icon={<IconMap />}>
              {filtered() ? m.map_list_empty() : m.locations_list_empty()}
            </EmptyState>
          }
        >
          <ul
            class="divide-y overflow-hidden rounded-lg border bg-card"
            aria-label={m.locations_list_title()}
          >
            <For each={rows()}>
              {(loc) => (
                <li>
                  <LocationRow location={loc} categoryName={categoryName(loc.categoryKey)} />
                </li>
              )}
            </For>
          </ul>
          <Show when={list.data?.nextCursor}>
            <p class="text-sm text-muted-foreground">
              {m.locations_list_truncated({ count: rows().length })}
            </p>
          </Show>
        </Show>
      </Show>
    </PageColumn>
  );
}
