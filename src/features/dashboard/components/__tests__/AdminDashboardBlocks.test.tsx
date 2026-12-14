/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { adminDashboardApiService } from "../../api/admin-dashboard-api.service";
import type {
  AdminChartsDto,
  AdminKpisDto,
  PendingOrganizerDto,
  UpcomingEventDto,
} from "../../schemas/admin-dashboard.schemas";
import { AdminChartsBlock } from "../admin/AdminChartsBlock";
import { AdminKpisBlock } from "../admin/AdminKpisBlock";
import { PendingOrganizersBlock } from "../admin/PendingOrganizersBlock";
import { UpcomingEventsBlock } from "../admin/UpcomingEventsBlock";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

jest.mock("../../api/admin-dashboard-api.service", () => ({
  adminDashboardApiService: {
    getKpis: jest.fn(),
    getCharts: jest.fn(),
    getPendingOrganizers: jest.fn(),
    getUpcomingEvents: jest.fn(),
  },
}));
const api = jest.mocked(adminDashboardApiService);

const kpis: AdminKpisDto = {
  periodDays: 30,
  totalUsers: 4812,
  newUsers: 312,
  approvedOrganizers: 37,
  pendingOrganizers: 5,
  publishedEvents: 52,
  draftEvents: 14,
  registrations: 6940,
  registrationsChangePct: 11,
  suspendedUsers: 6,
};
const organizer: PendingOrganizerDto = {
  id: "6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e01",
  organizerFirstName: "Ananya",
  organizerLastName: "Rao",
  organizationName: "Acme Events Pvt Ltd",
  organizationWebsite: null,
  email: "ananya.rao@example.com",
  emailVerified: true,
  appliedAt: "2026-10-20T09:15:00Z",
};
const event: UpcomingEventDto = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "design-systems-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: "2026-12-20T04:30:00.000Z",
  endAt: "2026-12-20T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: { name: "Hyatt Regency", city: "Pune" },
  organizer: { id: "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d", name: "Kinetic" },
  capacity: 200,
  registered: 10,
};
const charts: AdminChartsDto = {
  weeklySignups: [
    { weekStart: "2026-12-07", attendees: 83, organizerApplications: 1 },
    { weekStart: "2026-12-14", attendees: 96, organizerApplications: 3 },
  ],
  eventsByStatus: { published: 52, draft: 14, completed: 31, cancelled: 6 },
  accountsByRole: { user: 4701, speaker: 70, organizer: 37, admin: 4 },
};
const queue = {
  items: [organizer],
  meta: { page: 1 as const, pageSize: 5, total: 7 },
};

// No retries: a failing request shows its error at once instead of after the back-off.
function renderAll() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AdminKpisBlock />
      <PendingOrganizersBlock />
      <AdminChartsBlock />
      <UpcomingEventsBlock />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  // Most tests are about another block: the charts just answer.
  api.getCharts.mockResolvedValue(charts);
});

describe("the admin dashboard's live blocks", () => {
  it("send their four requests at once on mount, each block showing its skeleton until its own answer", () => {
    // Nothing answers: all four must already be sent, not one after the other.
    api.getCharts.mockReturnValue(new Promise(() => undefined));
    api.getKpis.mockReturnValue(new Promise(() => undefined));
    api.getPendingOrganizers.mockReturnValue(new Promise(() => undefined));
    api.getUpcomingEvents.mockReturnValue(new Promise(() => undefined));

    renderAll();

    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getCharts).toHaveBeenCalledTimes(1);
    expect(api.getPendingOrganizers).toHaveBeenCalledTimes(1);
    expect(api.getUpcomingEvents).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("status", { name: "Loading platform numbers" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading charts" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading organizer approvals" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading upcoming events" }),
    ).toBeInTheDocument();
  });

  it("show the KPI numbers, the queue with the total of everyone waiting, and the events", async () => {
    api.getKpis.mockResolvedValue(kpis);
    api.getPendingOrganizers.mockResolvedValue(queue);
    api.getUpcomingEvents.mockResolvedValue([event]);

    renderAll();

    expect(await screen.findByText("4,812")).toBeInTheDocument();
    expect(await screen.findByText("Acme Events Pvt Ltd")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View all 7" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("link", {
        name: "Design Systems Engineering Day",
      }),
    ).toBeInTheDocument();
    // One request for all the KPI cards, not one per card.
    expect(api.getKpis).toHaveBeenCalledTimes(1);
  });

  it("one block failing does not hide the others, and Try again reloads only that block", async () => {
    api.getKpis.mockResolvedValue(kpis);
    api.getPendingOrganizers.mockRejectedValueOnce(
      new ApiError(500, "SERVER_ERROR", "Server error"),
    );
    api.getUpcomingEvents.mockResolvedValue([event]);

    renderAll();

    expect(
      await screen.findByText(/We couldn't load the approval queue/),
    ).toBeInTheDocument();
    expect(await screen.findByText("4,812")).toBeInTheDocument();
    expect(
      await screen.findByRole("link", {
        name: "Design Systems Engineering Day",
      }),
    ).toBeInTheDocument();

    api.getPendingOrganizers.mockResolvedValue(queue);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Acme Events Pvt Ltd")).toBeInTheDocument();
    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getUpcomingEvents).toHaveBeenCalledTimes(1);
  });

  it("show their empty states when there is nothing to list", async () => {
    api.getKpis.mockResolvedValue(kpis);
    api.getPendingOrganizers.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 5, total: 0 },
    });
    api.getUpcomingEvents.mockResolvedValue([]);

    renderAll();

    expect(
      await screen.findByText("No organizers waiting for approval."),
    ).toBeInTheDocument();
    expect(await screen.findByText("No upcoming events.")).toBeInTheDocument();
  });
});
