import { resolveCurrentUser } from "@/src/core/auth/server/auth-session";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import { calendarService } from "@/src/features/calendar/server";
import {
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// What completeConnect decides (state, code swap, scopes) has its own service tests.
jest.mock("@/src/features/calendar/server", () => ({
  calendarService: { completeConnect: jest.fn() },
}));
jest.mock("@/src/features/agenda", () => ({
  AGENDA_ROUTES: { mine: "/my-agenda" },
}));
const service = jest.mocked(calendarService);

const PATH = "/api/google/callback";

const comeBack = (query: string, headers?: Record<string, string>) =>
  call(GET, "GET", PATH, { query, headers });

beforeEach(() => {
  resetRouteMocks();
  // The case that broke: the 15-minute login ran out while the person was on Google's screen.
  signInAs(null);
  service.completeConnect.mockResolvedValue("connected");
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/google/callback", () => {
  it("answers a redirect back to the agenda with the result, even with no login", async () => {
    const res = await comeBack("?code=abc&state=s1");

    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(
      "http://localhost/my-agenda?calendar=connected",
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("is public: nobody is looked up and no login is asked for", async () => {
    await comeBack("?code=abc&state=s1");

    expect(resolveCurrentUser).not.toHaveBeenCalled();
  });

  it("hands the service Google's query only, no user", async () => {
    await comeBack("?code=abc&state=s1&scope=openid");

    expect(service.completeConnect).toHaveBeenCalledTimes(1);
    const [params, ...rest] = service.completeConnect.mock.calls[0];
    expect(rest).toEqual([]);
    expect(params.get("code")).toBe("abc");
    expect(params.get("state")).toBe("s1");
  });

  it.each(["denied", "failed", "no_calendar_access"] as const)(
    "redirects with calendar=%s when the service says so",
    async (result) => {
      service.completeConnect.mockResolvedValue(result);

      const res = await comeBack("?error=access_denied&state=s1");

      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe(
        `http://localhost/my-agenda?calendar=${result}`,
      );
    },
  );

  it("never sends Google's own error text back to the page", async () => {
    service.completeConnect.mockResolvedValue("denied");

    const res = await comeBack(
      "?error=access_denied&error_description=secret-detail&state=s1",
    );

    expect(res.headers.get("Location")).not.toContain("secret-detail");
    expect(res.headers.get("Location")).not.toContain("access_denied");
  });

  it("counts the caller's IP against the auth-ip limit", async () => {
    await comeBack("?code=abc&state=s1", {
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
    });

    expect(assertRateLimit).toHaveBeenCalledWith("auth-ip", "203.0.113.7");
  });

  it("answers 429 when the IP limit is reached, and nothing is tried", async () => {
    rateLimited();

    const res = await comeBack("?code=abc&state=s1");

    expect(res.status).toBe(429);
    expect(service.completeConnect).not.toHaveBeenCalled();
  });
});
