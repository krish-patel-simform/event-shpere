import Stripe from "stripe";
import { ValidationError } from "../errors";
import { throwIfStaleCursor } from "../stale-cursor";

/** What the Stripe API answered for a cursor that does not exist (checked against the test API). */
const refusedCursor = (param: string, code = "resource_missing") =>
  new Stripe.errors.StripeInvalidRequestError({
    type: "invalid_request_error",
    code,
    param,
    message: "No such payout: 'po_x'",
  });

describe("throwIfStaleCursor", () => {
  it.each([
    ["starting_after", "after"],
    ["ending_before", "before"],
  ])(
    "turns a refused %s into a 400 that names the %s cursor",
    (param, field) => {
      let thrown: unknown;
      try {
        throwIfStaleCursor(refusedCursor(param));
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(ValidationError);
      expect(thrown).toMatchObject({ status: 400, details: { field } });
    },
  );

  it("lets a refused cursor through that is not a missing resource", () => {
    expect(() =>
      throwIfStaleCursor(refusedCursor("starting_after", "parameter_invalid")),
    ).not.toThrow();
  });

  it("lets a missing resource through that is not a cursor", () => {
    expect(() => throwIfStaleCursor(refusedCursor("payout"))).not.toThrow();
  });

  it.each([
    ["a plain error", new Error("stripe down")],
    [
      "a Stripe connection error",
      new Stripe.errors.StripeConnectionError({
        type: "api_error",
        message: "timeout",
      }),
    ],
    ["something that is not an Error", "boom"],
  ])("lets %s through to be reported", (_name, error) => {
    expect(() => throwIfStaleCursor(error)).not.toThrow();
  });
});
