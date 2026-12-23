"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Alert, Button } from "@/src/core/ui";
import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "../constants";
import { avatarErrorMessage, checkAvatarFile } from "../utils/avatar-file";

type Outcome = { tone: "success" | "error"; text: string };

/** How long "Your photo was updated." stays, like the saved and password messages. */
const SUCCESS_MESSAGE_MS = 5000;

const HINT = `JPEG, PNG or WebP, up to ${AVATAR_MAX_BYTES / (1024 * 1024)} MB.`;

/**
 * Choose, replace or remove the profile photo. The picture itself is drawn by the card (it shows
 * the new one as soon as the profile is updated); this is the buttons and what they say. Shows
 * nothing for someone who may not edit.
 */
export function AvatarControls({
  hasPhoto,
  canEdit,
  onUpload,
  onRemove,
  note,
  photoState,
}: {
  hasPhoto: boolean;
  /**
   * Set when `hasPhoto` cannot be trusted because the photo has not been read: "loading" (wait,
   * the buttons are off) or "error" (it could not be read: the wording is the safe "Replace").
   */
  photoState?: "loading" | "error";
  canEdit: boolean;
  /** Sends the photo. If it throws, the controls say why (see avatarErrorMessage). */
  onUpload: (file: File) => Promise<unknown>;
  /** Takes the photo away. Without it there is no "Remove photo" button (a speaker's has none). */
  onRemove?: () => Promise<unknown>;
  /** One more sentence after the rules, e.g. that this is also the public speaker photo. */
  note?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  // A success message goes away on its own; an error stays until the person acts again. The timer
  // belongs to this effect: a new result starts a fresh countdown, and leaving the page cancels it.
  useEffect(() => {
    if (outcome?.tone !== "success") return;
    const timer = setTimeout(() => setOutcome(null), SUCCESS_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [outcome]);

  if (!canEdit) return null;

  async function chosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Forget the choice, so picking the same file again (after a failure) still fires a change.
    event.target.value = "";
    if (!file) return;

    const problem = checkAvatarFile(file);
    if (problem) {
      setOutcome({ tone: "error", text: problem });
      return;
    }
    setOutcome(null);
    setBusy("upload");
    try {
      await onUpload(file);
      setOutcome({ tone: "success", text: "Your photo was updated." });
    } catch (error) {
      setOutcome({ tone: "error", text: avatarErrorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function removed() {
    if (!onRemove) return;
    setOutcome(null);
    setBusy("remove");
    try {
      await onRemove();
      setOutcome({ tone: "success", text: "Your photo was removed." });
    } catch (error) {
      setOutcome({ tone: "error", text: avatarErrorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* The real file box is hidden; the button opens it. */}
        <input
          ref={input}
          type="file"
          hidden
          aria-label="Profile photo file"
          accept={AVATAR_TYPES.join(",")}
          onChange={(event) => void chosen(event)}
        />
        <Button
          variant="secondary"
          onClick={() => input.current?.click()}
          isPending={busy === "upload"}
          disabled={busy !== null || photoState === "loading"}
        >
          {busy === "upload"
            ? "Uploading…"
            : photoState === "loading"
              ? "Loading photo…"
              : hasPhoto || photoState === "error"
                ? "Replace photo"
                : "Upload photo"}
        </Button>
        {hasPhoto && onRemove && (
          <Button
            variant="secondary"
            onClick={() => void removed()}
            isPending={busy === "remove"}
            disabled={busy !== null}
          >
            {busy === "remove" ? "Removing…" : "Remove photo"}
          </Button>
        )}
        <span className="text-sm text-muted">
          {note ? `${HINT} ${note}` : HINT}
        </span>
      </div>
      {photoState === "error" && (
        <Alert tone="info">
          We couldn&apos;t load your current photo. You can still upload a new
          one.
        </Alert>
      )}
      {outcome && (
        <Alert
          tone={outcome.tone}
          title={
            outcome.tone === "success" ? outcome.text : "Photo not changed"
          }
        >
          {outcome.tone === "error" ? outcome.text : null}
        </Alert>
      )}
    </div>
  );
}
