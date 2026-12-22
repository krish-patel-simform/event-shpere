// Server-only entry of the profile feature: what route handlers import.
import "server-only";

export { avatarService, type AvatarService } from "./avatar.service";
export {
  passwordChangeService,
  type PasswordChangeService,
} from "./password-change.service";
export { profileService, type ProfileService } from "./profile.service";
