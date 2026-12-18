// Server-only entry of the announcements feature: what route handlers import (never the feature's
// own index.ts barrel, which is for the browser).
import "server-only";

export {
  announcementService,
  type AnnouncementService,
} from "./announcement.service";
