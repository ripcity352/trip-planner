/**
 * Unit tests for PollCard (#390) — tap-to-vote decision widget.
 * TDD: written before implementation (RED phase).
 *
 * Aggregate-only hard rule: the card renders counts, never voter names.
 */

import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/lib/actions/polls", () => ({
  castPollVoteAction: vi.fn(),
  retractPollVoteAction: vi.fn(),
  postPollCommentAction: vi.fn(),
  deletePollCommentAction: vi.fn(),
  addPollOptionAction: vi.fn(),
}));

// PollCommentThread calls router.refresh() after a successful delete (#349).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import {
  addPollOptionAction,
  castPollVoteAction,
  deletePollCommentAction,
  postPollCommentAction,
  retractPollVoteAction,
} from "@/lib/actions/polls";
import { PollCard } from "../poll-card";
import { M5_UI_STRINGS } from "@/lib/copy/empty-states";
import { ERRORS } from "@/lib/copy/errors";
import type { PollComment, PollOptionView, PollView } from "@/lib/db/types";

const mockVote = vi.mocked(castPollVoteAction);
const mockRetract = vi.mocked(retractPollVoteAction);
const mockPostComment = vi.mocked(postPollCommentAction);
const mockDeleteComment = vi.mocked(deletePollCommentAction);
const mockAddOption = vi.mocked(addPollOptionAction);

// #620 — poll comments props, not under test here (see poll-card
// comment-thread tests further down). Defaults keep the comment thread
// empty and the composer hidden (no viewer seat) so the existing
// vote-surface assertions ("no buttons when read-only") stay valid.
const defaultCommentProps = {
  comments: [],
  viewerTripMemberId: undefined,
  isViewerOrganizer: false,
  viewerDisplayName: null,
  now: new Date("2026-08-13T12:00:00.000Z"),
} as const;

function makeView(overrides?: {
  closes_on?: string | null;
  my_option_id?: string | null;
  /** #627 — multi-choice own-selection set. Overrides my_option_id
   * when provided. */
  my_option_ids?: string[];
  allowMultiple?: boolean;
  votesA?: number;
  votesB?: number;
  // #621 — an optional write-in third option, for attribution tests.
  writeIn?: { suggestedByDisplayName: string | null; votes?: number };
  // #636 — non-default visibility, for the visibility-badge tests.
  visibility?: PollView["poll"]["visibility"];
}): PollView {
  const votesA = overrides?.votesA ?? 2;
  const votesB = overrides?.votesB ?? 1;
  const myOptionIds =
    overrides?.my_option_ids ??
    (overrides?.my_option_id ? [overrides.my_option_id] : []);
  const isMine = (id: string) => myOptionIds.includes(id);
  const options: PollOptionView[] = [
    {
      option: {
        id: "opt-a",
        poll_id: "poll-1",
        label: "Steakhouse",
        position: 0,
        suggested_by_trip_member_id: null,
      },
      votes: votesA,
      is_my_vote: isMine("opt-a"),
      suggested_by_display_name: null,
    },
    {
      option: {
        id: "opt-b",
        poll_id: "poll-1",
        label: "Omakase",
        position: 1,
        suggested_by_trip_member_id: null,
      },
      votes: votesB,
      is_my_vote: isMine("opt-b"),
      suggested_by_display_name: null,
    },
  ];
  if (overrides?.writeIn) {
    options.push({
      option: {
        id: "opt-writein",
        poll_id: "poll-1",
        label: "Sunday brunch",
        position: 2,
        suggested_by_trip_member_id: "member-o",
      },
      votes: overrides.writeIn.votes ?? 0,
      is_my_vote: isMine("opt-writein"),
      suggested_by_display_name: overrides.writeIn.suggestedByDisplayName,
    });
  }
  return {
    poll: {
      id: "poll-1",
      trip_id: "trip-1",
      question: "Steakhouse or omakase?",
      visibility: overrides?.visibility ?? "everyone",
      closes_on: overrides?.closes_on ?? null,
      created_by: "member-org",
      idempotency_key: null,
      created_at: "2026-07-09T10:00:00.000Z",
      allow_multiple: overrides?.allowMultiple ?? false,
    },
    options,
    total_votes: votesA + votesB + (overrides?.writeIn?.votes ?? 0),
    my_option_ids: myOptionIds,
  };
}

