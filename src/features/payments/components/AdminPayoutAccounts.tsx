"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Kpi,
  TablePagination,
  Tabs,
  tabId,
  type Tab,
} from "@/src/core/ui";
import { useGetAdminPayoutAccountList } from "../hooks/useGetAdminPayoutAccountList";
import type { AdminPayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import {
  adminPayoutStateOf,
  adminTabOf,
  countByTab,
  type AdminPayoutTab,
} from "../utils/admin-payout-status";
import { PayoutAccountsTable } from "./PayoutAccountsTable";

const PAGE_SIZE = 5;
const PANEL_ID = "payout-accounts-panel";

const TABS: readonly Tab<AdminPayoutTab>[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active", tone: "success" },
  { key: "restricted", label: "Restricted", tone: "danger" },
  { key: "setting_up", label: "Setting up", tone: "warning" },
  { key: "closed", label: "Disconnected" },
];

function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading payout accounts</span>
      <div className="h-24 animate-pulse rounded-lg border border-line bg-surface-subtle" />
      <div className="h-64 animate-pulse rounded-lg border border-line bg-surface-subtle" />
    </div>
  );
}

/**
 * The admin's Payout accounts page: which organizers can take payments through Stripe, and why
 * the others cannot. The list comes from the API (every verified organizer, unpaged), and the tabs
 * and paging work on it in the browser.
 */
export function AdminPayoutAccounts() {
  const list = useGetAdminPayoutAccountList();
  const [tab, setTab] = useState<AdminPayoutTab>("all");
  const [page, setPage] = useState(1);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Payout accounts</h1>
        <p className="max-w-2xl text-muted">
          Each organizer is paid through their own Stripe account. This shows
          who can take payments and why someone is blocked.
        </p>
      </header>

      {list.isPending && <PageSkeleton />}

      {list.isError && (
        <div className="space-y-3">
          <Alert tone="error" title="We could not load the payout accounts">
            Check your connection and try again.
          </Alert>
          <Button variant="secondary" onClick={() => void list.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {list.isSuccess && (
        <Loaded
          accounts={list.data}
          tab={tab}
          page={page}
          onTab={(key) => {
            setTab(key);
            setPage(1);
          }}
          onPage={setPage}
        />
      )}
    </div>
  );
}

function Loaded({
  accounts,
  tab,
  page,
  onTab,
  onPage,
}: {
  accounts: readonly AdminPayoutAccountDto[];
  tab: AdminPayoutTab;
  page: number;
  onTab: (key: AdminPayoutTab) => void;
  onPage: (page: number) => void;
}) {
  if (accounts.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
        <p className="text-base font-semibold">No verified organizers yet</p>
        <p className="mx-auto max-w-sm text-muted">
          Organizers appear here once an admin has verified them.
        </p>
      </div>
    );
  }

  const counts = countByTab(accounts);
  const shown =
    tab === "all"
      ? accounts
      : accounts.filter(
          (account) => adminTabOf(adminPayoutStateOf(account)) === tab,
        );
  const rows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
        <Kpi
          label="Ready to take payments"
          value={counts.active}
          note={`of ${accounts.length} approved organizers`}
        />
        <Kpi
          label="Restricted by Stripe"
          value={counts.restricted}
          note="new payments are blocked for their events"
          warn={counts.restricted > 0}
        />
        <Kpi
          label="Still setting up"
          value={counts.setting_up}
          note="not started, not ready or being verified"
        />
      </div>

      <Tabs
        label="Filter payout accounts by status"
        tabs={TABS}
        counts={{
          all: accounts.length,
          active: counts.active,
          restricted: counts.restricted,
          setting_up: counts.setting_up,
          closed: counts.closed,
        }}
        value={tab}
        onChange={onTab}
        panelId={PANEL_ID}
      />

      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabId(PANEL_ID, tab)}
        className="overflow-hidden rounded-lg border border-line bg-surface"
      >
        <PayoutAccountsTable accounts={rows} />
        {rows.length > 0 && (
          <TablePagination
            page={page}
            pageSize={PAGE_SIZE}
            total={shown.length}
            itemCount={rows.length}
            onPageChange={onPage}
          />
        )}
      </div>

      <p className="rounded-md border border-line bg-surface-subtle p-3 text-sm text-muted">
        Status comes from Stripe, kept up to date by its account events and by
        the organizer returning from Stripe. Not ready: details not submitted.
        Being verified: submitted, Stripe is checking. Active: transfers and
        payouts both on. Restricted: Stripe needs something from the organizer.
        Disconnected: the organizer paused the account. The admin cannot change
        an account here; the organizer fixes it on Stripe.
      </p>
    </>
  );
}
