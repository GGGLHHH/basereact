---
name: optimistic-cache-updates
description: Use when a TanStack Query (React Query v5) mutation must keep cached list and detail views in sync — after create/update/delete/set-roles, when a list or detail shows stale data after a successful mutation, when a new or deleted row does not show up or comes back, or when a derived column (a name/avatar sourced from another entity) lags behind. Keywords React Query, useMutation, setQueryData, setQueriesData, invalidateQueries, refetchType, search projection, paged-cache.
---

# Optimistic Cache Updates (TanStack Query)

## Overview

When a mutation's `mutationFn` returns the updated entity, sync every affected cache from that response, then have the server confirm it later — never right away, or the refetch clobbers what you just wrote.

**Core rule: patch the cache from the server response AND invalidate. When to invalidate depends on where the query reads from.**

| The query reads | Examples | Invalidate |
|---|---|---|
| the source table (no lag) | details, the tenant list, widgets | right away with `refetchType: 'none'` |
| the **search projection** (~1 s behind the write) | account list, member lists, account pickers | `refetchAfterWrite(queryClient, [prefix, …])` |

The helpers for paged lists are in `src/lib/paged-cache.ts`; the prefixes (`queryKeys.x.lists()`) are in `src/lib/query-keys.ts`. Read `src/api/users.ts` and `src/api/members.ts` before writing a new one.

## The paradigm

```ts
onSuccess: (user, { id }) => {
  // every cached page that has the row (the prefix matches all of them)
  patchRow(queryClient, queryKeys.users.lists(), id, () => user)
  // detail: reads the source table → mark stale, do NOT refetch now
  queryClient.setQueryData(queryKeys.users.detail(id), user)
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(id), refetchType: 'none' })
  // lists: read the projection → ask again once it has caught up
  refetchAfterWrite(queryClient, [queryKeys.users.lists(), queryKeys.users.options()])
}
```

## Why `refetchType: 'none'` (the part everyone misses)

`invalidateQueries` defaults to `refetchType: 'active'` → it **immediately refetches every mounted query** under that key. On the edit page the detail query is mounted, so a plain invalidate fires a network refetch that **overwrites the patch you just wrote** — redundant (the patch already holds the server truth) and a visible flicker. `'none'` marks the queries stale **without** refetching; `refetchOnMount` reconciles on the next natural access.

Skip the invalidate entirely and the cache silently drifts: server-derived fields, row relocation, and concurrent edits by others never reconcile.

## Why lists wait for the projection

In production a write reaches the lists through the outbox: about one second. A list that is asked in between answers with the state **before** the write, and that answer counts as fresh for five minutes. So the new member is missing, the deleted account is back, the saved role reverts — and nothing asks again. Marking the list stale does not help either: the next page that mounts it asks too early.

`refetchAfterWrite` leaves the lists fresh, waits `PROJECTION_LAG_MS`, then invalidates once: mounted lists refetch, the rest are stale. Several writes in a row wait for the last one. You will not see any of this in a dev setup without search — there the lists read the source table. Test it with `projectedList` from `src/testing/admin-lists.tsx`.

The projection can also be slower than that (a backlog, a restart), and a list can be asked in between for other reasons: a page is opened, a search is typed. So the `queryFn` of every projected list hands its answer to `catchUp`:

```ts
queryFn: async ({ client, meta, queryKey, signal }) =>
  catchUp(client, queryKey, await listUsersApi({ query: request, signal }, probeHeaders(meta))),
```

The patch helpers remember what they wrote. When an answer still shows a row as it was before, `catchUp` puts the written version back, does not let the page count as fresh, and has it asked again (5, 10, 20 seconds later, then no more). A value that is neither the old nor the written one is somebody else's change and is shown as it is.

**The server has the last word.** "Not there yet" and "there, but somebody has changed it back" look the same, so the written version wins for ten seconds only. After that the answer is shown as it is, still not fresh and still asked again. Every page that was filled in is asked once more after those ten seconds. "whatever happens" in `paged-cache.test.ts` checks this with random histories.

**The answer to an earlier write never replaces a later one.** The account editor saves the account and the roles separately, yet each answer carries the whole account: the older one may come back last and put the old roles back. Take a number with `onMutate: startWrite`, and patch only when `isLatestAnswer(queryClient, row, write)` says so; otherwise just refetch. Do not queue the writes instead. A request does not say which organization or account it acts for, the session does, and the session may change while a write waits its turn: a removal clicked in one organization would land in the next one.

**The same rows under two keys are patched together.** The members of the current organization are both `members.lists()` and `tenants.members(id)`: go through `memberListsOf`. Patch only one, and the other still remembers an earlier write (removed there, added back here) and hides the member again.

That takes a patch on that very list. A list you pass to `refetchAfterWrite` without having patched it (the account was renamed, the member lists show the name) cannot be checked: its answers do not count as fresh for a minute, so the next visit asks again.

## When the answer comes back in another session

Another tab may switch the organization while a write is under way. The key of the member lists has no organization in it, so patching would put the result into the other organization's list. `useMemberWrite` in `src/api/members.ts` compares the organization at submit and at success and only refetches when they differ. A list whose key names what it belongs to (`tenants.members(id)`) does not need this.

## Per-operation recipe

| Operation | Patch | Then |
|---|---|---|
| update / set-roles (returns entity) | `patchRow` + detail | invalidate, see the table above |
| delete | `removeFromPages` (row gone, total − 1); drop the detail, but not while its page is open (`forgetUser` in `src/api/users.ts`) | `refetchAfterWrite`: the rows behind it have to move up |
| create / add | `addToPages` (total + 1, and the row where its age puts it) | `refetchAfterWrite` |
| add or change | `patchRow`; `addToPages` when it returns false **and** the caller knows the row is new (it may just be on a page that is not cached) | `refetchAfterWrite` |
| mutation on a **source** entity whose fields are denormalized into another list | patch the derived columns in that list + detail | same, on that list |

A total that stays put after a delete is not cosmetic: `PagedDataTable` reads "no rows, total > 0" as "the next rows are on their way" and keeps loading.

## Cover derived views

A field shown in a list/detail but **owned by another entity** (a profile's `display_name`/`avatar_url` denormalized into the user row) goes stale when you edit the source. The **source mutation** must patch **and** invalidate the dependent list/detail — not just its own cache. This is the most-missed case: the mutation looks unrelated to the list.

The same goes for one entity cached under **two keys**: your own profile is `profile.me()` for the sidebar and `profile.detail(id)` for the account editor. Write both, or the editor starts from the old values and its next save (a full replace) puts them back.

## When NOT to use this

- **True pre-response optimism** — UI must change *before* the server answers and you can guess the result: use `onMutate` snapshot + optimistic `setQueryData` + `onError` rollback + `onSettled` invalidate. This skill is the common case where the mutation **returns** the authoritative entity, so there is nothing to guess or roll back.
- **Row relocation** — an in-place patch can't move a row whose edit changes its sort/filter slot. The later refetch fixes it.

## Common mistakes

- Patch only, no invalidate → cache drifts (derived fields, relocation, concurrent edits).
- Plain `invalidateQueries` (default refetchType) right after a patch → the refetch clobbers the patch; on a projected list, with the state before the write.
- Marking a projected list stale right away, even with `refetchType: 'none'` → the next page that mounts it asks too early.
- Taking a row out of the pages by hand and leaving `total` alone.
- Forgetting denormalized columns in **other** lists.
- Removing a detail that is still on screen → its page goes blank and asks once more for something that is gone.
