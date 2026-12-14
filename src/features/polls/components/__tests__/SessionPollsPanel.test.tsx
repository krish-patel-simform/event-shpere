/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { sampleSessionPolls } from "../../__fixtures__/session-polls";
import { pollApiService } from "../../api/poll-api.service";
import { usePollsStream } from "../../hooks/usePollsStream";
import type { PollDto } from "../../schemas/poll.schemas";
import type { SessionPollContext } from "../../types/session-polls.types";
import { SessionPollsPanel } from "../SessionPollsPanel";

// ECharts needs a canvas (tested on its own): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));
jest.mock("../../api/poll-api.service", () => ({
  pollApiService: {
    listForSession: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    open: jest.fn(),
    close: jest.fn(),
    remove: jest.fn(),
  },
}));
// The live stream (an EventSource) has its own tests: here it only has to be started.
jest.mock("../../hooks/usePollsStream", () => ({ usePollsStream: jest.fn() }));

const api = jest.mocked(pollApiService);
const stream = jest.mocked(usePollsStream);

const SESSION_ID = "ses-1";
const AT = "2026-12-04T05:00:00.000Z";
const context: SessionPollContext = {
  sessionId: SESSION_ID,
  sessionTitle: "Scaling Next.js Applications",
  eventTitle: "Product Engineering Summit 2026",
  whenLabel: "Thu 4 Dec 2026 · 10:00–10:45 IST",
  place: "Hall B",
  timeZone: "Asia/Kolkata",
  roomSize: 231,
};

const OPEN = "Which rendering strategy do you use most in production?";
const DRAFT = "How large is your team's Next.js codebase?";
const CLOSED = "Have you used the App Router?";
const HOSTING = "Which hosting platforms do you deploy to?";

/** The server's list, which the fake API below reads and changes like the real one would. */
let server: PollDto[];

const withPoll = (id: string, change: (poll: PollDto) => PollDto) => {
  server = server.map((poll) => (poll.id === id ? change(poll) : poll));
  return server.find((poll) => poll.id === id)!;
};

beforeEach(() => {
  jest.resetAllMocks();
  server = sampleSessionPolls(SESSION_ID);
  api.listForSession.mockImplementation(async () => server);
  api.open.mockImplementation(async (id, closing) =>
    withPoll(id, (poll) => ({
      ...poll,
      status: "open",
      openedAt: AT,
      // On an open poll `closedAt` is the planned closing time (the server works a length out).
      closedAt: !closing
        ? null
        : "closedAt" in closing
          ? closing.closedAt
          : new Date(
              Date.parse(AT) + closing.closesInMinutes * 60_000,
            ).toISOString(),
      results: {
        voters: 0,
        options: poll.options.map((option) => ({
          optionId: option.id,
          label: option.label,
          votes: 0,
          percent: 0,
        })),
      },
    })),
  );
  api.close.mockImplementation(async (id) =>
    withPoll(id, (poll) => ({ ...poll, status: "closed", closedAt: AT })),
  );
  api.remove.mockImplementation(async (id) => {
    server = server.filter((poll) => poll.id !== id);
  });
  api.update.mockImplementation(async (id, body) =>
    withPoll(id, (poll) => ({
      ...poll,
      question: body.question ?? poll.question,
      showResults: body.showResults ?? poll.showResults,
    })),
  );
  api.create.mockImplementation(async (sessionId, body) => {
    const poll: PollDto = {
      id: "new-poll",
      sessionId,
      question: body.question,
      type: body.type ?? "single_choice",
      status: "draft",
      showResults: body.showResults ?? false,
      openedAt: null,
      closedAt: null,
      createdAt: AT,
      options: body.options.map((label, index) => ({
        id: `new-poll-o${index + 1}`,
        label,
        sortOrder: index,
      })),
      myVote: [],
      results: null,
    };
    server = [...server, poll];
    return poll;
  });
});

async function setup(over: Partial<SessionPollContext> = {}) {
  const user = userEvent.setup();
  renderWithQuery(<SessionPollsPanel context={{ ...context, ...over }} />);
  await screen.findByRole("tab", { name: /All/ });
  return user;
}

