import {
  calendarStatusSchema,
  connectUrlSchema,
} from "../../schemas/calendar.schemas";
import {
  CALENDAR_EVENTS_SCOPE,
  createCalendarService,
  type CalendarServiceDeps,
} from "../calendar.service";

// Empty factories: the DB client, Redis, env and openid-client (ESM) are never loaded.
jest.mock("../calendar.repository", () => ({}));
jest.mock("../oauth-state.store", () => ({}));
jest.mock("../google-oauth.client", () => ({}));
jest.mock("../token-crypto", () => ({}));
jest.mock("../sync-lock.store", () => ({}));
jest.mock("../../../agenda/server", () => ({}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const userId = "11111111-1111-4111-8111-111111111111";
const otherUserId = "22222222-2222-4222-8222-222222222222";
const actor = { id: userId };

const OK_SCOPE = `openid email ${CALENDAR_EVENTS_SCOPE}`;

function setup() {
  const repo = {
    transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) =>
      work({}),
    ),
    findConnection: jest.fn(),
    saveConnection: jest.fn(),
    deleteConnection: jest.fn(),
    deleteSyncedEvents: jest.fn(),
  };
  const stateStore = { save: jest.fn(), consume: jest.fn() };
  const google = {
    createChecks: jest.fn(() => ({
      state: "state-1",
      nonce: "nonce-1",
      codeVerifier: "verifier-1",
    })),
    buildUrl: jest.fn(
      async () => "https://accounts.google.com/o/oauth2/v2/auth?x=1",
    ),
    exchangeCode: jest.fn(),
    revoke: jest.fn(),
  };
  const crypto = {
    encrypt: jest.fn((plain: string) => `enc(${plain})`),
    decrypt: jest.fn((stored: string) => stored.replace(/^enc\((.*)\)$/, "$1")),
  };
  const service = createCalendarService({
    repository: repo,
    stateStore,
    google,
    crypto,
  } as unknown as CalendarServiceDeps);

  // The usual good case: a live attempt of this user, and a full grant from Google.
  stateStore.consume.mockResolvedValue({
    userId,
    nonce: "nonce-1",
    codeVerifier: "verifier-1",
  });
  google.exchangeCode.mockResolvedValue({
    refreshToken: "1//refresh",
    email: "riya@gmail.com",
    scope: OK_SCOPE,
  });
  return { service, repo, stateStore, google, crypto };
}

const callback = (query: string) => new URLSearchParams(query);

describe("calendarService.startConnect", () => {
  it("remembers the attempt for this user only, then answers the Google URL", async () => {
    const { service, stateStore, google } = setup();

    const result = await service.startConnect(actor);

    expect(stateStore.save).toHaveBeenCalledWith("state-1", {
      userId,
      nonce: "nonce-1",
      codeVerifier: "verifier-1",
    });
    expect(google.buildUrl).toHaveBeenCalledTimes(1);
    expect(connectUrlSchema.parse(result).url).toContain("accounts.google.com");
  });

  it("does not put the PKCE secret or nonce in the answer", async () => {
    const { service } = setup();
    const result = await service.startConnect(actor);
    expect(JSON.stringify(result)).not.toContain("verifier-1");
    expect(JSON.stringify(result)).not.toContain("nonce-1");
  });
});

