/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MySessionDto } from "../../../../sessions";
import {
  formatSessionTimes,
  formatSessionType,
  hasTimes,
} from "../../../utils/speaker-session";
import { SpeakerHero } from "../SpeakerHero";
import { SpeakerSessionsCard } from "../SpeakerSessionsCard";

const NOW = "2026-12-14T10:00:00.000Z";

const session: MySessionDto = {
  id: "e3b1c9d0-7a52-4f1e-8c34-5b2a9d6f0a01",
  title: "Scaling Next.js Applications",
  type: "keynote",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-18T04:30:00.000Z",
  endAt: "2026-12-18T05:15:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  price: 0,
  hallName: "Hall B",
  registrations: { registered: 290, capacity: 300 },
  event: {
    id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b01",
    slug: "summit",
    title: "Summit",
    timezone: "Europe/London",
    status: "published",
  },
};

describe("speaker-session helpers", () => {
  it("hasTimes is false for a session that is not placed in time", () => {
    expect(hasTimes(session)).toBe(true);
    expect(hasTimes({ ...session, startAt: null, endAt: null })).toBe(false);
  });

  it("formats the times in the event's own zone and capitalises the type", () => {
    // 04:30 UTC is 04:30 in London in December (GMT).
    expect(
      formatSessionTimes({
        ...session,
        startAt: session.startAt!,
        endAt: session.endAt!,
      }),
    ).toBe("04:30 – 05:15");
    expect(formatSessionType("keynote")).toBe("Keynote");
  });
});

describe("SpeakerSessionsCard", () => {
  it("shows a skeleton while loading", () => {
    render(<SpeakerSessionsCard sessions={[]} now={NOW} isLoading />);

    expect(
      screen.getByRole("status", { name: "Loading your sessions" }),
    ).toBeInTheDocument();
  });

  it("shows the error with a Try again that calls onRetry", async () => {
    const onRetry = jest.fn();
    render(
      <SpeakerSessionsCard
        sessions={[]}
        now={NOW}
        error="Server error"
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByText(/We couldn't load your sessions/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("leaves out a session that has no times instead of drawing a broken row", () => {
    render(
      <SpeakerSessionsCard
        sessions={[{ ...session, startAt: null, endAt: null }]}
        now={NOW}
      />,
    );

    expect(screen.getByText("No upcoming sessions.")).toBeInTheDocument();
  });

  it("reads each row's date and times in the event's zone, and marks 290 of 300 almost full", () => {
    render(<SpeakerSessionsCard sessions={[session]} now={NOW} />);

    expect(
      screen.getByText("04:30 – 05:15 · Hall B · Keynote · Summit"),
    ).toBeInTheDocument();
    expect(screen.getByText("290 / 300 · almost full")).toBeInTheDocument();
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
  });
});

describe("SpeakerHero", () => {
  it("shows the error with a Try again that calls onRetry", async () => {
    const onRetry = jest.fn();
    render(
      <SpeakerHero
        firstName="Ananya"
        session={null}
        now={NOW}
        error="Server error"
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByText(/We couldn't load your next session/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("greets without a name when the first name is not known", () => {
    render(<SpeakerHero firstName={null} session={null} now={NOW} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Welcome back" }),
    ).toBeInTheDocument();
  });

  it("names the session's own zone, not India, and draws no seat bar for an online session", () => {
    render(
      <SpeakerHero
        firstName="Ananya"
        now={NOW}
        session={{
          ...session,
          mode: "online",
          hallName: null,
          registrations: { registered: 12, capacity: null },
        }}
      />,
    );

    expect(
      screen.getByText(/Fri 18 Dec 2026, 04:30 Europe\/London · Online/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
