import { locationText, toGoogleEvent } from "../google-event";

// The type of google-calendar.client is only imported as a type, so nothing heavy loads here.
const session = {
  id: "s1",
  title: "Opening keynote",
  eventTitle: "Tech Summit",
  type: "keynote" as const,
  mode: "in_person" as const,
  startsAt: "2026-12-10T10:00:00.000Z",
  endsAt: "2026-12-10T11:00:00.000Z",
  hall: "Hall A",
  speakers: ["Riya Shah", "Dev Patel"],
};

describe("toGoogleEvent", () => {
  it("fills the title, the UTC times and our private marker", () => {
    const event = toGoogleEvent(session, "Grand Hall, MG Road, Pune");

    expect(event.summary).toBe("Opening keynote");
    expect(event.start).toEqual({ dateTime: "2026-12-10T10:00:00.000Z" });
    expect(event.end).toEqual({ dateTime: "2026-12-10T11:00:00.000Z" });
    expect(event.extendedProperties).toEqual({
      private: { eventsphereSessionId: "s1" },
    });
  });

  it("puts the hall and the venue in the location", () => {
    expect(toGoogleEvent(session, "Grand Hall, MG Road, Pune").location).toBe(
      "Hall A, Grand Hall, MG Road, Pune",
    );
  });

  it("names the event, the kind of session and the speakers in the description", () => {
    expect(toGoogleEvent(session, null).description).toBe(
      "Tech Summit\nKeynote with Riya Shah, Dev Patel\nAdded from your EventSphere agenda",
    );
  });

  it("leaves out 'with' when there are no speakers", () => {
    expect(
      toGoogleEvent({ ...session, speakers: [] }, null).description,
    ).toContain("\nKeynote\n");
  });

  it("sends no location at all when the place is unknown", () => {
    const event = toGoogleEvent({ ...session, hall: null }, null);
    expect("location" in event).toBe(false);
  });
});

describe("locationText", () => {
  it("is Online for an online session, whatever the hall", () => {
    expect(locationText({ mode: "online", hall: "Hall A" }, "Venue")).toBe(
      "Online",
    );
  });

  it("uses what is known: only the hall, or only the venue", () => {
    expect(locationText({ mode: "in_person", hall: "Hall A" }, null)).toBe(
      "Hall A",
    );
    expect(locationText({ mode: "hybrid", hall: null }, "Venue")).toBe("Venue");
  });
});
