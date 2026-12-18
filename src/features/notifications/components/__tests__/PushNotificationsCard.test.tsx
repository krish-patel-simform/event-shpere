/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import type { ThisBrowserPush } from "@/src/core/pwa/push-device";
import { useEnablePush } from "../../hooks/useEnablePush";
import { useGetPushStatus } from "../../hooks/useGetPushStatus";
import { useGetThisBrowserPush } from "../../hooks/useGetThisBrowserPush";
import { useRemovePushDevice } from "../../hooks/useRemovePushDevice";
import type { PushDeviceDto } from "../../schemas/push-subscription.schema";
import { PushNotificationsCard } from "../PushNotificationsCard";

jest.mock("../../hooks/useGetPushStatus");
jest.mock("../../hooks/useGetThisBrowserPush");
jest.mock("../../hooks/useEnablePush");
jest.mock("../../hooks/useRemovePushDevice");

const getStatus = jest.mocked(useGetPushStatus);
const getBrowser = jest.mocked(useGetThisBrowserPush);
const enableHook = jest.mocked(useEnablePush);
const removeHook = jest.mocked(useRemovePushDevice);

const enable = jest.fn();
const remove = jest.fn();
const refetch = jest.fn();

const THIS_ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const phone: PushDeviceDto = {
  id: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
  label: "Safari on iOS",
  createdAt: "2026-12-10T09:00:00.000Z",
  lastUsedAt: "2026-12-17T10:00:00.000Z",
};
const laptop: PushDeviceDto = {
  id: THIS_ID,
  label: "Chrome on Linux",
  createdAt: "2026-12-18T09:00:00.000Z",
  lastUsedAt: null,
};

const supportedBrowser: ThisBrowserPush = {
  supported: true,
  workerActive: true,
  permission: "default",
  subscribed: false,
  deviceId: null,
};

function givenStatus(
  state:
    | { pending: true }
    | { error: true }
    | { configured: boolean; devices?: PushDeviceDto[] },
) {
  getStatus.mockReturnValue(
    ("pending" in state
      ? { isPending: true, isError: false, data: undefined }
      : "error" in state
        ? { isPending: false, isError: true, data: undefined, refetch }
        : {
            isPending: false,
            isError: false,
            data: {
              configured: state.configured,
              devices: state.devices ?? [],
            },
          }) as unknown as ReturnType<typeof useGetPushStatus>,
  );
}

function givenBrowser(browser: ThisBrowserPush | undefined) {
  getBrowser.mockReturnValue({
    isPending: browser === undefined,
    data: browser,
  } as unknown as ReturnType<typeof useGetThisBrowserPush>);
}

function givenEnable(state: Record<string, unknown> = {}) {
  enableHook.mockReturnValue({
    mutate: enable,
    isPending: false,
    isError: false,
    data: undefined,
    ...state,
  } as unknown as ReturnType<typeof useEnablePush>);
}

function givenRemove(state: Record<string, unknown> = {}) {
  removeHook.mockReturnValue({
    mutate: remove,
    isPending: false,
    isError: false,
    variables: undefined,
    ...state,
  } as unknown as ReturnType<typeof useRemovePushDevice>);
}

const originalKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "public-key";
  givenStatus({ configured: true });
  givenBrowser(supportedBrowser);
  givenEnable();
  givenRemove();
});
afterAll(() => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = originalKey;
});

describe("PushNotificationsCard states", () => {
  it("shows a skeleton while the status loads", () => {
    givenStatus({ pending: true });
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("status", { name: "Loading push settings" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a skeleton while this browser is being read", () => {
    givenBrowser(undefined);
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("status", { name: "Loading push settings" }),
    ).toBeInTheDocument();
  });

  it("shows an error with a way to try again when the status cannot be loaded", async () => {
    givenStatus({ error: true });
    render(<PushNotificationsCard />);

    expect(
      screen.getByText("We couldn't load your devices"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says push is not set up when the server has no VAPID keys", () => {
    givenStatus({ configured: false });
    render(<PushNotificationsCard />);

    expect(screen.getByText("Not set up yet")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says push is not set up when this build has no public key", () => {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    render(<PushNotificationsCard />);

    expect(screen.getByText("Not set up yet")).toBeInTheDocument();
  });

  it("explains a browser without web push, with the iPhone hint, and offers no button", () => {
    givenBrowser({ ...supportedBrowser, supported: false });
    render(<PushNotificationsCard />);

    expect(
      screen.getByText("This browser can't get push notifications"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Home Screen/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Enable push/ }),
    ).not.toBeInTheDocument();
  });

  it("explains that the background worker is not running", () => {
    givenBrowser({ ...supportedBrowser, workerActive: false });
    render(<PushNotificationsCard />);

    expect(
      screen.getByText("The background worker isn't running"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Enable push/ }),
    ).not.toBeInTheDocument();
  });

  it("explains how to unblock notifications when the permission is denied", () => {
    givenBrowser({ ...supportedBrowser, permission: "denied" });
    render(<PushNotificationsCard />);

    expect(screen.getByText("Notifications are blocked")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Enable push/ }),
    ).not.toBeInTheDocument();
  });
});

