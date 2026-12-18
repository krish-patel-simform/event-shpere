import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../core/http/errors";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import {
  organizerService,
  type OrganizerService,
} from "../../organizer/server";
import type {
  ListMyPollsQuery,
  MyPollEventGroupDto,
  MyPollsMeta,
  PollDetailDto,
} from "../schemas/my-polls.schemas";
import type {
  CastVoteBody,
  CreatePollBody,
  OpenPollBody,
  PollDto,
  UpdatePollBody,
} from "../schemas/poll.schemas";
import {
  toMyPollEventGroupDto,
  toPollDetailDto,
  toPollDto,
  toPollResultsDto,
} from "./poll.dto";
import { pollChangeSignal, type PollChangeSignal } from "./poll-change-signal";
import { isDuplicateVote } from "./poll-db-errors";
import {
  pollRepository,
  type PollRepository,
  type PollSessionContext,
  type PollWithOptions,
} from "./poll.repository";

export type PollActor = Pick<CurrentUser, "id" | "role" | "permissions">;

export type PollServiceDeps = {
  repository: PollRepository;
  /** An organizer may manage polls only while an admin's approval stands. */
  organizerVerification: Pick<OrganizerService, "assertVerifiedOrganizer">;
  /** Tells the live stream something changed; its calls never throw. */
  changeSignal: Pick<PollChangeSignal, "bumpPoll" | "bumpSession">;
  /**
   * The seat holders' notifications (the notifications feature): when a poll opens, everyone who
   * may vote in it is told, written inside the transaction that opens it.
   */
  notifications: Pick<NotificationService, "notifyMany" | "dispatch">;
  now?: () => Date;
};

/** How much of the question the notification shows: it is a one-line message, not the poll. */
const MAX_POLL_NOTICE_QUESTION = 200;

/** The three permissions that grant one kind of action, by how far they reach. */
type PollPermissionScope = { all: string; event: string; assigned: string };

const CREATE_SCOPE: PollPermissionScope = {
  all: PERMISSION.POLL_CREATE_ALL,
  event: PERMISSION.POLL_CREATE_EVENT,
  assigned: PERMISSION.POLL_CREATE_ASSIGNED,
};
const MANAGE_SCOPE: PollPermissionScope = {
  all: PERMISSION.POLL_MANAGE_ALL,
  event: PERMISSION.POLL_MANAGE_EVENT,
  assigned: PERMISSION.POLL_MANAGE_ASSIGNED,
};

type PollAudienceRole = "manager" | "attendee";

/**
 * The last moment a poll may be set to close: this long after its session ends, so people can
 * still answer once the session is over. This is the only limit on a closing time.
 */
const CLOSE_GRACE_AFTER_SESSION_MS = 2 * 60 * 60 * 1000;

const SESSION_NOT_FOUND = "Session not found";
const POLL_NOT_FOUND = "Poll not found";

/**
 * Polls of a session (POLL-1..4, ORG-4). Who may do what:
 * - manage (create, edit, open, close, delete): an admin on any session; an organizer on the
 *   sessions of events they organize; a speaker on the sessions they present. A session of
 *   somebody else is a 404, never a 403, so its existence is not revealed.
 * - view and vote: a person with an active registration for the session's event (an attendee who
 *   cancelled, or whose payment is pending, has none). Managers can always view.
 */