describe("PollCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVote.mockResolvedValue({ ok: true, optionId: "opt-a" });
    mockRetract.mockResolvedValue({ ok: true });
    mockAddOption.mockResolvedValue({ ok: true, optionId: "opt-writein" });
  });

  it("renders the question and both option labels with aggregate counts only", () => {
    render(<PollCard view={makeView()} canVote onMutated={vi.fn()} {...defaultCommentProps} />);
    expect(screen.getByText("Steakhouse or omakase?")).toBeInTheDocument();
    expect(screen.getByText("Steakhouse")).toBeInTheDocument();
    expect(screen.getByText("Omakase")).toBeInTheDocument();
    // 3 total votes
    expect(
      screen.getByText(
        M5_UI_STRINGS.polls_vote_count_other.replace("{count}", "3")
      )
    ).toBeInTheDocument();
  });

  it("casts a vote for the tapped option and refetches on success", async () => {
    const onMutated = vi.fn();
    render(<PollCard view={makeView()} canVote onMutated={onMutated} {...defaultCommentProps} />);
    fireEvent.click(screen.getByRole("button", { name: /Steakhouse/ }));
    await waitFor(() => expect(mockVote).toHaveBeenCalledTimes(1));
    const [input, idempotencyKey] = mockVote.mock.calls[0] as [
      { pollId: string; optionId: string },
      string,
    ];
    expect(input).toEqual({ pollId: "poll-1", optionId: "opt-a" });
    // idempotency key generated at tap time, uuid-shaped
    expect(idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
    await waitFor(() => expect(onMutated).toHaveBeenCalled());
  });

  it("marks the viewer's own choice with aria-pressed", () => {
    render(
      <PollCard
        view={makeView({ my_option_id: "opt-b" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(
      screen.getByRole("button", { name: /Omakase/ })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /Steakhouse/ })
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("surfaces the error copy when the vote fails", async () => {
    mockVote.mockResolvedValue({ ok: false, errorKey: "poll_closed" });
    render(<PollCard view={makeView()} canVote onMutated={vi.fn()} {...defaultCommentProps} />);
    fireEvent.click(screen.getByRole("button", { name: /Omakase/ }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        ERRORS.poll_closed
      )
    );
  });

  it("renders a closed poll as a plain outcome — no vote buttons", () => {
    render(
      <PollCard
        view={makeView({ closes_on: "2020-01-01" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.getByText(M5_UI_STRINGS.polls_closed_label)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        M5_UI_STRINGS.polls_closed_winner_template.replace(
          "{label}",
          "Steakhouse"
        )
      )
    ).toBeInTheDocument();
  });

  it("calls a tie plainly when a closed poll has no single leader", () => {
    render(
      <PollCard
        view={makeView({ closes_on: "2020-01-01", votesA: 2, votesB: 2 })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(
      screen.getByText(M5_UI_STRINGS.polls_closed_tie)
    ).toBeInTheDocument();
  });

  it("renders read-only (no buttons) when the viewer cannot vote", () => {
    render(<PollCard view={makeView()} canVote={false} onMutated={vi.fn()} {...defaultCommentProps} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

// #627 — multi-choice poll voting.
describe("PollCard multi-choice (#627)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVote.mockResolvedValue({ ok: true, optionId: "opt-a" });
    mockRetract.mockResolvedValue({ ok: true });
    mockAddOption.mockResolvedValue({ ok: true, optionId: "opt-writein" });
  });

  it("renders checkbox rows (role=checkbox) instead of toggle buttons", () => {
    render(
      <PollCard
        view={makeView({ allowMultiple: true })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(screen.getByRole("checkbox", { name: /Steakhouse/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Omakase/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Steakhouse/ })).not.toBeInTheDocument();
  });

  it("selecting one option casts a vote WITHOUT deselecting an already-selected option", async () => {
    render(
      <PollCard
        view={makeView({ allowMultiple: true, my_option_ids: ["opt-a"] })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Omakase/ }));
    await waitFor(() => expect(mockVote).toHaveBeenCalledTimes(1));
    expect(mockVote).toHaveBeenCalledWith(
      { pollId: "poll-1", optionId: "opt-b" },
      expect.any(String)
    );
    // The already-selected option stays checked — no retract call for it.
    expect(mockRetract).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", { name: /Steakhouse/ })
    ).toHaveAttribute("aria-checked", "true");
  });

  it("tapping an already-selected option retracts it (un-select)", async () => {
    render(
      <PollCard
        view={makeView({ allowMultiple: true, my_option_ids: ["opt-a"] })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Steakhouse/ }));
    await waitFor(() => expect(mockRetract).toHaveBeenCalledTimes(1));
    expect(mockRetract).toHaveBeenCalledWith(
      { pollId: "poll-1", optionId: "opt-a" },
      expect.any(String)
    );
    expect(mockVote).not.toHaveBeenCalled();
  });

  it("rolls back the optimistic check on a failed toggle", async () => {
    mockVote.mockResolvedValue({ ok: false, errorKey: "poll_closed" });
    render(
      <PollCard
        view={makeView({ allowMultiple: true })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Steakhouse/ }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(ERRORS.poll_closed)
    );
    expect(
      screen.getByRole("checkbox", { name: /Steakhouse/ })
    ).toHaveAttribute("aria-checked", "false");
  });

  it("reconciles a stale override once the server truth agrees, so a later external change is reflected", async () => {
    const { rerender } = render(
      <PollCard
        view={makeView({ allowMultiple: true })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Steakhouse/ }));
    await waitFor(() => expect(mockVote).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole("checkbox", { name: /Steakhouse/ })
    ).toHaveAttribute("aria-checked", "true");

    // A refetch lands the server-confirmed state — the override should
    // reconcile away (not needed anymore, since truth now agrees).
    rerender(
      <PollCard
        view={makeView({ allowMultiple: true, my_option_ids: ["opt-a"] })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );

    // A later external change (another device un-selects it) now shows
    // through — proof the override was actually cleared, not just
    // coincidentally matching.
    rerender(
      <PollCard
        view={makeView({ allowMultiple: true, my_option_ids: [] })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: /Steakhouse/ })
      ).toHaveAttribute("aria-checked", "false")
    );
  });

  it("keeps other checkboxes interactive while one option's toggle is in flight", async () => {
    let resolveVote!: (value: { ok: true; optionId: string }) => void;
    mockVote.mockReturnValue(
      new Promise((resolve) => {
        resolveVote = resolve;
      })
    );
    render(
      <PollCard
        view={makeView({ allowMultiple: true })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Steakhouse/ }));
    await waitFor(() => expect(mockVote).toHaveBeenCalledTimes(1));

    // Steakhouse's own request is in flight and disabled...
    expect(
      screen.getByRole("checkbox", { name: /Steakhouse/ })
    ).toBeDisabled();
    // ...but Omakase, an independent option, is NOT locked by it.
    expect(
      screen.getByRole("checkbox", { name: /Omakase/ })
    ).not.toBeDisabled();

    resolveVote({ ok: true, optionId: "opt-a" });
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: /Steakhouse/ })
      ).not.toBeDisabled()
    );
  });
});

// ---------------------------------------------------------------------------
// PollCommentThread + PollCommentComposer, mounted inside PollCard (#620,
// part 1/3 of #616).
// ---------------------------------------------------------------------------

describe("PollCard comment thread (#620)", () => {
  const makeComment = (overrides?: Partial<PollComment>): PollComment => ({
    id: "comment-1",
    poll_id: "poll-1",
    trip_id: "trip-1",
    author_trip_member_id: "member-other",
    body: "Omakase, obviously.",
    idempotency_key: null,
    created_at: "2026-08-13T10:00:00.000Z",
    authorDisplayName: "Dave",
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockVote.mockResolvedValue({ ok: true, optionId: "opt-a" });
    mockRetract.mockResolvedValue({ ok: true });
    mockAddOption.mockResolvedValue({ ok: true, optionId: "opt-writein" });
  });

  it("renders the empty state when there are no comments", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(
      screen.getByText(M5_UI_STRINGS.polls_comments_empty)
    ).toBeInTheDocument();
  });

  it("renders each comment's body and author/when line", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        comments={[makeComment()]}
      />
    );
    expect(screen.getByText("Omakase, obviously.")).toBeInTheDocument();
    expect(screen.getByText(/Dave/)).toBeInTheDocument();
  });

  it("hides the composer when the viewer has no member seat", () => {
    render(
      <PollCard
        view={makeView()}
        canVote={false}
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(
      screen.queryByPlaceholderText(M5_UI_STRINGS.polls_comment_placeholder)
    ).not.toBeInTheDocument();
  });

  it("shows the composer and posts a comment, folding it in optimistically", async () => {
    const posted = makeComment({
      id: "comment-new",
      author_trip_member_id: "member-1",
      body: "Steakhouse has a private room",
      idempotency_key: "some-key",
      authorDisplayName: undefined,
    });
    mockPostComment.mockResolvedValue({ ok: true, comment: posted });

    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
        viewerDisplayName="You"
      />
    );

    const input = screen.getByPlaceholderText(
      M5_UI_STRINGS.polls_comment_placeholder
    );
    fireEvent.change(input, {
      target: { value: "Steakhouse has a private room" },
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: M5_UI_STRINGS.polls_comment_composer_submit_aria,
      })
    );

    await waitFor(() => expect(mockPostComment).toHaveBeenCalledTimes(1));
    expect(mockPostComment).toHaveBeenCalledWith(
      { pollId: "poll-1", body: "Steakhouse has a private room" },
      expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      )
    );
    await waitFor(() =>
      expect(
        screen.getByText("Steakhouse has a private room")
      ).toBeInTheDocument()
    );
  });

  it("shows a delete control for the viewer's own comment, not a peer's", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
        comments={[
          makeComment({ id: "mine", author_trip_member_id: "member-1" }),
          makeComment({ id: "theirs", author_trip_member_id: "member-2" }),
        ]}
      />
    );
    expect(
      screen.getAllByRole("button", {
        name: M5_UI_STRINGS.polls_comment_delete_aria,
      })
    ).toHaveLength(1);
  });

  it("shows a delete control on every comment for an organizer", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-org"
        isViewerOrganizer
        comments={[
          makeComment({ id: "a", author_trip_member_id: "member-1" }),
          makeComment({ id: "b", author_trip_member_id: "member-2" }),
        ]}
      />
    );
    expect(
      screen.getAllByRole("button", {
        name: M5_UI_STRINGS.polls_comment_delete_aria,
      })
    ).toHaveLength(2);
  });

  it("shows no delete control for a plain member on someone else's comment", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
        comments={[makeComment({ author_trip_member_id: "member-2" })]}
      />
    );
    expect(
      screen.queryByRole("button", {
        name: M5_UI_STRINGS.polls_comment_delete_aria,
      })
    ).not.toBeInTheDocument();
  });

  it("deletes a comment on confirm and removes it from view", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockDeleteComment.mockResolvedValue({ ok: true });

    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
        comments={[makeComment({ id: "mine", author_trip_member_id: "member-1" })]}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: M5_UI_STRINGS.polls_comment_delete_aria,
      })
    );

    await waitFor(() => expect(mockDeleteComment).toHaveBeenCalledTimes(1));
    expect(mockDeleteComment.mock.calls[0]?.[0]).toEqual({
      commentId: "mine",
    });
    await waitFor(() =>
      expect(
        screen.getByText(M5_UI_STRINGS.polls_comments_empty)
      ).toBeInTheDocument()
    );
  });

  it("surfaces the error copy when a delete is rejected, keeping the row", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockDeleteComment.mockResolvedValue({ ok: false, errorKey: "rls_denied" });

    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
        comments={[makeComment({ id: "mine", author_trip_member_id: "member-1" })]}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: M5_UI_STRINGS.polls_comment_delete_aria,
      })
    );

    await waitFor(() =>
      expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent(
        ERRORS.rls_denied
      )
    );
    expect(screen.getByText("Omakase, obviously.")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// PollWriteInComposer, mounted inside PollCard (#621, part 2/3 of #616).
// ---------------------------------------------------------------------------

describe("PollCard write-in composer (#621)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVote.mockResolvedValue({ ok: true, optionId: "opt-a" });
    mockRetract.mockResolvedValue({ ok: true });
    mockAddOption.mockResolvedValue({ ok: true, optionId: "opt-writein" });
  });

  it("hides the write-in affordance when the viewer has no member seat", () => {
    render(
      <PollCard
        view={makeView()}
        canVote={false}
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(
      screen.queryByPlaceholderText(M5_UI_STRINGS.polls_writein_placeholder)
    ).not.toBeInTheDocument();
  });

  it("hides the write-in affordance on a closed poll, even with a seat", () => {
    render(
      <PollCard
        view={makeView({ closes_on: "2020-01-01" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );
    expect(
      screen.queryByPlaceholderText(M5_UI_STRINGS.polls_writein_placeholder)
    ).not.toBeInTheDocument();
  });

  it("shows the write-in affordance on an open poll for a seated viewer", () => {
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );
    expect(
      screen.getByPlaceholderText(M5_UI_STRINGS.polls_writein_placeholder)
    ).toBeInTheDocument();
  });

  it("submits a write-in and calls onMutated on success", async () => {
    const onMutated = vi.fn();
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={onMutated}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );

    const input = screen.getByPlaceholderText(
      M5_UI_STRINGS.polls_writein_placeholder
    );
    fireEvent.change(input, { target: { value: "Sunday brunch" } });
    fireEvent.click(
      screen.getByRole("button", {
        name: M5_UI_STRINGS.polls_writein_add_cta,
      })
    );

    await waitFor(() => expect(mockAddOption).toHaveBeenCalledTimes(1));
    expect(mockAddOption).toHaveBeenCalledWith(
      { pollId: "poll-1", label: "Sunday brunch" },
      expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      )
    );
    await waitFor(() => expect(onMutated).toHaveBeenCalled());
  });

  it("surfaces the error copy when a write-in add is rejected (poll full)", async () => {
    mockAddOption.mockResolvedValue({ ok: false, errorKey: "poll_option_full" });
    render(
      <PollCard
        view={makeView()}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );

    fireEvent.change(
      screen.getByPlaceholderText(M5_UI_STRINGS.polls_writein_placeholder),
      { target: { value: "One more, please" } }
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: M5_UI_STRINGS.polls_writein_add_cta,
      })
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        ERRORS.poll_option_full
      )
    );
  });

  it("renders a 'suggested by' line on a write-in option, none on organizer options", () => {
    render(
      <PollCard
        view={makeView({ writeIn: { suggestedByDisplayName: "Olivia" } })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );
    expect(
      screen.getByText(
        M5_UI_STRINGS.polls_writein_suggested_by_template.replace(
          "{name}",
          "Olivia"
        )
      )
    ).toBeInTheDocument();
    // The organizer options ("Steakhouse", "Omakase") appear once each
    // and carry no attribution line — a spot-check that the template
    // string only rendered for the write-in.
    expect(screen.getAllByText(/Suggested by/)).toHaveLength(1);
  });

  it("a viewer can still vote on a write-in option like any other", async () => {
    const onMutated = vi.fn();
    render(
      <PollCard
        view={makeView({ writeIn: { suggestedByDisplayName: "Olivia" } })}
        canVote
        onMutated={onMutated}
        {...defaultCommentProps}
        viewerTripMemberId="member-1"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Sunday brunch/ }));
    await waitFor(() => expect(mockVote).toHaveBeenCalledTimes(1));
    expect(mockVote.mock.calls[0]?.[0]).toEqual({
      pollId: "poll-1",
      optionId: "opt-writein",
    });
  });
});

