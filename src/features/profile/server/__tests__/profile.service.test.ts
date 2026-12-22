import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import {
  createProfileService,
  type ProfileServiceDeps,
} from "../profile.service";

// Empty factories: the database client and the speakers feature (CMS, email...) are never loaded.
jest.mock("../profile.repository", () => ({}));
jest.mock("../../../speakers/server", () => ({}));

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
  avatarPublicId: null as string | null,
};

const PUBLIC_ID = "event-sphere/avatars/0d3f6a52-6e61-4d3b-8b86-2f4f1b0a9c11";
const PHOTO_URL = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";

function setup(
  row: typeof found | null = found,
  saved = true,
  /** What findAvatarPublicId answers: an id, null (no photo) or undefined (no such user). */
  avatarPublicId: string | null | undefined = null,
) {
  const findByUserId = jest.fn().mockResolvedValue(row);
  const updateProfile = jest.fn().mockResolvedValue(saved);
  const findAvatarPublicId = jest.fn().mockResolvedValue(avatarPublicId);
  const avatarUrlFor = jest.fn((publicId: string) =>
    publicId === PUBLIC_ID ? PHOTO_URL : null,
  );
  // The CMS half of a speaker's rename; the calls are recorded in order with the repository's.
  const calls: string[] = [];
  const syncOwnNameToCms = jest.fn(async () => {
    calls.push("cms");
  });
  updateProfile.mockImplementation(async () => {
    calls.push("postgres");
    return saved;
  });
  const deps: ProfileServiceDeps = {
    profileRepository: { findByUserId, updateProfile, findAvatarPublicId },
    avatarUrlFor,
    speakers: { syncOwnNameToCms },
  };
  return {
    service: createProfileService(deps),
    findByUserId,
    updateProfile,
    findAvatarPublicId,
    avatarUrlFor,
    syncOwnNameToCms,
    calls,
  };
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
      avatarPublicId: null,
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

describe("profileService: the profile photo", () => {
  it("answers the photo as a URL built from the stored public id, never the id itself", async () => {
    const { service, avatarUrlFor } = setup({
      ...found,
      avatarPublicId: PUBLIC_ID,
    });

    const profile = await service.getMyProfile(userId);

    expect(avatarUrlFor).toHaveBeenCalledWith(PUBLIC_ID);
    expect(profile.avatarUrl).toBe(PHOTO_URL);
    expect(JSON.stringify(profile)).not.toContain(PUBLIC_ID);
  });

  it("builds no URL for a person without a photo", async () => {
    const { service, avatarUrlFor } = setup();

    await expect(service.getMyProfile(userId)).resolves.toMatchObject({
      avatarUrl: null,
    });
    expect(avatarUrlFor).not.toHaveBeenCalled();
  });

  it("answers no photo (not an error) when the URL cannot be built", async () => {
    const { service } = setup({
      ...found,
      avatarPublicId: "event-sphere/avatars/other",
    });

    await expect(service.getMyProfile(userId)).resolves.toMatchObject({
      avatarUrl: null,
    });
  });

  describe("getMyAvatarUrl (the top bar)", () => {
    it("reads only the photo of the given user and answers its URL", async () => {
      const { service, findAvatarPublicId, findByUserId } = setup(
        found,
        true,
        PUBLIC_ID,
      );

      await expect(service.getMyAvatarUrl(userId)).resolves.toBe(PHOTO_URL);
      expect(findAvatarPublicId).toHaveBeenCalledWith(userId);
      // Not the whole profile: no role or account join for a photo.
      expect(findByUserId).not.toHaveBeenCalled();
    });

    it("answers null for no photo, and for an account that is gone", async () => {
      await expect(
        setup(found, true, null).service.getMyAvatarUrl(userId),
      ).resolves.toBeNull();
      await expect(
        setup(found, true, undefined).service.getMyAvatarUrl(userId),
      ).resolves.toBeNull();
    });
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

  describe("a speaker's name is kept in step in the CMS", () => {
    it("sends the changed name to the CMS for this user, BEFORE it saves in Postgres", async () => {
      const { service, syncOwnNameToCms, calls } = setup();

      await service.updateMyProfile(userId, {
        firstName: "Anaya",
        lastName: "Rao",
      });

      expect(syncOwnNameToCms).toHaveBeenCalledTimes(1);
      expect(syncOwnNameToCms).toHaveBeenCalledWith(userId, {
        firstName: "Anaya",
        lastName: "Rao",
      });
      expect(calls).toEqual(["cms", "postgres"]);
    });

    it("hands over only the part of the name that was sent", async () => {
      const { service, syncOwnNameToCms } = setup();

      await service.updateMyProfile(userId, { lastName: "Rao" });

      expect(syncOwnNameToCms).toHaveBeenCalledWith(userId, {
        firstName: undefined,
        lastName: "Rao",
      });
    });

    it("does not go to the CMS when no name is being changed (only contact details)", async () => {
      const { service, syncOwnNameToCms, updateProfile } = setup();

      await service.updateMyProfile(userId, { city: "Mumbai" });

      expect(syncOwnNameToCms).not.toHaveBeenCalled();
      expect(updateProfile).toHaveBeenCalledTimes(1);
    });

    it("stops before Postgres when the CMS cannot be reached: nothing changes anywhere", async () => {
      const { service, syncOwnNameToCms, updateProfile, findByUserId } =
        setup();
      const down = new ServiceUnavailableError(
        "CMS_UNAVAILABLE",
        "The content service is not available",
      );
      syncOwnNameToCms.mockRejectedValue(down);

      await expect(
        service.updateMyProfile(userId, { firstName: "Anaya" }),
      ).rejects.toBe(down);

      expect(updateProfile).not.toHaveBeenCalled();
      expect(findByUserId).not.toHaveBeenCalled();
    });

    it("saves in Postgres after the CMS even when nothing needed sending (not a speaker)", async () => {
      // The speakers feature answers quietly for someone who is not a speaker.
      const { service, syncOwnNameToCms, updateProfile } = setup();
      syncOwnNameToCms.mockResolvedValue(undefined);

      await service.updateMyProfile(userId, { firstName: "Anaya" });

      expect(updateProfile).toHaveBeenCalledTimes(1);
    });

    it("can be sent again after a Postgres failure: the same call, safe to repeat", async () => {
      const { service, syncOwnNameToCms, updateProfile } = setup();
      updateProfile.mockRejectedValueOnce(new Error("database is down"));

      await expect(
        service.updateMyProfile(userId, { firstName: "Anaya" }),
      ).rejects.toThrow("database is down");
      await expect(
        service.updateMyProfile(userId, { firstName: "Anaya" }),
      ).resolves.toBeDefined();

      expect(syncOwnNameToCms).toHaveBeenCalledTimes(2);
    });
  });
});