describe("PushNotificationsCard turning push on", () => {
  it("asks for nothing on load: the permission is only requested by the button", () => {
    render(<PushNotificationsCard />);

    expect(enable).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Enable push on this device" }),
    ).toBeInTheDocument();
  });

  it("enables push when the button is clicked", async () => {
    render(<PushNotificationsCard />);

    await userEvent.click(
      screen.getByRole("button", { name: "Enable push on this device" }),
    );

    expect(enable).toHaveBeenCalledTimes(1);
  });

  it("disables the button while it works", () => {
    givenEnable({ isPending: true });
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("button", { name: "Enable push on this device" }),
    ).toBeDisabled();
  });

  it("says nothing was granted when the person closed the prompt, and lets them retry", () => {
    givenEnable({ data: { status: "dismissed" } });
    render(<PushNotificationsCard />);

    expect(screen.getByText(/Permission wasn't granted/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enable push on this device" }),
    ).toBeEnabled();
  });

  it("shows an error when the server refused the subscription", () => {
    givenEnable({
      isError: true,
      error: new ApiError(500, "INTERNAL", "boom"),
    });
    render(<PushNotificationsCard />);

    expect(screen.getByText("We couldn't turn on push")).toBeInTheDocument();
    expect(screen.getByText("Please try again.")).toBeInTheDocument();
  });

  it("says so when the server turned out not to be set up", () => {
    givenEnable({
      isError: true,
      error: new ApiError(503, "PUSH_NOT_CONFIGURED", "not set up"),
    });
    render(<PushNotificationsCard />);

    expect(
      screen.getByText("Push notifications are not set up on this server."),
    ).toBeInTheDocument();
  });
});

describe("PushNotificationsCard when push is on", () => {
  const on: ThisBrowserPush = {
    ...supportedBrowser,
    permission: "granted",
    subscribed: true,
    deviceId: THIS_ID,
  };

  beforeEach(() => {
    givenBrowser(on);
    givenStatus({ configured: true, devices: [phone, laptop] });
  });

  it("says it is on and offers to turn it off for this device only", async () => {
    render(<PushNotificationsCard />);

    expect(screen.getByText("Push is on for this device.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enable push on this device" }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Turn off on this device" }),
    );
    expect(remove).toHaveBeenCalledWith(THIS_ID);
  });

  it("is NOT 'on' when the server does not list this browser's device (it was removed elsewhere)", () => {
    givenStatus({ configured: true, devices: [phone] });
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("button", { name: "Enable push on this device" }),
    ).toBeInTheDocument();
  });

  it("is NOT 'on' when the browser itself has no subscription any more", () => {
    givenBrowser({ ...on, subscribed: false });
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("button", { name: "Enable push on this device" }),
    ).toBeInTheDocument();
  });

  it("lists the devices, marks this one, and shows when each was added and last used", () => {
    render(<PushNotificationsCard />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Safari on iOS")).toBeInTheDocument();
    expect(
      within(items[0]).getByText(/Last used 17 Dec 2026/),
    ).toBeInTheDocument();
    expect(within(items[0]).queryByText("This device")).not.toBeInTheDocument();
    expect(within(items[1]).getByText("This device")).toBeInTheDocument();
    expect(within(items[1]).getByText(/Not used yet/)).toBeInTheDocument();
  });

  it("removes a device with its own button, named after the device", async () => {
    render(<PushNotificationsCard />);

    await userEvent.click(
      screen.getByRole("button", { name: "Remove Safari on iOS" }),
    );

    expect(remove).toHaveBeenCalledWith(phone.id);
  });

  it("shows an error when a device could not be removed", () => {
    givenRemove({ isError: true });
    render(<PushNotificationsCard />);

    expect(
      screen.getByText("We couldn't remove that device"),
    ).toBeInTheDocument();
  });

  it("disables only the button of the device being removed", () => {
    givenRemove({ isPending: true, variables: phone.id });
    render(<PushNotificationsCard />);

    expect(
      screen.getByRole("button", { name: "Remove Safari on iOS" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Remove Chrome on Linux" }),
    ).toBeEnabled();
  });
});

describe("PushNotificationsCard with no devices", () => {
  it("says there are none yet", () => {
    render(<PushNotificationsCard />);

    expect(screen.getByText(/No devices yet/)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
