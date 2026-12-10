/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { sampleSessionPolls } from "../../__fixtures__/session-polls";
import { pollApiService } from "../../api/poll-api.service";
import { pollQueryKeys } from "../poll-cache";
import { useClosePoll } from "../useClosePoll";
import { useCreatePoll } from "../useCreatePoll";
import { useDeletePoll } from "../useDeletePoll";
import { useCastVote } from "../useCastVote";
import { useGetMyPolls } from "../useGetMyPolls";
import { useGetPoll } from "../useGetPoll";
import { useGetSessionPolls } from "../useGetSessionPolls";
import { useRemoveVote } from "../useRemoveVote";
import { useOpenPoll } from "../useOpenPoll";
import { useUpdatePoll } from "../useUpdatePoll";

jest.mock("../../api/poll-api.service", () => ({
  pollApiService: {
    listForSession: jest.fn(),
    listMine: jest.fn(),
    get: jest.fn(),
    castVote: jest.fn(),
    removeVote: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    open: jest.fn(),
    close: jest.fn(),
    remove: jest.fn(),
  },
}));
const api = jest.mocked(pollApiService);

const sessionId = "ses-1";
const polls = sampleSessionPolls(sessionId);

function setup() {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetSessionPolls", () => {
  it("reads the session's polls into the list cache", async () => {
    api.listForSession.mockResolvedValue(polls);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useGetSessionPolls(sessionId), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.listForSession).toHaveBeenCalledWith(sessionId);
    expect(queryClient.getQueryData(pollQueryKeys.list(sessionId))).toEqual(
      polls,
    );
  });

  it.each([403, 404])(
    "does not ask again after a %s: it is a final answer",
    async (status) => {
      api.listForSession.mockRejectedValue(new ApiError(status, "X", "no"));
      const { wrapper } = setup();

      const { result } = renderHook(() => useGetSessionPolls(sessionId), {
        wrapper,
      });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(api.listForSession).toHaveBeenCalledTimes(1);
    },
  );
});

