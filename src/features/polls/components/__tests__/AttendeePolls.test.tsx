/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { pollApiService } from "../../api/poll-api.service";
import { usePollsStream } from "../../hooks/usePollsStream";
import type { PollDetailDto } from "../../schemas/my-polls.schemas";
import { AttendeePollDetail } from "../AttendeePollDetail";

jest.mock("../../api/poll-api.service", () => ({
  pollApiService: {
    get: jest.fn(),
    castVote: jest.fn(),
    removeVote: jest.fn(),
  },
}));
// The live stream (an EventSource) has its own tests: here it only has to be started or not.
jest.mock("../../hooks/usePollsStream", () => ({ usePollsStream: jest.fn() }));

const api = jest.mocked(pollApiService);
const stream = jest.mocked(usePollsStream);

const POLL_ID = "9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a23";
const SESSION_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12";
const SSR = "0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b34";
const CSR = "1a2b3c4d-5e6f-4a7b-8c8d-9e0f1a2b3c45";
const QUESTION = "Which rendering strategy do you use most in production?";

const results = (ssr: number, csr: number) => ({
  voters: ssr + csr,
  options: [
    {
      optionId: SSR,
      label: "Server-side rendering (SSR)",
      votes: ssr,
      percent: ssr + csr === 0 ? 0 : Math.round((ssr / (ssr + csr)) * 100),
    },
    {
      optionId: CSR,
      label: "Client-side rendering",
      votes: csr,
      percent: ssr + csr === 0 ? 0 : Math.round((csr / (ssr + csr)) * 100),
    },
  ],
});

const base: PollDetailDto = {
  id: POLL_ID,
  sessionId: SESSION_ID,
  question: QUESTION,
  type: "single_choice",
  status: "open",
  showResults: true,
  openedAt: "2026-12-04T04:40:00.000Z",
  closedAt: null,
  createdAt: "2026-12-04T04:00:00.000Z",
  options: [
    { id: SSR, label: "Server-side rendering (SSR)", sortOrder: 0 },
    { id: CSR, label: "Client-side rendering", sortOrder: 1 },
  ],
  myVote: [],
  results: null,
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "summit",
    title: "Product Engineering Summit 2026",
    startAt: "2026-12-03T03:30:00.000Z",
    endAt: "2026-12-05T12:30:00.000Z",
    timezone: "Asia/Kolkata",
    venue: { name: "Convention Centre", city: "Pune" },
  },
  session: {
    id: SESSION_ID,
    title: "Scaling Next.js Applications",
    startAt: "2026-12-04T04:30:00.000Z",
    endAt: "2026-12-04T05:15:00.000Z",
    hallName: "Hall B",
    speakers: ["Ananya Rao", "Vikram Mehta"],
    roomSize: 231,
  },
};

/** Open, not voted yet, results hidden while people vote. */
const toVote: PollDetailDto = { ...base, showResults: false };
/** Open and voted for SSR: results are shown to the person who voted. */
const voted: PollDetailDto = {
  ...base,
  myVote: [SSR],
  results: results(7, 3),
};
const closedVoted: PollDetailDto = {
  ...base,
  status: "closed",
  closedAt: "2026-12-04T05:00:00.000Z",
  myVote: [SSR],
  results: results(7, 3),
};
const closedMissed: PollDetailDto = { ...closedVoted, myVote: [] };

async function setup(poll: PollDetailDto = toVote) {
  api.get.mockResolvedValue(poll);
  const user = userEvent.setup();
  renderWithQuery(<AttendeePollDetail pollId={POLL_ID} />);
  await screen.findByRole("heading", { level: 2, name: poll.question });
  return user;
}

beforeEach(() => jest.resetAllMocks());

describe("AttendeePollDetail: reading the poll", () => {
  it("shows a skeleton until the poll is in, asking for it by id", async () => {
    api.get.mockResolvedValue(toVote);
    renderWithQuery(<AttendeePollDetail pollId={POLL_ID} />);

    expect(
      screen.getByRole("status", { name: "Loading poll" }),
    ).toBeInTheDocument();
    await screen.findByRole("heading", { level: 2, name: QUESTION });
    expect(api.get).toHaveBeenCalledWith(POLL_ID);
    expect(screen.queryByText("Sample data")).toBeNull();
  });

  it("shows the answer box for an open poll the person has not answered", async () => {
    await setup();

    expect(screen.getByRole("heading", { name: "Vote" })).toBeInTheDocument();
    expect(screen.getByLabelText("Client-side rendering")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Submit vote" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Opened/)).toBeInTheDocument();
  });

  it("says where it is: the event, session, speakers, hall and time in the event's zone", async () => {
    await setup();

    const about = within(
      screen.getByRole("region", { name: "About this poll" }),
    );
    expect(
      about.getByText("Product Engineering Summit 2026"),
    ).toBeInTheDocument();
    expect(about.getByText("Scaling Next.js Applications")).toBeInTheDocument();
    expect(about.getByText("Ananya Rao, Vikram Mehta")).toBeInTheDocument();
    expect(
      about.getByText("Hall B · Fri 4 Dec · 10:00 – 10:45 IST"),
    ).toBeInTheDocument();
    expect(about.getByText("Shown after the poll closes")).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
        "link",
        { name: "Live polls" },
      ),
    ).toHaveAttribute("href", "/live-polls");
  });

  it("says how many of the room have voted once the results are shown", async () => {
    await setup(voted);

    expect(screen.getByText("10 of 231 people have voted")).toBeInTheDocument();
    expect(screen.getByText("Live, while people vote")).toBeInTheDocument();
  });

  it("shows the results and the vote, with a way to take it back, after voting in an open poll", async () => {
    await setup(voted);

    expect(
      screen.getByRole("heading", { name: "Results" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Your vote is in")).toBeInTheDocument();
    expect(screen.getByText("Your vote")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove my vote" }),
    ).toBeInTheDocument();
  });

  it("shows final results of a closed poll without a way to change the vote", async () => {
    await setup(closedVoted);

    expect(screen.getByText("Your vote")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove my vote" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit vote" })).toBeNull();
    // The badge says Closed, and the line says when.
    expect(screen.getByText(/· Closed \d/)).toBeInTheDocument();
  });

  it("says so when the person missed a closed poll", async () => {
    await setup(closedMissed);

    expect(
      screen.getByText("You didn’t vote in this poll."),
    ).toBeInTheDocument();
  });

  it("says the speaker shows the results later when the poll hides them while open", async () => {
    await setup({ ...voted, results: null });

    expect(
      screen.getByText("The speaker shows the results once the poll closes."),
    ).toBeInTheDocument();
  });

  it("watches the poll live only while it is open", async () => {
    await setup(toVote);
    expect(stream).toHaveBeenLastCalledWith(SESSION_ID, true);
  });

  it("does not watch a closed poll", async () => {
    await setup(closedVoted);
    expect(stream).toHaveBeenLastCalledWith(SESSION_ID, false);
  });
});

