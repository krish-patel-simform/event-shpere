import type { ProfileDetails } from "../types/profile";

// Only for tests: a made-up person, so a test cannot pass by reading real data by accident.
export const TEST_PROFILE: ProfileDetails = {
  firstName: "Meera",
  lastName: "Iyer",
  email: "meera.iyer@example.com",
  emailVerified: true,
  role: "organizer",
  // A number the phone rule accepts (the same rule as signup), so saving it unchanged is valid.
  phone: "+919876543210",
  city: "Pune",
  postalCode: "411001",
  avatarUrl: null,
};

export const VALID_PASSWORD = "Str0ng!Passw0rd";
