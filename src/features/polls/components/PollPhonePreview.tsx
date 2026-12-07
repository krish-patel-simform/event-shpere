import type { PollDto } from "../schemas/poll.schemas";

/**
 * A picture of the poll as an attendee will see it on a phone. Not interactive: the inputs are
 * disabled and hidden from screen readers, because the real thing is on the attendee's page.
 */
export function PollPhonePreview({
  question,
  type,
  options,
}: {
  question: string;
  type: PollDto["type"];
  options: readonly string[];
}) {
  const multiple = type === "multiple_choice";
  const shown = options.filter((option) => option.trim() !== "");

  return (
    <figure className="space-y-2">
      <figcaption className="text-sm text-muted">
        A preview of the poll on a phone.
      </figcaption>
      <div className="mx-auto w-full max-w-64 rounded-3xl border-4 border-line bg-surface-subtle p-3">
        <div className="space-y-3 rounded-2xl bg-surface p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">
            Live poll · {multiple ? "Multiple choice" : "Single choice"}
          </p>
          <p className="text-sm font-semibold">
            {question.trim() || "Your question appears here"}
          </p>
          <p className="text-xs text-muted">
            {multiple ? "Pick as many as you like" : "Pick one"}
          </p>
          <ul aria-hidden="true" className="space-y-2">
            {(shown.length > 0 ? shown : ["Option 1", "Option 2"]).map(
              (option, index) => (
                <li
                  key={`${index}-${option}`}
                  className="flex items-center gap-2 rounded-md border border-field px-3 py-2 text-xs"
                >
                  <span
                    className={
                      multiple
                        ? "size-3.5 shrink-0 rounded-sm border border-field"
                        : "size-3.5 shrink-0 rounded-full border border-field"
                    }
                  />
                  <span className="min-w-0 break-words">{option}</span>
                </li>
              ),
            )}
          </ul>
          <div
            aria-hidden="true"
            className="rounded-md bg-brand py-2 text-center text-xs font-semibold text-brand-foreground"
          >
            Submit vote
          </div>
        </div>
      </div>
    </figure>
  );
}
