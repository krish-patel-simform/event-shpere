import { QueryClient } from "@tanstack/react-query";
import { invalidateSpeakerPages } from "../speaker-cache";
import { speakerQueryKeys } from "../useGetSpeakerList";

describe("invalidateSpeakerPages", () => {
  it("marks the directory, a speaker's page, their sessions and their own edit form as out of date", async () => {
    const client = new QueryClient();
    const keys = [
      speakerQueryKeys.list({ pageSize: 5 } as never),
      speakerQueryKeys.detail("ananya-rao"),
      speakerQueryKeys.sessions("ananya-rao", {} as never),
      speakerQueryKeys.own,
    ];
    for (const key of keys) client.setQueryData(key, {});

    await invalidateSpeakerPages(client);

    for (const key of keys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it("leaves other features' queries alone", async () => {
    const client = new QueryClient();
    client.setQueryData(["events", "list"], {});
    client.setQueryData(["auth", "me"], {});

    await invalidateSpeakerPages(client);

    expect(client.getQueryState(["events", "list"])?.isInvalidated).toBe(false);
    expect(client.getQueryState(["auth", "me"])?.isInvalidated).toBe(false);
  });
});