describe("AttendeePollDetail: voting", () => {
  it("sends the chosen option and shows what the server answers", async () => {
    const user = await setup(toVote);
    api.castVote.mockResolvedValue({ ...voted });
    // The lists reload after a vote, so the next read of the poll is the voted one.
    api.get.mockResolvedValue(voted);

    await user.click(screen.getByLabelText("Server-side rendering (SSR)"));
    await user.click(screen.getByRole("button", { name: "Submit vote" }));

    expect(api.castVote).toHaveBeenCalledWith(POLL_ID, [SSR]);
    expect(await screen.findByText("Your vote is in")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Results" }),
    ).toBeInTheDocument();
    // The event and session around it are still there after the answer.
    expect(
      within(screen.getByRole("region", { name: "About this poll" })).getByText(
        "Hall B · Fri 4 Dec · 10:00 – 10:45 IST",
      ),
    ).toBeInTheDocument();
  });

  it("sends every option picked in a multiple-choice poll", async () => {
    const user = await setup({ ...toVote, type: "multiple_choice" });
    api.castVote.mockResolvedValue({ ...voted, type: "multiple_choice" });

    await user.click(screen.getByLabelText("Server-side rendering (SSR)"));
    await user.click(screen.getByLabelText("Client-side rendering"));
    await user.click(screen.getByRole("button", { name: "Submit vote" }));

    expect(api.castVote).toHaveBeenCalledWith(POLL_ID, [SSR, CSR]);
  });

  it("says why when the vote is refused, and keeps the answer box", async () => {
    const user = await setup(toVote);
    api.castVote.mockRejectedValue(
      new ApiError(409, "POLL_NOT_OPEN", "closed"),
    );

    await user.click(screen.getByLabelText("Client-side rendering"));
    await user.click(screen.getByRole("button", { name: "Submit vote" }));

    expect(await screen.findByText("That did not work")).toBeInTheDocument();
    expect(screen.getByText("This poll is not open.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Submit vote" }),
    ).toBeInTheDocument();
  });

  it("takes the vote back while the poll is open, and the answer box returns", async () => {
    const user = await setup(voted);
    api.removeVote.mockResolvedValue({ ...toVote });
    api.get.mockResolvedValue(toVote);

    await user.click(screen.getByRole("button", { name: "Remove my vote" }));

    expect(api.removeVote).toHaveBeenCalledWith(POLL_ID);
    expect(
      await screen.findByRole("button", { name: "Submit vote" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your vote")).toBeNull();
  });

  it("says why when taking the vote back is refused", async () => {
    const user = await setup(voted);
    api.removeVote.mockRejectedValue(
      new ApiError(409, "POLL_NOT_OPEN", "closed"),
    );

    await user.click(screen.getByRole("button", { name: "Remove my vote" }));

    expect(await screen.findByText("That did not work")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove my vote" }),
    ).toBeInTheDocument();
  });
});

describe("AttendeePollDetail: failures", () => {
  const failWith = (error: ApiError) => {
    api.get.mockRejectedValue(error);
    renderWithQuery(<AttendeePollDetail pollId={POLL_ID} />);
  };

  it("says when the poll is not found (404), with a way back and no retry", async () => {
    failWith(new ApiError(404, "NOT_FOUND", "Poll not found"));

    expect(await screen.findByText("Poll not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to live polls" }),
    ).toHaveAttribute("href", "/live-polls");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("asks the person to book a seat when they have none (403), without retrying", async () => {
    failWith(new ApiError(403, "REGISTRATION_REQUIRED", "Book a seat"));

    expect(
      await screen.findByText("Book a seat to see this poll"),
    ).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("offers Try again for another failure, and loads the poll on retry", async () => {
    const user = userEvent.setup();
    failWith(new ApiError(503, "SERVICE_UNAVAILABLE", "Busy"));

    expect(
      // A 503 is retried twice before it counts as an error.
      await screen.findByText(
        "We couldn't load this poll",
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();

    api.get.mockResolvedValue(toVote);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: QUESTION }),
    ).toBeInTheDocument();
  });
});
