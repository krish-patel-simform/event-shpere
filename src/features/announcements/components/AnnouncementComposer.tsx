"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Send } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  Alert,
  Button,
  Card,
  Dialog,
  DialogBody,
  DialogFooter,
  TextAreaField,
  TextField,
} from "@/src/core/ui";
import { ANNOUNCEMENT_MESSAGE_MAX, ANNOUNCEMENT_TITLE_MAX } from "../constants";
import { useSendAnnouncement } from "../hooks/useSendAnnouncement";
import {
  sendAnnouncementBody,
  type SendAnnouncementBody,
  type SendAnnouncementInput,
} from "../schemas/announcement.schema";

type AnnouncementComposerProps = {
  eventId: string;
  /** The organizer's display status of the event: only a published event can be announced to. */
  status: "draft" | "published" | "completed" | "cancelled";
  /** People holding a ticket now: who the announcement will reach. */
  registered: number;
};

const empty: SendAnnouncementInput = {
  title: "",
  message: "",
  isUrgent: false,
};

/** Why an event that is not published cannot be announced to, in the organizer's words. */
const NOT_PUBLISHED_TEXT: Record<
  Exclude<AnnouncementComposerProps["status"], "published">,
  string
> = {
  draft:
    "Publish the event first. Announcements reach the people who registered.",
  completed:
    "This event is over, so an announcement would reach no one in time.",
  cancelled:
    "This event was cancelled. Everyone with a ticket was already told.",
};

const people = (count: number) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "person" : "people"}`;

/**
 * The Announcements tab's form: a title, an optional message and an urgent flag, sent to everyone
 * who holds a ticket (POST /api/events/[eventId]/announcements). A send cannot be undone, so the
 * button opens a confirmation that says how many people will be told. The audience is never a
 * field: it is whoever is registered, decided on the server.
 */
export function AnnouncementComposer({
  eventId,
  status,
  registered,
}: AnnouncementComposerProps) {
  const send = useSendAnnouncement(eventId);
  const [pending, setPending] = useState<SendAnnouncementBody | null>(null);
  const [sentTo, setSentTo] = useState<number | null>(null);

  const form = useForm<SendAnnouncementInput, unknown, SendAnnouncementBody>({
    resolver: zodResolver(sendAnnouncementBody),
    defaultValues: empty,
  });
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;
  const titleLength = useWatch({ control, name: "title" })?.length ?? 0;
  const messageLength = useWatch({ control, name: "message" })?.length ?? 0;

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so the form and the
  // confirmation would still be there when the organizer comes back. Start again.
  useLayoutEffect(
    () => () => {
      reset(empty);
      send.reset();
      setPending(null);
      setSentTo(null);
    },
    // `reset` and `send.reset` are stable; this must run only when the page is hidden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (status !== "published") {
    return (
      <Alert tone="info" title="Announcements are not available">
        {NOT_PUBLISHED_TEXT[status]}
      </Alert>
    );
  }

  const closeConfirmation = () => {
    send.reset();
    setPending(null);
  };

  return (
    <div className="max-w-2xl space-y-5">
      {sentTo !== null && (
        <div role="status">
          {sentTo === 0 ? (
            <Alert tone="info" title="Nothing was sent">
              Nobody has registered for this event yet, so there was no one to
              tell.
            </Alert>
          ) : (
            <Alert tone="success" title={`Sent to ${people(sentTo)}`}>
              They will see it in their notification center, and get a push
              notification if they turned push on.
            </Alert>
          )}
        </div>
      )}

      <form
        noValidate
        onSubmit={handleSubmit((values) => {
          setSentTo(null);
          setPending(values);
        })}
      >
        <Card
          title="New announcement"
          description={`Goes to everyone registered now (${people(registered)}). It cannot be edited or taken back.`}
        >
          <div className="space-y-4">
            <TextField
              label="Title"
              autoComplete="off"
              maxLength={ANNOUNCEMENT_TITLE_MAX}
              hint={`${titleLength}/${ANNOUNCEMENT_TITLE_MAX}`}
              error={errors.title?.message}
              {...register("title")}
            />
            <TextAreaField
              label="Message (optional)"
              rows={4}
              maxLength={ANNOUNCEMENT_MESSAGE_MAX}
              hint={`${messageLength}/${ANNOUNCEMENT_MESSAGE_MAX}`}
              error={errors.message?.message}
              {...register("message")}
            />
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
                {...register("isUrgent")}
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold">
                  Mark as urgent
                </span>
                <span className="block text-sm text-muted">
                  Shown with an &quot;Urgent&quot; badge. Use it for things
                  people must see, like a change of time or place.
                </span>
              </span>
            </label>
            <div className="flex justify-end">
              <Button type="submit">
                <Send aria-hidden="true" className="size-4" />
                Review and send
              </Button>
            </div>
          </div>
        </Card>
      </form>

      <Dialog
        open={pending !== null}
        onClose={closeConfirmation}
        title="Send this announcement?"
      >
        <DialogBody>
          {send.isError && (
            <Alert tone="error" title="We couldn't send it">
              {send.error.message}
            </Alert>
          )}
          <p>
            It will be sent to everyone registered for this event now (
            {people(registered)}). This cannot be undone.
          </p>
          {pending && (
            <div className="rounded-md border border-line bg-surface-subtle p-3">
              <p className="font-semibold">{pending.title}</p>
              {pending.message && (
                <p className="mt-1 whitespace-pre-line text-muted">
                  {pending.message}
                </p>
              )}
              {pending.isUrgent && (
                <p className="mt-2 text-sm font-semibold text-danger">Urgent</p>
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={closeConfirmation}>
            Cancel
          </Button>
          <Button
            isPending={send.isPending}
            onClick={() => {
              if (!pending) return;
              send.mutate(pending, {
                onSuccess: (result) => {
                  setSentTo(result.recipients);
                  setPending(null);
                  reset(empty);
                },
              });
            }}
          >
            {send.isPending ? "Sending…" : "Send announcement"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
