/**
 * Unit tests for ItemCard — Server Component (rendered as static for tests).
 * TDD: written before implementation.
 */

import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ItemCard } from "../item-card";
import type {
  ItemComment,
  ItineraryItemMemberFlag,
  ItineraryItem,
  ItineraryItemRsvpStatus,
  LodgingAssignment,
  TripMember,
} from "@/lib/db/types";

// Mock sub-components
vi.mock("../maps-link", () => ({
  MapsLink: ({ address }: { address: string }) => (
    <a href={`https://maps.apple.com/?q=${address}`}>{address}</a>
  ),
}));
vi.mock("../item-rsvp-chip", () => ({
  ItemRsvpChip: ({
    itemId,
    initialStatus,
  }: {
    itemId: string;
    initialStatus: ItineraryItemRsvpStatus | null;
  }) => (
    <div data-testid="rsvp-chip" data-item-id={itemId} data-status={initialStatus}>
      rsvp
    </div>
  ),
}));
vi.mock("../item-flag-form", () => ({
  ItemFlagForm: ({
    itemId,
    initialFlags,
  }: {
    itemId: string;
    // #398: full rows (flag + note) now pass through, not bare strings
    initialFlags?: ReadonlyArray<{ flag: string; note: string | null }>;
  }) => (
    <div
      data-testid="flag-form"
      data-item-id={itemId}
      data-initial-flags={JSON.stringify(initialFlags ?? [])}
    >
      flags
    </div>
  ),
}));
vi.mock("../edit-item-form-sheet", () => ({
  EditItemFormSheet: ({ item }: { item: ItineraryItem }) => (
    <button data-testid="edit-item-sheet" data-item-id={item.id}>
      Edit
    </button>
  ),
}));
vi.mock("../lodging-roster", () => ({
  LodgingRoster: ({
    itemId,
    assignments,
  }: {
    itemId: string;
    assignments: LodgingAssignment[];
  }) => (
    <div
      data-testid="lodging-roster"
      data-item-id={itemId}
      data-assignment-count={assignments.length}
    >
      roster
    </div>
  ),
}));
vi.mock("../item-comment-section", () => ({
  ItemCommentSection: ({
    itemId,
    comments,
  }: {
    itemId: string;
    comments: ReadonlyArray<{ id: string }>;
  }) => (
    <div
      data-testid="comment-section"
      data-item-id={itemId}
      data-comment-count={comments.length}
    >
      comments
    </div>
  ),
}));

const makeItem = (overrides: Partial<ItineraryItem> = {}): ItineraryItem => ({
  id: "item-1",
  trip_id: "trip-1",
  title: "Dinner at the Wynn",
  kind: "meal",
  day: "2026-08-01",
  start_time: "19:00",
  end_time: "21:00",
  end_day: null,
  location: null,
  address: "3131 Las Vegas Blvd S, Las Vegas, NV 89109",
  notes: null,
  cost_cents: null,
  currency: "USD",
  created_by: "user-1",
  created_at: "2026-05-20T00:00:00Z",
  updated_at: "2026-05-20T00:00:00Z",
  visibility: "everyone",
  activity_tag: ["fancy"],
  dress_code: "Smart casual",
  idempotency_key: null,
  ...overrides,
});

const makeAssignment = (overrides: Partial<LodgingAssignment> = {}): LodgingAssignment => ({
  id: "assign-1",
  item_id: "item-1",
  trip_member_id: "member-1",
  room_label: "Master bedroom",
  created_at: "2026-05-20T00:00:00Z",
  ...overrides,
});

const makeMember = (overrides: Partial<TripMember> = {}): TripMember => ({
  id: "member-1",
  trip_id: "trip-1",
  user_id: "user-1",
  role: "attendee",
  rsvp_status: "going",
  joined_at: "2026-05-20T00:00:00Z",
  is_celebrant: false,
  display_name: "Dave",
  phone_e164: null,
  email: null,
  idempotency_key: null,
  ...overrides,
});

