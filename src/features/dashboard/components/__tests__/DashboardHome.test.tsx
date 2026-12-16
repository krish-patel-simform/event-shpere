/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import {
  authQueryKeys,
  PermissionProvider,
  type MeDto,
} from "@/src/features/auth";
import { DashboardHome } from "../DashboardHome";
import { WeeklySignupsChart } from "../admin/WeeklySignupsChart";
import type { OrganizerApplication } from "../OrganizerReviewStatus";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

// The admin overview's live blocks call the dashboard API: a stand-in answers them.
jest.mock("../../api/admin-dashboard-api.service", () => ({
  adminDashboardApiService: {
    getKpis: jest.fn().mockResolvedValue({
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
    }),
    getPendingOrganizers: jest.fn().mockResolvedValue({
      items: [
        {
          id: "6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e01",
          organizerFirstName: "Ananya",
          organizerLastName: "Rao",
          organizationName: "Acme Events Pvt Ltd",
          organizationWebsite: null,
          email: "ananya.rao@example.com",
          emailVerified: true,
          appliedAt: "2026-10-20T09:15:00Z",
        },
      ],
      meta: { page: 1, pageSize: 5, total: 5 },
    }),
    getCharts: jest.fn().mockResolvedValue({
      weeklySignups: [
        { weekStart: "2026-12-07", attendees: 83, organizerApplications: 1 },
        { weekStart: "2026-12-14", attendees: 96, organizerApplications: 3 },
      ],
      eventsByStatus: { published: 52, draft: 14, completed: 31, cancelled: 6 },
      accountsByRole: { user: 4701, speaker: 70, organizer: 37, admin: 4 },
    }),
    getUpcomingEvents: jest.fn().mockResolvedValue([]),
  },
}));

// The organizer home's live blocks call the organizer dashboard API: a stand-in answers them.
jest.mock("../../api/organizer-dashboard-api.service", () => ({
  organizerDashboardApiService: {
    getKpis: jest.fn().mockResolvedValue({
      publishedEvents: 2,
      draftEvents: 1,
      completedEvents: 1,
      registrations: 1284,
      registrationsThisWeek: 96,
      seatsFilledPct: 68,
    }),
    getRegistrationsChart: jest.fn().mockResolvedValue({
      days: [{ date: "2026-10-20", count: 5 }],
      changePct: null,
    }),
    getPublishReadiness: jest.fn().mockResolvedValue(null),
    getTopEvents: jest.fn().mockResolvedValue([]),
  },
}));

// The speaker home's live blocks call the speaker dashboard API and the sessions API (its banner
// and its sessions list): stand-ins answer them (no sessions, nothing to do).
jest.mock("../../api/speaker-dashboard-api.service", () => ({
  speakerDashboardApiService: {
    getKpis: jest.fn().mockResolvedValue({
      upcomingSessions: 0,
      draftSessions: 0,
      registrations: 0,
      registrationsThisWeek: 0,
    }),
    getRegistrationsChart: jest.fn().mockResolvedValue({ days: [] }),
    getTodos: jest.fn().mockResolvedValue([]),
  },
}));
jest.mock("../../../sessions/api/session-api.service", () => ({
  sessionApiService: {
    listMine: jest.fn().mockResolvedValue({
      items: [],
      meta: {
        page: 1,
        pageSize: 5,
        total: 0,
        counts: { all: 0, scheduled: 0, draft: 0, cancelled: 0, past: 0 },
        events: [],
      },
    }),
  },
}));

// The attendee home's live blocks call the attendee KPI API, the tickets API (its banner and its
// events) and the agenda API (today's schedule): stand-ins answer them (nothing booked yet).
jest.mock("../../api/attendee-dashboard-api.service", () => ({
  attendeeDashboardApiService: {
    getKpis: jest.fn().mockResolvedValue({
      upcomingEvents: 0,
      sessionsBooked: 0,
      pollsVoted: 0,
    }),
  },
}));
jest.mock("../../../registrations/api/registration-api.service", () => ({
  registrationApiService: {
    listMyTickets: jest.fn().mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 10, total: 0 },
    }),
  },
}));
jest.mock("../../../agenda/api/agenda-api.service", () => ({
  agendaApiService: { listAgenda: jest.fn().mockResolvedValue([]) },
}));

const application: OrganizerApplication = {
  status: "pending",
  organisationName: "Acme Events Pvt Ltd",
  website: null,
  contactName: "Ananya Rao",
  contactEmail: "ananya.rao@example.com",
  submittedAt: "2026-10-20T11:24:00Z",
  emailVerifiedAt: "2026-10-20T11:30:00Z",
};

