// Server-only entry of the dashboard feature: what route handlers import.
import "server-only";

export {
  adminDashboardService,
  type AdminDashboardService,
} from "./admin-dashboard.service";
export {
  attendeeDashboardService,
  type AttendeeDashboardService,
} from "./attendee-dashboard.service";
export {
  organizerDashboardService,
  type OrganizerDashboardService,
} from "./organizer-dashboard.service";
export {
  speakerDashboardService,
  type SpeakerDashboardService,
} from "./speaker-dashboard.service";
