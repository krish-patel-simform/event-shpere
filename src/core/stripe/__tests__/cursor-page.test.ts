import Stripe from "stripe";
import { ServiceUnavailableError, ValidationError } from "../../http/errors";
import { cursorPageMeta, readStripePage } from "../cursor-page";

const rows = (...ids: string[]) => ids.map((id) => ({ id }));
const query = (over: { after?: string; before?: string } = {}) => ({
  pageSize: 10,
  ...over,
});

describe("cursorPageMeta", () => {
  it("on the newest page has a next page when Stripe says there is more, and no previous one", () => {
    expect(cursorPageMeta(rows("a", "b"), true, query())).toEqual({
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      // The page's last row takes you to the older rows, its first to the newer ones.
      nextCursor: "b",
      previousCursor: "a",
    });
  });

  it("on the newest page has no next page when Stripe has no more", () => {
    expect(cursorPageMeta(rows("a"), false, query())).toMatchObject({
      hasNext: false,
      hasPrevious: false,
    });
  });

  it("with `after` (the next page) has a previous page, and a next one only if Stripe says so", () => {
    expect(
      cursorPageMeta(rows("c"), false, query({ after: "b" })),
    ).toMatchObject({ hasPrevious: true, hasNext: false });
    expect(
      cursorPageMeta(rows("c"), true, query({ after: "b" })),
    ).toMatchObject({ hasPrevious: true, hasNext: true });
  });

  it("with `after` has no previous page when the page came back empty", () => {
    expect(cursorPageMeta([], false, query({ after: "b" }))).toMatchObject({
      hasPrevious: false,
      hasNext: false,
    });
  });

  it("with `before` (the previous page) always has a next page, the one we came from, and a previous one only if Stripe says so", () => {
    expect(
      cursorPageMeta(rows("a", "b"), false, query({ before: "c" })),
    ).toMatchObject({ hasNext: true, hasPrevious: false });
    expect(
      cursorPageMeta(rows("b"), true, query({ before: "c" })),
    ).toMatchObject({ hasNext: true, hasPrevious: true });
  });

  it("gives null cursors and no pages after `before` when the page came back empty", () => {
    // The cursor row is gone, or it was already the newest: nothing to go back to.
    expect(cursorPageMeta([], false, query({ before: "c" }))).toEqual({
      pageSize: 10,
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
    });
  });

  it("gives null cursors on an empty newest page", () => {
    expect(cursorPageMeta([], false, query())).toMatchObject({
      nextCursor: null,
      previousCursor: null,
    });
  });

  it("repeats the page size it was asked for", () => {
    expect(cursorPageMeta(rows("a"), false, { pageSize: 25 }).pageSize).toBe(
      25,
    );
  });
});

describe("readStripePage", () => {
  let consoleError: jest.SpyInstance;
  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it("returns what the read returned", async () => {
    await expect(
      readStripePage(() => Promise.resolve({ lines: [] }), "[test] failed:"),
    ).resolves.toEqual({ lines: [] });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("answers 503, not an empty list, when Stripe does not answer, and reports it", async () => {
    const error = await readStripePage(
      () => Promise.reject(new Error("stripe down")),
      "[test] Stripe ledger failed:",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect(error).toMatchObject({ code: "STRIPE_UNAVAILABLE" });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0]?.[0]).toBe(
      "[test] Stripe ledger failed:",
    );
  });

  it("reports a description only, never a raw thrown value that may hold user data", async () => {
    // Not an Error: `describeError` says only that something was thrown, and drops its content.
    const thrown = { email: "jane@example.com", card: "4242424242424242" };
    await readStripePage(() => Promise.reject(thrown), "[test] failed:").catch(
      () => undefined,
    );

    const reported = JSON.stringify(consoleError.mock.calls);
    expect(reported).toContain("NonErrorThrown");
    expect(reported).not.toContain("jane@example.com");
    expect(reported).not.toContain("4242424242424242");
  });

  it("answers 400, not 503, and reports nothing, when Stripe refuses the cursor", async () => {
    const error = await readStripePage(
      () =>
        Promise.reject(
          new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            code: "resource_missing",
            param: "ending_before",
            message: "No such balance transaction: 'txn_x'",
          }),
        ),
      "[test] failed:",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ status: 400, details: { field: "before" } });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
