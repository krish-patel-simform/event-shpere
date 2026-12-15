import { deadLetterEnvelope } from "../../__fixtures__/email-dead-letter";
import {
  emailDeadLetterEnvelopeSchema,
  emailDeadLetterParamSchema,
  getEmailDeadLettersQuerySchema,
  retryEmailDeadLetterResponseSchema,
} from "../email-dead-letter.schemas";

describe("emailDeadLetterParamSchema", () => {
  it.each(["dead-42", "dead-cms-access-0b7c2d1e", "retry-42", "A_b-1"])(
    "accepts the job id %p",
    (jobId) => {
      expect(emailDeadLetterParamSchema.safeParse({ jobId }).success).toBe(
        true,
      );
    },
  );

  // BullMQ ids cannot contain ":" and Redis key characters must never reach the queue.
  it.each(["", "a:b", "has space", "../x", "a/b", "a*", "a".repeat(201)])(
    "refuses the job id %p",
    (jobId) => {
      expect(emailDeadLetterParamSchema.safeParse({ jobId }).success).toBe(
        false,
      );
    },
  );
});

describe("getEmailDeadLettersQuerySchema", () => {
  it("defaults to page 1 with 10 per page", () => {
    expect(getEmailDeadLettersQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 10,
    });
  });

  it("reads the numbers from the query string", () => {
    expect(
      getEmailDeadLettersQuerySchema.parse({ page: "2", pageSize: "50" }),
    ).toEqual({ page: 2, pageSize: 50 });
  });

  it.each([
    { page: "0" },
    { pageSize: "0" },
    { pageSize: "51" },
    { page: "1.5" },
  ])("refuses %p", (query) => {
    expect(getEmailDeadLettersQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("emailDeadLetterEnvelopeSchema", () => {
  it("accepts what the worker stores", () => {
    expect(
      emailDeadLetterEnvelopeSchema.safeParse(deadLetterEnvelope()).success,
    ).toBe(true);
  });

  it("refuses a job without the failure info", () => {
    const { original } = deadLetterEnvelope();

    expect(emailDeadLetterEnvelopeSchema.safeParse({ original }).success).toBe(
      false,
    );
  });

  it("refuses data that is not an envelope at all", () => {
    expect(
      emailDeadLetterEnvelopeSchema.safeParse({ to: "olga@acme.test" }).success,
    ).toBe(false);
  });
});

describe("retryEmailDeadLetterResponseSchema", () => {
  it("only says 'retrying': the answer never claims the email was sent", () => {
    expect(
      retryEmailDeadLetterResponseSchema.safeParse({
        id: "dead-42",
        status: "sent",
      }).success,
    ).toBe(false);
  });
});
