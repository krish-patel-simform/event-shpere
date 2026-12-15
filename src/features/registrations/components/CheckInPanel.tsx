"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Badge, Button, TextField } from "@/src/core/ui";
import { isAnswered, useCheckInQueue } from "../hooks/useCheckInQueue";
import {
  checkInResult,
  normalizeTicketCode,
  TICKET_CODE_MAX_LENGTH,
  type CheckInContext,
  type CheckInMethod,
  type CheckInOutcome,
} from "../utils/check-in-result";
import type { ScanAnswer } from "../utils/scan-banner";
import { CheckInScanner } from "./CheckInScanner";
import { CheckInStatus } from "./CheckInStatus";

export type CheckInPanelProps = {
  title: string;
  description: string;
  /** The rule under the form ("Check-ins can't be undone…"). */
  rules: string;
  /**
   * The door at this moment: the context a code is checked with, or why the door is shut (the
   * form and the camera are switched off; the earlier results stay).
   */
  door:
    | { open: true; context: CheckInContext }
    | { open: false; title: string; detail: string };
  /** Shown above the form, e.g. the event door's day picker. */
  controls?: ReactNode;
  /** The event's zone, for the time of a check-in. */
  timezone: string;
  /** Checks one code: `method` says whether it was typed or read from the ticket's QR. */
  send: (
    code: string,
    context: CheckInContext,
    method: CheckInMethod,
  ) => Promise<CheckInOutcome>;
  /** Where "check them in at the event door first" links to (session door only). */
  eventDoorHref?: string;
};

/**
 * A check-in door: type a ticket code (or scan its QR) and press Enter. Two columns on a wide
 * screen: on the LEFT how a ticket is entered (the code box and the camera), on the RIGHT what is
 * happening to it (see CheckInStatus), so the person typing keeps the answer in sight. On a phone
 * the status comes first. Every code, typed or scanned, joins the same line and gets its own
 * answer, because that answer decides whether the person goes in. Nothing waits: the next code
 * can be typed or scanned while earlier ones are checked, one at a time, in order.
 */
export function CheckInPanel({
  title,
  description,
  rules,
  door,
  controls,
  timezone,
  send,
  eventDoorHref,
}: CheckInPanelProps) {
  const titleId = useId();
  const queue = useCheckInQueue(send);
  // The newest SCANNED ticket that has its answer: the camera shows it to the person holding the
  // ticket. (Typed codes have no camera to show it on; the status panel carries them.)
  const lastScanned = queue.entries
    .filter(isAnswered)
    .find((entry) => entry.method === "qr_scan");
  let scanAnswer: ScanAnswer | null = null;
  if (lastScanned) {
    const result = checkInResult(
      lastScanned.outcome,
      lastScanned.context,
      timezone,
    );
    scanAnswer = {
      id: lastScanned.id,
      token: lastScanned.outcome,
      tone: result.tone,
      title: result.title,
      name: result.person?.name ?? null,
    };
  }
  // After a row's × the focus goes back to the code box, ready for the next person.
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  /** Hands a clean code to the line, however it was read; says so if it is already in it. */
  function add(normalized: string, method: CheckInMethod) {
    if (!door.open) return;
    const queued = queue.enqueue(normalized, door.context, method);
    setHint(
      queued === "duplicate"
        ? `${normalized} is already being checked. Its answer is in the status panel.`
        : null,
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!door.open) return;
    const normalized = normalizeTicketCode(code);
    if (!normalized) {
      setError(
        `Enter the ticket code (1 to ${TICKET_CODE_MAX_LENGTH} characters).`,
      );
      return;
    }
    setError(undefined);
    add(normalized, "manual");
    // Ready for the next person at once; the answer for this one arrives in the status panel.
    setCode("");
  }

  return (
    <section
      aria-labelledby={titleId}
      className="space-y-4 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 id={titleId} className="text-base font-semibold">
            {title}
          </h3>
          <p className="text-sm text-muted">{description}</p>
        </div>
        <Badge tone={door.open ? "success" : "neutral"}>
          {door.open ? "Check-in open" : "Check-in closed"}
        </Badge>
      </div>

      {controls}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        {/* HOW a ticket is entered. On a phone it comes after the status. */}
        <div className="space-y-5">
          {door.open ? (
            <>
              <form
                onSubmit={submit}
                noValidate
                className="flex flex-wrap items-start gap-2.5"
              >
                <TextField
                  ref={inputRef}
                  label="Ticket code"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    if (error) setError(undefined);
                  }}
                  error={error}
                  hint={hint ?? undefined}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={64}
                  inputClassName="font-mono uppercase"
                  className="min-w-60 flex-1"
                />
                {/* Never disabled while codes are being checked: the door must keep moving. */}
                <Button type="submit" className="mt-7">
                  Check in
                </Button>
              </form>
              <div className="border-t border-line pt-5">
                <CheckInScanner
                  onCode={(scanned) => add(scanned, "qr_scan")}
                  answer={scanAnswer}
                />
              </div>
            </>
          ) : (
            <>
              <Alert tone="info" title={door.title}>
                {door.detail}
              </Alert>
              {/* Shut: the camera is off and cannot be started. */}
              <CheckInScanner onCode={() => undefined} disabled />
            </>
          )}
          <p className="text-sm text-muted">{rules}</p>
        </div>

        {/* WHAT is happening: sticky on a wide screen, first on a phone. */}
        <div className="order-first lg:order-0 lg:sticky lg:top-20">
          <CheckInStatus
            entries={queue.entries}
            timezone={timezone}
            eventDoorHref={eventDoorHref}
            onRetry={queue.retry}
            onDismiss={queue.dismiss}
            onClosed={() => inputRef.current?.focus()}
          />
        </div>
      </div>
    </section>
  );
}
