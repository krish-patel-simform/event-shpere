import { TEST_PROFILE } from "../../__fixtures__/profile";
import { updateProfileBodySchema } from "../../schemas/profile.schemas";
import { toProfileFormValues, toUpdateProfileBody } from "../profile-form";

describe("toProfileFormValues", () => {
  it("starts the form with the saved profile", () => {
    expect(toProfileFormValues(TEST_PROFILE)).toEqual({
      firstName: TEST_PROFILE.firstName,
      lastName: TEST_PROFILE.lastName,
      phone: TEST_PROFILE.phone,
      city: TEST_PROFILE.city,
      postalCode: TEST_PROFILE.postalCode,
    });
  });

  it("shows details that were never filled in as empty text, not 'null'", () => {
    expect(
      toProfileFormValues({
        ...TEST_PROFILE,
        phone: null,
        city: null,
        postalCode: null,
      }),
    ).toMatchObject({ phone: "", city: "", postalCode: "" });
  });

  it("has no email: it is not a form field", () => {
    expect(toProfileFormValues(TEST_PROFILE)).not.toHaveProperty("email");
  });
});

describe("toUpdateProfileBody", () => {
  const values = {
    firstName: "Meera",
    lastName: "Iyer",
    phone: "+919876543210",
    city: "Pune",
    postalCode: "411001",
  };

  it("sends every field of the form", () => {
    expect(toUpdateProfileBody(values)).toEqual(values);
  });

  it("sends an empty contact detail as null, which clears it", () => {
    expect(
      toUpdateProfileBody({ ...values, phone: "", city: "", postalCode: "" }),
    ).toEqual({
      firstName: "Meera",
      lastName: "Iyer",
      phone: null,
      city: null,
      postalCode: null,
    });
  });

  it("makes a body the server's strict schema accepts, with no email", () => {
    const body = toUpdateProfileBody(values);

    expect(body).not.toHaveProperty("email");
    expect(updateProfileBodySchema.safeParse(body).success).toBe(true);
  });
});
