/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { sessionApiService } from "../../api/session-api.service";
import { invalidateSession, sessionQueryKeys } from "../session-cache";
import { useGetMySession } from "../useGetMySession";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { getMine: jest.fn() },
}));
jest.mock("../../../events", () => ({
  eventQueryKeys: { publicDetails: ["events", "public"] },
  invalidateEvent: jest.fn(),
}));
const api = jest.mocked(sessionApiService);

const SESSION_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12";
const detail = { id: SESSION_ID } as never;

function setup() {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetMySession", () => {
  it("reads the session by id into its own cache entry", async () => {
    api.getMine.mockResolvedValue(detail);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useGetMySession(SESSION_ID), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.getMine).toHaveBeenCalledWith(SESSION_ID);
    expect(
      queryClient.getQueryData(sessionQueryKeys.mineDetail(SESSION_ID)),
    ).toEqual(detail);
  });

  it.each([403, 404])(
    "does not ask again after a %s: it is a final answer",
    async (status) => {
      api.getMine.mockRejectedValue(new ApiError(status, "X", "no"));
      const { wrapper } = setup();

      const { result } = renderHook(() => useGetMySession(SESSION_ID), {
        wrapper,
      });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(api.getMine).toHaveBeenCalledTimes(1);
    },
  );

  it("is reloaded when any session changes", async () => {
    api.getMine.mockResolvedValue(detail);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useGetMySession(SESSION_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(async () => {
      await invalidateSession(queryClient, "event-1", SESSION_ID);
    });

    await waitFor(() => expect(api.getMine).toHaveBeenCalledTimes(2));
  });
});
