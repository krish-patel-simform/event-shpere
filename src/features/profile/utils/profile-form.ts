import type {
  ProfileDto,
  ProfileFormValues,
  UpdateProfileBody,
} from "../schemas/profile.schemas";

/** What the form starts with: the saved profile, with details never filled in as empty text. */
export function toProfileFormValues(profile: ProfileDto): ProfileFormValues {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    phone: profile.phone ?? "",
    city: profile.city ?? "",
    postalCode: profile.postalCode ?? "",
  };
}

/**
 * What the form sends: the checked values, with an empty contact detail as null (= clear it).
 * No email, on purpose: it cannot be changed.
 */
export function toUpdateProfileBody(
  values: ProfileFormValues,
): UpdateProfileBody {
  return {
    firstName: values.firstName,
    lastName: values.lastName,
    phone: values.phone || null,
    city: values.city || null,
    postalCode: values.postalCode || null,
  };
}
