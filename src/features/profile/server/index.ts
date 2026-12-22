// Server-only entry of the profile feature: what route handlers import.
import "server-only";

export {
  passwordChangeService,
  type PasswordChangeService,
} from "./password-change.service";
export { profileService, type ProfileService } from "./profile.service";
