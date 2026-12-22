/** @jest-environment jsdom */
import { TEST_PROFILE, VALID_PASSWORD } from "../../__fixtures__/profile";
import {
  avatarResponseSchema,
  changePasswordBodySchema,
  changePasswordFormSchema,
  changePasswordResponseSchema,
  profileFormSchema,
  profileResponseSchema,
  updateProfileBodySchema,
} from "../profile.schemas";

function messages(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  return (
    result.error?.issues.map((i) => `${String(i.path[0])}: ${i.message}`) ?? []
  );
}

// The contact details left empty: they are optional.
const noContact = { phone: "", city: "", postalCode: "" };

describe("profileFormSchema", () => {
  it("trims every field", () => {
    const result = profileFormSchema.parse({
      firstName: "  Ananya ",
      lastName: " Rao  ",
      phone: " +919876543210 ",
      city: "  Pune ",
      postalCode: " 411001  ",
    });
    expect(result).toEqual({
      firstName: "Ananya",
      lastName: "Rao",
      phone: "+919876543210",
      city: "Pune",
      postalCode: "411001",
    });
  });

  it("requires both names, and a blank name counts as empty", () => {
    const result = profileFormSchema.safeParse({
      firstName: "   ",
      lastName: "",
      ...noContact,
    });
    expect(messages(result)).toEqual([
      "firstName: First name is required",
      "lastName: Last name is required",
    ]);
  });

  it("limits a name to 100 characters", () => {
    const result = profileFormSchema.safeParse({
      firstName: "a".repeat(101),
      lastName: "Rao",
      ...noContact,
    });
    expect(messages(result)).toEqual(["firstName: Use at most 100 characters"]);
  });

  it("lets the phone, city and postal code be empty", () => {
    expect(
      profileFormSchema.safeParse({
        firstName: "Ananya",
        lastName: "Rao",
        ...noContact,
      }).success,
    ).toBe(true);
  });

  it("checks the phone number (the signup rule) and the city and postal code lengths", () => {
    const result = profileFormSchema.safeParse({
      firstName: "Ananya",
      lastName: "Rao",
      phone: "not a number",
      city: "a".repeat(101),
      postalCode: "1".repeat(21),
    });
    expect(messages(result)).toEqual([
      expect.stringMatching(/^phone: .*valid phone number/),
      "city: Use at most 100 characters",
      "postalCode: Use at most 20 characters",
    ]);
  });
});

describe("profileFormSchema: the email address", () => {
  it("cannot be changed: an email value is dropped, so it never reaches a save", () => {
    const parsed = profileFormSchema.parse({
      firstName: "Ananya",
      lastName: "Rao",
      ...noContact,
      email: "someone.else@example.com",
    });

    expect(parsed).not.toHaveProperty("email");
  });
});

