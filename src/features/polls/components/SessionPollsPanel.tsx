"use client";

import { Plus, Vote } from "lucide-react";
import { useId, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  RefreshButton,
  SourceBadge,
  StateMessage,
  Tabs,
} from "@/src/core/ui";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useClosePoll } from "../hooks/useClosePoll";
import { useCreatePoll } from "../hooks/useCreatePoll";
import { useDeletePoll } from "../hooks/useDeletePoll";
import { useGetSessionPolls } from "../hooks/useGetSessionPolls";
import { useOpenPoll } from "../hooks/useOpenPoll";
import { usePollsStream } from "../hooks/usePollsStream";
import { useUpdatePoll } from "../hooks/useUpdatePoll";
import type {
  CreatePollBody,
  PollClosing,
  PollDto,
  UpdatePollRequest,
} from "../schemas/poll.schemas";
import type { SessionPollContext } from "../types/session-polls.types";
import { pollErrorMessage } from "../utils/poll-errors";
import {
  countByStatus,
  editScope,
  filterPolls,
  SESSION_POLL_FILTERS,
  type SessionPollFilter,
} from "../utils/session-polls";
import { OpenPollDialog } from "./OpenPollDialog";
import { PollEditor } from "./PollEditor";
import { SessionPollDetail } from "./SessionPollDetail";
import { SessionPollRow } from "./SessionPollRow";

type View =
  | { kind: "list" }
  | { kind: "create" }
  | { kind: "edit"; id: string }
  | { kind: "detail"; id: string };

type Confirm = { action: "close" | "delete"; id: string } | null;

/**
 * Why a poll cannot be opened right now, or null. The API answers the same with a 409. A session
 * may have several open polls, so another open poll is never a reason.
 */
function openBlockedReason(context: SessionPollContext): string | null {
  if (context.cancelled) {
    return "A cancelled session can't have a poll opened.";
  }
  if (context.eventDraft) {
    return "Publish the event first. A poll can only be opened in a published event.";
  }
  if (context.sessionDraft) {
    return "Schedule the session first. A poll can only be opened in a scheduled session.";
  }
  return null;
}

/**
 * What an edit sends. A draft takes every field the form has; an open poll takes only who sees the
 * results (the API answers 409 to anything else), so the other fields are left out of the body.
 */
function updateBody(poll: PollDto, form: CreatePollBody): UpdatePollRequest {
  return editScope(poll) === "show-results"
    ? { showResults: form.showResults }
    : form;
}

/**
 * The "Polls" tab of a session, for its speaker, its organizer and an admin. The tab is a list of
 * the session's polls (one row each, with status filters and Create poll); a click on a row opens
 * that poll's detail, where the options or results are and where it is opened, closed, edited or
 * deleted. One component for every role: the page around it decides who may reach it, and the API
 * checks again (role, ownership and, for an attendee, the session booking).
 *
 * LIVE: the polls come from GET /api/sessions/[id]/polls and every action is a request to the
 * polls API. While the tab is open the live stream (SSE) writes new votes into the same list, so
 * the results of an open poll move without a refresh.
 */
