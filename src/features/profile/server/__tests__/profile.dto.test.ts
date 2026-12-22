import { profileResponseSchema } from "../../schemas/profile.schemas";
import { toProfileDto, type ProfileRow } from "../profile.dto";

const PUBLIC_ID = "event-sphere/avatars/0d3f6a52-6e61-4d3b-8b86-2f4f1b0a9c11";
const URL = "https://res.cloudinary.com/demo/image/upload/c_fill/x";

const row: ProfileRow = {
  firstName: "Meera",
  lastName: "Iyer",
  email: "meera.iyer@example.com",
  emailVerifiedAt: new Date("2026-10-20T09:21:00.000Z"),
  role: "organizer",
  phone: "+91 98765 43210",
  city: "Pune",
  postalCode: "411001",
  avatarPublicId: null,
};

describe("toProfileDto", () => {
  it("answers exactly the profile fields, and fits the response schema", () => {
    const dto = toProfileDto(row, null);

    expect(dto).toEqual({
      firstName: "Meera",
      lastName: "Iyer",
      email: "meera.iyer@example.com",
      emailVerified: true,
      role: "organizer",
      phone: "+91 98765 43210",
      city: "Pune",
      postalCode: "411001",
      avatarUrl: null,
    });
    expect(profileResponseSchema.safeParse(dto).success).toBe(true);
  });

  it("answers the photo as the URL it is given, and never the public id behind it", () => {
    const dto = toProfileDto({ ...row, avatarPublicId: PUBLIC_ID }, URL);

    expect(dto.avatarUrl).toBe(URL);
    expect(dto).not.toHaveProperty("avatarPublicId");
    expect(JSON.stringify(dto)).not.toContain(PUBLIC_ID);
  });

  it("turns the verified time into yes/no: no time means not verified", () => {
    expect(
      toProfileDto({ ...row, emailVerifiedAt: null }, null).emailVerified,
    ).toBe(false);
  });

  it("never passes on a column the query happened to select (password hash, Stripe id)", () => {
    const dto = toProfileDto(
      {
        ...row,
        passwordHash: "$argon2id$secret",
        stripeCustomerId: "cus_123",
      } as ProfileRow,
      null,
    );

    expect(dto).not.toHaveProperty("passwordHash");
    expect(dto).not.toHaveProperty("stripeCustomerId");
    expect(dto).not.toHaveProperty("emailVerifiedAt");
  });
});
