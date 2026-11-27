import { PUBLIC_EVENT_PAGES_KEY, REGISTRATIONS_KEY } from "../../../payments";
import {
  PUBLIC_EVENT_DETAILS_KEY,
  registrationQueryKeys,
} from "../registration-cache";

jest.mock("server-only", () => ({}));
// The payments page code is not run here, only its two key constants are read.
jest.mock("@stripe/react-stripe-js", () => ({}));
jest.mock("@/src/features/auth", () => ({}));

// After a payment ends, the payments feature tells these two groups of cached data to read
// themselves again. It cannot import the keys (this feature imports payments, never the reverse),
// so it repeats them; this test is what keeps the copies true.
describe("what a payment refreshes", () => {
  it("is the whole registrations cache: My tickets and the buyer's standing in an event", () => {
    expect([...REGISTRATIONS_KEY]).toEqual([...registrationQueryKeys.all]);
  });

  it("is every public event page (seats left)", () => {
    expect([...PUBLIC_EVENT_PAGES_KEY]).toEqual([...PUBLIC_EVENT_DETAILS_KEY]);
  });
});
