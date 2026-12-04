import { ApiError } from "../../../../core/api-client/base-api.service";
import { pollErrorMessage } from "../poll-errors";

const failure = (status: number, code: string, message = "From the server") =>
  new ApiError(status, code, message);

describe("pollErrorMessage", () => {
  it("explains the codes the polls API answers with", () => {
    expect(pollErrorMessage(failure(409, "POLL_ALREADY_OPEN"))).toMatch(
      /Close it first/,
    );
    expect(pollErrorMessage(failure(409, "POLL_NOT_DRAFT"))).toMatch(
      /can't be changed any more/,
    );
    expect(pollErrorMessage(failure(409, "POLL_NOT_OPEN"))).toBe(
      "This poll is not open.",
    );
    expect(pollErrorMessage(failure(409, "SESSION_CANCELLED"))).toMatch(
      /cancelled/,
    );
    expect(pollErrorMessage(failure(403, "REGISTRATION_REQUIRED"))).toMatch(
      /Book a seat/,
    );
    expect(pollErrorMessage(failure(409, "EVENT_NOT_PUBLISHED"))).toMatch(
      /Publish it before opening a poll/,
    );
    expect(pollErrorMessage(failure(409, "SESSION_NOT_SCHEDULED"))).toMatch(
      /Schedule it before opening a poll/,
    );
  });

  it("falls back to a sentence for a 403 or 404 it has no code for", () => {
    expect(pollErrorMessage(failure(403, "FORBIDDEN"))).toBe(
      "You can't do this in this session.",
    );
    expect(pollErrorMessage(failure(404, "NOT_FOUND"))).toBe(
      "We couldn't find this poll or session.",
    );
  });

  it("uses the server's message for anything else, such as no network", () => {
    expect(
      pollErrorMessage(
        failure(0, "NETWORK_ERROR", "Could not reach the server."),
      ),
    ).toBe("Could not reach the server.");
  });

  it("never shows the text of an error that did not come from the API", () => {
    expect(pollErrorMessage(new Error("TypeError: x is undefined"))).toBe(
      "Something went wrong. Try again.",
    );
  });
});
