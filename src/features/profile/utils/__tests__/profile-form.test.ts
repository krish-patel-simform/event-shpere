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

  const attendee = { includePersonal: true };
  const someoneElse = { includePersonal: false };

  it("sends every field of the form to an attendee", () => {
    expect(toUpdateProfileBody(values, attendee)).toEqual(values);
  });

  it("sends an empty contact detail as null, which clears it", () => {
    expect(
      toUpdateProfileBody(
        { ...values, phone: "", city: "", postalCode: "" },
        attendee,
      ),
    ).toEqual({
      firstName: "Meera",
      lastName: "Iyer",
      phone: null,
      city: null,
      postalCode: null,
    });
  });

  it("sends only the names for anyone who has no personal details (the server would refuse the rest)", () => {
    const body = toUpdateProfileBody(values, someoneElse);

    expect(body).toEqual({ firstName: "Meera", lastName: "Iyer" });
    expect(body).not.toHaveProperty("phone");
    expect(body).not.toHaveProperty("city");
    expect(body).not.toHaveProperty("postalCode");
  });

  it("leaves the contact details out even when they are empty", () => {
    expect(
      toUpdateProfileBody(
        { ...values, phone: "", city: "", postalCode: "" },
        someoneElse,
      ),
    ).toEqual({ firstName: "Meera", lastName: "Iyer" });
  });

  it.each([attendee, someoneElse])(
    "makes a body the server's strict schema accepts, with no email (%j)",
    (options) => {
      const body = toUpdateProfileBody(values, options);

      expect(body).not.toHaveProperty("email");
      expect(updateProfileBodySchema.safeParse(body).success).toBe(true);
    },
  );
});
