/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { announcementApiService } from "../../api/announcement-api.service";
import { AnnouncementComposer } from "../AnnouncementComposer";

// Only the API layer is replaced: the hook, the form and the dialog are the real ones.
jest.mock("../../api/announcement-api.service", () => ({
  announcementApiService: { send: jest.fn() },
}));
const api = jest.mocked(announcementApiService);

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

function renderComposer(
  props: Partial<Parameters<typeof AnnouncementComposer>[0]> = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AnnouncementComposer
        eventId={EVENT_ID}
        status="published"
        registered={42}
        {...props}
      />
    </QueryClientProvider>,
  );
}

const fillAndReview = async (title = "Doors open early", message = "") => {
  await userEvent.type(screen.getByLabelText("Title"), title);
  if (message) {
    await userEvent.type(screen.getByLabelText(/Message/), message);
  }
  await userEvent.click(
    screen.getByRole("button", { name: /Review and send/ }),
  );
};

beforeEach(() => jest.resetAllMocks());

describe("AnnouncementComposer", () => {
  it("says who it reaches before anything is typed", () => {
    renderComposer({ registered: 42 });

    expect(screen.getByText(/42 people/)).toBeVisible();
  });

  it("says 1 person for one registration", () => {
    renderComposer({ registered: 1 });

    expect(screen.getByText(/1 person\b/)).toBeVisible();
  });

  it("has no field for the audience or the type: only the title, the message and urgent", () => {
    renderComposer();

    expect(screen.getByLabelText("Title")).toBeVisible();
    expect(screen.getByLabelText(/Message/)).toBeVisible();
    expect(
      screen.getByRole("checkbox", { name: /Mark as urgent/ }),
    ).toBeVisible();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("shows the character counters", async () => {
    renderComposer();

    await userEvent.type(screen.getByLabelText("Title"), "Hello");

    expect(screen.getByText("5/100")).toBeVisible();
    expect(screen.getByText("0/300")).toBeVisible();
  });

  it("refuses a blank title and does not ask for a confirmation", async () => {
    renderComposer();

    await userEvent.click(
      screen.getByRole("button", { name: /Review and send/ }),
    );

    expect(await screen.findByText("Write a title")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.send).not.toHaveBeenCalled();
  });

  it("asks first, showing what will be sent and to how many, and sends nothing yet", async () => {
    renderComposer({ registered: 42 });

    await fillAndReview("Doors open early", "At 8:00.");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Doors open early")).toBeVisible();
    expect(within(dialog).getByText("At 8:00.")).toBeVisible();
    expect(within(dialog).getByText(/42 people/)).toBeVisible();
    expect(api.send).not.toHaveBeenCalled();
  });

  it("sends nothing when the organizer cancels the confirmation", async () => {
    renderComposer();
    await fillAndReview();

    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );

    expect(api.send).not.toHaveBeenCalled();
  });

  it("sends the text and the urgent flag for this event after the confirmation", async () => {
    api.send.mockResolvedValue({ recipients: 42 });
    renderComposer();
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Mark as urgent/ }),
    );
    await fillAndReview("Hall change", "Use Hall C.");

    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Send announcement",
      }),
    );

    expect(api.send).toHaveBeenCalledWith(EVENT_ID, {
      title: "Hall change",
      message: "Use Hall C.",
      isUrgent: true,
    });
  });

  it("says how many people were told and empties the form", async () => {
    api.send.mockResolvedValue({ recipients: 42 });
    renderComposer();
    await fillAndReview();

    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Send announcement",
      }),
    );

    expect(await screen.findByText("Sent to 42 people")).toBeVisible();
    expect(screen.getByLabelText("Title")).toHaveValue("");
  });

  it("says nothing was sent when nobody had registered", async () => {
    api.send.mockResolvedValue({ recipients: 0 });
    renderComposer({ registered: 0 });
    await fillAndReview();

    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Send announcement",
      }),
    );

    expect(await screen.findByText("Nothing was sent")).toBeVisible();
  });

  it("keeps the dialog open with the reason when the send is refused (429: just sent one)", async () => {
    api.send.mockRejectedValue(
      new ApiError(
        429,
        "RATE_LIMITED",
        "Wait 15 seconds before sending another.",
      ),
    );
    renderComposer();
    await fillAndReview();

    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Send announcement",
      }),
    );

    expect(
      await screen.findByText("Wait 15 seconds before sending another."),
    ).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it.each([
    ["draft", /Publish the event first/],
    ["completed", /This event is over/],
    ["cancelled", /was cancelled/],
  ] as const)("shows no form for a %s event, only why", (status, text) => {
    renderComposer({ status });

    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  });
});