describe("calendarService.completeConnect", () => {
  it("saves the connection with the refresh token locked, never raw", async () => {
    const { service, repo, google } = setup();

    const result = await service.completeConnect(
      callback("code=abc&state=state-1"),
    );

    expect(result).toBe("connected");
    expect(google.exchangeCode).toHaveBeenCalledWith(
      expect.any(URLSearchParams),
      { state: "state-1", nonce: "nonce-1", codeVerifier: "verifier-1" },
    );
    expect(repo.saveConnection).toHaveBeenCalledWith({
      userId,
      googleEmail: "riya@gmail.com",
      refreshTokenEncrypted: "enc(1//refresh)",
      scope: OK_SCOPE,
    });
  });

  it("answers denied when the person pressed Cancel, and still uses up the state", async () => {
    const { service, repo, stateStore, google } = setup();

    const result = await service.completeConnect(
      callback("error=access_denied&state=state-1"),
    );

    expect(result).toBe("denied");
    expect(stateStore.consume).toHaveBeenCalledWith("state-1");
    expect(google.exchangeCode).not.toHaveBeenCalled();
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("fails when there is no state, or the state is unknown, expired or already used", async () => {
    const { service, repo, stateStore, google } = setup();

    expect(await service.completeConnect(callback("code=abc"))).toBe("failed");

    stateStore.consume.mockResolvedValue(undefined);
    expect(
      await service.completeConnect(callback("code=abc&state=forged")),
    ).toBe("failed");

    expect(google.exchangeCode).not.toHaveBeenCalled();
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("needs no login: the connection goes to the user who started the attempt", async () => {
    const { service, repo, stateStore } = setup();
    // The login may have expired while the person was on Google's screen. The owner is the one
    // saved with the state, so that is who gets the connection, nobody else.
    stateStore.consume.mockResolvedValue({
      userId: otherUserId,
      nonce: "nonce-1",
      codeVerifier: "verifier-1",
    });

    const result = await service.completeConnect(
      callback("code=abc&state=state-1"),
    );

    expect(result).toBe("connected");
    expect(repo.saveConnection).toHaveBeenCalledTimes(1);
    expect(repo.saveConnection).toHaveBeenCalledWith(
      expect.objectContaining({ userId: otherUserId }),
    );
  });

  it("uses a state only once", async () => {
    const { service, repo, stateStore } = setup();
    stateStore.consume
      .mockResolvedValueOnce({
        userId,
        nonce: "nonce-1",
        codeVerifier: "verifier-1",
      })
      .mockResolvedValueOnce(undefined);

    expect(
      await service.completeConnect(callback("code=abc&state=state-1")),
    ).toBe("connected");
    expect(
      await service.completeConnect(callback("code=abc&state=state-1")),
    ).toBe("failed");
    expect(repo.saveConnection).toHaveBeenCalledTimes(1);
  });

  it("answers failed, never throws, when the attempt cannot be read (Redis down)", async () => {
    const { service, repo, stateStore, google } = setup();
    stateStore.consume.mockRejectedValue(new Error("redis down"));

    const result = await service.completeConnect(
      callback("code=abc&state=state-1"),
    );

    expect(result).toBe("failed");
    expect(google.exchangeCode).not.toHaveBeenCalled();
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("fails when Google sends no code", async () => {
    const { service, repo } = setup();
    const result = await service.completeConnect(callback("state=state-1"));
    expect(result).toBe("failed");
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("saves nothing when Google sends no refresh token or no email", async () => {
    const { service, repo, google } = setup();

    google.exchangeCode.mockResolvedValueOnce({
      refreshToken: undefined,
      email: "riya@gmail.com",
      scope: OK_SCOPE,
    });
    expect(
      await service.completeConnect(callback("code=a&state=state-1")),
    ).toBe("failed");

    google.exchangeCode.mockResolvedValueOnce({
      refreshToken: "1//refresh",
      email: undefined,
      scope: OK_SCOPE,
    });
    expect(
      await service.completeConnect(callback("code=a&state=state-1")),
    ).toBe("failed");

    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("answers no_calendar_access when the person unticked the calendar box", async () => {
    const { service, repo, google } = setup();
    google.exchangeCode.mockResolvedValue({
      refreshToken: "1//refresh",
      email: "riya@gmail.com",
      scope: "openid email",
    });

    const result = await service.completeConnect(
      callback("code=a&state=state-1"),
    );

    expect(result).toBe("no_calendar_access");
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });

  it("answers failed, never throws, when the code swap fails", async () => {
    const { service, repo, google } = setup();
    google.exchangeCode.mockRejectedValue(new Error("invalid_grant"));

    const result = await service.completeConnect(
      callback("code=a&state=state-1"),
    );

    expect(result).toBe("failed");
    expect(repo.saveConnection).not.toHaveBeenCalled();
  });
});

describe("calendarService.getStatus", () => {
  it("says not connected when there is no row", async () => {
    const { service, repo } = setup();
    repo.findConnection.mockResolvedValue(undefined);

    const status = await service.getStatus(actor);

    expect(calendarStatusSchema.parse(status)).toEqual({ connected: false });
    expect(repo.findConnection).toHaveBeenCalledWith(userId);
  });

  it("answers the email and settings, and no token of any kind", async () => {
    const { service, repo } = setup();
    repo.findConnection.mockResolvedValue({
      userId,
      googleEmail: "riya@gmail.com",
      refreshTokenEncrypted: "enc(1//refresh)",
      scope: OK_SCOPE,
      status: "needs_reconnect",
      autoSync: true,
      connectedAt: new Date("2026-12-08T10:00:00.000Z"),
    });

    const status = await service.getStatus(actor);

    expect(calendarStatusSchema.parse(status)).toEqual({
      connected: true,
      googleEmail: "riya@gmail.com",
      status: "needs_reconnect",
      autoSync: true,
      connectedAt: "2026-12-08T10:00:00.000Z",
    });
    expect(JSON.stringify(status)).not.toContain("refresh");
    expect(JSON.stringify(status)).not.toContain("enc(");
  });
});

describe("calendarService.disconnect", () => {
  const connection = { userId, refreshTokenEncrypted: "enc(1//refresh)" };

  it("tells Google to forget the unlocked token, then removes both tables' rows", async () => {
    const { service, repo, google } = setup();
    repo.findConnection.mockResolvedValue(connection);

    await service.disconnect(actor);

    expect(google.revoke).toHaveBeenCalledWith("1//refresh");
    expect(repo.deleteSyncedEvents).toHaveBeenCalledWith(userId, {});
    expect(repo.deleteConnection).toHaveBeenCalledWith(userId, {});
  });

  it("still removes the rows when Google cannot be reached or the token is dead", async () => {
    const { service, repo, google } = setup();
    repo.findConnection.mockResolvedValue(connection);
    google.revoke.mockRejectedValue(new Error("network"));

    await service.disconnect(actor);

    expect(repo.deleteConnection).toHaveBeenCalledWith(userId, {});
  });

  it("does nothing, and is not an error, when there is no connection", async () => {
    const { service, repo, google } = setup();
    repo.findConnection.mockResolvedValue(undefined);

    await service.disconnect(actor);

    expect(google.revoke).not.toHaveBeenCalled();
    expect(repo.transaction).not.toHaveBeenCalled();
  });
});
