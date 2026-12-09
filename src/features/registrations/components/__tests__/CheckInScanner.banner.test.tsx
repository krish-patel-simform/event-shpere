/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BANNER_MS, type ScanAnswer } from "../../utils/scan-banner";
import { CheckInScanner } from "../CheckInScanner";

// jsdom has no camera: a fake Scanner whose buttons act like a QR held in front of it.
jest.mock("@yudiel/react-qr-scanner", () =>
  jest.requireActual("../../__fixtures__/fake-scanner"),
);

const answer = (
  id: number,
  overrides: Partial<ScanAnswer> = {},
): ScanAnswer => ({
  id,
  token: {},
  tone: "success",
  title: "Checked in",
  name: "Priya Shah",
  ...overrides,
});

/** The camera with its banner, started, with a clock the test moves. */
async function setup(initial: ScanAnswer | null = null) {
  jest.useFakeTimers();
  const onCode = jest.fn();
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const view = render(<CheckInScanner onCode={onCode} answer={initial} />);
  await user.click(screen.getByRole("button", { name: "Start camera" }));
  await screen.findByTestId("camera");

  const banner = () => within(screen.getByRole("status"));
  const show = (name: string) =>
    user.click(screen.getByRole("button", { name: `Show ${name}` }));
  const arrives = (next: ScanAnswer | null) =>
    view.rerender(<CheckInScanner onCode={onCode} answer={next} />);
  const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  return { banner, show, arrives, wait, onCode };
}

afterEach(() => jest.useRealTimers());

describe("the camera's banner", () => {
  it("says Ready while it waits for a ticket", async () => {
    const { banner } = await setup();

    expect(banner().getByText("Ready")).toBeInTheDocument();
    expect(
      banner().getByText("Show a ticket's QR to the camera."),
    ).toBeInTheDocument();
  });

  it("says the ticket was taken the moment it is read, before any answer, and asks for the next one", async () => {
    const { banner, show } = await setup();

    await show("ES7K3Q9PX2");

    expect(banner().getByText("Scanned ✓")).toBeInTheDocument();
    expect(
      banner().getByText("ES7K3Q9PX2 is being checked. Next ticket, please."),
    ).toBeInTheDocument();
  });

  it("goes back to Ready a few seconds later", async () => {
    const { banner, show, wait } = await setup();
    await show("ES7K3Q9PX2");

    wait(BANNER_MS - 100);
    expect(banner().getByText("Scanned ✓")).toBeInTheDocument();

    wait(200);
    expect(banner().getByText("Ready")).toBeInTheDocument();
  });

  it("says Already scanned while the same QR is still in view", async () => {
    const { banner, show, wait } = await setup();
    await show("ES7K3Q9PX2");
    wait(BANNER_MS + 100);

    await show("ES7K3Q9PX2");

    expect(banner().getByText("Already scanned")).toBeInTheDocument();
    expect(banner().getByText("Next ticket, please.")).toBeInTheDocument();
  });

  it("warns about a QR that is not a ticket", async () => {
    const { banner, show } = await setup();

    await show("a website QR");

    expect(banner().getByText("Not a ticket QR")).toBeInTheDocument();
  });
});

describe("the door's answer on the camera", () => {
  it("shows who was checked in and says next ticket, when the answer arrives", async () => {
    const { banner, show, arrives } = await setup();
    await show("ES7K3Q9PX2");

    arrives(answer(1));

    expect(banner().getByText("Checked in")).toBeInTheDocument();
    expect(
      banner().getByText("Priya Shah. Next ticket, please."),
    ).toBeInTheDocument();
  });

  it("goes back to Ready after a few seconds", async () => {
    const { banner, show, arrives, wait } = await setup();
    await show("ES7K3Q9PX2");
    arrives(answer(1));

    wait(BANNER_MS + 100);

    expect(banner().getByText("Ready")).toBeInTheDocument();
    expect(banner().queryByText("Priya Shah. Next ticket, please.")).toBeNull();
  });

  it("does not say next for a refusal: it sends the staff to the status panel", async () => {
    const { banner, show, arrives } = await setup();
    await show("ES7K3Q9PX2");

    arrives(
      answer(1, {
        tone: "danger",
        title: "This ticket was cancelled",
        name: null,
      }),
    );

    expect(banner().getByText("This ticket was cancelled")).toBeInTheDocument();
    expect(
      banner().getByText("Check the answer in the status panel."),
    ).toBeInTheDocument();
  });

  it("is not covered by the same QR still being in view", async () => {
    const { banner, show, arrives } = await setup();
    await show("ES7K3Q9PX2");
    arrives(answer(1));

    // The camera keeps seeing the ticket that was just answered.
    await show("ES7K3Q9PX2");

    expect(banner().getByText("Checked in")).toBeInTheDocument();
    expect(banner().queryByText("Already scanned")).toBeNull();
  });

  it("is replaced by the next ticket's 'Scanned' when the next person steps up", async () => {
    const { banner, show, arrives } = await setup();
    await show("ES7K3Q9PX2");
    arrives(answer(1));

    await show("ES8M4R2NV5");

    expect(banner().getByText("Scanned ✓")).toBeInTheDocument();
    expect(
      banner().getByText(/ES8M4R2NV5 is being checked/),
    ).toBeInTheDocument();
  });

  it("does not replay an answer that was already there when the camera started", async () => {
    const { banner } = await setup(answer(1));

    expect(banner().getByText("Ready")).toBeInTheDocument();
    expect(banner().queryByText("Checked in")).toBeNull();
  });

  it("does not replay an OLDER answer when the newest one is closed in the panel", async () => {
    const { banner, show, arrives, wait } = await setup();
    await show("ES7K3Q9PX2");
    arrives(answer(1, { name: "Priya Shah" }));
    await show("ES8M4R2NV5");
    arrives(answer(2, { name: "Ravi Shah" }));
    wait(BANNER_MS + 100);

    // The panel's × closed answer 2, so answer 1 is "the latest" again.
    arrives(answer(1, { name: "Priya Shah" }));

    expect(banner().getByText("Ready")).toBeInTheDocument();
  });

  it("shows the same scan's new answer after Try again", async () => {
    const { banner, show, arrives } = await setup();
    await show("ES7K3Q9PX2");
    const first = answer(1, {
      tone: "warning",
      title: "We couldn't check this ticket",
      name: null,
    });
    arrives(first);

    arrives(answer(1, { name: "Priya Shah" }));

    expect(banner().getByText("Checked in")).toBeInTheDocument();
  });
});
