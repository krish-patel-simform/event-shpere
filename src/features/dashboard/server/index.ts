// Server-only entry of the dashboard feature: what route handlers import.
import "server-only";

export {
  adminDashboardService,
  type AdminDashboardService,
} from "./admin-dashboard.service";
export {
  organizerDashboardService,
  type OrganizerDashboardService,
} from "./organizer-dashboard.service";
