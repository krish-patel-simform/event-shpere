import { deadLetterErrorCodes } from "../../schemas/notification-job.schema";
import {
  failureChannelLabel,
  failureReason,
  failureTypeLabel,
} from "../notification-failure-display";

describe("failureReason", () => {
  it.each(deadLetterErrorCodes)(
    "has a label and a hint for %s, so no code is ever shown raw",
    (code) => {
      const { label, hint } = failureReason(code);

      expect(label.length).toBeGreaterThan(0);
      expect(hint.length).toBeGreaterThan(0);
      expect(label).not.toBe(code);
    },
  );

  it("tells the admin a refused push will fail again until the keys are fixed", () => {
    expect(failureReason("PUSH_REJECTED").hint).toMatch(/VAPID/);
    expect(failureReason("PUSH_REJECTED").hint).toMatch(/fails again/);
  });
});

describe("failureTypeLabel and failureChannelLabel", () => {
  it("names a type, and a deleted notification", () => {
    expect(failureTypeLabel("poll_opened")).toBe("Poll opened");
    expect(failureTypeLabel(null)).toBe("Deleted notification");
  });

  it("names the channels", () => {
    expect(failureChannelLabel("in_app")).toBe("In-app");
    expect(failureChannelLabel("push")).toBe("Push");
  });
});
