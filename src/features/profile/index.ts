// Client-safe public API of the profile feature. Never export anything from ./server here.
export { MyProfile } from "./components/MyProfile";
export { ProfileSettings } from "./components/ProfileSettings";
export { PROFILE_ROUTES } from "./routes";
export {
  changePasswordBodySchema,
  changePasswordResponseSchema,
  profileResponseSchema,
  updateProfileBodySchema,
  type ChangePasswordBody,
  type ChangePasswordResponseDto,
  type ProfileDto,
  type UpdateProfileBody,
} from "./schemas/profile.schemas";