const baseProps = {
  myRsvpStatus: null as ItineraryItemRsvpStatus | null,
  isOrganizer: false,
  isCelebrant: false,
  lodgingAssignments: [] as LodgingAssignment[],
  tripMembers: [] as TripMember[],
  // #171: viewer's own trip_member_id (organizer on-behalf picker excludes self)
  viewerMemberId: "viewer-1",
  // Any-member-can-edit-own: viewer's auth user id — defaults to a
  // non-owner so existing organizer-gated tests are unaffected.
  viewerUserId: "viewer-user-1",
  // W2b: tripTimezone required by EditItemFormSheet
  tripTimezone: "America/New_York",
  // #365: member flags for this item (organizer read surface / rehydrate)
  itemFlags: [] as ItineraryItemMemberFlag[],
  // #394: trip-level "going" RSVP count — the per-head cost denominator.
  inCount: 0,
  itemComments: [] as ItemComment[],
  viewerTripMemberId: "viewer-member-1" as string | undefined,
  viewerDisplayName: "Dave" as string | null,
  now: new Date("2026-08-15T12:00:00.000Z"),
};

const makeFlag = (
  overrides: Partial<ItineraryItemMemberFlag> = {}
): ItineraryItemMemberFlag => ({
  id: "flag-1",
  item_id: "item-1",
  trip_member_id: "member-1",
  flag: "Vegetarian",
  note: null,
  created_at: "2026-05-20T00:00:00Z",
  written_by_trip_member_id: null,
  ...overrides,
});

