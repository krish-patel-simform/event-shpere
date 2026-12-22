// Client-safe public API of the profile feature. Never export anything from ./server here.
export { MyProfile } from "./components/MyProfile";
export { ProfileSettings } from "./components/ProfileSettings";
export { AVATAR_MAX_BYTES, AVATAR_TYPES, type AvatarType } from "./constants";
export { PROFILE_ROUTES } from "./routes";
export {
  avatarResponseSchema,
  changePasswordBodySchema,
  changePasswordResponseSchema,
  profileResponseSchema,
  updateProfileBodySchema,
  type AvatarResponseDto,
  type ChangePasswordBody,
  type ChangePasswordResponseDto,
  type ProfileDto,
  type UpdateProfileBody,
} from "./schemas/profile.schemas";
