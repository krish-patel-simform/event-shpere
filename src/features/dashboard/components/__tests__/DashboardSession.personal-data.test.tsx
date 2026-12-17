/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { memoryStorage } from "@/src/core/pwa/__fixtures__/memory-storage";
import { resetPersonalPersistenceForTests } from "@/src/core/pwa/personal-persistence";
import {
  createPersonalPersister,
  writeCurrentUserId,
} from "@/src/core/pwa/personal-store";
import {
  PERSIST_BUSTER,
  shouldPersistQuery,
} from "@/src/core/pwa/query-persistence";
import { agendaPersistRule } from "@/src/features/agenda";
import { agendaQueryKeys } from "@/src/features/agenda/hooks/agenda-cache";
import { authApiService } from "@/src/features/auth/api/auth-api.service";
import { authQueryKeys, mePersistRule, type MeDto } from "@/src/features/auth";
import { ticketsPersistRule } from "@/src/features/registrations";
import { DashboardSession } from "../DashboardSession";

// The real shell and the real keeping/wiping; only the browser's IndexedDB is a Map here.
// The bell in the top bar asks for the unread count; these tests are about the session, not it.
jest.mock(
  "@/src/features/notifications/hooks/useGetUnreadNotificationCount",
  () => ({ useGetUnreadNotificationCount: () => ({ data: { count: 0 } }) }),
);
jest.mock("@/src/core/pwa/personal-store", () => ({
  ...jest.requireActual("@/src/core/pwa/personal-store"),
  idbStorage: jest
    .requireActual("@/src/core/pwa/__fixtures__/memory-storage")
    .memoryStorage(),
}));
import { idbStorage } from "@/src/core/pwa/personal-store";
const device = idbStorage as ReturnType<typeof memoryStorage>;

const mockReplace = jest.fn();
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
  role: "user",
  permissions: ["REGISTRATION_VIEW_OWN"],
};
const NETWORK_ERROR = new ApiError(
  0,
  "NETWORK_ERROR",
  "Could not reach the server.",
);
const NOT_SIGNED_IN = new ApiError(401, "UNAUTHORIZED", "Not signed in");
const rules = [mePersistRule, agendaPersistRule, ticketsPersistRule];

/** What an earlier visit left on the device for `user`: who they are, and an agenda. */
async function rememberOnDevice(user: MeDto) {
  const earlier = new QueryClient();
  earlier.setQueryData(authQueryKeys.me, user);
  earlier.setQueryData(agendaQueryKeys.mine, []);
  await writeCurrentUserId(user.id, device);
  await persistQueryClientSave({
    queryClient: earlier,
    persister: createPersonalPersister(user.id, rules, device),
    buster: PERSIST_BUSTER,
    dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery(rules) },
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
}

function renderSession() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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
  device.data.clear();
  resetPersonalPersistenceForTests();
  mockReplace.mockReset();
  getMe.mockReset();
  getMe.mockResolvedValue(me);
  logout.mockReset();
  logout.mockResolvedValue(undefined);
});
afterEach(() => resetPersonalPersistenceForTests());

const logOutButton = async () =>
  (await screen.findAllByRole("button", { name: "Log out", hidden: true }))[0];

describe("DashboardSession: the user's own data on the device", () => {
  it("while signed in, keeps their data on the device and remembers who they are", async () => {
    const client = renderSession();
    await screen.findByText("Page content");

    client.setQueryData(agendaQueryKeys.mine, []);

    await waitFor(() => expect(device.data.has(`cache:${me.id}`)).toBe(true), {
      timeout: 3_000,
    });
    expect(device.data.get("current-user")).toBe(me.id);
  });

  describe("opened with no connection", () => {
    it("opens the page as the person the device remembers, with their data, and says it is offline", async () => {
      await rememberOnDevice(me);
      getMe.mockRejectedValue(NETWORK_ERROR);

      const client = renderSession();

      expect(await screen.findByText("Page content")).toBeInTheDocument();
      expect((await screen.findAllByText("Ananya Rao")).length).toBeGreaterThan(
        0,
      );
      expect(client.getQueryData(agendaQueryKeys.mine)).toEqual([]);
      // Back to the usual "known user, no connection" state: the server was asked again and said no.
      expect(await screen.findByText("You're offline")).toBeInTheDocument();
      expect(getMe.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it("opens as an unknown visitor when the device remembers nobody (as before)", async () => {
      getMe.mockRejectedValue(NETWORK_ERROR);

      renderSession();

      expect(await screen.findByText("Page content")).toBeInTheDocument();
      expect(screen.queryByText("Ananya Rao")).not.toBeInTheDocument();
      expect(await screen.findByText("You're offline")).toBeInTheDocument();
    });

    it("the Log out button is disabled with the reason (logging out needs the server)", async () => {
      await rememberOnDevice(me);
      getMe.mockRejectedValue(NETWORK_ERROR);
      renderSession();
      await screen.findByText("You're offline");

      const button = await logOutButton();

      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("title", "Logging out needs a connection");
    });
  });

  describe("when the session ends", () => {
    it("log out deletes everything kept on the device and then leaves for the login screen", async () => {
      const user = userEvent.setup();
      await rememberOnDevice(me);
      renderSession();
      await screen.findByText("Page content");
      await waitFor(() => expect(device.data.size).toBeGreaterThan(0));

      await user.click(await logOutButton());

      await waitFor(() => expect(mockReplace).toHaveBeenCalled());
      expect(device.data.size).toBe(0);
    });

    it("an expired session (the server says nobody is signed in) deletes it too", async () => {
      await rememberOnDevice(me);
      getMe.mockRejectedValue(NOT_SIGNED_IN);

      renderSession();

      await waitFor(() => expect(device.data.size).toBe(0));
    });

    it("a different person signing in finds nothing of the previous person's data", async () => {
      const alice: MeDto = {
        ...me,
        id: "aaaaaaaa-6a0d-4f6e-9a55-1f6f2f0f9a11",
      };
      await rememberOnDevice(alice);
      expect(device.data.has(`cache:${alice.id}`)).toBe(true);
      getMe.mockResolvedValue(me); // Ananya is the one signed in now

      const client = renderSession();
      await screen.findByText("Page content");

      await waitFor(() =>
        expect(device.data.has(`cache:${alice.id}`)).toBe(false),
      );
      expect(device.data.get("current-user")).toBe(me.id);
      expect(client.getQueryData(agendaQueryKeys.mine)).toBeUndefined();
    });
  });
});
