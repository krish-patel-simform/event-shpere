import {
  accountSetupData,
  CMS_TOKEN,
  cmsAccessData,
  deadLetterDetail,
  deadLetterListItem,
  deadLetterRecord,
  FAILED_AT,
  SETUP_TOKEN,
} from "../../__fixtures__/email-dead-letter";
import {
  emailDeadLetterDetailSchema,
  emailDeadLetterListItemSchema,
} from "../../schemas/email-dead-letter.schemas";
import {
  maskEmail,
  toEmailDeadLetterDetail,
  toEmailDeadLetterListItem,
} from "../email-dead-letter.dto";

describe("maskEmail", () => {
  it("keeps the first letter and the domain", () => {
    expect(maskEmail("olga@acme.test")).toBe("o***@acme.test");
  });

  it.each([undefined, "", "no-at-sign", "@acme.test", "olga@", "a@b@c"])(
    "answers 'unknown' for %p",
    (value) => {
      expect(maskEmail(value)).toBe("unknown");
    },
  );
});

describe("toEmailDeadLetterListItem", () => {
  it("maps a dead letter to the list row", () => {
    expect(toEmailDeadLetterListItem(deadLetterRecord())).toEqual(
      deadLetterListItem,
    );
  });

  it("answers what the response schema accepts", () => {
    expect(() =>
      emailDeadLetterListItemSchema.parse(
        toEmailDeadLetterListItem(deadLetterRecord()),
      ),
    ).not.toThrow();
  });

  it("shows the total attempts, so an admin sees an email that already failed a retry", () => {
    const item = toEmailDeadLetterListItem(
      deadLetterRecord("dead-42", {
        failure: { reason: "Still failing", attempts: 4, failedAt: FAILED_AT },
      }),
    );

    expect(item.attempts).toBe(4);
    expect(item.reason).toBe("Still failing");
  });

  it("answers an unknown recipient when the job data has no address", () => {
    const record = deadLetterRecord();
    record.envelope.original.data = { firstName: "Olga" };

    expect(toEmailDeadLetterListItem(record).recipient).toBe("unknown");
  });

  it("never carries the one-time link or the full address", () => {
    const json = JSON.stringify(toEmailDeadLetterListItem(deadLetterRecord()));

    expect(json).not.toContain(SETUP_TOKEN);
    expect(json).not.toContain("passwordSetupUrl");
    expect(json).not.toContain(accountSetupData.to);
  });
});

describe("toEmailDeadLetterDetail", () => {
  it("adds the first name and when an account-setup link stops working", () => {
    expect(toEmailDeadLetterDetail(deadLetterRecord())).toEqual(
      deadLetterDetail,
    );
    // Created 09:00, link valid 24 h.
    expect(deadLetterDetail.linkExpiresAt).toBe("2026-12-11T09:00:00.000Z");
  });

  it("answers what the response schema accepts", () => {
    expect(() =>
      emailDeadLetterDetailSchema.parse(
        toEmailDeadLetterDetail(deadLetterRecord()),
      ),
    ).not.toThrow();
  });

  it("has no link deadline for an email that is not an account-setup", () => {
    const record = deadLetterRecord("dead-43", {
      original: {
        name: "cms-access",
        data: cmsAccessData,
        jobId: "43",
        createdAt: Date.UTC(2026, 11, 10, 9, 0, 0),
      },
    });

    const detail = toEmailDeadLetterDetail(record);

    expect(detail.linkExpiresAt).toBeNull();
    expect(detail.type).toBe("cms-access");
  });

  it("has no link deadline when the job data is broken", () => {
    const record = deadLetterRecord();
    record.envelope.original.data = { to: "olga@acme.test" };

    expect(toEmailDeadLetterDetail(record).linkExpiresAt).toBeNull();
  });

  it("never carries a one-time link, for any email type", () => {
    const setup = JSON.stringify(toEmailDeadLetterDetail(deadLetterRecord()));
    const cms = JSON.stringify(
      toEmailDeadLetterDetail(
        deadLetterRecord("dead-43", {
          original: {
            name: "cms-access",
            data: cmsAccessData,
            jobId: "43",
            createdAt: Date.UTC(2026, 11, 10, 9, 0, 0),
          },
        }),
      ),
    );

    expect(setup).not.toContain(SETUP_TOKEN);
    expect(cms).not.toContain(CMS_TOKEN);
    expect(cms).not.toContain("registerUrl");
  });
});