// The user is put in the cache first: the provider reuses it and makes no request.
function renderHome(role: MeDto["role"], permissions: string[]) {
  const client = new QueryClient();
  client.setQueryData(authQueryKeys.me, {
    id: "0b0f6a1e-6a0d-4f6e-9a55-1f6f2f0f9a11",
    firstName: "Neha",
    lastName: "Shah",
    email: "neha@example.com",
    role,
    permissions,
  } satisfies MeDto);
  render(
    <QueryClientProvider client={client}>
      <PermissionProvider>
        <DashboardHome organizerApplication={application} />
      </PermissionProvider>
    </QueryClientProvider>,
  );
}

describe("DashboardHome", () => {
  it("platform-wide analytics permission: the admin's platform overview", async () => {
    renderHome("admin", ["ANALYTICS_VIEW_ALL", "ORGANIZER_VERIFY"]);

    expect(
      screen.getByRole("heading", { name: "Platform overview" }),
    ).toBeInTheDocument();
    // KPI cards (from the API), formatted.
    expect(await screen.findByText("4,812")).toBeInTheDocument();
    expect(screen.getByText("▲ 312 new")).toBeInTheDocument();
    expect(screen.getByText("▲ 11% vs last period")).toBeInTheDocument();
    // Approval queue (from the API): a row leads to the organizer's review page.
    expect(
      await screen.findByRole("link", { name: "View Acme Events Pvt Ltd" }),
    ).toHaveAttribute(
      "href",
      "/admin/organizers/6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e01",
    );
    // Upcoming events (from the API; none here).
    expect(await screen.findByText("No upcoming events.")).toBeInTheDocument();
    // Breakdowns (from the API): the numbers are readable without the bars.
    expect(
      await screen.findByRole("img", {
        name: /103 events: 52 published, 14 draft/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("4,701")).toBeInTheDocument();
    // The chart loads in the browser only, after a skeleton.
    expect(
      await screen.findByRole("img", {
        name: /New sign-ups over the last 2 weeks/,
      }),
    ).toBeInTheDocument();
  });

  it("analytics of own events: the organizer's home, not the admin overview", async () => {
    renderHome("organizer", ["EVENT_CREATE", "ANALYTICS_VIEW_EVENT"]);

    expect(
      await screen.findByRole("heading", { name: "Organizer dashboard" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Platform overview" }),
    ).not.toBeInTheDocument();
  });

  it("managing one's own speaker profile: the speaker's home", async () => {
    renderHome("speaker", ["SPEAKER_MANAGE_OWN", "REGISTRATION_VIEW_OWN"]);

    // The speaker home is picked before the attendee home, although they also have registrations.
    expect(
      await screen.findByRole("region", { name: "Your upcoming sessions" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Welcome back, Neha",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Organizer dashboard" }),
    ).not.toBeInTheDocument();
  });

  it("viewing one's own registrations: the attendee's home", async () => {
    renderHome("user", ["REGISTRATION_VIEW_OWN", "PROFILE_VIEW"]);

    expect(
      await screen.findByRole("heading", { level: 1, name: /^Hi / }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Organizer dashboard" }),
    ).not.toBeInTheDocument();
  });

  it("none of those permissions: the organizer review screen", () => {
    renderHome("user", ["PROFILE_VIEW"]);

    expect(
      screen.queryByRole("heading", { name: "Platform overview" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Your organizer request is under review",
      }),
    ).toBeInTheDocument();
  });
});

describe("WeeklySignupsChart", () => {
  it("weeks with no sign-ups at all show an empty state, not a blank chart", () => {
    render(
      <WeeklySignupsChart
        weeks={[
          { weekStart: "2026-10-13", attendees: 0, organizerApplications: 0 },
          { weekStart: "2026-10-20", attendees: 0, organizerApplications: 0 },
        ]}
      />,
    );

    expect(screen.getByText("No sign-ups in this period.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("gives screen readers the exact numbers in a table", () => {
    render(
      <WeeklySignupsChart
        weeks={[
          { weekStart: "2026-10-20", attendees: 96, organizerApplications: 3 },
        ]}
      />,
    );

    const row = screen.getByRole("row", { name: /20 Oct/ });
    expect(row).toHaveTextContent("96");
    expect(row).toHaveTextContent("3");
  });
});
