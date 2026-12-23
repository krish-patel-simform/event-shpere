/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { accountQueryKeys } from "@/src/core/api-client/account-cache";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { speakersApiService } from "../../api/speakers-api.service";
import type { OwnSpeakerProfileDto } from "../../schemas/speaker.schemas";
import { useUpdateOwnSpeakerProfile } from "../useUpdateOwnSpeakerProfile";
import { speakerQueryKeys } from "../useGetSpeakerList";

jest.mock("../../api/speakers-api.service", () => ({
  speakersApiService: { updateOwnProfile: jest.fn() },
}));
const api = jest.mocked(speakersApiService.updateOwnProfile);

const SAVED = {
  slug: "ankit-sharma-3f9a1c",
  firstName: "Ankita",
  lastName: "Sharma",
  jobTitle: null,
  company: null,
  bio: "",
  expertise: [],
  linkedinUrl: null,
  twitterUrl: null,
  websiteUrl: null,
  photo: null,
} satisfies OwnSpeakerProfileDto;

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // What the other screens hold from earlier.
  client.setQueryData(accountQueryKeys.me, { firstName: "Ankit" });
  client.setQueryData(accountQueryKeys.profile, { firstName: "Ankit" });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return {
    client,
    ...renderHook(() => useUpdateOwnSpeakerProfile(), { wrapper }),
  };
}

const outOfDate = (client: QueryClient, key: readonly string[]) =>
  client.getQueryState(key)?.isInvalidated;

beforeEach(() => api.mockReset());

describe("useUpdateOwnSpeakerProfile: the name is the account name too", () => {
  it("makes the top bar and the profile page read the new name when the name was saved", async () => {
    api.mockResolvedValue(SAVED);
    const { result, client } = setup();

    await act(() => result.current.mutateAsync({ firstName: "Ankita" }));

    expect(outOfDate(client, accountQueryKeys.me)).toBe(true);
    expect(outOfDate(client, accountQueryKeys.profile)).toBe(true);
  });

  it.each([
    ["only the first name", { firstName: "Ankita" }],
    ["only the last name", { lastName: "Rao" }],
    ["both", { firstName: "Ankita", lastName: "Rao" }],
  ])("does so when %s is sent", async (_name, body) => {
    api.mockResolvedValue(SAVED);
    const { result, client } = setup();

    await act(() => result.current.mutateAsync(body));

    expect(outOfDate(client, accountQueryKeys.me)).toBe(true);
  });

  it("leaves them alone when only the speaker content changed (no name sent)", async () => {
    api.mockResolvedValue(SAVED);
    const { result, client } = setup();

    await act(() => result.current.mutateAsync({ company: "NewCo" }));

    expect(outOfDate(client, accountQueryKeys.me)).toBe(false);
    expect(outOfDate(client, accountQueryKeys.profile)).toBe(false);
  });

  it("still shows the saved profile on the speaker's own form, as before", async () => {
    api.mockResolvedValue(SAVED);
    const { result, client } = setup();

    await act(() => result.current.mutateAsync({ firstName: "Ankita" }));

    expect(client.getQueryData(speakerQueryKeys.own)).toEqual(SAVED);
  });

  it("changes nothing anywhere when the save fails", async () => {
    api.mockRejectedValue(new ApiError(503, "CMS_UNAVAILABLE", "down"));
    const { result, client } = setup();

    await act(async () => {
      await result.current.mutateAsync({ firstName: "Ankita" }).catch(() => {});
    });

    expect(outOfDate(client, accountQueryKeys.me)).toBe(false);
    expect(outOfDate(client, accountQueryKeys.profile)).toBe(false);
    expect(client.getQueryData(speakerQueryKeys.own)).toBeUndefined();
  });
});
