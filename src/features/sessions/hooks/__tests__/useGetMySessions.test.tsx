/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { sessionApiService } from "../../api/session-api.service";
import { invalidateSession, sessionQueryKeys } from "../session-cache";
import { useGetMySessions } from "../useGetMySessions";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { listMine: jest.fn() },
}));
jest.mock("../../../events", () => ({
  eventQueryKeys: { publicDetails: ["events", "public"] },
  invalidateEvent: jest.fn(),
}));
const api = jest.mocked(sessionApiService);

const page = {
  items: [],
  meta: {
    page: 1,
    pageSize: 10,
    total: 0,
    counts: { all: 0, scheduled: 0, draft: 0, cancelled: 0, past: 0 },
    events: [],
  },
};

function setup() {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetMySessions", () => {
  it("asks with the query, and keeps the answer under a key made of that query", async () => {
    api.listMine.mockResolvedValue(page);
    const { queryClient, wrapper } = setup();
    const query = { status: "past" as const, page: 2, pageSize: 10 };

    const { result } = renderHook(() => useGetMySessions(query), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.listMine).toHaveBeenCalledWith(query);
    expect(
      queryClient.getQueryData(sessionQueryKeys.mine(query)),
    ).toBeDefined();
  });

  it("is a new query, with no data, when the query changes: never the previous rows", async () => {
    api.listMine.mockResolvedValue(page);
    const { wrapper } = setup();

    const { result, rerender } = renderHook(
      ({ status }) => useGetMySessions({ status, page: 1, pageSize: 10 }),
      { wrapper, initialProps: { status: "all" as "all" | "draft" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    api.listMine.mockReturnValue(new Promise(() => undefined));
    rerender({ status: "draft" });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("does not ask again after a 403: it is a final answer", async () => {
    api.listMine.mockRejectedValue(new ApiError(403, "FORBIDDEN", "no"));
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMySessions({}), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listMine).toHaveBeenCalledTimes(1);
  });

  it("is reloaded when any session changes", async () => {
    api.listMine.mockResolvedValue(page);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useGetMySessions({}), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(async () => {
      await invalidateSession(queryClient, "event-1", "session-1");
    });

    await waitFor(() => expect(api.listMine).toHaveBeenCalledTimes(2));
  });
});
