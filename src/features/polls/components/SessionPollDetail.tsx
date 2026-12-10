"use client";

import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { useId } from "react";
import { formatZonedDateTime } from "@/src/core/format/format-zoned";
import {
  Badge,
  Button,
  Card,
  DescriptionList,
  RefreshButton,
} from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";
import type { SessionPollContext } from "../types/session-polls.types";
import { PollResultsView } from "./PollResultsView";
import { PollStatusBadge } from "./PollStatusBadge";

const STATUS_LABEL: Record<PollDto["status"], string> = {
  draft: "Draft",
  open: "Open",
  closed: "Closed",
};

const TYPE_LABEL: Record<PollDto["type"], string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
};

/**
 * One poll of a session for the people who manage it, opened from the Polls list. A draft shows its
 * options and can be opened, edited or deleted; an open poll shows the live results and can be
 * closed or edited; a closed poll shows the final results. Also the switch that decides whether
 * attendees see the results while people vote.
 */
export function SessionPollDetail({
  poll,
  context,
  openBlockedReason,
  isPending = false,
  refreshing = false,
  onRefresh,
  onBack,
  onOpenPoll,
  onClosePoll,
  onEdit,
  onDelete,
  onShowResultsChange,
}: {
  poll: PollDto;
  context: SessionPollContext;
  /** Why a draft cannot be opened right now (cancelled session, unpublished event...), or null. */
  openBlockedReason: string | null;
  /** True while a request runs: every action is off so none can be sent twice. */
  isPending?: boolean;
  /** True while "Refresh" reads the polls again. */
  refreshing?: boolean;
  /** Reads the polls and their results again; without it there is no Refresh button. */
  onRefresh?: () => void;
  onBack: () => void;
  onOpenPoll: () => void;
  onClosePoll: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onShowResultsChange: (showResults: boolean) => void;
}) {
  const switchId = useId();
  const closed = poll.status === "closed";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          All polls
        </Button>
        {onRefresh && (
          <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Card className="min-w-0">
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <PollStatusBadge status={poll.status} />
                <Badge tone="neutral">{TYPE_LABEL[poll.type]}</Badge>
                {poll.status === "open" && (
                  <span className="text-sm text-muted">
                    Live · updates as people vote
                  </span>
                )}
              </div>
              <h2 className="text-xl font-semibold">{poll.question}</h2>
              <div className="flex flex-wrap gap-2 pt-1">
                {poll.status === "draft" && (
                  <Button
                    disabled={openBlockedReason !== null}
                    isPending={isPending}
                    onClick={onOpenPoll}
                  >
                    Open poll
                  </Button>
                )}
                {poll.status === "open" && (
                  <Button
                    variant="danger"
                    disabled={isPending}
                    onClick={onClosePoll}
                  >
                    Close poll
                  </Button>
                )}
                {!closed && (
                  <Button
                    variant="secondary"
                    disabled={isPending}
                    onClick={onEdit}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    Edit
                  </Button>
                )}
                {poll.status === "draft" && (
                  <Button
                    variant="secondary"
                    aria-label={`Delete draft: ${poll.question}`}
                    disabled={isPending}
                    onClick={onDelete}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    Delete
                  </Button>
                )}
              </div>
              {poll.status === "draft" && openBlockedReason && (
                <p className="text-sm text-muted">{openBlockedReason}</p>
              )}
            </div>

            {poll.status === "draft" ? (
              <div className="space-y-2">
                <p className="text-sm text-muted">
                  Not opened yet. These are the {poll.options.length} options
                  people will see.
                </p>
                <ol className="list-inside list-decimal space-y-1.5 rounded-md border border-line p-4">
                  {poll.options.map((option) => (
                    <li key={option.id}>{option.label}</li>
                  ))}
                </ol>
              </div>
            ) : (
              <PollResultsView poll={poll} roomSize={context.roomSize} />
            )}
          </div>
        </Card>

        <div className="min-w-0 space-y-5">
          <Card title="Poll details">
            <DescriptionList
              labelWidth="sm"
              items={[
                { label: "Status", value: STATUS_LABEL[poll.status] },
                { label: "Answer type", value: TYPE_LABEL[poll.type] },
                ...(poll.openedAt
                  ? [
                      {
                        label: "Opened",
                        value: formatZonedDateTime(
                          poll.openedAt,
                          context.timeZone,
                        ),
                      },
                    ]
                  : []),
                // On an open poll `closedAt` is the planned closing time.
                ...(poll.closedAt
                  ? [
                      {
                        label: poll.status === "open" ? "Closes" : "Closed",
                        value: formatZonedDateTime(
                          poll.closedAt,
                          context.timeZone,
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Attendees see results",
                  value: poll.showResults
                    ? "While people vote"
                    : "After the poll closes",
                },
                { label: "Session", value: context.sessionTitle },
              ]}
            />
          </Card>

          <Card title="Results on attendees’ screens">
            <label
              htmlFor={switchId}
              className="flex items-start justify-between gap-4"
            >
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold">
                  Show results to attendees
                </span>
                <span className="block text-sm text-muted">
                  {closed
                    ? "The poll is closed, so attendees can see the final results."
                    : "They see the chart as it moves."}
                </span>
              </span>
              <input
                id={switchId}
                type="checkbox"
                role="switch"
                className="mt-1 size-5 shrink-0"
                checked={closed ? true : poll.showResults}
                disabled={closed || isPending}
                onChange={(event) => onShowResultsChange(event.target.checked)}
              />
            </label>
          </Card>
        </div>
      </div>
    </div>
  );
}
