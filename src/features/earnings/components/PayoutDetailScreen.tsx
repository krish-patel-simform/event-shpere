"use client";

import { useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import { samplePayoutDetail } from "../utils/earnings.sample";
import { PayoutDetailView } from "./PayoutDetailView";

type Preview = "normal" | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
};

/**
 * The routed payout page, on sample data: the payout is found by the id in the address, and an id
 * with no payout shows "We can't find this payout", which is also what the API will answer (404) for
 * another organizer's payout. The "Preview" picker (marked Static) shows the loading and error
 * states; it goes away when the data is wired.
 */
export function PayoutDetailScreen({ payoutId }: { payoutId: string }) {
  const [preview, setPreview] = useState<Preview>("normal");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const detail = samplePayoutDetail(payoutId);

  const state = preview !== "normal" ? preview : detail ? "ready" : "not_found";

  return (
    <div className="space-y-4">
      <StaticPreviewPicker
        className="mx-auto max-w-6xl"
        value={preview}
        options={PREVIEWS}
        onChange={setPreview}
      />
      <PayoutDetailView
        state={state}
        detail={detail}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onRetry={() => setPreview("normal")}
      />
    </div>
  );
}
