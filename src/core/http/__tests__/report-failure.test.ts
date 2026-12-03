import { DrizzleQueryError } from "drizzle-orm";
import { reportFailure } from "../report-failure";

describe("reportFailure", () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("reports the label together with the safe description of the error", () => {
    reportFailure("[earnings] Stripe ledger failed:", new Error("boom"));

    expect(consoleError).toHaveBeenCalledTimes(1);
    const [label, description] = consoleError.mock.calls[0];
    expect(label).toBe("[earnings] Stripe ledger failed:");
    expect(description).toMatchObject({ name: "Error", message: "boom" });
  });

  it("never reports the raw error or the values of a failed query", () => {
    const email = "ankit@speaker.test";
    const error = new DrizzleQueryError(
      'insert into "users" ("email") values ($1)',
      [email],
      new Error("duplicate key"),
    );

    reportFailure("[x] failed:", error);

    const reported = JSON.stringify(consoleError.mock.calls[0]);
    expect(reported).not.toContain(email);
    expect(reported).not.toContain("insert into");
    expect(consoleError.mock.calls[0]).not.toContain(error);
  });

  it("says only that a non-Error value was thrown, without copying it", () => {
    reportFailure("[x] failed:", { token: "secret-value" });

    expect(JSON.stringify(consoleError.mock.calls[0])).not.toContain(
      "secret-value",
    );
  });
});
