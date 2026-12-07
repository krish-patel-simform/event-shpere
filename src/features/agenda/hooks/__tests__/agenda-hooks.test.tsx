/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { agendaApiService } from "../../api/agenda-api.service";
import type { AgendaItemDto } from "../../schemas/agenda.schemas";
import { agendaQueryKeys } from "../agenda-cache";
import { useAddSessionToAgenda } from "../useAddSessionToAgenda";
import { useGetMyAgenda } from "../useGetMyAgenda";
import { useGetPlannableSessions } from "../useGetPlannableSessions";
import { useRemoveSessionFromAgenda } from "../useRemoveSessionFromAgenda";
import { useReorderAgenda } from "../useReorderAgenda";

jest.mock("../../api/agenda-api.service", () => ({
  agendaApiService: {
    listAgenda: jest.fn(),
    addToAgenda: jest.fn(),
    removeFromAgenda: jest.fn(),
    reorderAgenda: jest.fn(),
    listPlannableSessions: jest.fn(),
  },
}));
const api = jest.mocked(agendaApiService);

const item = (id: string, position: number | null = null): AgendaItemDto => ({
  id,
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  eventSlug: "summit",
  eventTitle: "Summit",
  title: `Session ${id}`,
  type: "talk",
  mode: "in_person",
  startsAt: "2026-12-09T11:30:00.000Z",
  endsAt: "2026-12-09T12:15:00.000Z",
  hall: null,
  speakers: [],
  seat: "none",
  capacity: null,
  cancelled: false,
  eventRegistered: true,
  eventEnded: false,
  position,
  addedAt: "2026-12-05T10:00:00.000Z",
});

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidate, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("reading", () => {
  it("useGetMyAgenda reads the whole agenda", async () => {
    api.listAgenda.mockResolvedValue([item("a")]);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyAgenda(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.listAgenda).toHaveBeenCalledWith();
    expect(result.current.data).toHaveLength(1);
  });

  it("useGetPlannableSessions reads every plannable session", async () => {
    api.listPlannableSessions.mockResolvedValue([]);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetPlannableSessions(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.listPlannableSessions).toHaveBeenCalledWith();
  });
});

describe("adding and removing", () => {
  it("useAddSessionToAgenda adds, then reads the agenda lists again", async () => {
    api.addToAgenda.mockResolvedValue(item("a"));
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useAddSessionToAgenda(), { wrapper });

    await act(() => result.current.mutateAsync("a"));

    expect(api.addToAgenda).toHaveBeenCalledWith("a");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: agendaQueryKeys.all });
  });

  it("reads the lists again after a refusal too (the session may have changed)", async () => {
    api.addToAgenda.mockRejectedValue(
      new ApiError(409, "SESSION_OVER", "This session is already over"),
    );
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useAddSessionToAgenda(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("a").catch(() => undefined);
    });

    await waitFor(() =>
      expect(result.current.error?.message).toBe(
        "This session is already over",
      ),
    );
    expect(invalidate).toHaveBeenCalled();
  });

  it("useRemoveSessionFromAgenda removes, then reads the lists again", async () => {
    api.removeFromAgenda.mockResolvedValue(undefined);
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useRemoveSessionFromAgenda(), {
      wrapper,
    });

    await act(() => result.current.mutateAsync("a"));

    expect(api.removeFromAgenda).toHaveBeenCalledWith("a");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: agendaQueryKeys.all });
  });
});

describe("useReorderAgenda", () => {
  it("shows the new order at once, before the server answers", async () => {
    let finish: (items: AgendaItemDto[]) => void = () => undefined;
    api.reorderAgenda.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { wrapper, queryClient } = setup();
    queryClient.setQueryData(agendaQueryKeys.mine, [item("a"), item("b")]);
    const { result } = renderHook(() => useReorderAgenda(), { wrapper });

    act(() => result.current.mutate(["b", "a"]));

    await waitFor(() =>
      expect(
        queryClient
          .getQueryData<AgendaItemDto[]>(agendaQueryKeys.mine)
          ?.map((i) => [i.id, i.position]),
      ).toEqual([
        ["b", 1],
        ["a", 2],
      ]),
    );
    expect(api.reorderAgenda).toHaveBeenCalledWith(["b", "a"]);
    await act(async () => finish([item("b", 1), item("a", 2)]));
  });

  it("puts the old order back when the server refuses", async () => {
    api.reorderAgenda.mockRejectedValue(
      new ApiError(409, "NOT_A_CLASH_GROUP", "Not one group"),
    );
    const { wrapper, queryClient } = setup();
    const before = [item("a"), item("b")];
    queryClient.setQueryData(agendaQueryKeys.mine, before);
    const { result } = renderHook(() => useReorderAgenda(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(["b", "a"]).catch(() => undefined);
    });

    expect(queryClient.getQueryData(agendaQueryKeys.mine)).toEqual(before);
  });
});
