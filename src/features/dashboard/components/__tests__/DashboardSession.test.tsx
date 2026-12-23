/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { NeedsConnectionNote } from "@/src/core/network/NeedsConnectionNote";
import { authApiService } from "@/src/features/auth/api/auth-api.service";
import {
  authQueryKeys,
  useHasPermission,
  usePermissions,
  type MeDto,
} from "@/src/features/auth";
import { DashboardSession } from "../DashboardSession";

const mockReplace = jest.fn();
// The bell in the top bar asks for the unread count; these tests are about the session, not it.
jest.mock(
  "@/src/features/notifications/hooks/useGetUnreadNotificationCount",
  () => ({ useGetUnreadNotificationCount: () => ({ data: { count: 0 } }) }),
);
jest.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/src/features/auth/api/auth-api.service", () => ({
  authApiService: { getMe: jest.fn(), logout: jest.fn() },
}));
const getMe = jest.mocked(authApiService.getMe);
const logout = jest.mocked(authApiService.logout);

const me: MeDto = {
  id: "0b0f6a1e-6a0d-4f6e-9a55-1f6f2f0f9a11",
  firstName: "Ananya",
  lastName: "Rao",
  email: "ananya@example.com",
  role: "organizer",
  permissions: ["EVENT_CREATE"],
};

// The request got no answer at all (offline, or the server is down): what base-api.service makes of it.
const NETWORK_ERROR = new ApiError(
  0,
  "NETWORK_ERROR",
  "Could not reach the server.",
);