export function createPollService(deps: PollServiceDeps) {
  const { repository, changeSignal, notifications } = deps;
  const now = deps.now ?? (() => new Date());

  const hasPermission = (actor: PollActor, code: string) =>
    actor.permissions.has(code);

  /** Permission AND reach: admin any session, organizer their event's, speaker their own. */
  async function canManagePollsInSession(
    actor: PollActor,
    ctx: PollSessionContext,
    scope: PollPermissionScope,
  ): Promise<boolean> {
    if (hasPermission(actor, scope.all)) return true;
    if (hasPermission(actor, scope.event)) {
      const organizerId =
        await deps.organizerVerification.assertVerifiedOrganizer(actor);
      return organizerId !== null && organizerId === ctx.organizerId;
    }
    if (hasPermission(actor, scope.assigned)) {
      return repository.isSpeakerOfSession(ctx.sessionId, actor.id);
    }
    return false;
  }

  /** Throws 403 without any of the permissions, 404 when the session is not the caller's. */
  async function assertCanManagePollsInSession(
    actor: PollActor,
    ctx: PollSessionContext,
    scope: PollPermissionScope,
  ): Promise<void> {
    if (
      !hasPermission(actor, scope.all) &&
      !hasPermission(actor, scope.event) &&
      !hasPermission(actor, scope.assigned)
    ) {
      throw new ForbiddenError();
    }
    if (!(await canManagePollsInSession(actor, ctx, scope))) {
      throw new NotFoundError(SESSION_NOT_FOUND);
    }
  }

  /** "manager" sees everything; "attendee" has a seat in the session. Anyone else is refused. */
  async function resolvePollAudienceRole(
    actor: PollActor,
    ctx: PollSessionContext,
  ): Promise<PollAudienceRole> {
    if (!hasPermission(actor, PERMISSION.POLL_VIEW)) throw new ForbiddenError();
    const isManager = await canManagePollsInSession(
      actor,
      ctx,
      MANAGE_SCOPE,
    ).catch((error: unknown) => {
      // An organizer who is not approved cannot manage, but may still attend like anyone else.
      if (error instanceof ForbiddenError) return false;
      throw error;
    });
    if (isManager) return "manager";
    if (
      await repository.hasActiveSessionRegistration(ctx.sessionId, actor.id)
    ) {
      return "attendee";
    }
    throw new ForbiddenError(
      "Book a seat in this session to see its polls",
      "REGISTRATION_REQUIRED",
    );
  }

  /** Voting needs POLL_VOTE and a booked seat in the session; being a manager is not enough. */
  async function assertCanVote(
    actor: PollActor,
    ctx: PollSessionContext,
  ): Promise<void> {
    if (!hasPermission(actor, PERMISSION.POLL_VOTE)) throw new ForbiddenError();
    if (
      !(await repository.hasActiveSessionRegistration(ctx.sessionId, actor.id))
    ) {
      throw new ForbiddenError(
        "Book a seat in this session to vote",
        "REGISTRATION_REQUIRED",
      );
    }
  }

  async function getSessionOrThrow(
    sessionId: string,
  ): Promise<PollSessionContext> {
    const ctx = await repository.findSessionContext(sessionId);
    if (!ctx) throw new NotFoundError(SESSION_NOT_FOUND);
    return ctx;
  }

  /**
   * An open poll whose planned closing time has come. Its row still says "open" until
   * `settleDue` runs, but it is closed for every purpose: nobody can vote or change it.
   */
  const isDue = (poll: Pick<PollWithOptions, "status" | "closedAt">) =>
    poll.status === "open" &&
    poll.closedAt !== null &&
    poll.closedAt.getTime() <= now().getTime();

  /**
   * Turns the due polls into closed ones (the planned time is kept as the closing time) and tells
   * the live stream. One session, or all of them. Nothing runs on a timer: this is called where a
   * poll is read, so a poll never looks open past its time, and the live stream calls it when the
   * next planned time passes.
   */
  async function settleDue(sessionId?: string): Promise<void> {
    const closed = await repository.closeDue(now(), sessionId);
    await Promise.all(closed.map((row) => changeSignal.bumpPoll(row.id)));
  }

  /**
   * The poll and its session. `authorize` runs first (it throws when the caller may not touch this
   * poll, and its answer comes back as `access`). Only then is a poll that is due settled, so
   * callers see it closed, and a caller who has no access never causes a write.
   */
  async function getPollOrThrow<Access>(
    pollId: string,
    authorize: (ctx: PollSessionContext) => Promise<Access>,
  ) {
    const found = await repository.findPollById(pollId);
    if (!found) throw new NotFoundError(POLL_NOT_FOUND);
    const ctx = await getSessionOrThrow(found.sessionId);
    const access = await authorize(ctx);
    let poll = found;
    if (isDue(poll)) {
      await settleDue(poll.sessionId);
      poll = await reloadPollOrThrow(pollId);
    }
    return { poll, ctx, access };
  }

  function assertSessionActive(ctx: PollSessionContext) {
    if (ctx.sessionStatus === "cancelled" || ctx.eventStatus === "cancelled") {
      throw new ConflictError(
        "SESSION_CANCELLED",
        "This session is cancelled, so it cannot have an open poll",
      );
    }
  }

  /**
   * A poll opens only in a session people can actually be in: its event is published and the
   * session is scheduled. (Drafting a poll earlier is fine; only opening is gated.) A cancelled
   * session or event keeps its own answer, SESSION_CANCELLED.
   */
  function assertSessionCanOpenPoll(ctx: PollSessionContext) {
    assertSessionActive(ctx);
    if (ctx.eventStatus !== "published") {
      throw new ConflictError(
        "EVENT_NOT_PUBLISHED",
        "Publish the event before opening a poll",
      );
    }
    if (ctx.sessionStatus !== "scheduled") {
      throw new ConflictError(
        "SESSION_NOT_SCHEDULED",
        "Schedule the session before opening a poll",
      );
    }
  }

  /** Managers always (not drafts); attendees while open only when the poll shows them, and once closed. */
  function canSeePollResults(poll: PollWithOptions, role: PollAudienceRole) {
    if (role === "manager") return poll.status !== "draft";
    return (
      poll.status === "closed" || (poll.status === "open" && poll.showResults)
    );
  }

  async function toPollDtos(
    polls: PollWithOptions[],
    actor: PollActor,
    role: PollAudienceRole,
  ): Promise<PollDto[]> {
    // Two reads for the whole list, not two per poll: my votes, and the tallies of the polls
    // whose results this person may see (a hidden result is never even counted).
    const [myVotes, tallies] = await Promise.all([
      repository.findVotesOfUser(
        polls.map((poll) => poll.id),
        actor.id,
      ),
      repository.tallyMany(
        polls
          .filter((poll) => canSeePollResults(poll, role))
          .map((poll) => poll.id),
      ),
    ]);
    return polls.map((poll) => {
      const tally = tallies.get(poll.id);
      return toPollDto(poll, {
        myVote: myVotes.get(poll.id) ?? [],
        results: tally ? toPollResultsDto(poll, tally) : null,
      });
    });
  }

  async function toPollDtoOrThrow(
    poll: PollWithOptions,
    actor: PollActor,
    role: PollAudienceRole,
  ): Promise<PollDto> {
    const [dto] = await toPollDtos([poll], actor, role);
    if (!dto) throw new NotFoundError(POLL_NOT_FOUND);
    return dto;
  }

  async function reloadPollOrThrow(pollId: string): Promise<PollWithOptions> {
    const poll = await repository.findPollById(pollId);
    if (!poll) throw new NotFoundError(POLL_NOT_FOUND);
    return poll;
  }

  const pollNotDraftError = () =>
    new ConflictError(
      "POLL_NOT_DRAFT",
      "Only a draft poll can be changed. Once it is open, only its results setting can change",
    );

  const pollNotOpenError = (message = "This poll is not open") =>
    new ConflictError("POLL_NOT_OPEN", message);

  return {
    /** Creates a draft with its options. */
    async createPoll(
      sessionId: string,
      body: CreatePollBody,
      actor: PollActor,
    ): Promise<PollDto> {
      const ctx = await getSessionOrThrow(sessionId);
      await assertCanManagePollsInSession(actor, ctx, CREATE_SCOPE);
      assertSessionActive(ctx);

      const poll = await repository.createDraft({
        sessionId,
        createdBy: actor.id,
        question: body.question,
        type: body.type,
        showResults: body.showResults,
        options: body.options.map((label) => ({ label })),
      });
      await changeSignal.bumpSession(sessionId);
      return toPollDtoOrThrow(poll, actor, "manager");
    },

    /** The polls of a session. An attendee never sees a draft. */
    async listPolls(sessionId: string, actor: PollActor): Promise<PollDto[]> {
      const ctx = await getSessionOrThrow(sessionId);
      const role = await resolvePollAudienceRole(actor, ctx);
      const includeDrafts = role === "manager";
      let polls = await repository.listBySession(sessionId, includeDrafts);
      // Only write when something is actually due (this also runs for every live stream).
      if (polls.some(isDue)) {
        await settleDue(sessionId);
        polls = await repository.listBySession(sessionId, includeDrafts);
      }
      return toPollDtos(polls, actor, role);
    },

    /**
     * The attendee's own list: the polls (open by default, or closed) of the sessions they hold a
     * seat in, grouped event → sessions → polls and paged by event. Reach is the booking itself,
     * so there is nothing to look up first and no 403/404 per session: a person with no seat
     * simply gets an empty page. Always shaped as an attendee (results only when the poll shows
     * them or is closed), even for a manager: this is the list of what they can vote in.
     */
    async listMyPolls(
      { status, order, page, pageSize }: ListMyPollsQuery,
      actor: PollActor,
    ): Promise<{ items: MyPollEventGroupDto[]; meta: MyPollsMeta }> {
      if (!hasPermission(actor, PERMISSION.POLL_VIEW)) {
        throw new ForbiddenError();
      }
      // The list is filtered by status in SQL, so a poll that is due must be closed first or it
      // would still be listed (and counted) as open. Every session at once: it is one statement.
      await settleDue();
      const { groups, totalEvents, totalSessions, totalPolls } =
        await repository.listMyPollEvents({
          userId: actor.id,
          status,
          order,
          // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });

      const polls = groups.flatMap((group) =>
        group.sessions.flatMap((session) => session.polls),
      );
      const dtos = await toPollDtos(polls, actor, "attendee");
      const byId = new Map(dtos.map((dto) => [dto.id, dto]));

      return {
        items: groups.map((group) => toMyPollEventGroupDto(group, byId)),
        meta: { page, pageSize, total: totalEvents, totalSessions, totalPolls },
      };
    },

    /**
     * One poll for its own page: the poll for this caller (their vote, the results they may see)
     * with the event and the session around it. Same access as the list: a booked seat in the
     * session, or a manager of it; a draft does not exist for an attendee.
     */
    async getPoll(pollId: string, actor: PollActor): Promise<PollDetailDto> {
      const { poll, access: role } = await getPollOrThrow(pollId, (found) =>
        resolvePollAudienceRole(actor, found),
      );
      if (role === "attendee" && poll.status === "draft") {
        throw new NotFoundError(POLL_NOT_FOUND);
      }
      const [dto, details] = await Promise.all([
        toPollDtoOrThrow(poll, actor, role),
        repository.findSessionDetails(poll.sessionId),
      ]);
      // The session was read a moment ago: it vanishing now is the same as the poll vanishing.
      if (!details) throw new NotFoundError(POLL_NOT_FOUND);
      return toPollDetailDto(dto, details);
    },

    /**
     * Draft: any field. Open: only `showResults`. Closed: nothing. Nothing at all in a cancelled
     * session or event.
     */
    async updatePoll(
      pollId: string,
      body: UpdatePollBody,
      actor: PollActor,
    ): Promise<PollDto> {
      const { poll, ctx } = await getPollOrThrow(pollId, (found) =>
        assertCanManagePollsInSession(actor, found, MANAGE_SCOPE),
      );
      assertSessionActive(ctx);

      if (poll.status === "closed") throw pollNotDraftError();
      if (poll.status === "open") {
        const onlyShowResults =
          body.showResults !== undefined &&
          body.question === undefined &&
          body.type === undefined &&
          body.options === undefined;
        if (!onlyShowResults) throw pollNotDraftError();
        if (!(await repository.updateShowResults(pollId, body.showResults!))) {
          throw pollNotDraftError();
        }
      } else {
        const { options, ...fields } = body;
        const saved = await repository.updateDraft(pollId, {
          ...fields,
          options: options?.map((label) => ({ label })),
        });
        if (!saved) throw pollNotDraftError();
      }
      await changeSignal.bumpPoll(pollId);
      return toPollDtoOrThrow(
        await reloadPollOrThrow(pollId),
        actor,
        "manager",
      );
    },

    /**
     * draft → open. A session may have several open polls. The poll closes by itself after
     * `body.closesInMinutes` (counted on the server clock) or at `body.closedAt`, which must be
     * after now (400 otherwise). Either way it may be at most 2 hours after the session ends
     * (400 otherwise). Without either the poll stays open until someone closes it.
     */
    async openPoll(
      pollId: string,
      body: OpenPollBody,
      actor: PollActor,
    ): Promise<PollDto> {
      const { poll, ctx } = await getPollOrThrow(pollId, (found) =>
        assertCanManagePollsInSession(actor, found, MANAGE_SCOPE),
      );
      assertSessionCanOpenPoll(ctx);
      if (poll.status !== "draft") throw pollNotDraftError();

      // One reading of the clock for both times: the closing time is after the opening time.
      // "Close in N minutes" is added to THIS clock, so it can never be in the past; only an
      // exact time typed by the person can be.
      const openedAt = now();
      const closedAt =
        body.closesInMinutes !== undefined
          ? new Date(openedAt.getTime() + body.closesInMinutes * 60_000)
          : body.closedAt
            ? new Date(body.closedAt)
            : null;
      if (closedAt && closedAt.getTime() <= openedAt.getTime()) {
        throw new ValidationError("Invalid request", {
          fieldErrors: { closedAt: ["Choose a closing time after now"] },
        });
      }
      // Whatever way it was given, it may be at most 2 hours after the session ends.
      if (
        closedAt &&
        ctx.sessionEndAt &&
        closedAt.getTime() >
          ctx.sessionEndAt.getTime() + CLOSE_GRACE_AFTER_SESSION_MS
      ) {
        const field =
          body.closesInMinutes !== undefined ? "closesInMinutes" : "closedAt";
        throw new ValidationError("Invalid request", {
          fieldErrors: {
            [field]: [
              "Choose a closing time no later than 2 hours after the session ends",
            ],
          },
        });
      }
      // Set inside the transaction by the call that opened the poll; queued after the commit.
      let notices: NotifyResult[] = [];
      const opened = await repository.open(
        pollId,
        openedAt,
        closedAt,
        async (tx, { seatHolderUserIds }) => {
          // Tell everyone who holds a seat in the session (only they may vote), in the same
          // transaction as the opening. Only the call that really opened it gets here: opening a
          // poll that is no longer a draft is the 409 below.
          notices = await notifications.notifyMany(
            {
              userIds: seatHolderUserIds,
              type: "poll_opened",
              title: "A new poll is open.",
              body: poll.question.slice(0, MAX_POLL_NOTICE_QUESTION),
              eventId: ctx.eventId,
              sessionId: ctx.sessionId,
              pollId,
            },
            tx,
          );
        },
      );
      if (!opened) throw pollNotDraftError();
      // The transaction committed: only now may the notifications' jobs be queued. Never throws.
      await notifications.dispatch(notices);
      // Attendees did not see the draft: for them the poll appears now (session counter) and
      // its own state changed (poll counter).
      await Promise.all([
        changeSignal.bumpSession(ctx.sessionId),
        changeSignal.bumpPoll(pollId),
      ]);
      return toPollDtoOrThrow(
        await reloadPollOrThrow(pollId),
        actor,
        "manager",
      );
    },

    /**
     * open → closed by hand: the closing time becomes now, replacing a planned time that has not
     * come yet. A poll that is not open (a draft, one already closed by hand, or one whose planned
     * time has passed, which counts as closed) is a 409 and keeps the time it has. Nobody can
     * vote or take a vote back after it.
     */
    async closePoll(pollId: string, actor: PollActor): Promise<PollDto> {
      const { poll } = await getPollOrThrow(pollId, (found) =>
        assertCanManagePollsInSession(actor, found, MANAGE_SCOPE),
      );
      if (poll.status !== "open" || !(await repository.close(pollId, now()))) {
        throw pollNotOpenError();
      }
      await changeSignal.bumpPoll(pollId);
      return toPollDtoOrThrow(
        await reloadPollOrThrow(pollId),
        actor,
        "manager",
      );
    },

    /**
     * Only a draft is deleted: an open or closed poll keeps its votes. Not in a cancelled session
     * or event, like every other change to its polls except closing.
     */
    async deletePoll(pollId: string, actor: PollActor): Promise<void> {
      const { poll, ctx } = await getPollOrThrow(pollId, (found) =>
        assertCanManagePollsInSession(actor, found, MANAGE_SCOPE),
      );
      assertSessionActive(ctx);
      if (poll.status !== "draft" || !(await repository.deleteDraft(pollId))) {
        throw new ConflictError(
          "POLL_NOT_DRAFT",
          "Only a draft poll can be deleted. Close this poll instead",
        );
      }
      await changeSignal.bumpSession(ctx.sessionId);
    },

    /**
     * Records the caller's answer while the poll is open. One answer per person: to change it,
     * take it back first. Single choice takes exactly one option, multiple choice one or more.
     */
    async castVote(
      pollId: string,
      body: CastVoteBody,
      actor: PollActor,
    ): Promise<PollDto> {
      const { poll } = await getPollOrThrow(pollId, (found) =>
        assertCanVote(actor, found),
      );
      // A draft is not public yet: it does not exist for an attendee.
      if (poll.status === "draft") throw new NotFoundError(POLL_NOT_FOUND);
      if (poll.status !== "open") throw pollNotOpenError();

      const optionIds = new Set(poll.options.map((option) => option.id));
      if (!body.optionIds.every((id) => optionIds.has(id))) {
        throw new ValidationError("Choose from the options of this poll");
      }
      if (poll.type === "single_choice" && body.optionIds.length !== 1) {
        throw new ValidationError("Choose exactly one option");
      }

      let outcome: Awaited<ReturnType<PollRepository["castVotes"]>>;
      try {
        outcome = await repository.castVotes({
          pollId,
          userId: actor.id,
          optionIds: body.optionIds,
          now: now(),
        });
      } catch (error) {
        if (!isDuplicateVote(error)) throw error;
        outcome = "already_voted";
      }
      if (outcome === "not_open") throw pollNotOpenError();
      if (outcome === "already_voted") {
        throw new ConflictError(
          "ALREADY_VOTED",
          "You already voted. Remove your vote first to change it",
        );
      }
      await changeSignal.bumpPoll(pollId);
      return toPollDtoOrThrow(
        await reloadPollOrThrow(pollId),
        actor,
        "attendee",
      );
    },

    /** Takes the caller's answer back, only while the poll is open. */
    async removeVote(pollId: string, actor: PollActor): Promise<PollDto> {
      const { poll } = await getPollOrThrow(pollId, (found) =>
        assertCanVote(actor, found),
      );
      if (poll.status === "draft") throw new NotFoundError(POLL_NOT_FOUND);

      const outcome = await repository.removeVotes({
        pollId,
        userId: actor.id,
        now: now(),
      });
      if (outcome === "not_open") {
        throw pollNotOpenError(
          "This poll is closed, so your vote can no longer be changed",
        );
      }
      if (outcome === "no_vote") {
        throw new ConflictError("NO_VOTE", "You have not voted in this poll");
      }
      await changeSignal.bumpPoll(pollId);
      return toPollDtoOrThrow(
        await reloadPollOrThrow(pollId),
        actor,
        "attendee",
      );
    },
  };
}

export type PollService = ReturnType<typeof createPollService>;

export const pollService = createPollService({
  repository: pollRepository,
  organizerVerification: organizerService,
  changeSignal: pollChangeSignal,
  notifications: notificationService,
});