// ---------------------------------------------------------------------------
// Visibility badge (#636) — same treatment as AnnouncementCard: rendered
// for EVERY viewer who can see the poll at all, never gated on
// isViewerOrganizer. That gate is exactly the bug this fix closes.
// ---------------------------------------------------------------------------

describe("PollCard visibility badge (#636)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVote.mockResolvedValue({ ok: true, optionId: "opt-a" });
    mockRetract.mockResolvedValue({ ok: true });
    mockAddOption.mockResolvedValue({ ok: true, optionId: "opt-writein" });
  });

  it("renders no visibility badge for the default 'everyone' visibility", () => {
    render(
      <PollCard
        view={makeView({ visibility: "everyone" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
      />
    );
    expect(screen.queryByTestId("visibility-badge")).not.toBeInTheDocument();
  });

  it("renders the organizers-only badge for isViewerOrganizer=false", () => {
    render(
      <PollCard
        view={makeView({ visibility: "organizers_only" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        isViewerOrganizer={false}
      />
    );
    expect(screen.getByTestId("visibility-badge")).toBeInTheDocument();
  });

  it("renders the organizers-only badge for isViewerOrganizer=true too — not role-gated", () => {
    render(
      <PollCard
        view={makeView({ visibility: "organizers_only" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        isViewerOrganizer
      />
    );
    expect(screen.getByTestId("visibility-badge")).toBeInTheDocument();
  });

  it("names the celebrant in the hide_from_celebrant badge when threaded, regardless of role", () => {
    render(
      <PollCard
        view={makeView({ visibility: "hide_from_celebrant" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        isViewerOrganizer={false}
        celebrantName="Mike Groom"
      />
    );
    expect(screen.getByText("Hidden from Mike Groom")).toBeInTheDocument();
  });

  it("falls back to the generic celebrant noun when no name is threaded", () => {
    render(
      <PollCard
        view={makeView({ visibility: "hide_from_celebrant" })}
        canVote
        onMutated={vi.fn()}
        {...defaultCommentProps}
        isViewerOrganizer
      />
    );
    expect(screen.getByText("Hidden from the celebrant")).toBeInTheDocument();
  });
});
