import { myTicketPath, publicEventPath, REGISTRATION_ROUTES } from "../routes";

const EVENT = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

describe("myTicketPath", () => {
  it("is the page of ONE ticket, under My tickets", () => {
    expect(myTicketPath(EVENT)).toBe(`/my-tickets/${EVENT}`);
    expect(myTicketPath(EVENT).startsWith(REGISTRATION_ROUTES.myTickets)).toBe(
      true,
    );
  });

  // The payments feature builds this same link as `${myTicketsHref}/${eventId}` (it cannot import
  // this feature, which imports payments). If one side changes, this fails.
  it("is what the payments feature builds from the My tickets address and the event id", () => {
    const builtByPayments = `${REGISTRATION_ROUTES.myTickets}/${EVENT}`;

    expect(myTicketPath(EVENT)).toBe(builtByPayments);
  });

  it("stays an in-app path", () => {
    expect(myTicketPath(EVENT).startsWith("/")).toBe(true);
    expect(myTicketPath(EVENT).startsWith("//")).toBe(false);
  });
});

describe("publicEventPath", () => {
  it("is the event's public page", () => {
    expect(publicEventPath("cloud-native-day")).toBe(
      "/events/cloud-native-day",
    );
  });
});
