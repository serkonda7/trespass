import { queryOptions } from "@tanstack/solid-query";
import { getSessionUser, listMyPasskeys } from "@trespass/server/auth/functions";

/** The signed-in user (or null). Invalidate after sign-in/out. */
export const sessionQuery = () =>
  queryOptions({
    queryKey: ["session"],
    queryFn: () => getSessionUser(),
    staleTime: 60_000,
  });

/** The signed-in user's passkeys (account page). */
export const myPasskeysQuery = () =>
  queryOptions({
    queryKey: ["me", "passkeys"],
    queryFn: () => listMyPasskeys(),
  });
