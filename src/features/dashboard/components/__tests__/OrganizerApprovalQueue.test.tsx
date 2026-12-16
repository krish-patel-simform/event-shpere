/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PendingOrganizerDto } from "../../schemas/admin-dashboard.schemas";
import { OrganizerApprovalQueue } from "../admin/OrganizerApprovalQueue";

const verified: PendingOrganizerDto = {
  id: "6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e01",
  organizerFirstName: "Ananya",
  organizerLastName: "Rao",
  organizationName: "Acme Events Pvt Ltd",
  organizationWebsite: "https://acme-events.example.com",
  email: "ananya.rao@example.com",
  emailVerified: true,
  appliedAt: "2026-10-20T09:15:00Z",
};
const unverified: PendingOrganizerDto = {
  ...verified,
  id: "6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e03",
  organizationName: "Lakeside Conferences",
  organizationWebsite: null,
  emailVerified: false,
};

function renderQueue(
  organizers: PendingOrganizerDto[],
  props: {
    total?: number;
    isLoading?: boolean;
    error?: string | null;
    onRetry?: () => void;
  } = {},
) {
  render(
    <OrganizerApprovalQueue
      organizers={organizers}
      total={props.total ?? organizers.length}
      viewAllHref="/admin/organizers"
      isLoading={props.isLoading}
      error={props.error}
      onRetry={props.onRetry}
    />,
  );
}

describe("OrganizerApprovalQueue", () => {
  it("shows each applicant with organisation, contact, email status and date", () => {
    renderQueue([verified, unverified], { total: 5 });

    const row = screen.getByRole("row", { name: /Acme Events Pvt Ltd/ });
    expect(within(row).getByText("Ananya Rao")).toBeInTheDocument();
    expect(within(row).getByText("ananya.rao@example.com")).toBeInTheDocument();
    expect(within(row).getByText("Verified")).toBeInTheDocument();
    expect(within(row).getByText("20 Oct 2026")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", { name: "acme-events.example.com" }),
    ).toHaveAttribute("href", "https://acme-events.example.com");
    expect(screen.getByText("No website")).toBeInTheDocument();
    expect(screen.getByText("Not verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all 5" })).toHaveAttribute(
      "href",
      "/admin/organizers",
    );
  });

  it("each row has a View link to that organizer's review page, and no decision buttons", () => {
    renderQueue([verified, unverified]);

    expect(
      screen.getByRole("link", { name: "View Acme Events Pvt Ltd" }),
    ).toHaveAttribute("href", `/admin/organizers/${verified.id}`);
    // An unverified applicant is viewable too: the review page explains what is missing.
    expect(
      screen.getByRole("link", { name: "View Lakeside Conferences" }),
    ).toHaveAttribute("href", `/admin/organizers/${unverified.id}`);
    expect(
      screen.queryByRole("button", { name: /Approve|Reject/ }),
    ).not.toBeInTheDocument();
  });

  it("an empty queue says so instead of an empty table", () => {
    renderQueue([]);

    expect(
      screen.getByText("No organizers waiting for approval."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /View all/ }),
    ).not.toBeInTheDocument();
  });

  it("shows a skeleton while the first load runs, without the table or the View all link", () => {
    renderQueue([], { isLoading: true, total: 0 });

    expect(
      screen.getByRole("status", { name: "Loading organizer approvals" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/No organizers waiting/)).not.toBeInTheDocument();
  });

  it("shows the error with a Try again button that retries", async () => {
    const onRetry = jest.fn();
    renderQueue([], { error: "Network error", onRetry });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't load the approval queue",
    );
    expect(screen.getByText(/Network error/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
