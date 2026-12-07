# Visibility-Badge Parity Fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix issue #636 — itinerary items with restricted `visibility`
(`hide_from_celebrant` / `organizers_only` / `custom`) show no badge to
non-organizer viewers, so a member who can legitimately see a surprise item
has no idea it's a secret. Extend the same "any viewer who can see the
content should see the badge" fix to the two other confirmed gaps found in
the sitewide audit: polls (no badge at all) and shopping-list items (no
badge at all).

**Root cause (from #636 investigation):** RLS (`can_see_content()`) grants
visibility of restricted content to any non-celebrant trip member, but the
client-side badge in `item-card.tsx` was gated on `isOrganizer` — a
deliberate-but-incomplete decision documented in `notes/design-system.md`
(§"Visibility-badge contract gap (#F8)"). `announcement-card.tsx` and
`expense-card.tsx` already show their badges unconditionally — that is the
correct, reference pattern this plan extends to the two components missing
it (polls, shopping list) and corrects in the one component that has it
gated wrong (itinerary items).

**Architecture:** No new components, no schema changes. Each task either
(a) removes an incorrect `isOrganizer` gate, or (b) adds a badge modeled
directly on `AnnouncementCard`'s existing `VISIBILITY_LABEL` /
`hideFromCelebrantBadge` pattern, threading `celebrantName` down from a
page that already computes it.

**Tech Stack:** Next.js 16 App Router (Server + Client Components),
TypeScript strict, Vitest + Testing Library, Tailwind utility classes,
`date-fns`.

## Global Constraints

- The badge must be visible to **every viewer who can see the item**, not
  gated on `isOrganizer` — that is the exact bug being fixed. Do not
  reintroduce an organizer/role gate on any of the three badges touched by
  this plan.
- Reuse existing copy and utilities — do NOT invent new strings or a new
  badge component:
  - `hideFromCelebrantBadge(celebrantName)` from
    `lib/utils/celebrant-badge.ts` for `hide_from_celebrant`.
  - `M3_UI_STRINGS.announcements_badge_organizers_only` /
    `M3_UI_STRINGS.announcements_badge_custom` from
    `lib/copy/empty-states.ts` for `organizers_only` / `custom`.
- Match `AnnouncementCard`'s exact badge markup/classes for the new
  (poll, shopping-item) badges: `data-testid="visibility-badge"`,
  `inline-flex items-center rounded-full border border-border bg-muted
  px-2.5 py-0.5 text-xs font-medium text-muted-foreground`.
- `celebrantName` is `string | null | undefined` everywhere it is threaded
  in this codebase (`?: string | null`) — match that exact signature on
  every new prop, do not require it.
- Do NOT build the shared `VisibilityBadge` primitive named in
  `notes/design-system.md` as "still open" — that is an explicit
  out-of-scope refactor for a future issue. Each task below is a targeted,
  local fix, not a consolidation.
- Do NOT add a visibility badge to `photos` or `pins` — those tables/UI do
  not exist yet in this codebase (confirmed in the audit).
- `pnpm` only, never `npm`/`yarn`. TypeScript strict, no `any`.
- Every touched file must pass `pnpm typecheck && pnpm lint && pnpm test`
  (scoped to the affected test files is fine for the per-task run; the
  final whole-branch review runs the full suite).
- No new migrations — `visibility` already exists on `polls` and
  `shopping_list_items` (confirmed: `Poll.visibility` and
  `ShoppingItem.visibility`, both `TripVisibility`, in `lib/db/types.ts`).

---

### Task 1: Fix itinerary — drop the `isOrganizer` gate on both badges

**Files:**
- Modify: `components/trip/itinerary/item-card.tsx`
- Modify: `components/trip/itinerary/__tests__/item-card.test.tsx`

**Interfaces:** No prop or type changes. `celebrantName`, `isOrganizer`,
`isCelebrant` are already `ItemCardProps` fields — this task only changes
which conditions gate rendering.

- [ ] **Step 1: Remove the `isOrganizer` gate from both visibility badges**

  In `item-card.tsx`, two conditions currently read (around lines 197 and
  202):

  ```tsx
  {isHiddenFromCelebrant && isOrganizer ? (
    <span className="inline-flex w-fit items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
      {hideFromCelebrantBadge(celebrantName)}
    </span>
  ) : null}
  {nonCelebrantVisibilityLabel && isOrganizer ? (
    <span
      data-testid="visibility-badge"
      className="inline-flex w-fit items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
    >
      {nonCelebrantVisibilityLabel}
    </span>
  ) : null}
  ```

  Change both to drop `&& isOrganizer`:

  ```tsx
  {isHiddenFromCelebrant ? (
    <span className="inline-flex w-fit items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
      {hideFromCelebrantBadge(celebrantName)}
    </span>
  ) : null}
  {nonCelebrantVisibilityLabel ? (
    <span
      data-testid="visibility-badge"
      className="inline-flex w-fit items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
    >
      {nonCelebrantVisibilityLabel}
    </span>
  ) : null}
  ```

  Note: `isHiddenFromCelebrant && isCelebrant` (the placeholder-only early
  return, ~line 128) is UNCHANGED — the celebrant themself must still never
  see the full card. This task only touches the two badges shown to
  everyone else who CAN see the full card.

  Update the module doc comment at the top of the file (lines ~7-11) which
  currently says:
  ```
  Visibility rules:
    - `hide_from_celebrant` + viewer is celebrant → show placeholder only
    - `hide_from_celebrant` + viewer is organizer → show full card + badge
    - All other visibility values → show full card (RLS already filtered)
  ```
  to reflect that the badge now shows for ANY non-celebrant viewer, not
  just organizers.

- [ ] **Step 2: Update/add tests in `item-card.test.tsx`**

  The existing suite (~lines 339-393) only asserts badge visibility with
  `isOrganizer: true`. Add cases asserting the badge renders for a
  **non-organizer, non-celebrant** viewer (`isOrganizer: false,
  isCelebrant: false`) for all three non-default visibility values
  (`hide_from_celebrant`, `organizers_only`, `custom`). Keep the existing
  organizer-true cases (still must pass — organizers are members too and
  should still see the badge). Also confirm no regression: the celebrant
  viewing a `hide_from_celebrant` item still gets ONLY the placeholder
  (existing test around the early-return branch), never the full card or
  badge.

- [ ] **Step 3: Run `pnpm typecheck && pnpm lint && pnpm test -- item-card`**
  and confirm all pass.

---

### Task 2: Add visibility badge to polls

**Files:**
- Modify: `components/trip/polls/poll-card.tsx`
- Modify: `components/trip/polls/polls-section.tsx`
- Modify: `components/trip/polls/polls-disclosure.tsx`
- Modify: `app/(authed)/trips/[tripId]/announcements/page.tsx`
- Modify (or create if absent): `components/trip/polls/__tests__/poll-card.test.tsx`

**Interfaces:**
- `PollCardProps` gains `celebrantName?: string | null`.
- `PollsSectionProps` gains `celebrantName?: string | null`.
- `PollsDisclosureProps` gains `celebrantName?: string | null`.
- All three thread it straight through with no transformation — same
  pass-through shape as the existing `viewerDisplayName` prop on each of
  these three components.

- [ ] **Step 1: Add the badge to `PollCard`**

  In `poll-card.tsx`:
  - Add `import { hideFromCelebrantBadge } from "@/lib/utils/celebrant-badge";`
    and `import { M3_UI_STRINGS } from "@/lib/copy/empty-states";` (if not
    already imported — `M5_UI_STRINGS` is already imported from the same
    module).
  - Add a `VISIBILITY_LABEL` map identical in shape to
    `AnnouncementCard`'s:
    ```tsx
    const VISIBILITY_LABEL: Partial<Record<Poll["visibility"], string>> = {
      organizers_only: M3_UI_STRINGS.announcements_badge_organizers_only,
      custom: M3_UI_STRINGS.announcements_badge_custom,
    };
    ```
    (Import `Poll` type alongside the existing `PollComment, PollOptionView,
    PollView` type import.)
  - Add `celebrantName?: string | null;` to `PollCardProps`, and destructure
    it in the function signature.
  - Compute the label the same way `AnnouncementCard` does:
    ```tsx
    const visibilityLabel =
      view.poll.visibility === "hide_from_celebrant"
        ? hideFromCelebrantBadge(celebrantName)
        : view.poll.visibility !== "everyone"
          ? VISIBILITY_LABEL[view.poll.visibility]
          : null;
    ```
  - Render it in `CardHeader`, in the same flex row as the existing
    "Closed"/"Closes {date}" badge (~lines 237-247), so it reads as part of
    the poll's status row:
    ```tsx
    {visibilityLabel && (
      <span
        data-testid="visibility-badge"
        className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
      >
        {visibilityLabel}
      </span>
    )}
    ```

- [ ] **Step 2: Thread `celebrantName` through `PollsSection` and
  `PollsDisclosure`**

  Add `celebrantName?: string | null;` to `PollsSectionProps` and
  `PollsDisclosureProps`, destructure in each function signature, and pass
  straight through: `PollsDisclosure` → `PollsSection` → `<PollCard
  celebrantName={celebrantName} .../>`.

- [ ] **Step 3: Wire it from the announcements page**

  In `app/(authed)/trips/[tripId]/announcements/page.tsx`, the page
  already computes `celebrantName` (~line 121-122) and passes it to
  `AnnouncementsFeed`. Add `celebrantName={celebrantName}` to the existing
  `<PollsDisclosure ...>` call (~line 172 area, alongside
  `viewerTripMemberId`, `initialViews`, etc.).

- [ ] **Step 4: Tests**

  If `components/trip/polls/__tests__/poll-card.test.tsx` exists, add
  cases: a poll with `visibility: "hide_from_celebrant"` + a
  `celebrantName` renders the "Hidden from {name}" badge; a poll with
  `visibility: "organizers_only"` renders "Organizers only"; a poll with
  `visibility: "everyone"` renders no visibility badge. Assert these hold
  regardless of `isViewerOrganizer` (true and false) — the whole point of
  this fix is the badge is NOT role-gated. If no test file exists for
  `poll-card.tsx`, create one modeled on
  `components/trip/announcements/__tests__/announcement-card.test.tsx`'s
  visibility-badge test cases (read that file for the exact pattern/mock
  shape before writing).

- [ ] **Step 5: Run `pnpm typecheck && pnpm lint && pnpm test -- poll-card
  polls-section polls-disclosure announcements/page` and confirm all pass.**

---

### Task 3: Add visibility badge to shopping-list items

**Files:**
- Modify: `components/trip/shopping-list/ShoppingItemCard.tsx`
- Modify: `components/trip/shopping-list/ShoppingList.tsx`
- Modify (or create if absent): `components/trip/shopping-list/__tests__/ShoppingItemCard.test.tsx`

**Interfaces:**
- `ShoppingItemCardProps` gains `celebrantName?: string | null`.
- `ShoppingList.tsx` already computes `celebrantName` locally (~lines
  121-124, via `resolveMemberName` on the celebrant's `TripMember`) and
  already passes it to `AddItemSheet` — this task adds the same prop to
  the existing `<ShoppingItemCard ...>` call (~lines 151-160).

- [ ] **Step 1: Add the badge to `ShoppingItemCard`**

  In `ShoppingItemCard.tsx`:
  - Add `import { hideFromCelebrantBadge } from "@/lib/utils/celebrant-badge";`
    and `import { M3_UI_STRINGS } from "@/lib/copy/empty-states";`.
  - Add a `VISIBILITY_LABEL` map (same shape as `AnnouncementCard`'s):
    ```tsx
    const VISIBILITY_LABEL: Partial<Record<ShoppingItem["visibility"], string>> = {
      organizers_only: M3_UI_STRINGS.announcements_badge_organizers_only,
      custom: M3_UI_STRINGS.announcements_badge_custom,
    };
    ```
  - Add `celebrantName?: string | null;` to `ShoppingItemCardProps` and
    destructure it in the function signature.
  - Compute:
    ```tsx
    const visibilityLabel =
      item.visibility === "hide_from_celebrant"
        ? hideFromCelebrantBadge(celebrantName)
        : item.visibility !== "everyone"
          ? VISIBILITY_LABEL[item.visibility]
          : null;
    ```
  - Render it directly under the name/category/cost info line (after the
    row-open `<button>` block, ~line 399, before the `<div className="mt-1
    flex flex-wrap items-center gap-2 text-xs">` status-line row), so it
    doesn't disturb the existing "exactly one primary action" row-calm
    layout:
    ```tsx
    {visibilityLabel ? (
      <span
        data-testid="visibility-badge"
        className="mt-1 inline-flex w-fit items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
      >
        {visibilityLabel}
      </span>
    ) : null}
    ```

- [ ] **Step 2: Wire it from `ShoppingList.tsx`**

  Add `celebrantName={celebrantName}` to the existing `<ShoppingItemCard
  ...>` call in `renderCard` (~lines 151-160) — `celebrantName` is already
  in scope there (computed at ~line 121-124 in the same component).

- [ ] **Step 3: Tests**

  In `ShoppingItemCard.test.tsx` (read the existing file first for its
  mock-item/render-helper shape), add cases: an item with `visibility:
  "hide_from_celebrant"` + a `celebrantName` prop renders the "Hidden from
  {name}" badge; `visibility: "organizers_only"` renders "Organizers
  only"; `visibility: "everyone"` (the default) renders no visibility
  badge. None of these should depend on any organizer/role prop — this
  component has no `isOrganizer` prop today and must not gain one for this
  purpose.

- [ ] **Step 4: Run `pnpm typecheck && pnpm lint && pnpm test --
  ShoppingItemCard ShoppingList` and confirm all pass.**

---

## Post-plan (not a task — controller responsibility)

After all three tasks pass task review, run the full suite
(`pnpm typecheck && pnpm lint && pnpm test && pnpm build`) once at the
whole-branch review stage, then follow
`superpowers:finishing-a-development-branch` to open the PR referencing
issue #636.
