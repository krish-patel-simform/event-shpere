"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import {
  canShareNatively,
  copyToClipboard,
  eventShareUrl,
  isShareCancelled,
} from "../utils/event-share";

type ShareEventButtonProps = {
  /** events.slug: the public link is /events/[slug]. */
  slug: string;
  /** The share title and description: eventShareText(event), the same ones the link preview shows. */
  title: string;
  description: string;
};

/** How long "Copied" stays on the button before it says "Copy" again. */
const COPIED_MS = 2500;

type ShareState = {
  /** Where the app is open, read in the click handler (never during render: the server has no window). */
  url: string;
  nativeShare: boolean;
};

/**
 * "Share" on the public event page. It opens a small dialog with the link, a Copy button and,
 * on browsers that have one, "Share…" which opens the phone's or computer's own share sheet
 * (WhatsApp, Messages, Mail ... whatever the person has installed). The title and description it
 * sends are the ones of the page's Open Graph tags; the picture of the pasted link comes from
 * those tags too (the event's cover), not from this button.
 */
export function ShareEventButton({
  slug,
  title,
  description,
}: ShareEventButtonProps) {
  const [share, setShare] = useState<ShareState | null>(null);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inputId = useId();

  // "Copied" goes back to "Copy" by itself; the timer is cleared if the dialog closes first.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  function open() {
    setCopied(false);
    setProblem(null);
    setShare({
      url: eventShareUrl(window.location.origin, slug),
      nativeShare: canShareNatively(navigator),
    });
  }

  async function copy(url: string) {
    const done = await copyToClipboard(url, navigator);
    setCopied(done);
    // An insecure page or a denied permission: the field is selected so Ctrl+C / long-press works.
    setProblem(
      done
        ? null
        : "Your browser would not copy it. Select the link and copy it.",
    );
    if (!done) document.getElementById(inputId)?.focus();
  }

  async function shareNatively(url: string) {
    setProblem(null);
    try {
      await navigator.share({ title, text: description, url });
    } catch (error) {
      // Closing the sheet is a choice, not a failure.
      if (!isShareCancelled(error)) {
        setProblem("Sharing did not start. Copy the link instead.");
      }
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={open} aria-haspopup="dialog">
        <Share2 aria-hidden="true" className="size-4" />
        Share
      </Button>

      <Dialog
        open={share !== null}
        onClose={() => setShare(null)}
        title="Share this event"
      >
        {share && (
          <>
            <DialogBody>
              {/* What the link will say when it is pasted into a chat or a post. */}
              <div className="rounded-md border border-line bg-surface-subtle p-3">
                {/* A long word with no spaces must wrap, not push the dialog wider than the screen. */}
                <p className="font-semibold wrap-anywhere">{title}</p>
                <p className="mt-1 line-clamp-4 text-sm text-muted wrap-anywhere">
                  {description}
                </p>
              </div>
              <div>
                <label htmlFor={inputId} className="text-sm font-medium">
                  Event link
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id={inputId}
                    readOnly
                    value={share.url}
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground"
                  />
                  <Button variant="secondary" onClick={() => copy(share.url)}>
                    {copied ? (
                      <Check aria-hidden="true" className="size-4" />
                    ) : (
                      <Copy aria-hidden="true" className="size-4" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
              {/* Always in the page, so a screen reader announces the text when it appears. */}
              <p role="status" className="sr-only">
                {copied ? "Link copied to the clipboard" : ""}
              </p>
              {problem && <Alert tone="error">{problem}</Alert>}
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setShare(null)}>
                Close
              </Button>
              {share.nativeShare && (
                <Button onClick={() => shareNatively(share.url)}>
                  <Share2 aria-hidden="true" className="size-4" />
                  Share…
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </Dialog>
    </>
  );
}
