import { Circle } from "lucide-react";
import Link from "next/link";
import { formatZonedDateTime, zoneLabel } from "@/src/core/format/format-zoned";
import { Alert, Button, Card, ListSkeleton } from "@/src/core/ui";
import { speakerSessionPollsHref } from "@/src/features/polls";
import { SPEAKER_PROFILE_ROUTE } from "@/src/features/speakers";
import type { SpeakerTodoDto } from "../../schemas/speaker-dashboard.schemas";
import { EmptyState } from "../EmptyState";

/** What a to-do says, and where its link goes. The server sends data; the words are chosen here. */
function describeTodo(todo: SpeakerTodoDto) {
  switch (todo.kind) {
    case "complete_profile":
      return {
        key: "complete_profile",
        title: "Complete your speaker profile",
        detail: "Add a photo and a short bio",
        due: null,
        action: { label: "Open profile", href: SPEAKER_PROFILE_ROUTE },
      };
    case "prepare_poll":
      return {
        key: `prepare_poll:${todo.sessionId}`,
        title: "Prepare a poll",
        detail: todo.sessionTitle,
        due: `Session starts ${formatZonedDateTime(todo.startAt, todo.timezone)} ${zoneLabel(todo.timezone)}`,
        action: {
          label: "Add poll",
          href: speakerSessionPollsHref(todo.sessionId),
        },
      };
  }
}

function TodoRow({ todo }: { todo: SpeakerTodoDto }) {
  const { title, detail, due, action } = describeTodo(todo);

  return (
    <li className="flex items-start gap-3 border-b border-line py-3 last:border-b-0 last:pb-0 first:pt-0">
      <Circle
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-field"
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          <span className="sr-only">To do: </span>
          {title}
        </p>
        <p className="text-xs text-muted">{detail}</p>
        {due && <p className="text-xs font-semibold text-warning">{due}</p>}
      </div>
      <Link
        href={action.href}
        className="text-sm font-semibold text-link hover:underline"
      >
        {action.label}
      </Link>
    </li>
  );
}

type SpeakerTodoCardProps = {
  todos: readonly SpeakerTodoDto[];
  /** The first load is running: a skeleton shows instead of the list. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * What the speaker still has to do. The server works the list out from real data (a profile with
 * no bio or photo, an upcoming session with no poll), so a finished item is simply not there.
 */
export function SpeakerTodoCard({
  todos,
  isLoading = false,
  error = null,
  onRetry,
}: SpeakerTodoCardProps) {
  const ready = !isLoading && !error;

  return (
    <Card
      title="To-do"
      description={
        ready && todos.length > 0 ? `${todos.length} open` : undefined
      }
      flush={isLoading || todos.length === 0}
      // Sits beside the taller chart: stretch to its height so no empty gap is left under it.
      fill
    >
      {isLoading ? (
        <ListSkeleton
          label="Loading your to-dos"
          rows={2}
          cells={["h-5 w-5", "h-5 flex-1"]}
        />
      ) : error ? (
        <Alert tone="error" title="We couldn't load your to-dos">
          {error}
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} className="mt-3">
              Try again
            </Button>
          )}
        </Alert>
      ) : todos.length === 0 ? (
        <EmptyState>Nothing to do right now.</EmptyState>
      ) : (
        <ul>
          {todos.map((todo) => (
            <TodoRow key={describeTodo(todo).key} todo={todo} />
          ))}
        </ul>
      )}
    </Card>
  );
}