describe("ItemCard", () => {
  it("renders the item title", () => {
    render(<ItemCard item={makeItem()} {...baseProps} />);
    expect(screen.getByText("Dinner at the Wynn")).toBeInTheDocument();
  });

  // #504 + design-system date/time register — time-range rendering.
  describe("time range", () => {
    it("renders a same-day range with lowercase am/pm (anti-tell guard)", () => {
      render(<ItemCard item={makeItem()} {...baseProps} />);
      expect(screen.getByText("7:00 pm – 9:00 pm")).toBeInTheDocument();
    });

    it("never emits uppercase AM/PM", () => {
      const { container } = render(
        <ItemCard item={makeItem({ start_time: "09:00", end_time: null })} {...baseProps} />
      );
      expect(screen.getByText("9:00 am")).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/\d\s?[AP]M/);
    });

    it("appends the end date with the range arrow when end_day differs from day", () => {
      render(
        <ItemCard
          item={makeItem({
            day: "2026-08-16",
            start_time: "08:00",
            end_time: "12:00",
            end_day: "2026-08-18",
          })}
          {...baseProps}
        />
      );
      expect(screen.getByText("8:00 am → Aug 18, 12:00 pm")).toBeInTheDocument();
    });

    it("does not append a date when end_day equals day", () => {
      render(
        <ItemCard
          item={makeItem({
            day: "2026-08-16",
            start_time: "08:00",
            end_time: "12:00",
            end_day: "2026-08-16",
          })}
          {...baseProps}
        />
      );
      expect(screen.getByText("8:00 am – 12:00 pm")).toBeInTheDocument();
    });
  });

  it("renders a MapsLink when address is present", () => {
    render(<ItemCard item={makeItem()} {...baseProps} />);
    // #631: the address now also renders as its own muted text line above
    // the MapsLink, so the address text appears twice — once as plain text,
    // once as the (mocked) link's accessible text.
    expect(
      screen.getAllByText("3131 Las Vegas Blvd S, Las Vegas, NV 89109")
    ).toHaveLength(2);
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("does not render MapsLink when address is null", () => {
    render(<ItemCard item={makeItem({ address: null })} {...baseProps} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders dress code when present", () => {
    render(<ItemCard item={makeItem()} {...baseProps} />);
    expect(screen.getByText(/smart casual/i)).toBeInTheDocument();
  });

  // #631/#632/#633: location + notes rendering
  describe("location and notes", () => {
    it("renders item.location text when set", () => {
      render(
        <ItemCard item={makeItem({ location: "The Airbnb" })} {...baseProps} />
      );
      expect(screen.getByText("The Airbnb")).toBeInTheDocument();
    });

    it("renders item.notes text when set", () => {
      render(
        <ItemCard
          item={makeItem({ notes: "Bring cash for the door" })}
          {...baseProps}
        />
      );
      expect(screen.getByText("Bring cash for the door")).toBeInTheDocument();
    });

    it("renders nothing extra when both location and notes are null", () => {
      render(
        <ItemCard
          item={makeItem({ location: null, notes: null, address: null })}
          {...baseProps}
        />
      );
      expect(screen.queryByText("The Airbnb")).not.toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    });
  });

  // #394: cost surface.
  describe("cost", () => {
    it("renders nothing when cost_cents is null", () => {
      render(<ItemCard item={makeItem({ cost_cents: null })} {...baseProps} />);
      expect(screen.queryByTestId("item-cost")).not.toBeInTheDocument();
    });

    it("renders the whole-dollar cost with no per-head suffix when inCount is below 2", () => {
      render(
        <ItemCard
          item={makeItem({ cost_cents: 45000, currency: "USD" })}
          {...baseProps}
          inCount={1}
        />
      );
      expect(screen.getByTestId("item-cost")).toHaveTextContent("$450");
      expect(screen.getByTestId("item-cost")).not.toHaveTextContent("/head");
    });

    it("renders a per-head estimate when inCount is 2 or more", () => {
      render(
        <ItemCard
          item={makeItem({ cost_cents: 45000, currency: "USD" })}
          {...baseProps}
          inCount={5}
        />
      );
      expect(screen.getByTestId("item-cost")).toHaveTextContent(
        "$450 · ~$90/head if 5 in"
      );
    });
  });

  it("renders activity tag chips", () => {
    render(
      <ItemCard item={makeItem({ activity_tag: ["fancy", "foodie"] })} {...baseProps} />
    );
    expect(screen.getByText("fancy")).toBeInTheDocument();
    expect(screen.getByText("foodie")).toBeInTheDocument();
  });

  it("shows 'Something planned' placeholder for celebrant on hide_from_celebrant item", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "hide_from_celebrant" })}
        {...baseProps}
        isCelebrant={true}
      />
    );
    expect(screen.getByText("Something planned")).toBeInTheDocument();
    expect(screen.queryByText("Dinner at the Wynn")).not.toBeInTheDocument();
  });

  it("shows the full title for organizer on hide_from_celebrant item", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "hide_from_celebrant" })}
        {...baseProps}
        isOrganizer={true}
      />
    );
    expect(screen.getByText("Dinner at the Wynn")).toBeInTheDocument();
  });

  it("shows visibility badge for organizer when hide_from_celebrant", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "hide_from_celebrant" })}
        {...baseProps}
        isOrganizer={true}
      />
    );
    expect(screen.getByText(/hidden from/i)).toBeInTheDocument();
  });

  // #F8 — parity with AnnouncementCard's badge mapping
  it("shows 'Organizers only' badge for organizer when visibility is organizers_only", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "organizers_only" })}
        {...baseProps}
        isOrganizer={true}
      />
    );
    expect(screen.getByText("Organizers only")).toBeInTheDocument();
  });

  it("shows 'Custom audience' badge for organizer when visibility is custom", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "custom" })}
        {...baseProps}
        isOrganizer={true}
      />
    );
    expect(screen.getByText("Custom audience")).toBeInTheDocument();
  });

  it("does not show a non-default visibility badge for everyone-visibility items", () => {
    render(
      <ItemCard
        item={makeItem({ visibility: "everyone" })}
        {...baseProps}
        isOrganizer={true}
      />
    );
    expect(screen.queryByTestId("visibility-badge")).not.toBeInTheDocument();
  });

  // #636: visibility badges now show for ANY non-celebrant viewer, not just
  // organizers. Non-organizer members should see the same badge that organizers
  // see for restricted visibility items, so they know an item is a surprise.
  describe("visibility badges for non-organizer viewers", () => {
    it("shows visibility badge for non-organizer, non-celebrant when hide_from_celebrant", () => {
      render(
        <ItemCard
          item={makeItem({ visibility: "hide_from_celebrant" })}
          {...baseProps}
          isOrganizer={false}
          isCelebrant={false}
        />
      );
      expect(screen.getByText(/hidden from/i)).toBeInTheDocument();
    });

    it("shows 'Organizers only' badge for non-organizer, non-celebrant when visibility is organizers_only", () => {
      render(
        <ItemCard
          item={makeItem({ visibility: "organizers_only" })}
          {...baseProps}
          isOrganizer={false}
          isCelebrant={false}
        />
      );
      expect(screen.getByText("Organizers only")).toBeInTheDocument();
    });

    it("shows 'Custom audience' badge for non-organizer, non-celebrant when visibility is custom", () => {
      render(
        <ItemCard
          item={makeItem({ visibility: "custom" })}
          {...baseProps}
          isOrganizer={false}
          isCelebrant={false}
        />
      );
      expect(screen.getByText("Custom audience")).toBeInTheDocument();
    });

    it("still does not show badge for everyone-visibility items when non-organizer", () => {
      render(
        <ItemCard
          item={makeItem({ visibility: "everyone" })}
          {...baseProps}
          isOrganizer={false}
          isCelebrant={false}
        />
      );
      expect(screen.queryByTestId("visibility-badge")).not.toBeInTheDocument();
    });
  });

  // Regression test: celebrant viewing hide_from_celebrant still gets ONLY
  // the placeholder, never the full card or badge.
  it("does not show visibility badge for celebrant on hide_from_celebrant item (placeholder-only enforcement)", () => {
    const { container } = render(
      <ItemCard
        item={makeItem({ visibility: "hide_from_celebrant" })}
        {...baseProps}
        isCelebrant={true}
      />
    );
    // Celebrant should see ONLY the placeholder, not the full card at all
    expect(screen.getByText("Something planned")).toBeInTheDocument();
    expect(screen.queryByText("Dinner at the Wynn")).not.toBeInTheDocument();
    // No visibility badge should render for the celebrant
    expect(screen.queryByText(/hidden from/i)).not.toBeInTheDocument();
  });

  it("renders ItemRsvpChip with correct initial status", () => {
    render(
      <ItemCard item={makeItem()} {...baseProps} myRsvpStatus="skipping" />
    );
    const chip = screen.getByTestId("rsvp-chip");
    expect(chip).toHaveAttribute("data-status", "skipping");
    expect(chip).toHaveAttribute("data-item-id", "item-1");
  });

  it("renders ItemFlagForm for non-organizer members", () => {
    render(<ItemCard item={makeItem()} {...baseProps} />);
    expect(screen.getByTestId("flag-form")).toBeInTheDocument();
  });

  // CRITICAL fix #1: Edit affordance for organizers
  it("renders Edit affordance (EditItemFormSheet) when isOrganizer=true", () => {
    render(
      <ItemCard item={makeItem()} {...baseProps} isOrganizer={true} />
    );
    expect(screen.getByTestId("edit-item-sheet")).toBeInTheDocument();
    expect(screen.getByTestId("edit-item-sheet")).toHaveAttribute(
      "data-item-id",
      "item-1"
    );
  });

  it("does not render EditItemFormSheet when isOrganizer=false", () => {
    render(<ItemCard item={makeItem()} {...baseProps} isOrganizer={false} />);
    expect(screen.queryByTestId("edit-item-sheet")).not.toBeInTheDocument();
  });

  // Any-member-can-edit-own: a non-organizer viewing their OWN item (item.
  // created_by === viewerUserId) still gets the edit affordance.
  it("renders EditItemFormSheet for a non-organizer's OWN item", () => {
    render(
      <ItemCard
        item={makeItem({ created_by: "viewer-user-1" })}
        {...baseProps}
        isOrganizer={false}
        viewerUserId="viewer-user-1"
      />
    );
    expect(screen.getByTestId("edit-item-sheet")).toBeInTheDocument();
  });

  // A non-organizer viewing someone ELSE's item still gets no affordance.
  it("does not render EditItemFormSheet for a non-organizer's non-owned item", () => {
    render(
      <ItemCard
        item={makeItem({ created_by: "someone-else" })}
        {...baseProps}
        isOrganizer={false}
        viewerUserId="viewer-user-1"
      />
    );
    expect(screen.queryByTestId("edit-item-sheet")).not.toBeInTheDocument();
  });

  // CRITICAL fix #2: LodgingRoster only for lodging items
  it("renders LodgingRoster only when item.kind is 'lodging'", () => {
    const assignments = [makeAssignment()];
    const members = [makeMember()];
    render(
      <ItemCard
        item={makeItem({ kind: "lodging" })}
        {...baseProps}
        lodgingAssignments={assignments}
        tripMembers={members}
      />
    );
    const roster = screen.getByTestId("lodging-roster");
    expect(roster).toBeInTheDocument();
    expect(roster).toHaveAttribute("data-item-id", "item-1");
    expect(roster).toHaveAttribute("data-assignment-count", "1");
  });

  it("does not render LodgingRoster for non-lodging items", () => {
    render(
      <ItemCard
        item={makeItem({ kind: "meal" })}
        {...baseProps}
        lodgingAssignments={[makeAssignment()]}
        tripMembers={[makeMember()]}
      />
    );
    expect(screen.queryByTestId("lodging-roster")).not.toBeInTheDocument();
  });

  it("renders LodgingRoster with empty assignments when no one is assigned", () => {
    render(
      <ItemCard
        item={makeItem({ kind: "lodging" })}
        {...baseProps}
        lodgingAssignments={[]}
        tripMembers={[makeMember()]}
      />
    );
    const roster = screen.getByTestId("lodging-roster");
    expect(roster).toBeInTheDocument();
    expect(roster).toHaveAttribute("data-assignment-count", "0");
  });
});