/** The list row of a poll: one button whose text holds the question. */
const row = (question: string) =>
  within(screen.getByRole("list")).getByRole("button", {
    name: (name) => name.includes(question),
  });

async function openDetail(
  user: ReturnType<typeof userEvent.setup>,
  question: string,
) {
  await user.click(row(question));
}

describe("SessionPollsPanel: reading the polls", () => {
  it("shows a skeleton while the polls load, then the list from the API, marked Live", async () => {
    renderWithQuery(<SessionPollsPanel context={context} />);

    expect(
      screen.getByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    await screen.findByRole("tab", { name: /All/ });

    expect(api.listForSession).toHaveBeenCalledWith(SESSION_ID);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
  });

  it("starts the live stream once the polls have loaded", async () => {
    await setup();

    expect(stream).toHaveBeenLastCalledWith(SESSION_ID, true);
  });

  it("is a list of rows with a count per status, and no options, results or actions", async () => {
    await setup();

    expect(screen.getByRole("tab", { name: /All/ })).toHaveTextContent("5");
    expect(screen.getByRole("tab", { name: /Open/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /Draft/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /Closed/ })).toHaveTextContent("2");
    expect(
      within(row(OPEN)).getByText(
        "186 votes · 81% of the 231 people in the room",
      ),
    ).toBeInTheDocument();
    expect(within(row(DRAFT)).getByText("4 options")).toBeInTheDocument();
    expect(screen.queryByText("Server-side rendering (SSR)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close poll" })).toBeNull();
  });

  it("filters by status", async () => {
    const user = await setup();

    await user.click(screen.getByRole("tab", { name: /Draft/ }));

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("says so when the session has no polls yet", async () => {
    server = [];
    renderWithQuery(<SessionPollsPanel context={context} />);

    expect(
      await screen.findByText("No polls for this session yet"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create the first poll" }),
    ).toBeEnabled();
  });

  it("has a Refresh button that reads the polls again, with the skeleton until they are in", async () => {
    const user = await setup();
    expect(api.listForSession).toHaveBeenCalledTimes(1);
    let answer: (polls: PollDto[]) => void = () => undefined;
    api.listForSession.mockImplementationOnce(
      () => new Promise<PollDto[]>((resolve) => (answer = resolve)),
    );

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    // Never the old rows while it reads: the skeleton, and the button off.
    expect(
      await screen.findByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(api.listForSession).toHaveBeenCalledTimes(2);

    // Someone voted in the meantime: the new list is what comes back.
    answer(server.filter((poll) => poll.question !== CLOSED));
    expect(await screen.findByRole("tab", { name: /All/ })).toBeInTheDocument();
    expect(screen.queryByText(CLOSED)).toBeNull();
  });

  it("refreshes from a poll's detail too, so a manager can watch the results change", async () => {
    const user = await setup();
    await openDetail(user, OPEN);
    expect(screen.getByText("186")).toBeInTheDocument();

    withPoll("sp-rendering", (poll) => ({
      ...poll,
      results: poll.results && { ...poll.results, voters: 190 },
    }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));

    expect(await screen.findByText("190")).toBeInTheDocument();
    expect(api.listForSession).toHaveBeenCalledTimes(2);
    // Back on the same poll, not thrown out to the list.
    expect(screen.getByRole("heading", { name: OPEN })).toBeInTheDocument();
  });

  it("explains a refused read in words, with no retry-forever, and tries again on request", async () => {
    const user = userEvent.setup();
    api.listForSession.mockRejectedValueOnce(
      new ApiError(403, "REGISTRATION_REQUIRED", "Register"),
    );
    renderWithQuery(<SessionPollsPanel context={context} />);

    expect(
      await screen.findByText("We couldn't load the polls"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Book a seat/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("tab", { name: /All/ })).toBeInTheDocument();
    expect(api.listForSession).toHaveBeenCalledTimes(2);
  });
});

describe("SessionPollsPanel: a poll's detail", () => {
  it("shows the results of an open poll with the actions that fit it", async () => {
    const user = await setup();

    await openDetail(user, OPEN);

    expect(screen.getByRole("heading", { name: OPEN })).toBeInTheDocument();
    expect(screen.getByText("186")).toBeInTheDocument();
    expect(
      await screen.findByRole("img", { name: /Bar chart of the votes for/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close poll" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
  });

  it("shows a draft's options with Open poll, Edit and Delete", async () => {
    const user = await setup();

    await openDetail(user, DRAFT);

    expect(screen.getByText("Under 50 routes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Delete draft/ }),
    ).toBeInTheDocument();
  });

  it("offers no way to change a closed poll", async () => {
    const user = await setup();

    await openDetail(user, CLOSED);

    expect(screen.getByText("204")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close poll" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("has no pie or donut for a multiple choice poll", async () => {
    const user = await setup();

    await openDetail(user, HOSTING);

    expect(screen.queryByRole("button", { name: "Pie" })).toBeNull();
  });

  it("goes back to the list", async () => {
    const user = await setup();
    await openDetail(user, OPEN);

    await user.click(screen.getByRole("button", { name: "All polls" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});

describe("SessionPollsPanel: open, close and delete", () => {
  it("lets a draft be opened while another poll is open: a session may have several", async () => {
    const user = await setup();

    await openDetail(user, DRAFT);

    expect(screen.getByRole("button", { name: "Open poll" })).toBeEnabled();
    expect(screen.queryByText(/Close the open poll first/)).toBeNull();
  });

  it("keeps Open poll off while the event is a draft, and says to publish it", async () => {
    server = server.filter((poll) => poll.status !== "open");
    const user = await setup({ eventDraft: true });

    await openDetail(user, DRAFT);

    expect(screen.getByRole("button", { name: "Open poll" })).toBeDisabled();
    expect(screen.getByText(/Publish the event first/)).toBeInTheDocument();
  });

  it("keeps Open poll off while the session is a draft, and says to schedule it", async () => {
    server = server.filter((poll) => poll.status !== "open");
    const user = await setup({ sessionDraft: true });

    await openDetail(user, DRAFT);

    expect(screen.getByRole("button", { name: "Open poll" })).toBeDisabled();
    expect(screen.getByText(/Schedule the session first/)).toBeInTheDocument();
  });

  it("keeps Open now off in the editor too, while a draft poll can still be saved", async () => {
    const user = await setup({ eventDraft: true });

    await user.click(screen.getByRole("button", { name: "Create poll" }));

    expect(screen.getByRole("button", { name: "Open now" })).toBeDisabled();
    expect(screen.getByText(/Publish the event first/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save as draft/ })).toBeEnabled();
  });

  it("closes the open poll after asking, by its id, and frees the drafts", async () => {
    const user = await setup();
    await openDetail(user, OPEN);

    await user.click(screen.getByRole("button", { name: "Close poll" }));
    const dialog = screen.getByRole("dialog", { name: "Close this poll?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Close poll" }),
    );

    expect(
      await screen.findByText("The poll is closed. Voting has stopped."),
    ).toBeInTheDocument();
    expect(api.close).toHaveBeenCalledWith("sp-rendering");
    expect(within(row(OPEN)).getByText("Closed")).toBeInTheDocument();
  });

  it("does nothing when the person keeps the poll open", async () => {
    const user = await setup();
    await openDetail(user, OPEN);

    await user.click(screen.getByRole("button", { name: "Close poll" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));

    expect(api.close).not.toHaveBeenCalled();
  });

  /** Clicks "Open poll" on a draft's page and returns the dialog that asks how it closes. */
  async function askToOpen(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "Open poll" }));
    return screen.getByRole("dialog", { name: "Open this poll?" });
  }

  it("opens a draft from its page, by default with no automatic closing, and the other poll stays open", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);

    const dialog = await askToOpen(user);
    expect(within(dialog).getByLabelText("Close automatically")).toHaveValue(
      "never",
    );
    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    expect(
      await screen.findByText("The poll is open. Attendees can vote now."),
    ).toBeInTheDocument();
    expect(api.open).toHaveBeenCalledWith("sp-codebase", null);
    expect(await screen.findByText("No votes yet")).toBeInTheDocument();

    // Two polls of the session are open now.
    await user.click(screen.getByRole("button", { name: "All polls" }));
    expect(within(row(OPEN)).getByText("Open")).toBeInTheDocument();
    expect(within(row(DRAFT)).getByText("Open")).toBeInTheDocument();
  });

  it("opens a draft that closes by itself a few minutes later", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.selectOptions(
      within(dialog).getByLabelText("Close automatically"),
      "After 10 minutes",
    );
    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    expect(
      await screen.findByText(
        "The poll is open. It closes by itself at the time you chose.",
      ),
    ).toBeInTheDocument();
    // Only the length is sent: the server adds it to its own clock, never the device's.
    expect(api.open).toHaveBeenCalledWith("sp-codebase", {
      closesInMinutes: 10,
    });
  });

  it("refuses a closing time in the past in the dialog, and sends nothing", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.selectOptions(
      within(dialog).getByLabelText("Close automatically"),
      "At a set time",
    );
    // The picker's own minimum is the next minute; a typed or pasted value can still be older.
    fireEvent.change(within(dialog).getByLabelText("Closes at"), {
      target: { value: "2020-01-01T10:00" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    expect(
      within(dialog).getByText("Choose a time after now"),
    ).toBeInTheDocument();
    expect(api.open).not.toHaveBeenCalled();
  });

  it("asks for a time when 'At a set time' is chosen and left empty", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.selectOptions(
      within(dialog).getByLabelText("Close automatically"),
      "At a set time",
    );
    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    expect(
      within(dialog).getByText("Choose when the poll closes"),
    ).toBeInTheDocument();
    expect(api.open).not.toHaveBeenCalled();
  });

  it("opens at a set time in the future, read on the session's clock", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.selectOptions(
      within(dialog).getByLabelText("Close automatically"),
      "At a set time",
    );
    fireEvent.change(within(dialog).getByLabelText("Closes at"), {
      target: { value: "2099-06-01T15:30" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    // 15:30 in India is 10:00 UTC.
    await waitFor(() =>
      expect(api.open).toHaveBeenCalledWith("sp-codebase", {
        closedAt: "2099-06-01T10:00:00.000Z",
      }),
    );
  });

  it("changes nothing when the person cancels the dialog", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(api.open).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("dialog", { name: "Open this poll?" }),
    ).toBeNull();
  });

  it("shows the API's refusal in words when the poll cannot be opened any more", async () => {
    api.open.mockRejectedValueOnce(
      new ApiError(409, "SESSION_CANCELLED", "Cancelled"),
    );
    const user = await setup();
    await openDetail(user, DRAFT);
    const dialog = await askToOpen(user);

    await user.click(within(dialog).getByRole("button", { name: "Open poll" }));

    expect(await screen.findByText("That did not work")).toBeInTheDocument();
    expect(screen.getByText(/This session was cancelled/)).toBeInTheDocument();
    // Still on the draft's page, with the button back.
    expect(screen.getByRole("heading", { name: DRAFT })).toBeInTheDocument();
  });

  it("deletes a draft after asking, by its id", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);

    await user.click(screen.getByRole("button", { name: /Delete draft/ }));
    await user.click(
      within(
        screen.getByRole("dialog", { name: "Delete this draft?" }),
      ).getByRole("button", { name: "Delete draft" }),
    );

    expect(
      await screen.findByText("The draft was deleted."),
    ).toBeInTheDocument();
    expect(api.remove).toHaveBeenCalledWith("sp-codebase");
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(4),
    );
  });
});

describe("SessionPollsPanel: create poll", () => {
  async function openForm(over: Partial<SessionPollContext> = {}) {
    const user = await setup(over);
    await user.click(screen.getByRole("button", { name: "Create poll" }));
    return user;
  }

  async function fillValidPoll(user: ReturnType<typeof userEvent.setup>) {
    await user.type(
      screen.getByLabelText("Question"),
      "Which editor do you use?",
    );
    await user.type(screen.getByLabelText("Option 1"), "VS Code");
    await user.type(screen.getByLabelText("Option 2"), "Vim");
  }

  it("explains each problem and sends nothing until the form is valid", async () => {
    const user = await openForm();

    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(screen.getByText("Write the question")).toBeInTheDocument();
    expect(screen.getAllByText("Write this option or remove it")).toHaveLength(
      2,
    );
    expect(api.create).not.toHaveBeenCalled();
  });

  it("keeps the options between 2 and 6", async () => {
    const user = await openForm();

    expect(
      screen.getByRole("button", { name: "Remove option 1" }),
    ).toBeDisabled();
    for (let i = 0; i < 4; i += 1) {
      await user.click(screen.getByRole("button", { name: "Add option" }));
    }
    expect(screen.getByRole("button", { name: "Add option" })).toBeDisabled();
  });

  it("refuses the same option twice, ignoring capital letters", async () => {
    const user = await openForm();

    await user.type(screen.getByLabelText("Question"), "Which editor?");
    await user.type(screen.getByLabelText("Option 1"), "Vim");
    await user.type(screen.getByLabelText("Option 2"), "vim");
    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(
      screen.getByText("This option is already in the list"),
    ).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();
  });

  it("saves a draft: sends the body the API takes, then lists it", async () => {
    const user = await openForm();
    await fillValidPoll(user);

    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(
      await screen.findByText("The poll is saved as a draft."),
    ).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith(SESSION_ID, {
      question: "Which editor do you use?",
      type: "single_choice",
      showResults: false,
      options: ["VS Code", "Vim"],
    });
    expect(api.open).not.toHaveBeenCalled();
    expect(
      within(row("Which editor do you use?")).getByText("2 options"),
    ).toBeInTheDocument();
  });

  it("creates and opens it with Open now, with no automatic closing by default", async () => {
    const user = await openForm();
    await fillValidPoll(user);

    await user.click(screen.getByRole("button", { name: "Open now" }));

    expect(
      await screen.findByText("The poll is open. Attendees can vote now."),
    ).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.open).toHaveBeenCalledWith("new-poll", null);
  });

  it("creates it and opens it so that it closes by itself after the chosen minutes", async () => {
    const user = await openForm();
    await fillValidPoll(user);
    await user.selectOptions(
      screen.getByLabelText("Close automatically"),
      "After 5 minutes",
    );

    await user.click(screen.getByRole("button", { name: "Open now" }));

    expect(
      await screen.findByText(
        "The poll is open. It closes by itself at the time you chose.",
      ),
    ).toBeInTheDocument();
    expect(api.open.mock.calls[0][1]).toEqual({ closesInMinutes: 5 });
  });

  it("does not create anything while the closing time is in the past", async () => {
    const user = await openForm();
    await fillValidPoll(user);
    await user.selectOptions(
      screen.getByLabelText("Close automatically"),
      "At a set time",
    );
    fireEvent.change(screen.getByLabelText("Closes at"), {
      target: { value: "2020-01-01T10:00" },
    });

    await user.click(screen.getByRole("button", { name: "Open now" }));

    expect(screen.getByText("Choose a time after now")).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();
    expect(api.open).not.toHaveBeenCalled();
  });

  it("ignores the closing time when the poll is only saved as a draft", async () => {
    const user = await openForm();
    await fillValidPoll(user);
    await user.selectOptions(
      screen.getByLabelText("Close automatically"),
      "At a set time",
    );
    // Empty and invalid, but a draft does not use it.
    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(
      await screen.findByText("The poll is saved as a draft."),
    ).toBeInTheDocument();
    expect(api.open).not.toHaveBeenCalled();
  });

  it("says it is saved as a draft when only opening it failed", async () => {
    server = server.filter((poll) => poll.status !== "open");
    api.open.mockRejectedValueOnce(
      new ApiError(409, "SESSION_CANCELLED", "Cancelled"),
    );
    const user = await openForm();
    await fillValidPoll(user);

    await user.click(screen.getByRole("button", { name: "Open now" }));

    expect(
      await screen.findByText(/saved as a draft, but it could not be opened/),
    ).toBeInTheDocument();
    expect(screen.getByText(/cancelled/)).toBeInTheDocument();
    expect(
      within(row("Which editor do you use?")).getByText("Draft"),
    ).toBeInTheDocument();
  });

  it("keeps the form and says why when the save failed", async () => {
    api.create.mockRejectedValueOnce(
      new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
    );
    const user = await openForm();
    await fillValidPoll(user);

    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(
      await screen.findByText("We could not save the poll"),
    ).toBeInTheDocument();
    expect(screen.getByText("Could not reach the server.")).toBeInTheDocument();
    expect(screen.getByLabelText("Question")).toHaveValue(
      "Which editor do you use?",
    );
  });

  it("keeps Open now on while another poll is open: a session may have several", async () => {
    await openForm();

    expect(screen.getByRole("button", { name: "Open now" })).toBeEnabled();
    expect(screen.queryByText(/Close the open poll first/)).toBeNull();
  });

  it("has a working Close automatically choice, and keeps only the settings the API lacks off", async () => {
    await openForm();

    expect(screen.getByLabelText("Close automatically")).toBeEnabled();
    expect(screen.getByLabelText("Close automatically")).toHaveValue("never");
    expect(screen.queryByLabelText("Closes at")).toBeNull();
    expect(screen.getByLabelText("Chart shown by default")).toBeDisabled();
    expect(screen.getAllByText("Static").length).toBeGreaterThan(1);
  });
});

describe("SessionPollsPanel: edit", () => {
  it("sends every field of a draft and saves the change", async () => {
    const user = await setup();
    await openDetail(user, DRAFT);
    await user.click(screen.getByRole("button", { name: "Edit" }));

    const question = screen.getByLabelText("Question");
    await user.clear(question);
    await user.type(question, "How many routes does your app have?");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
    expect(api.update).toHaveBeenCalledWith(
      "sp-codebase",
      expect.objectContaining({
        question: "How many routes does your app have?",
        options: [
          "Under 50 routes",
          "50 to 200 routes",
          "200 to 1,000 routes",
          "Over 1,000 routes",
        ],
      }),
    );
  });

  it("locks the question, type and options of an open poll", async () => {
    const user = await setup();
    await openDetail(user, OPEN);

    await user.click(screen.getByRole("button", { name: "Edit" }));

    expect(
      screen.getByText("186 people have voted on this poll"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Question")).toBeDisabled();
    expect(screen.getByLabelText("Option 1")).toBeDisabled();
    expect(screen.getByLabelText(/While people vote/)).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Open now" })).toBeNull();
  });

  it("sends ONLY showResults for an open poll: the API answers 409 to anything else", async () => {
    const user = await setup();
    await openDetail(user, OPEN);
    await user.click(screen.getByRole("button", { name: "Edit" }));

    await user.click(screen.getByLabelText(/After the poll closes/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith("sp-rendering", {
      showResults: false,
    });
  });

  it("sends only showResults from the switch on the detail page too", async () => {
    const user = await setup();
    await openDetail(user, OPEN);

    await user.click(
      screen.getByRole("switch", { name: /Show results to attendees/ }),
    );

    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith("sp-rendering", {
        showResults: false,
      }),
    );
  });
});

describe("SessionPollsPanel: cancelled session", () => {
  it("keeps the existing polls readable but takes away Create poll and Open poll", async () => {
    const user = await setup({ cancelled: true });

    expect(
      screen.getByText("No new polls for a cancelled session"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create poll" })).toBeDisabled();

    await openDetail(user, DRAFT);
    expect(screen.getByRole("button", { name: "Open poll" })).toBeDisabled();
  });
});
