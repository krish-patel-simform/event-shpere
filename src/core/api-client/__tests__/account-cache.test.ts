import { QueryClient } from "@tanstack/react-query";
import { accountQueryKeys, invalidateAccountNames } from "../account-cache";

const OTHER_KEY = ["something", "else"] as const;

function setup() {
  const client = new QueryClient();
  client.setQueryData(accountQueryKeys.me, { name: "me" });
  client.setQueryData(accountQueryKeys.profile, { name: "profile" });
  client.setQueryData(OTHER_KEY, { name: "other" });
  return client;
}

const isOutOfDate = (client: QueryClient, key: readonly string[]) =>
  client.getQueryState(key)?.isInvalidated;

describe("accountQueryKeys", () => {
  it("names the signed-in user and the profile page's details", () => {
    expect(accountQueryKeys.me).toEqual(["auth", "me"]);
    expect(accountQueryKeys.profile).toEqual(["profile", "me"]);
  });
});

describe("invalidateAccountNames", () => {
  it("marks the top bar's user and the profile page's details as out of date", async () => {
    const client = setup();

    await invalidateAccountNames(client);

    expect(isOutOfDate(client, accountQueryKeys.me)).toBe(true);
    expect(isOutOfDate(client, accountQueryKeys.profile)).toBe(true);
  });

  it("leaves every other query alone", async () => {
    const client = setup();

    await invalidateAccountNames(client);

    expect(isOutOfDate(client, OTHER_KEY)).toBe(false);
  });
});