// ---------------------------------------------------------------------------
// #365: organizer read surface for member flags
// ---------------------------------------------------------------------------

describe("ItemCard — member flags (#365)", () => {
  it("shows submitted flags with the member's name to organizers", () => {
    render(
      <ItemCard
        {...baseProps}
        item={makeItem()}
        isOrganizer
        tripMembers={[makeMember()]}
        itemFlags={[makeFlag(), makeFlag({ id: "flag-2", flag: "Sober" })]}
      />
    );
    expect(screen.getByText("Vegetarian")).toBeInTheDocument();
    expect(screen.getByText("Sober")).toBeInTheDocument();
    expect(screen.getByText("Dave")).toBeInTheDocument();
  });

  it("stays quiet for organizers when nobody has flagged anything", () => {
    render(
      <ItemCard {...baseProps} item={makeItem()} isOrganizer itemFlags={[]} />
    );
    // No per-card empty-state noise at 375px — the surface only appears
    // when there is something to read.
    expect(
      screen.queryByText("No heads-ups from anyone yet.")
    ).not.toBeInTheDocument();
  });

  it("rehydrates the member's own flags into the flag form", () => {
    render(
      <ItemCard
        {...baseProps}
        item={makeItem()}
        itemFlags={[makeFlag({ flag: "Late arrival" })]}
      />
    );
    const form = screen.getByTestId("flag-form");
    // #398: rows (flag + note) pass through so custom flags render back.
    // #171: savedByName rides along (null for a normal self-written row).
    expect(form.getAttribute("data-initial-flags")).toBe(
      JSON.stringify([
        { flag: "Late arrival", note: null, savedByName: null },
      ])
    );
  });

  // #171 — an organizer-transcribed row (written_by set & != self) threads
  // the organizer's name to the picker so it can show the keep/remove confirm.
  it("threads savedByName for an organizer-written (on-behalf) flag row", () => {
    render(
      <ItemCard
        {...baseProps}
        item={makeItem()}
        tripMembers={[
          {
            id: "org-1",
            trip_id: "trip-1",
            user_id: "u-org",
            role: "organizer",
            rsvp_status: "going",
            joined_at: "2026-05-20T00:00:00Z",
            is_celebrant: false,
            display_name: "Dave",
            phone_e164: null,
            email: null,
            idempotency_key: null,
          },
        ]}
        itemFlags={[
          makeFlag({
            flag: "Shellfish",
            trip_member_id: "member-1",
            written_by_trip_member_id: "org-1",
          }),
        ]}
      />
    );
    const form = screen.getByTestId("flag-form");
    expect(form.getAttribute("data-initial-flags")).toBe(
      JSON.stringify([
        { flag: "Shellfish", note: null, savedByName: "Dave" },
      ])
    );
  });
});

