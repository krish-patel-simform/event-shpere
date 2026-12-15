import type { AttendeeHomeData } from "../types/attendee-home";

// A brand-new account on each role's home screen: every list empty, every number zero. For tests
// of the empty states only; the screens' real sample data lives in utils/*.sample.ts.

export const EMPTY_ATTENDEE_HOME: AttendeeHomeData = {
  firstName: "Rahul",
  nextEvent: null,
  stats: {
    upcomingEvents: 0,
    sessionsBooked: 0,
    sessionsToRate: 0,
    pollsVoted: 0,
  },
  events: [],
  schedule: null,
  ratingPrompt: null,
  notifications: [],
};
