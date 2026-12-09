"use client";

import type { IDetectedBarcode, IScannerError } from "@yudiel/react-qr-scanner";
import { Camera, CameraOff } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Alert, Button, Spinner } from "@/src/core/ui";
import { cameraProblem, createScanGuard } from "../utils/scan-guard";

// The scanner touches the camera and `navigator`, so it is loaded in the browser only, and only
// when the staff start the camera (its code is not part of the page's first download).
const Scanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((module) => module.Scanner),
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

export type CheckInScannerProps = {
  /** A ticket code the camera read, trimmed and upper-cased. Not sent twice within a few seconds. */
  onCode: (code: string) => void;
  /** The door is shut: the camera is switched off (and starts again by itself when it reopens). */
  disabled?: boolean;
};

/**
 * The camera side of the door. The staff press "Start camera" (the browser asks for permission
 * then, not when the page opens), hold a ticket's QR in front of it, and every new code goes to
 * `onCode`: the same line a typed code joins. The camera keeps running while earlier codes are
 * still being checked, so the next person can be scanned at once; the scan guard only holds back
 * the SAME QR, and anything that is not a ticket code is never passed on.
 */
export function CheckInScanner({
  onCode,
  disabled = false,
}: CheckInScannerProps) {
  const [wanted, setWanted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Made once; it remembers what the camera read lately, outside React.
  const [guard] = useState(() => createScanGuard());
  const running = wanted && !disabled;

  function start() {
    guard.reset();
    setProblem(null);
    setNotice(null);
    setWanted(true);
  }

  function stop() {
    guard.reset();
    setNotice(null);
    setWanted(false);
  }

  function handleScan(found: IDetectedBarcode[]) {
    for (const { rawValue } of found) {
      const decision = guard.read(rawValue);
      if (decision.kind === "accept") {
        setNotice(null);
        onCode(decision.code);
      } else if (decision.kind === "not-a-ticket") {
        setNotice("That QR is not an EventSphere ticket. Nothing was sent.");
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
        <div className="mx-auto w-full max-w-sm overflow-hidden rounded-lg border border-line bg-black">
          <Scanner
            onScan={handleScan}
            onError={handleError}
            formats={["qr_code"]}
            constraints={{ facingMode: "environment" }}
            components={{ finder: true, torch: true, onOff: false }}
            // The same QR is reported again and again while it is in view; the guard decides.
            allowMultiple
            scanDelay={SCAN_EVERY_MS}
            // The answer panel is the feedback; a beep on every reading would be noise.
            sound={false}
          />
        </div>
      )}

      {problem && (
        <Alert tone="error" title="The camera is not available">
          {problem}
        </Alert>
      )}
      {notice && <Alert tone="warning">{notice}</Alert>}
    </div>
  );
}
