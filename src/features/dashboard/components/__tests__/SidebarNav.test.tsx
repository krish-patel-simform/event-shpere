/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import {
  authQueryKeys,
  PermissionProvider,
  type MeDto,
} from "@/src/features/auth";
import { SidebarNav } from "../SidebarNav";

jest.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

const baseMe: Omit<MeDto, "role" | "permissions"> = {
  id: "0b0f6a1e-6a0d-4f6e-9a55-1f6f2f0f9a11",
  firstName: "Ananya",
  lastName: "Rao",
  email: "ananya@example.com",
};

// The user is put in the cache first: the provider reuses it and makes no request.
function renderNavFor(role: MeDto["role"], permissions: string[]) {
  const client = new QueryClient();
  client.setQueryData(authQueryKeys.me, { ...baseMe, role, permissions });
  render(
    <QueryClientProvider client={client}>
      <PermissionProvider>
        <SidebarNav />
      </PermissionProvider>
    </QueryClientProvider>,
  );
}

const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("SidebarNav", () => {
  it("an attendee sees the public links, the dashboard and their own activity", () => {
    renderNavFor("user", [
      "REGISTRATION_VIEW_OWN",
      "SCHEDULE_MANAGE",
      "NOTIFICATION_VIEW",
      "PROFILE_VIEW",
    ]);

    expect(links()).toEqual([
      "Dashboard",
      "Browse events",
      "Speakers",
      "Browse venues",
      "My tickets",
      "My schedule",
      "Notifications",
      "Profile & settings",
    ]);
    expect(screen.getByRole("link", { name: "My tickets" })).toHaveAttribute(
      "href",
      "/my-tickets",
    );
  });

  it("shows Saved cards only to someone who can pay (PAYMENT_CHECKOUT)", () => {
    renderNavFor("user", ["REGISTRATION_VIEW_OWN", "PAYMENT_CHECKOUT"]);

    expect(screen.getByRole("link", { name: "Saved cards" })).toHaveAttribute(
      "href",
      "/saved-cards",
    );
  });

  it("hides Saved cards from an organizer or admin, who cannot pay", () => {
    renderNavFor("organizer", ["EVENT_MANAGE_OWN", "PROFILE_VIEW"]);

    expect(links()).not.toContain("Saved cards");
  });

  it("drops links without the permission, and a section left empty loses its heading", () => {
    // An organizer does not register for events: no "My activity" links.
    renderNavFor("organizer", ["NOTIFICATION_VIEW", "PROFILE_VIEW"]);

    expect(links()).not.toContain("My tickets");
    expect(links()).not.toContain("My schedule");
    expect(screen.queryByText("My activity")).not.toBeInTheDocument();
    expect(links()).toContain("Dashboard");
    // Admin links need admin permissions.
    expect(screen.queryByText("Manage")).not.toBeInTheDocument();
  });

  it("an admin gets the Manage section, in the same place as for every role", () => {
    renderNavFor("admin", [
      "ORGANIZER_VERIFY",
      "EVENT_MANAGE_ALL",
      "USER_VIEW",
      "VENUE_MANAGE",
      "NOTIFICATION_VIEW",
      "PROFILE_VIEW",
    ]);

    // Browsing venues is under Discover (public); managing them is under Manage (VENUE_MANAGE).
    // EVENT_MANAGE_ALL adds Manage events and Manage sessions, after Organizers like the design.
    expect(links()).toEqual([
      "Dashboard",
      "Browse events",
      "Speakers",
      "Browse venues",
      "Organizers",
      "Manage events",
      "Manage sessions",
      "Users",
      "Venues",
      "Notifications",
      "Profile & settings",
    ]);
    expect(screen.getByText("Manage")).toBeInTheDocument();
  });

  it("an organizer (EVENT_MANAGE_OWN) gets My Events, never the admin's Manage events or sessions", () => {
    renderNavFor("organizer", ["EVENT_MANAGE_OWN", "PROFILE_VIEW"]);

    expect(screen.getByRole("link", { name: "My Events" })).toHaveAttribute(
      "href",
      "/organizer/events",
    );
    expect(links()).not.toContain("Manage events");
    expect(links()).not.toContain("Manage sessions");
  });

  it("gives a speaker no Polls link: their polls are on the Polls tab of each session", () => {
    renderNavFor("speaker", ["POLL_CREATE_ASSIGNED", "PROFILE_VIEW"]);
    expect(links()).not.toContain("Polls");
    // The old "& Q&A" name is gone: this is polls only.
    expect(links()).not.toContain("Live polls & Q&A");
  });

  it("an organizer with POLL_MANAGE_EVENT gets Polls under Manage events", () => {
    renderNavFor("organizer", ["POLL_MANAGE_EVENT", "PROFILE_VIEW"]);

    expect(screen.getByRole("link", { name: "Polls" })).toHaveAttribute(
      "href",
      "/organizer/polls",
    );
  });

  it("an admin with POLL_MANAGE_ALL gets Polls under Manage", () => {
    renderNavFor("admin", ["POLL_MANAGE_ALL", "PROFILE_VIEW"]);

    expect(screen.getByRole("link", { name: "Polls" })).toHaveAttribute(
      "href",
      "/admin/polls",
    );
  });

  it("shows no Polls overview to someone with none of the manage permissions", () => {
    renderNavFor("user", ["POLL_VOTE", "PROFILE_VIEW"]);

    // They get "Live polls" (the attendee's list), not an overview.
    expect(links()).toContain("Live polls");
    expect(links()).not.toContain("Polls");
  });

  it("the admin's links go to the admin pages", () => {
    renderNavFor("admin", ["EVENT_MANAGE_ALL"]);

    expect(screen.getByRole("link", { name: "Manage events" })).toHaveAttribute(
      "href",
      "/admin/events",
    );
    expect(
      screen.getByRole("link", { name: "Manage sessions" }),
    ).toHaveAttribute("href", "/admin/sessions");
  });
});
