"use client";

import type { IDetectedBarcode, IScannerError } from "@yudiel/react-qr-scanner";
import { Camera, CameraOff, ScanLine, type LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Alert, Button, cn, Spinner } from "@/src/core/ui";
import { cameraProblem, createScanGuard } from "../utils/scan-guard";
import {
  BANNER_MS,
  isNewerAnswer,
  scanBanner,
  type BannerTone,
  type ScanAnswer,
  type ScanBanner,
  type ScanMoment,
} from "../utils/scan-banner";
import { locateZxingFile } from "../utils/zxing-wasm";
import { TONES } from "./check-in-tones";

// The scanner touches the camera and `navigator`, so it is loaded in the browser only, and only
// when the staff start the camera (its code is not part of the page's first download).
const Scanner = dynamic(
  () =>
    import("@yudiel/react-qr-scanner").then((module) => {
      // Before the first scan: the decoder comes from our own origin, not a public CDN.
      module.prepareZXingModule({
        overrides: { locateFile: locateZxingFile },
      });
      return module.Scanner;
    }),
  { ssr: false, loading: () => <StartingCamera /> },
);

function StartingCamera() {
  return (
    <p className="flex items-center justify-center gap-2 p-10 text-sm text-muted">
      <Spinner />
      Starting the camera…
    </p>
  );
}

/** Reads one QR per ticket; the scanner reports a reading about this often (ms). */
const SCAN_EVERY_MS = 500;

/**
 * The banner's colours: the check-in tones, a neutral grey for "Ready", and a SOLID blue for
 * "Scanned" so it is the first thing the eye finds on the camera. (`text-surface` is the page
 * colour: white on the dark blue in light mode, dark on the light blue in dark mode.)
 */
const BANNER_BOX: Record<BannerTone, string> = {
  success: TONES.success.box,
  warning: TONES.warning.box,
  danger: TONES.danger.box,
  info: "border-info bg-info text-surface shadow-lg",
  neutral: "border-line bg-surface text-foreground",
};

export type CheckInScannerProps = {
  /** A ticket code the camera read, trimmed and upper-cased. Not sent twice within a few seconds. */
  onCode: (code: string) => void;
  /**
   * The door's answer to the newest ticket that was SCANNED (not typed), once it is in. The camera
   * shows it to the person holding the ticket. Null while there is none.
   */
  answer?: ScanAnswer | null;
  /** The door is shut: the camera is switched off (and starts again by itself when it reopens). */
  disabled?: boolean;
};

/**
 * The camera side of the door. The staff press "Start camera" (the browser asks for permission
 * then, not when the page opens), hold a ticket's QR in front of it, and every new code goes to
 * `onCode`: the same line a typed code joins. The camera keeps running while earlier codes are
 * still being checked, so the next person can be scanned at once; the scan guard only holds back
 * the SAME QR, and anything that is not a ticket code is never passed on.
 *
 * The person holding the ticket looks at the camera, not at the status panel, so a banner on the
 * camera says what just happened to their ticket: "Scanned" the moment it is read (they can lower
 * it and the next person can step up), then the door's answer, then back to "Ready".
 */