describe("useGetMyPolls", () => {
  const page = (number: number, total: number) => ({
    items: [],
    meta: {
      page: number,
      pageSize: 5,
      total,
      totalSessions: 0,
      totalPolls: 0,
    },
  });

  it("asks for the status and order, five events from page 1, under its own cache key", async () => {
    api.listMine.mockResolvedValue(page(1, 1));
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useGetMyPolls("closed", "oldest"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.listMine).toHaveBeenCalledWith({
      status: "closed",
      order: "oldest",
      page: 1,
      pageSize: 5,
    });
    expect(
      queryClient.getQueryData(pollQueryKeys.mine("closed", "oldest")),
    ).toBeDefined();
  });

  it("has a next page while the pages seen do not cover every event, and stops after", async () => {
    api.listMine
      .mockResolvedValueOnce(page(1, 7))
      .mockResolvedValueOnce(page(2, 7));
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyPolls("open", "newest"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(api.listMine).toHaveBeenLastCalledWith({
      status: "open",
      order: "newest",
      page: 2,
      pageSize: 5,
    });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("has no next page when everything fits in the first", async () => {
    api.listMine.mockResolvedValue(page(1, 5));
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyPolls("open", "newest"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("does not ask again after a 403: it is a final answer", async () => {
    api.listMine.mockRejectedValue(new ApiError(403, "FORBIDDEN", "no"));
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyPolls("open", "newest"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listMine).toHaveBeenCalledTimes(1);
  });

  it("is reloaded by every poll change (the whole polls family is invalidated)", async () => {
    api.listMine.mockResolvedValue(page(1, 1));
    api.open.mockResolvedValue(polls[0]);
    const { queryClient, wrapper } = setup();
    const mine = renderHook(() => useGetMyPolls("open", "newest"), { wrapper });
    await waitFor(() => expect(mine.result.current.isSuccess).toBe(true));
    const open = renderHook(() => useOpenPoll(), { wrapper });

    await act(async () => {
      await open.result.current.mutateAsync({ pollId: "p-1" });
    });

    await waitFor(() => expect(api.listMine).toHaveBeenCalledTimes(2));
    expect(
      queryClient.getQueryState(pollQueryKeys.mine("open", "newest")),
    ).toBeDefined();
  });
});

describe("useGetPoll", () => {
  const detail = {
    ...polls[0],
    event: { id: "e" },
    session: { id: "s" },
  } as never;

  it("reads one poll into its own cache entry", async () => {
    api.get.mockResolvedValue(detail);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useGetPoll("p-1"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("p-1");
    expect(queryClient.getQueryData(pollQueryKeys.detail("p-1"))).toEqual(
      detail,
    );
  });

  it.each([403, 404])(
    "does not ask again after a %s: it is a final answer",
    async (status) => {
      api.get.mockRejectedValue(new ApiError(status, "X", "no"));
      const { wrapper } = setup();

      const { result } = renderHook(() => useGetPoll("p-1"), { wrapper });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(api.get).toHaveBeenCalledTimes(1);
    },
  );
});

describe("the vote mutations", () => {
  const detail = {
    ...polls[0],
    id: "p-1",
    myVote: [],
    event: { id: "e", title: "Summit" },
    session: { id: "s", title: "Talk" },
  };
  const voted = { ...polls[0], id: "p-1", myVote: ["opt-1"] };

  it("useCastVote sends the option ids, lays the answer over the page and reloads the lists", async () => {
    api.castVote.mockResolvedValue(voted);
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(pollQueryKeys.detail("p-1"), detail);
    queryClient.setQueryData(pollQueryKeys.mine("open", "newest"), {
      pages: [],
      pageParams: [],
    });
    const { result } = renderHook(() => useCastVote("p-1"), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(["opt-1"]);
    });

    expect(api.castVote).toHaveBeenCalledWith("p-1", ["opt-1"]);
    // The page keeps its event and session, and has the new vote.
    expect(queryClient.getQueryData(pollQueryKeys.detail("p-1"))).toMatchObject(
      {
        myVote: ["opt-1"],
        event: { title: "Summit" },
        session: { title: "Talk" },
      },
    );
    expect(
      queryClient.getQueryState(pollQueryKeys.mine("open", "newest"))
        ?.isInvalidated,
    ).toBe(true);
  });

  it("useRemoveVote takes the vote back and lays the answer over the page", async () => {
    api.removeVote.mockResolvedValue({ ...voted, myVote: [] });
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(pollQueryKeys.detail("p-1"), {
      ...detail,
      myVote: ["opt-1"],
    });
    const { result } = renderHook(() => useRemoveVote("p-1"), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.removeVote).toHaveBeenCalledWith("p-1");
    expect(queryClient.getQueryData(pollQueryKeys.detail("p-1"))).toMatchObject(
      { myVote: [], event: { title: "Summit" } },
    );
  });

  it("leaves the page alone when the vote fails", async () => {
    api.castVote.mockRejectedValue(new ApiError(409, "ALREADY_VOTED", "no"));
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(pollQueryKeys.detail("p-1"), detail);
    const { result } = renderHook(() => useCastVote("p-1"), { wrapper });

    await act(async () => {
      await expect(
        result.current.mutateAsync(["opt-1"]),
      ).rejects.toBeInstanceOf(ApiError);
    });

    expect(queryClient.getQueryData(pollQueryKeys.detail("p-1"))).toEqual(
      detail,
    );
  });
});

describe("the poll mutations", () => {
  /** Each one reloads every polls list once it worked. */
  async function expectInvalidates(
    run: () => Promise<unknown>,
    queryClient: QueryClient,
  ) {
    queryClient.setQueryData(pollQueryKeys.list(sessionId), polls);
    await act(run);
    expect(
      queryClient.getQueryState(pollQueryKeys.list(sessionId))?.isInvalidated,
    ).toBe(true);
  }

  it("useCreatePoll sends the body under the session", async () => {
    api.create.mockResolvedValue(polls[0]);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useCreatePoll(sessionId), { wrapper });
    const body = {
      question: "Q?",
      type: "single_choice" as const,
      showResults: false,
      options: ["A", "B"],
    };

    await expectInvalidates(
      () => result.current.mutateAsync(body),
      queryClient,
    );

    expect(api.create).toHaveBeenCalledWith(sessionId, body);
  });

  it("useUpdatePoll takes the poll's id with the changes", async () => {
    api.update.mockResolvedValue(polls[0]);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useUpdatePoll(), { wrapper });

    await expectInvalidates(
      () =>
        result.current.mutateAsync({
          pollId: "p-1",
          body: { showResults: true },
        }),
      queryClient,
    );

    expect(api.update).toHaveBeenCalledWith("p-1", { showResults: true });
  });

  it("useClosePoll takes the poll's id", async () => {
    api.close.mockResolvedValue(polls[0]);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useClosePoll(), { wrapper });

    await expectInvalidates(
      () => result.current.mutateAsync("p-1"),
      queryClient,
    );

    expect(api.close).toHaveBeenCalledWith("p-1");
  });

  it("useOpenPoll takes the poll's id and, optionally, when it closes by itself", async () => {
    api.open.mockResolvedValue(polls[0]);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useOpenPoll(), { wrapper });

    await expectInvalidates(
      () => result.current.mutateAsync({ pollId: "p-1" }),
      queryClient,
    );
    expect(api.open).toHaveBeenLastCalledWith("p-1", undefined);

    await expectInvalidates(
      () =>
        result.current.mutateAsync({
          pollId: "p-2",
          closedAt: "2026-12-10T10:00:00.000Z",
        }),
      queryClient,
    );
    expect(api.open).toHaveBeenLastCalledWith(
      "p-2",
      "2026-12-10T10:00:00.000Z",
    );
  });

  it("useDeletePoll takes the poll's id", async () => {
    api.remove.mockResolvedValue(undefined);
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useDeletePoll(), { wrapper });

    await expectInvalidates(
      () => result.current.mutateAsync("p-1"),
      queryClient,
    );

    expect(api.remove).toHaveBeenCalledWith("p-1");
  });

  it("leaves the cache alone when the request fails", async () => {
    api.open.mockRejectedValue(
      new ApiError(409, "SESSION_CANCELLED", "cancelled"),
    );
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(pollQueryKeys.list(sessionId), polls);
    const { result } = renderHook(() => useOpenPoll(), { wrapper });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ pollId: "p-1" }),
      ).rejects.toBeInstanceOf(ApiError);
    });

    expect(
      queryClient.getQueryState(pollQueryKeys.list(sessionId))?.isInvalidated,
    ).toBe(false);
  });
});
