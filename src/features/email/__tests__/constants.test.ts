import { ACCOUNT_SETUP_TOKEN_TTL_HOURS } from "../../auth/constants";
import { EMAIL_DEAD_LETTER_RETENTION_MS } from "../constants";

describe("EMAIL_DEAD_LETTER_RETENTION_MS", () => {
  it("is not longer than the life of an account-setup link (a dead letter holds that link in plaintext)", () => {
    expect(EMAIL_DEAD_LETTER_RETENTION_MS).toBeLessThanOrEqual(
      ACCOUNT_SETUP_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );
  });
});
