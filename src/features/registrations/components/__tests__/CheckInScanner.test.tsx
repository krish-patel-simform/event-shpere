/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { prepareZXingModule } from "../../__fixtures__/fake-scanner";
import { CheckInScanner } from "../CheckInScanner";

// jsdom has no camera: a fake Scanner whose buttons act like a QR held in front of it.
jest.mock("@yudiel/react-qr-scanner", () =>
  jest.requireActual("../../__fixtures__/fake-scanner"),
);

function setup(props: { disabled?: boolean } = {}) {
  const onCode = jest.fn();
  const user = userEvent.setup();
  const view = render(<CheckInScanner onCode={onCode} {...props} />);
  const startCamera = async () => {
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByTestId("camera");
  };
  const show = (name: string) =>
    user.click(screen.getByRole("button", { name: `Show ${name}` }));
  return { onCode, user, view, startCamera, show };
}

describe("CheckInScanner: starting and stopping", () => {
  it("keeps the camera off until the staff start it (no permission prompt on page load)", () => {
    setup();

    expect(screen.queryByTestId("camera")).toBeNull();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeEnabled();
  });

  it("points the decoder at our own origin before the first scan (no CDN download)", async () => {
    const { startCamera } = setup();

    await startCamera();

    expect(prepareZXingModule).toHaveBeenCalledTimes(1);
    const { overrides } = prepareZXingModule.mock.calls[0][0];
    expect(overrides.locateFile("zxing_reader.wasm", "https://cdn.test/")).toBe(
      "/vendor/zxing/zxing_reader.wasm",
    );
  });

  it("shows the camera after Start, and switches it off again with Stop", async () => {
    const { user, startCamera } = setup();

    await startCamera();
    await user.click(screen.getByRole("button", { name: "Stop camera" }));

    expect(screen.queryByTestId("camera")).toBeNull();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeEnabled();
  });

  it("cannot be started while the door is shut", () => {
    setup({ disabled: true });

    expect(screen.getByRole("button", { name: "Start camera" })).toBeDisabled();
  });

  it("switches the camera off when the door shuts, and on again when it reopens", async () => {
    const onCode = jest.fn();
    const user = userEvent.setup();
    const view = render(<CheckInScanner onCode={onCode} />);
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByTestId("camera");

    view.rerender(<CheckInScanner onCode={onCode} disabled />);
    expect(screen.queryByTestId("camera")).toBeNull();

    view.rerender(<CheckInScanner onCode={onCode} />);
    expect(await screen.findByTestId("camera")).toBeInTheDocument();
  });
});

describe("CheckInScanner: what the camera reads", () => {
  it("passes a ticket's code on", async () => {
    const { onCode, startCamera, show } = setup();
    await startCamera();

    await show("ES7K3Q9PX2");

    expect(onCode).toHaveBeenCalledTimes(1);
    expect(onCode).toHaveBeenCalledWith("ES7K3Q9PX2");
  });

  it("passes the same QR on only once, however often the camera sees it", async () => {
    const { onCode, startCamera, show } = setup();
    await startCamera();

    await show("ES7K3Q9PX2");
    await show("ES7K3Q9PX2");
    await show("ES7K3Q9PX2");

    expect(onCode).toHaveBeenCalledTimes(1);
  });

  it("passes a DIFFERENT QR on straight away (the next person need not wait)", async () => {
    const { onCode, startCamera, show } = setup();
    await startCamera();

    await show("ES7K3Q9PX2");
    await show("ES8M4R2NV5");

    expect(onCode).toHaveBeenNthCalledWith(1, "ES7K3Q9PX2");
    expect(onCode).toHaveBeenNthCalledWith(2, "ES8M4R2NV5");
  });

  it("says a QR that is not a ticket is not one, and passes nothing on", async () => {
    const { onCode, startCamera, show } = setup();
    await startCamera();

    await show("a website QR");

    expect(
      screen.getByText(
        "That QR is not an EventSphere ticket. Nothing was sent.",
      ),
    ).toBeInTheDocument();
    expect(onCode).not.toHaveBeenCalled();
  });

  it("clears the 'not a ticket' note when a real ticket is read", async () => {
    const { startCamera, show } = setup();
    await startCamera();
    await show("a website QR");

    await show("ES7K3Q9PX2");

    expect(screen.queryByText(/not an EventSphere ticket/)).toBeNull();
  });
});

describe("CheckInScanner: the camera fails", () => {
  it("switches off and says what to do, and the staff can try again", async () => {
    const { user, startCamera } = setup();
    await startCamera();

    await user.click(screen.getByRole("button", { name: "Fail the camera" }));

    expect(screen.queryByTestId("camera")).toBeNull();
    expect(screen.getByText("The camera is not available")).toBeInTheDocument();
    expect(screen.getByText(/The camera is blocked/)).toBeInTheDocument();

    // Trying again clears the message and starts the camera.
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    expect(await screen.findByTestId("camera")).toBeInTheDocument();
    expect(screen.queryByText("The camera is not available")).toBeNull();
  });
});