export function CheckInScanner({
  onCode,
  answer = null,
  disabled = false,
}: CheckInScannerProps) {
  const [wanted, setWanted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // What the banner says now; null = "Ready". Each moment fades back to ready after BANNER_MS.
  const [moment, setMoment] = useState<ScanMoment | null>(null);
  // The newest answer already shown (or already there when this opened), so each is shown once.
  const [shownAnswer, setShownAnswer] = useState<ScanAnswer | null>(
    () => answer,
  );
  // Made once; it remembers what the camera read lately, outside React.
  const [guard] = useState(() => createScanGuard());
  const running = wanted && !disabled;

  // A new answer arrived from the door: show it. An OLDER one is not new: closing the newest
  // answer in the status panel makes an earlier one the "latest" again. (Done while rendering,
  // not in an effect, so the banner changes in the same render the answer arrives in.)
  if (answer && isNewerAnswer(answer, shownAnswer)) {
    setShownAnswer(answer);
    setMoment({ kind: "answer", answer });
  }

  // Every moment goes back to "Ready" after a few seconds.
  useEffect(() => {
    if (!moment) return;
    const timer = window.setTimeout(() => setMoment(null), BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [moment]);

  function start() {
    guard.reset();
    setProblem(null);
    setMoment(null);
    setShownAnswer(answer);
    setWanted(true);
  }

  function stop() {
    guard.reset();
    setMoment(null);
    setWanted(false);
  }

  function handleScan(found: IDetectedBarcode[]) {
    for (const { rawValue } of found) {
      const decision = guard.read(rawValue);
      if (decision.kind === "accept") {
        // Said at once, before the server answers: the ticket can be lowered now.
        setMoment({ kind: "scanned", code: decision.code });
        onCode(decision.code);
      } else if (decision.kind === "repeat") {
        // The same QR is still in view. Say so, but never cover a newer message with it; while it
        // stays in view the message stays too.
        setMoment((current) =>
          !current || current.kind === "repeat" ? { kind: "repeat" } : current,
        );
      } else {
        setMoment({ kind: "not-ticket" });
      }
    }
  }

  // The camera could not start (blocked, none, in use): switch it off and say what to do.
  function handleError(error: IScannerError) {
    setWanted(false);
    setProblem(cameraProblem(error.kind));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Scan the ticket&apos;s QR</h4>
          <p className="text-sm text-muted">
            Hold it in front of the camera. You can keep scanning while earlier
            tickets are being checked.
          </p>
        </div>
        {running ? (
          <Button variant="secondary" onClick={stop}>
            <CameraOff aria-hidden="true" className="size-4" />
            Stop camera
          </Button>
        ) : (
          <Button variant="secondary" onClick={start} disabled={disabled}>
            <Camera aria-hidden="true" className="size-4" />
            Start camera
          </Button>
        )}
      </div>

      {running && (
        <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-lg border border-line bg-black">
          <Scanner
            onScan={handleScan}
            onError={handleError}
            formats={["qr_code"]}
            constraints={{ facingMode: "environment" }}
            components={{ finder: true, torch: true, onOff: false }}
            // The same QR is reported again and again while it is in view; the guard decides.
            allowMultiple
            scanDelay={SCAN_EVERY_MS}
            // The banner is the feedback; a beep on every reading would be noise.
            sound={false}
          />
          <CameraBanner banner={scanBanner(moment ?? { kind: "ready" })} />
        </div>
      )}

      {problem && (
        <Alert tone="error" title="The camera is not available">
          {problem}
        </Alert>
      )}
    </div>
  );
}

/** The strip along the bottom of the camera that says what just happened to the ticket. */
function CameraBanner({ banner }: { banner: ScanBanner }) {
  const scanned = banner.tone === "info";
  // The answer's own icon, a scan line for "Scanned", none for "Ready".
  const Icon: LucideIcon | null =
    banner.tone === "info"
      ? ScanLine
      : banner.tone === "neutral"
        ? null
        : TONES[banner.tone].icon;

  return (
    <div
      role="status"
      aria-live="polite"
      // Never catches a tap: the torch and the focus still reach the camera under it.
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 border-t px-3 text-center",
        // "Scanned" is the one moment the person must notice at a glance: a little taller.
        scanned ? "py-3.5" : "py-2.5",
        BANNER_BOX[banner.tone],
      )}
    >
      <p
        className={cn(
          "flex items-center justify-center gap-1.5 font-bold",
          scanned ? "text-xl" : "text-base",
        )}
      >
        {Icon && (
          <Icon
            aria-hidden="true"
            className={cn("flex-none", scanned ? "size-6" : "size-5")}
          />
        )}
        {banner.title}
      </p>
      <p className={cn("text-sm", !scanned && "text-foreground")}>
        {banner.detail}
      </p>
    </div>
  );
}
