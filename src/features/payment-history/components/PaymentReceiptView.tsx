"use client";

import { Printer, Receipt as ReceiptIcon, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Breadcrumb, Button, buttonStyles } from "@/src/core/ui";
import { PAYMENT_HISTORY_ROUTES } from "../routes";
import type { ReceiptDto } from "../schemas/receipt.schemas";
import { ITEM_LABEL } from "../utils/payment-history-view";
import { ReceiptDocument } from "./ReceiptDocument";

type PaymentReceiptViewProps = {
  /** Every view needs these states: the data, loading, a receipt that is not there, a failed load. */
  state: "ready" | "loading" | "not_found" | "error";
  receipt: ReceiptDto | null;
  /** Print. Defaults to the browser's print dialog. */
  onPrint?: () => void;
  onRetry?: () => void;
  /** Read the receipt again now (the Refresh button), and whether that read is running. */
  onRefresh?: () => void;
  isRefreshing?: boolean;
};

function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading receipt"
      className="animate-pulse space-y-4 rounded-lg border border-line bg-surface p-8"
    >
      <div className="h-6 w-1/3 rounded bg-surface-subtle" />
      <div className="h-4 w-1/2 rounded bg-surface-subtle" />
      <div className="h-32 rounded bg-surface-subtle" />
      <p className="sr-only">Loading receipt…</p>
    </div>
  );
}

function Message({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-surface px-5 py-12 text-center">
      <ReceiptIcon aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}

/**
 * One receipt page: title, Print, and the receipt. Print opens the browser's own dialog, which can
 * also save a copy as a PDF; a downloadable PDF made by us does not exist yet.
 */
export function PaymentReceiptView({
  state,
  receipt,
  onPrint,
  onRetry,
  onRefresh,
  isRefreshing = false,
}: PaymentReceiptViewProps) {
  const back = (
    <Link
      href={PAYMENT_HISTORY_ROUTES.list}
      className={buttonStyles({ variant: "secondary" })}
    >
      Back to payment history
    </Link>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumb
        items={[
          { label: "Payment history", href: PAYMENT_HISTORY_ROUTES.list },
          { label: "Receipt" },
        ]}
      />

      {state === "loading" && <Loading />}

      {state === "not_found" && (
        <Message
          title="We can't find this receipt"
          text="It may not exist, or it belongs to another account. Go back to your payment history and open it from there."
          action={back}
        />
      )}

      {state === "error" && (
        <Message
          title="We could not load this receipt"
          text="Check your connection and try again. Your payments and receipts are safe."
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      )}

      {state === "ready" && receipt && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">
                {receipt.kind === "refund" ? "Refund receipt" : "Receipt"}
              </h1>
              <p className="text-muted">
                {receipt.title} · {ITEM_LABEL[receipt.itemKind]}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* A refund can land on this payment while the page is open: read it again. */}
              <Button
                variant="secondary"
                onClick={onRefresh}
                isPending={isRefreshing}
              >
                {!isRefreshing && (
                  <RefreshCw aria-hidden="true" className="size-4" />
                )}
                {isRefreshing ? "Refreshing…" : "Refresh"}
              </Button>
              <Button
                variant="secondary"
                onClick={onPrint ?? (() => window.print())}
              >
                <Printer aria-hidden="true" className="size-4" />
                Print
              </Button>
            </div>
          </div>

          <ReceiptDocument receipt={receipt} />
        </>
      )}
    </div>
  );
}