describe("ItemCard — now/next cue chip (#484)", () => {
  it("renders the 'Now' chip when isNow is set", () => {
    render(<ItemCard item={makeItem()} {...baseProps} isNow />);
    const chip = screen.getByTestId("now-next-chip");
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveTextContent("Now");
  });

  it("renders the 'Up next' chip when isNext is set", () => {
    render(<ItemCard item={makeItem()} {...baseProps} isNext />);
    const chip = screen.getByTestId("now-next-chip");
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveTextContent("Up next");
  });

  it("prefers 'Now' over 'Up next' if both are somehow set", () => {
    render(<ItemCard item={makeItem()} {...baseProps} isNow isNext />);
    expect(screen.getByTestId("now-next-chip")).toHaveTextContent("Now");
  });

  it("renders no chip when neither flag is set (default)", () => {
    render(<ItemCard item={makeItem()} {...baseProps} />);
    expect(screen.queryByTestId("now-next-chip")).not.toBeInTheDocument();
  });
});

describe("ItemCard — comment section", () => {
  it("renders ItemCommentSection with this item's id and comment count", () => {
    render(
      <ItemCard
        item={makeItem()}
        {...baseProps}
        itemComments={[
          {
            id: "c1",
            item_id: "item-1",
            trip_id: "trip-1",
            author_trip_member_id: "member-1",
            body: "hi",
            idempotency_key: null,
            created_at: "2026-08-15T10:00:00.000Z",
          },
        ]}
      />
    );
    const section = screen.getByTestId("comment-section");
    expect(section).toHaveAttribute("data-item-id", "item-1");
    expect(section).toHaveAttribute("data-comment-count", "1");
  });
});
