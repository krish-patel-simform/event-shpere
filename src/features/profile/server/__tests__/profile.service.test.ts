import { NotFoundError } from "../../../../core/http/errors";
import {
  createProfileService,
  type ProfileServiceDeps,
} from "../profile.service";

// Empty factory: the database client is never loaded.
jest.mock("../profile.repository", () => ({}));

const userId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

const found = {
  firstName: "Meera",
  lastName: "Iyer",
  email: "meera.iyer@example.com",
  emailVerifiedAt: new Date("2026-10-20T09:21:00.000Z") as Date | null,
  role: "organizer" as "organizer" | null,
  phone: "+91 98765 43210" as string | null,
  city: "Pune" as string | null,
  postalCode: "411001" as string | null,
  avatarUrl: null as string | null,
};

function setup(row: typeof found | null = found, saved = true) {
  const findByUserId = jest.fn().mockResolvedValue(row);
  const updateProfile = jest.fn().mockResolvedValue(saved);
  const deps: ProfileServiceDeps = {
    profileRepository: { findByUserId, updateProfile },
  };
  return { service: createProfileService(deps), findByUserId, updateProfile };
}

describe("profileService.getMyProfile", () => {
  it("reads the given user's row and answers it as the profile DTO", async () => {
    const { service, findByUserId } = setup();

    const profile = await service.getMyProfile(userId);

    expect(findByUserId).toHaveBeenCalledTimes(1);
    expect(findByUserId).toHaveBeenCalledWith(userId);
    expect(profile).toEqual({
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
  });

  it("answers nulls, not an error, for an account with no user_profiles row", async () => {
    const { service } = setup({
      ...found,
      phone: null,
      city: null,
      postalCode: null,
      avatarUrl: null,
    });

    await expect(service.getMyProfile(userId)).resolves.toMatchObject({
      phone: null,
      city: null,
      postalCode: null,
      avatarUrl: null,
    });
  });

  it("says an account whose email is not verified is not verified", async () => {
    const { service } = setup({ ...found, emailVerifiedAt: null });

    await expect(service.getMyProfile(userId)).resolves.toMatchObject({
      emailVerified: false,
    });
  });

  it("is a 404 when the account is gone", async () => {
    const { service } = setup(null);

    await expect(service.getMyProfile(userId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("is a 404 for an account with no role (it can never hold a session)", async () => {
    const { service } = setup({ ...found, role: null });

    await expect(service.getMyProfile(userId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("profileService.updateMyProfile", () => {
  it("saves the names and the contact details for the given user, then answers the saved profile", async () => {
    const { service, updateProfile, findByUserId } = setup({
      ...found,
      firstName: "Anaya",
      city: "Mumbai",
    });

    const profile = await service.updateMyProfile(userId, {
      firstName: "Anaya",
      phone: null,
      city: "Mumbai",
    });

    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(updateProfile).toHaveBeenCalledWith(userId, {
      account: { firstName: "Anaya", lastName: undefined },
      details: { phone: null, city: "Mumbai", postalCode: undefined },
    });
    // Read again after the save, so the answer is what is stored.
    expect(findByUserId).toHaveBeenCalledWith(userId);
    expect(profile).toMatchObject({ firstName: "Anaya", city: "Mumbai" });
  });

  it("only ever writes the account and contact fields: there is no way to pass an email, role or status", async () => {
    const { service, updateProfile } = setup();

    await service.updateMyProfile(userId, {
      firstName: "Meera",
      // Even a stray key that got past the schema must not reach the repository.
      ...({
        email: "someone.else@example.com",
        role: "admin",
        status: "active",
      } as object),
    });

    const [, changes] = updateProfile.mock.calls[0];
    expect(Object.keys(changes).sort()).toEqual(["account", "details"]);
    expect(Object.keys(changes.account).sort()).toEqual([
      "firstName",
      "lastName",
    ]);
    expect(Object.keys(changes.details).sort()).toEqual([
      "city",
      "phone",
      "postalCode",
    ]);
  });

  it("is a 404 when the account is gone, and reads nothing back", async () => {
    const { service, findByUserId } = setup(found, false);

    await expect(
      service.updateMyProfile(userId, { firstName: "Meera" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(findByUserId).not.toHaveBeenCalled();
  });
});
