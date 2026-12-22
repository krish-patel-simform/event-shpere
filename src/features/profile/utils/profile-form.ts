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
 *
 * Phone, city and postal code are only sent when the person has them (`includePersonal`, an
 * attendee). For anyone else the form does not even show them, and the server would refuse them
 * (403), so they are left out of the body altogether.
 */
export function toUpdateProfileBody(
  values: ProfileFormValues,
  { includePersonal }: { includePersonal: boolean },
): UpdateProfileBody {
  const names = { firstName: values.firstName, lastName: values.lastName };
  if (!includePersonal) return names;
  return {
    ...names,
    phone: values.phone || null,
    city: values.city || null,
    postalCode: values.postalCode || null,
  };
}