describe("updateProfileBodySchema", () => {
  it("accepts only the fields that are sent", () => {
    expect(updateProfileBodySchema.parse({ firstName: "Ananya" })).toEqual({
      firstName: "Ananya",
    });
  });

  it("trims, and turns an empty contact detail into null (clear it)", () => {
    expect(
      updateProfileBodySchema.parse({
        lastName: "  Rao ",
        phone: "",
        city: "   ",
        postalCode: null,
      }),
    ).toEqual({ lastName: "Rao", phone: null, city: null, postalCode: null });
  });

  it("keeps a valid contact detail", () => {
    expect(
      updateProfileBodySchema.parse({
        phone: " +919876543210 ",
        city: "Pune",
        postalCode: "411001",
      }),
    ).toEqual({ phone: "+919876543210", city: "Pune", postalCode: "411001" });
  });

  it("refuses a body with nothing to change", () => {
    const result = updateProfileBodySchema.safeParse({});
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      "Send at least one field to change",
    );
  });

  it("never clears a name: an empty one is refused", () => {
    expect(updateProfileBodySchema.safeParse({ firstName: " " }).success).toBe(
      false,
    );
    expect(updateProfileBodySchema.safeParse({ lastName: null }).success).toBe(
      false,
    );
  });

  it("applies the same limits as the form", () => {
    for (const body of [
      { firstName: "a".repeat(101) },
      { phone: "not a number" },
      { city: "a".repeat(101) },
      { postalCode: "1".repeat(21) },
    ]) {
      expect(updateProfileBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it.each(["email", "role", "status", "id", "userId", "passwordHash"])(
    "refuses a `%s` field: this body cannot change it (the email address is never editable)",
    (key) => {
      const result = updateProfileBodySchema.safeParse({
        firstName: "Ananya",
        [key]: "x",
      });
      expect(result.success).toBe(false);
    },
  );
});

describe("changePasswordFormSchema", () => {
  const valid = {
    currentPassword: "Old!Passw0rd",
    newPassword: VALID_PASSWORD,
    confirmPassword: VALID_PASSWORD,
  };

  it("accepts a strong new password that is confirmed", () => {
    expect(changePasswordFormSchema.safeParse(valid).success).toBe(true);
  });

  it("requires the current password and the confirmation", () => {
    const result = changePasswordFormSchema.safeParse({
      currentPassword: "",
      newPassword: VALID_PASSWORD,
      confirmPassword: "",
    });
    expect(messages(result)).toEqual(
      expect.arrayContaining([
        "currentPassword: Enter your current password",
        "confirmPassword: Confirm your new password",
      ]),
    );
  });

  it("applies the shared password policy to the new password", () => {
    const result = changePasswordFormSchema.safeParse({
      ...valid,
      newPassword: "short",
      confirmPassword: "short",
    });
    expect(result.success).toBe(false);
    expect(
      messages(result).some((m) => m.startsWith("newPassword: Password must")),
    ).toBe(true);
  });

  it("rejects a confirmation that does not match", () => {
    const result = changePasswordFormSchema.safeParse({
      ...valid,
      confirmPassword: `${VALID_PASSWORD}x`,
    });
    expect(messages(result)).toEqual([
      "confirmPassword: Passwords do not match",
    ]);
  });

  it("rejects a new password equal to the current one", () => {
    const result = changePasswordFormSchema.safeParse({
      ...valid,
      currentPassword: VALID_PASSWORD,
    });
    expect(messages(result)).toEqual([
      "newPassword: Choose a password that is different from the current one",
    ]);
  });
});

describe("changePasswordBodySchema", () => {
  const valid = {
    currentPassword: "Old!Passw0rd",
    newPassword: VALID_PASSWORD,
    confirmPassword: VALID_PASSWORD,
  };

  it("is the same rule as the form: one definition, so they cannot drift", () => {
    expect(changePasswordBodySchema).toBe(changePasswordFormSchema);
  });

  it("accepts a strong new password that is confirmed and different from the current one", () => {
    expect(changePasswordBodySchema.safeParse(valid).success).toBe(true);
  });

  it("drops a field it does not know (a user id cannot choose whose password changes)", () => {
    const parsed = changePasswordBodySchema.parse({
      ...valid,
      userId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    });

    expect(parsed).toEqual(valid);
  });

  it("refuses a missing field", () => {
    for (const key of Object.keys(valid)) {
      const without = Object.fromEntries(
        Object.entries(valid).filter(([name]) => name !== key),
      );
      expect(changePasswordBodySchema.safeParse(without).success).toBe(false);
    }
  });
});

describe("avatarResponseSchema", () => {
  it("accepts a photo URL, or null for no photo", () => {
    expect(
      avatarResponseSchema.parse({
        avatarUrl: "https://res.cloudinary.com/demo/image/upload/x",
      }),
    ).toEqual({ avatarUrl: "https://res.cloudinary.com/demo/image/upload/x" });
    expect(avatarResponseSchema.parse({ avatarUrl: null })).toEqual({
      avatarUrl: null,
    });
  });

  it("refuses a missing field, and drops anything else (a public id cannot leak)", () => {
    expect(avatarResponseSchema.safeParse({}).success).toBe(false);
    expect(
      avatarResponseSchema.parse({
        avatarUrl: null,
        avatarPublicId: "event-sphere/avatars/abc",
      }),
    ).toEqual({ avatarUrl: null });
  });
});

describe("changePasswordResponseSchema", () => {
  it("accepts a count of other sign-ins ended, zero or more", () => {
    expect(
      changePasswordResponseSchema.parse({ otherSessionsSignedOut: 0 }),
    ).toEqual({ otherSessionsSignedOut: 0 });
    expect(
      changePasswordResponseSchema.safeParse({ otherSessionsSignedOut: 3 })
        .success,
    ).toBe(true);
  });

  it("refuses a negative or fractional count, and drops anything else", () => {
    expect(
      changePasswordResponseSchema.safeParse({ otherSessionsSignedOut: -1 })
        .success,
    ).toBe(false);
    expect(
      changePasswordResponseSchema.safeParse({ otherSessionsSignedOut: 1.5 })
        .success,
    ).toBe(false);
    expect(
      changePasswordResponseSchema.parse({
        otherSessionsSignedOut: 1,
        passwordHash: "secret",
      }),
    ).toEqual({ otherSessionsSignedOut: 1 });
  });
});

describe("profileResponseSchema", () => {
  it("accepts a full profile", () => {
    expect(profileResponseSchema.parse(TEST_PROFILE)).toEqual(TEST_PROFILE);
  });

  it("accepts an account with no profile details (all four null)", () => {
    const bare = {
      ...TEST_PROFILE,
      phone: null,
      city: null,
      postalCode: null,
      avatarUrl: null,
    };
    expect(profileResponseSchema.safeParse(bare).success).toBe(true);
  });

  it("drops fields it does not know, so nothing else can leak", () => {
    const parsed = profileResponseSchema.parse({
      ...TEST_PROFILE,
      passwordHash: "$argon2id$secret",
      stripeCustomerId: "cus_123",
    });

    expect(parsed).not.toHaveProperty("passwordHash");
    expect(parsed).not.toHaveProperty("stripeCustomerId");
  });

  it("refuses an unknown role or a missing field", () => {
    expect(
      profileResponseSchema.safeParse({ ...TEST_PROFILE, role: "guest" })
        .success,
    ).toBe(false);
    expect(
      profileResponseSchema.safeParse({ ...TEST_PROFILE, phone: undefined })
        .success,
    ).toBe(false);
  });
});