function renderSession() {
  const client = new QueryClient({
    // useMe keeps the app's usual retry for a server error (2 more tries); the wait is removed
    // here so the test does not sit through it.
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <DashboardSession>
        <p>Page content</p>
      </DashboardSession>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  mockReplace.mockReset();
  getMe.mockReset();
  getMe.mockResolvedValue(me);
  logout.mockReset();
  logout.mockResolvedValue(undefined);
});

// The side menu is rendered twice (desktop and drawer); either button does the same.
const logOutButton = async () =>
  (await screen.findAllByRole("button", { name: "Log out", hidden: true }))[0];

describe("DashboardSession", () => {
  it("shows a loading state and no page content while the user loads", () => {
    getMe.mockReturnValue(new Promise(() => {}));
    renderSession();

    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.queryByText("Page content")).not.toBeInTheDocument();
  });

  it("shows the shell with the user's name and role, and the page content", async () => {
    renderSession();

    expect(await screen.findByText("Page content")).toBeInTheDocument();
    expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Organizer").length).toBeGreaterThan(0);
    expect(getMe).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("shows the profile photo the user's /me answer carries, in the shell", async () => {
    const photo = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";
    getMe.mockResolvedValue({ ...me, avatarUrl: photo });
    renderSession();

    await screen.findByText("Page content");

    const photos = document.querySelectorAll("img");
    expect(photos.length).toBeGreaterThan(0);
    for (const img of photos) expect(img).toHaveAttribute("src", photo);
  });

  it("shows the initials when /me says there is no photo, or does not say (an older copy)", async () => {
    getMe.mockResolvedValue({ ...me, avatarUrl: null });
    renderSession();
    await screen.findByText("Page content");
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getAllByText("AR").length).toBeGreaterThan(0);
  });

  it("gives the page the user's permissions without loading the user again", async () => {
    function PermissionProbe() {
      const canCreate = useHasPermission("EVENT_CREATE");
      const canViewUsers = useHasPermission("USER_VIEW");
      return (
        <p>
          create:{String(canCreate)} users:{String(canViewUsers)}
        </p>
      );
    }
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DashboardSession>
          <PermissionProbe />
        </DashboardSession>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("create:true users:false"),
    ).toBeInTheDocument();
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("nobody signed in (401) is a guest: the page shows with log in / sign up, no redirect", async () => {
    getMe.mockRejectedValue(
      new ApiError(401, "UNAUTHENTICATED", "Not signed in"),
    );
    renderSession();

    expect(await screen.findByText("Page content")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Log in", hidden: true }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Log out", hidden: true }),
    ).not.toBeInTheDocument();
    // A guest is not a failure: no "couldn't load your account" error.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    // The provider reuses the cached 401 instead of asking again.
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("a guest's page sees isGuest and no permissions", async () => {
    getMe.mockRejectedValue(
      new ApiError(401, "UNAUTHENTICATED", "Not signed in"),
    );
    function GuestProbe() {
      const { isGuest } = usePermissions();
      const canCreate = useHasPermission("EVENT_CREATE");
      return (
        <p>
          guest:{String(isGuest)} create:{String(canCreate)}
        </p>
      );
    }
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DashboardSession>
          <GuestProbe />
        </DashboardSession>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("guest:true create:false"),
    ).toBeInTheDocument();
  });

  it("offline from the start: shows the page as an unknown user, with an offline notice and no error screen", async () => {
    getMe.mockRejectedValue(NETWORK_ERROR);
    renderSession();

    // The page may be one the service worker saved, so it must be shown.
    expect(await screen.findByText("Page content")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("You're offline");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("offline from the start: nobody is shown as signed in, and Log in / Sign up are not offered", async () => {
    getMe.mockRejectedValue(NETWORK_ERROR);
    renderSession();
    await screen.findByText("Page content");

    // No name, and no link that only a signed-in user sees. The public links stay.
    expect(screen.queryByText("Ananya Rao")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Dashboard", hidden: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Browse events", hidden: true })
        .length,
    ).toBeGreaterThan(0);
    // They would only fail without a connection.
    expect(
      screen.queryByRole("link", { name: "Log in", hidden: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Sign up", hidden: true }),
    ).not.toBeInTheDocument();
  });

  it("offline from the start: the page sees no permissions, and is neither a guest nor signed in", async () => {
    getMe.mockRejectedValue(NETWORK_ERROR);
    function Probe() {
      const { isGuest, isSessionUnknown } = usePermissions();
      const canCreate = useHasPermission("EVENT_CREATE");
      return (
        <p>
          guest:{String(isGuest)} unknown:{String(isSessionUnknown)} create:
          {String(canCreate)}
        </p>
      );
    }
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DashboardSession>
          <Probe />
        </DashboardSession>
      </QueryClientProvider>,
    );

    // Unknown is not "guest": a guest was told by the server that nobody is signed in.
    expect(
      await screen.findByText("guest:false unknown:true create:false"),
    ).toBeInTheDocument();
  });

  it("asks who the user is even when the browser says it is offline, and does not wait for ever", async () => {
    // By default React Query PAUSES a query while offline, so the skeleton would never go away.
    onlineManager.setOnline(false);
    try {
      getMe.mockRejectedValue(NETWORK_ERROR);
      renderSession();

      expect(await screen.findByText("Page content")).toBeInTheDocument();
      expect(getMe).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("a refetch that fails for lack of network keeps the user already loaded, instead of an error screen", async () => {
    const client = renderSession();
    await screen.findByText("Page content");
    expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);

    getMe.mockRejectedValue(NETWORK_ERROR);
    await client.refetchQueries({ queryKey: authQueryKeys.me });

    // Nothing says the user changed: the name stays, the page stays, a notice explains.
    expect(await screen.findByText("You're offline")).toBeInTheDocument();
    expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);
    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("when the connection returns, the user appears and the notice goes away", async () => {
    getMe.mockRejectedValue(NETWORK_ERROR);
    const client = renderSession();
    await screen.findByText("You're offline");

    getMe.mockResolvedValue(me);
    await client.refetchQueries({ queryKey: authQueryKeys.me });

    await waitFor(() =>
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument(),
    );
    expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);
  });

  /** The connection drops and comes back, as two separate browser events. */
  async function reconnect() {
    await act(async () => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: false,
      });
      window.dispatchEvent(new Event("offline"));
    });
    await act(async () => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event("online"));
    });
  }

  it("asks who the user is ONCE when the browser says the connection is back, so the notice goes away by itself", async () => {
    try {
      getMe.mockRejectedValue(NETWORK_ERROR);
      renderSession();
      expect(await screen.findByText("You're offline")).toBeInTheDocument();
      expect(getMe).toHaveBeenCalledTimes(1);

      // The connection is back: the browser says so, and only then is the server asked again.
      getMe.mockResolvedValue(me);
      await reconnect();

      await waitFor(() =>
        expect(screen.queryByText("You're offline")).not.toBeInTheDocument(),
      );
      expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
      onlineManager.setOnline(true);
    }
  });

  it("does NOT keep asking on a timer while the server cannot be reached (it asked every 5 seconds, for ever)", async () => {
    jest.useFakeTimers();
    try {
      getMe.mockRejectedValue(NETWORK_ERROR);
      renderSession();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("You're offline")).toBeInTheDocument();
      expect(getMe).toHaveBeenCalledTimes(1);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(60 * 60 * 1000); // an hour
      });

      expect(getMe).toHaveBeenCalledTimes(1);
      expect(screen.getByText("You're offline")).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps the page and the notice on screen while it asks again, instead of flashing the loading skeleton", async () => {
    // A query that never had data goes back to "pending" when it is fetched again. If the check
    // "is the server back?" used the query itself, the whole shell would be replaced by its loading
    // skeleton for the length of the check (seen in Chrome: a blank screen).
    try {
      getMe.mockRejectedValue(NETWORK_ERROR);
      renderSession();
      expect(await screen.findByText("You're offline")).toBeInTheDocument();

      // The check is on its way and does not answer for a while (a weak connection).
      getMe.mockReturnValue(new Promise(() => {}));
      await reconnect();

      await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
      expect(
        screen.queryByRole("status", { name: "Loading" }),
      ).not.toBeInTheDocument();
      expect(screen.getByText("You're offline")).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
      onlineManager.setOnline(true);
    }
  });

  it("does not keep asking once the user is known: the polling is only for a failure with no answer", async () => {
    jest.useFakeTimers();
    try {
      renderSession();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("Page content")).toBeInTheDocument();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });

      expect(getMe).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("the browser says offline: the notice shows at once, even though the user was loaded and nothing has failed", async () => {
    renderSession();
    await screen.findByText("Page content");
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();

    try {
      act(() => {
        Object.defineProperty(navigator, "onLine", {
          configurable: true,
          value: false,
        });
        window.dispatchEvent(new Event("offline"));
      });

      expect(await screen.findByText("You're offline")).toBeInTheDocument();
      // Nothing says the user changed: the name stays, and so does a page that has its data.
      expect(screen.getAllByText("Ananya Rao").length).toBeGreaterThan(0);
      expect(screen.getByText("Page content")).toBeVisible();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
    }
  });

  it("a page that cannot load its data shows the offline message, not a skeleton that never ends", async () => {
    function DataPage() {
      const { data } = useQuery({
        queryKey: ["page-data"],
        queryFn: () => Promise.reject(NETWORK_ERROR),
        retry: false,
      });
      return <p>{data ?? "Page skeleton"}</p>;
    }
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DashboardSession>
          <DataPage />
        </DashboardSession>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.getByText("You're offline")).toBeInTheDocument();
    // Hidden, not gone: it keeps asking, and comes back by itself.
    expect(
      screen.getByText("Page skeleton").closest("[hidden]"),
    ).not.toBeNull();
    // The shell around it stays usable: the menu is still there.
    expect(
      screen.getAllByRole("link", { name: "Browse events", hidden: true })
        .length,
    ).toBeGreaterThan(0);
  });

  it("tells the buttons below that the server cannot be reached, when the browser still says online", async () => {
    // The same fact as the "You're offline" notice: a dead or weak connection leaves the browser's
    // own flag on, so a write button would otherwise stay enabled under that notice.
    getMe.mockRejectedValue(NETWORK_ERROR);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DashboardSession>
          <NeedsConnectionNote action="register" />
        </DashboardSession>
      </QueryClientProvider>,
    );

    expect(navigator.onLine).toBe(true);
    expect(
      await screen.findByText("You're offline. Reconnect to register."),
    ).toBeInTheDocument();
  });

  it("shows no 'needs a connection' reason while the server answers", async () => {
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <DashboardSession>
          <NeedsConnectionNote action="register" />
        </DashboardSession>
      </QueryClientProvider>,
    );

    await screen.findAllByText("Ananya Rao");
    expect(screen.queryByText(/Reconnect to register/)).toBeNull();
  });

  it("a server error also shows the retryable error, not a redirect", async () => {
    getMe.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    renderSession();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("'Try again' loads the user again and then shows the page", async () => {
    // The first try and the usual two retries of a server error all fail; the click is the fourth.
    for (let i = 0; i < 3; i++) {
      getMe.mockRejectedValueOnce(
        new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
      );
    }
    renderSession();
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );

    expect(await screen.findByText("Page content")).toBeInTheDocument();
    expect(getMe).toHaveBeenCalledTimes(4);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("DashboardSession: log out", () => {
  it("ends the session, forgets the cached user and goes to the log-in page", async () => {
    const client = renderSession();
    await userEvent.click(await logOutButton());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
    expect(logout).toHaveBeenCalledTimes(1);
    // The next person to log in on this browser must not see this user's data.
    expect(client.getQueryData(authQueryKeys.me)).toBeUndefined();
  });

  it("does not go to log in until the server has ended the session", async () => {
    logout.mockReturnValue(new Promise(() => {}));
    renderSession();
    await userEvent.click(await logOutButton());

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("shows the signing-out skeleton at once, while the request runs, so nothing else can be done", async () => {
    logout.mockReturnValue(new Promise(() => {}));
    renderSession();
    await userEvent.click(await logOutButton());

    expect(
      await screen.findByRole("status", { name: "Signing out" }),
    ).toBeInTheDocument();
    // The page and the menu are gone: no second Log out click, no other action meanwhile.
    expect(screen.queryByText("Page content")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Log out", hidden: true }),
    ).not.toBeInTheDocument();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("after success it shows a signing-out state instead of the page, and does not fetch the user again", async () => {
    renderSession();
    await userEvent.click(await logOutButton());

    expect(
      await screen.findByRole("status", { name: "Signing out" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Page content")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Log out", hidden: true }),
    ).not.toBeInTheDocument();
    // Only the first load: clearing the cache must not make the page ask who is signed in again.
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("a failure keeps the user on the page, says they are still signed in and allows another try", async () => {
    logout.mockRejectedValueOnce(
      new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
    );
    const client = renderSession();
    await userEvent.click(await logOutButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't log you out");
    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(client.getQueryData(authQueryKeys.me)).toEqual(me);

    await userEvent.click(await logOutButton());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
    expect(logout).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

// Next.js (cacheComponents) hides a layout we leave with <Activity> instead of unmounting it, so
// its state (here: a finished logout) survives until the layout is opened again.
describe("DashboardSession: hidden and shown again after a logout", () => {
  it("shows the page again, not 'Signing out' for ever, when the layout is opened later (e.g. after logging in as someone else)", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const view = (mode: "visible" | "hidden") => (
      <QueryClientProvider client={client}>
        <Activity mode={mode}>
          <DashboardSession>
            <p>Page content</p>
          </DashboardSession>
        </Activity>
      </QueryClientProvider>
    );
    const { rerender } = render(view("visible"));
    await userEvent.click(await logOutButton());
    await screen.findByRole("status", { name: "Signing out" });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));

    // The redirect to the log-in page hides this layout; a new person logs in; the layout is
    // opened again (the cache was cleared by the logout, so the user is loaded again).
    rerender(view("hidden"));
    getMe.mockResolvedValue({ ...me, firstName: "Rohan", lastName: "Gupta" });
    rerender(view("visible"));

    expect(await screen.findByText("Page content")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Signing out" }),
    ).not.toBeInTheDocument();
    expect((await screen.findAllByText("Rohan Gupta")).length).toBeGreaterThan(
      0,
    );
  });
});
