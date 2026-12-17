"use client";

import { Copy } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useState } from "react";
import { Button } from "@/src/core/ui";

type CopyState = "idle" | "copied" | "failed";

/** The QR's side in CSS pixels. Big enough for a phone screen to be read from a hand's length. */
const QR_SIZE = 200;

/**
 * The ticket itself, to show at the entrance: a QR of the ticket code, the code in big letters, a
 * copy button and how it is used. It is the one piece the "Your ticket" dialog and the page of a
 * single ticket share. Staff scan the QR or type the code in to check the person in: the QR holds
 * only the code, nothing else about the person.
 */
export function TicketPass({ ticketCode }: { ticketCode: string }) {
  const [copy, setCopy] = useState<CopyState>("idle");

  async function copyCode() {
    try {
      // Not every browser allows it (an http page, a denied permission): say so instead.
      await navigator.clipboard.writeText(ticketCode);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <div className="space-y-3 text-center">
      {/* Always dark on white with a quiet zone, even in dark mode: scanners need that contrast. */}
      <QRCodeCanvas
        value={ticketCode}
        size={QR_SIZE}
        level="M"
        marginSize={4}
        bgColor="#ffffff"
        fgColor="#000000"
        role="img"
        aria-label={`QR code of ticket ${ticketCode}`}
        className="mx-auto rounded-md border border-line"
      />
      <p
        aria-label={`Ticket code ${ticketCode}`}
        className="mx-auto inline-block rounded-md border-2 border-dashed border-brand/50 px-5 py-2.5 font-mono text-2xl font-semibold tracking-[0.15em]"
      >
        {ticketCode}
      </p>
      <p className="text-sm text-muted">
        Show this QR at the entrance, or read the code out. Staff scan the QR or
        type the code to check you in. You are checked in once per event day.
      </p>
      <p role="status" className="min-h-5 text-sm">
        {copy === "copied" && "Code copied."}
        {copy === "failed" &&
          "Could not copy. Select the code and copy it yourself."}
      </p>
      <Button variant="secondary" onClick={() => void copyCode()}>
        <Copy aria-hidden="true" className="size-4" />
        Copy code
      </Button>
    </div>
  );
}
