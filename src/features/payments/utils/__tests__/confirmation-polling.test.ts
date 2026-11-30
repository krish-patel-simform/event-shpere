import {
  GIVE_UP_AFTER_MS,
  isWaitSlow,
  POLL_EVERY_MS,
  pollDelayMs,
  SLOW_AFTER_MS,
} from "../confirmation-polling";

describe("pollDelayMs", () => {
  it("asks again every couple of seconds while the wait is young", () => {
    expect(pollDelayMs(0)).toBe(POLL_EVERY_MS);
    expect(pollDelayMs(GIVE_UP_AFTER_MS - 1)).toBe(POLL_EVERY_MS);
  });

  it("stops asking by itself once the wait is long enough", () => {
    expect(pollDelayMs(GIVE_UP_AFTER_MS)).toBe(false);
    expect(pollDelayMs(GIVE_UP_AFTER_MS * 10)).toBe(false);
  });

  it("gives up later than it starts calling the wait slow, so the buyer is told before the polling stops", () => {
    expect(SLOW_AFTER_MS).toBeLessThan(GIVE_UP_AFTER_MS);
  });
});

describe("isWaitSlow", () => {
  it("is false until the slow mark and true from it", () => {
    expect(isWaitSlow(0)).toBe(false);
    expect(isWaitSlow(SLOW_AFTER_MS - 1)).toBe(false);
    expect(isWaitSlow(SLOW_AFTER_MS)).toBe(true);
  });
});