export function SessionPollsPanel({
  context,
}: {
  context: SessionPollContext;
}) {
  const query = useGetSessionPolls(context.sessionId);
  usePollsStream(context.sessionId, query.isSuccess);
  // "Refresh" reads the polls and their results again (the live stream may have missed something)
  // and shows the skeleton until the answer is in.
  const { refreshing, refresh } = useRefresh([() => query.refetch()]);
  const createPoll = useCreatePoll(context.sessionId);
  const updatePoll = useUpdatePoll();
  const openPoll = useOpenPoll();
  const closePoll = useClosePoll();
  const deletePoll = useDeletePoll();
  const busy = [createPoll, updatePoll, openPoll, closePoll, deletePoll].some(
    (mutation) => mutation.isPending,
  );

  const [view, setView] = useState<View>({ kind: "list" });
  const [filter, setFilter] = useState<SessionPollFilter>("all");
  const [confirm, setConfirm] = useState<Confirm>(null);
  /** The draft whose "Open poll" dialog (with "Close automatically") is showing. */
  const [opening, setOpening] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Why the last action failed, in words; shown where the person is. */
  const [problem, setProblem] = useState<string | null>(null);
  const panelId = useId();

  const polls = query.data ?? [];

  const go = (next: View, message: string | null = null) => {
    setView(next);
    setNotice(message);
    setProblem(null);
  };
  const backToList = (message: string | null = null) =>
    go({ kind: "list" }, message);

  /** Runs one action; a failure becomes a sentence on the screen instead of a lost promise. */
  async function attempt(action: () => Promise<void>) {
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(pollErrorMessage(error));
    }
  }

  const save = (
    body: CreatePollBody,
    then: "save" | "open",
    closing: PollClosing | null,
    existing?: PollDto,
  ) =>
    attempt(async () => {
      const saved = existing
        ? await updatePoll.mutateAsync({
            pollId: existing.id,
            body: updateBody(existing, body),
          })
        : await createPoll.mutateAsync(body);

      if (then === "save") {
        backToList(
          existing ? "Changes saved." : "The poll is saved as a draft.",
        );
        return;
      }
      try {
        await openPoll.mutateAsync({ pollId: saved.id, closing });
      } catch (error) {
        // It is saved; only opening failed (the session was cancelled, the closing time passed...).
        backToList();
        setProblem(
          `The poll is saved as a draft, but it could not be opened. ${pollErrorMessage(error)}`,
        );
        return;
      }
      backToList(
        closing
          ? "The poll is open. It closes by itself at the time you chose."
          : "The poll is open. Attendees can vote now.",
      );
    });

  const confirmed = (current: NonNullable<Confirm>) => {
    setConfirm(null);
    void attempt(async () => {
      if (current.action === "close") {
        await closePoll.mutateAsync(current.id);
        backToList("The poll is closed. Voting has stopped.");
      } else {
        await deletePoll.mutateAsync(current.id);
        backToList("The draft was deleted.");
      }
    });
  };

  /** Runs "Open poll" from the dialog: the dialog closes, a failure is shown on the page. */
  const openConfirmed = (pollId: string, closing: PollClosing | null) => {
    setOpening(null);
    void attempt(async () => {
      await openPoll.mutateAsync({ pollId, closing });
      setNotice(
        closing
          ? "The poll is open. It closes by itself at the time you chose."
          : "The poll is open. Attendees can vote now.",
      );
    });
  };

  const target = confirm ? polls.find((poll) => poll.id === confirm.id) : null;
  const dialog = (
    <Dialog
      open={confirm !== null && target !== undefined}
      onClose={() => setConfirm(null)}
      title={
        confirm?.action === "close" ? "Close this poll?" : "Delete this draft?"
      }
    >
      {confirm && target && (
        <>
          <DialogBody>
            <p>
              <strong>{target.question}</strong>
            </p>
            <p className="text-muted">
              {confirm.action === "close"
                ? "People can no longer vote. The results stay, and the poll can't be opened again."
                : "The draft and its options are removed. This can't be undone."}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => confirmed(confirm)}>
              {confirm.action === "close" ? "Close poll" : "Delete draft"}
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );

  const feedback = (
    <>
      {problem && (
        <Alert tone="error" title="That did not work">
          {problem}
        </Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}
    </>
  );

  if (query.isPending || refreshing) return <PollsSkeleton />;

  if (query.isError) {
    return (
      <Alert tone="error" title="We couldn't load the polls">
        {pollErrorMessage(query.error)}
        <Button
          variant="secondary"
          onClick={() => void query.refetch()}
          className="mt-3"
        >
          Try again
        </Button>
      </Alert>
    );
  }

  if (view.kind === "create") {
    return (
      <PollEditor
        context={context}
        openBlockedReason={openBlockedReason(context)}
        isPending={busy}
        submitError={problem}
        onSave={(body, then, closing) => void save(body, then, closing)}
        onCancel={() => backToList()}
      />
    );
  }

  const selected =
    view.kind === "edit" || view.kind === "detail"
      ? polls.find((poll) => poll.id === view.id)
      : undefined;

  if (view.kind === "edit" && selected) {
    return (
      <PollEditor
        context={context}
        poll={selected}
        openBlockedReason={openBlockedReason(context)}
        isPending={busy}
        submitError={problem}
        onSave={(body, then, closing) =>
          void save(body, then, closing, selected)
        }
        onCancel={() => backToList()}
      />
    );
  }

  if (view.kind === "detail" && selected) {
    return (
      <div className="space-y-5">
        {feedback}
        <SessionPollDetail
          poll={selected}
          context={context}
          openBlockedReason={openBlockedReason(context)}
          isPending={busy}
          refreshing={refreshing}
          onRefresh={refresh}
          onBack={() => backToList()}
          onOpenPoll={() => setOpening(selected.id)}
          onClosePoll={() => setConfirm({ action: "close", id: selected.id })}
          onEdit={() => go({ kind: "edit", id: selected.id })}
          onDelete={() => setConfirm({ action: "delete", id: selected.id })}
          onShowResultsChange={(showResults) =>
            void attempt(async () => {
              await updatePoll.mutateAsync({
                pollId: selected.id,
                body: { showResults },
              });
            })
          }
        />
        {dialog}
        {opening === selected.id && (
          <OpenPollDialog
            poll={selected}
            timeZone={context.timeZone}
            isPending={busy}
            onConfirm={(closing) => openConfirmed(selected.id, closing)}
            onClose={() => setOpening(null)}
          />
        )}
      </div>
    );
  }

  const counts = countByStatus(polls);
  const shown = filterPolls(polls, filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">Polls</h2>
          <SourceBadge source="live" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refresh} refreshing={refreshing} />
          <Button
            disabled={context.cancelled}
            onClick={() => go({ kind: "create" })}
          >
            <Plus aria-hidden="true" className="size-4" />
            Create poll
          </Button>
        </div>
      </div>

      {context.cancelled && (
        <Alert tone="warning" title="No new polls for a cancelled session">
          Polls that already exist stay readable.
        </Alert>
      )}
      {context.live && (
        <Alert tone="info" title="Session is live">
          A poll you open appears on the screens of the people in the room
          straight away. Several polls can be open at the same time.
        </Alert>
      )}
      {feedback}

      {polls.length === 0 ? (
        <StateMessage
          icon={Vote}
          title="No polls for this session yet"
          text="Ask the room a question. Save it as a draft, or open it when you are ready."
          action={
            <Button
              disabled={context.cancelled}
              onClick={() => go({ kind: "create" })}
            >
              Create the first poll
            </Button>
          }
          className="rounded-lg border border-line bg-surface"
        />
      ) : (
        <>
          <Tabs
            label="Filter polls"
            tabs={SESSION_POLL_FILTERS}
            counts={counts}
            value={filter}
            onChange={setFilter}
            panelId={panelId}
          />
          <div id={panelId} role="tabpanel">
            {shown.length === 0 ? (
              <StateMessage
                icon={Vote}
                title={`No ${filter} polls`}
                text="Pick another tab to see the rest."
                className="rounded-lg border border-line bg-surface"
              />
            ) : (
              <ul className="space-y-2">
                {shown.map((poll) => (
                  <li key={poll.id}>
                    <SessionPollRow
                      poll={poll}
                      timeZone={context.timeZone}
                      roomSize={context.roomSize}
                      onOpen={() => go({ kind: "detail", id: poll.id })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      {dialog}
    </div>
  );
}

/** Grey rows where the polls will be, while the first read is on its way. */
function PollsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading polls"
      className="animate-pulse space-y-3 motion-reduce:animate-none"
    >
      <div className="h-10 rounded-lg bg-surface-subtle" />
      <div className="h-20 rounded-lg bg-surface-subtle" />
      <div className="h-20 rounded-lg bg-surface-subtle" />
    </div>
  );
}
