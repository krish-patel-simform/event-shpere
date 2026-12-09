/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  CheckInContext,
  CheckInMethod,
  CheckInOutcome,
} from "../../utils/check-in-result";
import { CheckInPanel, type CheckInPanelProps } from "../CheckInPanel";

// jsdom has no camera: a fake Scanner whose buttons act like a QR held in front of it.
jest.mock("@yudiel/react-qr-scanner", () =>
  jest.requireActual("../../__fixtures__/fake-scanner"),
);

const DAY_2: CheckInContext = {
  door: "event",
  date: "2026-12-04",
  dayLabel: "Fri 4 Dec",
  dayOfLabel: "Day 2 of 3",
};

const ok = (code: string, firstName: string): CheckInOutcome => ({
  ok: true,
  attendee: { firstName, lastName: "Shah", ticketCode: code },
  checkedInAt: "2026-12-04T04:11:00.000Z",
});

/** A `send` the test answers by hand, one answer per request, in the order they went out. */
function controlledSend() {
  const answers: ((outcome: CheckInOutcome) => void)[] = [];
  const send = jest.fn<
    Promise<CheckInOutcome>,
    [code: string, context: CheckInContext, method: CheckInMethod]
  >(
    () =>
      new Promise<CheckInOutcome>((resolve) => {
        answers.push(resolve);
      }),
  );
  return { send, answers };
}

async function setup(overrides: Partial<CheckInPanelProps> = {}) {
  const { send, answers } = controlledSend();
  const user = userEvent.setup();
  render(
    <CheckInPanel
      title="Check in at the door"
      description="Type or scan."
      rules="Check-ins can't be undone."
      door={{ open: true, context: DAY_2 }}
      timezone="Asia/Kolkata"
      send={send}
      {...overrides}
    />,
  );
  const startCamera = async () => {
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByTestId("camera");
  };
  const show = (name: string) =>
    user.click(screen.getByRole("button", { name: `Show ${name}` }));
  const type = (code: string) =>
    user.type(
      screen.getByRole("textbox", { name: "Ticket code" }),
      `${code}{Enter}`,
    );
  return { send, answers, user, startCamera, show, type };
}

const latest = () =>
  within(screen.getByRole("region", { name: "Latest answer" }));
const inLine = () =>
  within(screen.getByRole("list", { name: "Being checked" })).getAllByRole(
    "listitem",
  );

describe("CheckInPanel: scanning a QR", () => {
  it("sends a scanned code as qr_scan, and the latest answer says it was scanned", async () => {
    const { send, answers, startCamera, show } = await setup();
    await startCamera();

    await show("ES7K3Q9PX2");

    expect(send).toHaveBeenCalledWith("ES7K3Q9PX2", DAY_2, "qr_scan");
    await act(async () => answers[0](ok("ES7K3Q9PX2", "Priya")));
    expect(latest().getByText("Priya Shah")).toBeInTheDocument();
    expect(latest().getByText("Scanned")).toBeInTheDocument();
  });

  it("scans the next QR while the first is still being checked: both are answered, in order", async () => {
    const { send, answers, startCamera, show } = await setup();
    await startCamera();

    await show("ES7K3Q9PX2");
    // The first answer has NOT come; the camera is still on and reads the next ticket.
    await show("ES8M4R2NV5");

    expect(screen.getByTestId("camera")).toBeInTheDocument();
    expect(inLine().map((row) => row.textContent)).toEqual([
      "ES7K3Q9PX2 · Checking…",
      "ES8M4R2NV5 · Waiting…",
    ]);
    // One request at a time: the second goes out only after the first is answered.
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => answers[0](ok("ES7K3Q9PX2", "Priya")));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send).toHaveBeenLastCalledWith("ES8M4R2NV5", DAY_2, "qr_scan");
    expect(latest().getByText("Priya Shah")).toBeInTheDocument();

    await act(async () => answers[1](ok("ES8M4R2NV5", "Ravi")));
    expect(latest().getByText("Ravi Shah")).toBeInTheDocument();
  });

  it("sends the same QR once, even though the camera sees it many times", async () => {
    const { send, startCamera, show } = await setup();
    await startCamera();

    await show("ES7K3Q9PX2");
    await show("ES7K3Q9PX2");
    await show("ES7K3Q9PX2");

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("shows the scanned ticket's answer on the camera too, so the person holding it sees it", async () => {
    const { answers, startCamera, show } = await setup();
    await startCamera();
    await show("ES7K3Q9PX2");
    // Straight away: taken, request on its way.
    expect(
      within(screen.getByRole("status")).getByText("Scanned ✓"),
    ).toBeInTheDocument();

    await act(async () => answers[0](ok("ES7K3Q9PX2", "Priya")));

    expect(
      within(screen.getByRole("status")).getByText(
        "Priya Shah. Next ticket, please.",
      ),
    ).toBeInTheDocument();
  });

  it("does not put a TYPED ticket's answer on the camera (it has its own place in the panel)", async () => {
    const { answers, startCamera, type } = await setup();
    await startCamera();

    await type("TYPED1");
    await act(async () => answers[0](ok("TYPED1", "Ravi")));

    expect(
      within(screen.getByRole("status")).getByText("Ready"),
    ).toBeInTheDocument();
    // It is in the big card instead.
    expect(latest().getByText("Ravi Shah")).toBeInTheDocument();
  });

  it("takes a typed code and a scanned one in the same line", async () => {
    const { send, answers, startCamera, show, type } = await setup();
    await startCamera();

    await show("ES7K3Q9PX2");
    await type("TYPED1");

    await act(async () => answers[0](ok("ES7K3Q9PX2", "Priya")));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send).toHaveBeenNthCalledWith(1, "ES7K3Q9PX2", DAY_2, "qr_scan");
    expect(send).toHaveBeenNthCalledWith(2, "TYPED1", DAY_2, "manual");
  });

  it("says a typed code is already being checked when its QR is on its way", async () => {
    const { send, startCamera, show, type } = await setup();
    await startCamera();
    await show("ES7K3Q9PX2");

    await type("es7k3q9px2");

    expect(send).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/ES7K3Q9PX2 is already being checked/),
    ).toBeInTheDocument();
  });

  it("sends nothing for a QR that is not a ticket", async () => {
    const { send, startCamera, show } = await setup();
    await startCamera();

    await show("a website QR");

    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText(/not an EventSphere ticket/)).toBeInTheDocument();
  });
});

describe("CheckInPanel: the door is shut", () => {
  it("cannot start the camera, and says why", async () => {
    await setup({
      door: {
        open: false,
        title: "Check-in is closed",
        detail: "Every day of this event is over.",
      },
    });

    expect(screen.getByText("Check-in is closed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeDisabled();
  });
});
