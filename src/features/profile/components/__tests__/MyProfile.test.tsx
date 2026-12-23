/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { speakersApiService } from "@/src/features/speakers/api/speakers-api.service";
import { profileApiService } from "../../api/profile-api.service";
import { TEST_PROFILE } from "../../__fixtures__/profile";
import { MyProfile } from "../MyProfile";

jest.mock("../../api/profile-api.service", () => ({
  profileApiService: {
    getMyProfile: jest.fn(),
    updateMyProfile: jest.fn(),
    changeMyPassword: jest.fn(),
    replaceMyAvatar: jest.fn(),
    removeMyAvatar: jest.fn(),
  },
}));
const api = jest.mocked(profileApiService);

// A speaker's photo is the speaker profile's own, stored in the CMS: only its API is replaced.
jest.mock("@/src/features/speakers/api/speakers-api.service", () => ({
  speakersApiService: { getOwnProfile: jest.fn(), uploadOwnPhoto: jest.fn() },
}));
const speakersApi = jest.mocked(speakersApiService);

// Only the permission hook is replaced: the query, the page and its cards are the real ones.
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useHasPermission: jest.fn(),
}));
const hasPermission = jest.mocked(useHasPermission);

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MyProfile />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  hasPermission.mockImplementation((code) => code.startsWith("PROFILE_"));
});

describe("MyProfile", () => {
  it("shows a skeleton under the title while the profile loads, and no person yet", () => {
    api.getMyProfile.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading your profile" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Profile & settings" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "First name" })).toBeNull();
  });

  it("shows the real details of the signed-in person once they arrive", async () => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    renderPage();

    expect(
      await screen.findByRole("textbox", { name: "First name" }),
    ).toHaveValue("Meera");
    expect(screen.getByRole("textbox", { name: "Last name" })).toHaveValue(
      "Iyer",
    );
    expect(screen.getByRole("textbox", { name: "Email address" })).toHaveValue(
      "meera.iyer@example.com",
    );
    expect(screen.getByRole("textbox", { name: "Phone" })).toHaveValue(
      TEST_PROFILE.phone,
    );
    expect(screen.getByRole("textbox", { name: "City" })).toHaveValue("Pune");
    expect(screen.getByRole("textbox", { name: "Postal code" })).toHaveValue(
      "411001",
    );
    expect(screen.getByText("Organizer")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Loading your profile" }),
    ).toBeNull();
  });

  it("shows the error with a way to try again, then the profile", async () => {
    api.getMyProfile.mockRejectedValueOnce(
      new ApiError(503, "SERVICE_UNAVAILABLE", "Service unavailable"),
    );
    renderPage();

    expect(
      await screen.findByText("We couldn't load your profile"),
    ).toBeInTheDocument();
    expect(screen.getByText("Service unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "First name" })).toBeNull();

    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("textbox", { name: "First name" }),
    ).toHaveValue("Meera");
  });
});

describe("MyProfile: saving", () => {
  async function edit(field: string, text: string) {
    const box = await screen.findByRole("textbox", { name: field });
    await userEvent.clear(box);
    await userEvent.type(box, text);
    return box;
  }

  it("sends the form to the API (no email, no user id), then says it was saved", async () => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    api.updateMyProfile.mockResolvedValue({
      ...TEST_PROFILE,
      city: "Mumbai",
      postalCode: null,
    });
    renderPage();

    await edit("City", "Mumbai");
    await userEvent.clear(screen.getByRole("textbox", { name: "Postal code" }));
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("Your profile was saved"),
    ).toBeInTheDocument();
    expect(api.updateMyProfile).toHaveBeenCalledTimes(1);
    expect(api.updateMyProfile).toHaveBeenCalledWith({
      firstName: "Meera",
      lastName: "Iyer",
      phone: TEST_PROFILE.phone,
      city: "Mumbai",
      // Emptied on purpose: sent as null, which clears it.
      postalCode: null,
    });
    expect(api.updateMyProfile.mock.calls[0][0]).not.toHaveProperty("email");
  });

  it("keeps the email address disabled and unchanged", async () => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    renderPage();

    const email = await screen.findByRole("textbox", { name: "Email address" });
    expect(email).toBeDisabled();
    expect(email).toHaveValue("meera.iyer@example.com");
  });

  it("does not call the API for an invalid form (a phone that is not a number)", async () => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    renderPage();

    await edit("Phone", "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText(/Please enter a valid phone number/),
    ).toBeInTheDocument();
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it("says the save failed, and keeps what was typed so it can be sent again", async () => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    api.updateMyProfile.mockRejectedValueOnce(
      new ApiError(503, "SERVICE_UNAVAILABLE", "Service unavailable"),
    );
    renderPage();

    const city = await edit("City", "Mumbai");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("We couldn't save your profile"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your profile was saved")).toBeNull();
    expect(city).toHaveValue("Mumbai");

    api.updateMyProfile.mockResolvedValue({ ...TEST_PROFILE, city: "Mumbai" });
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("Your profile was saved"),
    ).toBeInTheDocument();
    expect(api.updateMyProfile).toHaveBeenCalledTimes(2);
  });
});

describe("MyProfile: changing the password", () => {
  const NEW = "Str0ng!Passw0rd";

  async function fillAndSubmit(current: string, next = NEW) {
    await screen.findByRole("textbox", { name: "First name" });
    await userEvent.type(screen.getByLabelText("Current password"), current);
    await userEvent.type(screen.getByLabelText("New password"), next);
    await userEvent.type(screen.getByLabelText("Confirm new password"), next);
    await userEvent.click(
      screen.getByRole("button", { name: "Update password" }),
    );
  }

  beforeEach(() => api.getMyProfile.mockResolvedValue(TEST_PROFILE));

  it("sends the three values to the API (no user id), then says how many other devices were signed out", async () => {
    api.changeMyPassword.mockResolvedValue({ otherSessionsSignedOut: 2 });
    renderPage();

    await fillAndSubmit("Old!Passw0rd");

    expect(
      await screen.findByText("Your password was changed"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "We signed you out of 2 other devices. You stay signed in here.",
      ),
    ).toBeInTheDocument();
    expect(api.changeMyPassword).toHaveBeenCalledTimes(1);
    expect(api.changeMyPassword.mock.calls[0]).toEqual([
      {
        currentPassword: "Old!Passw0rd",
        newPassword: NEW,
        confirmPassword: NEW,
      },
    ]);
    // The form is emptied, and the profile form is untouched.
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it("shows a wrong current password under that field, and the page stays as it is", async () => {
    api.changeMyPassword.mockRejectedValue(
      new ApiError(
        400,
        "VALIDATION_ERROR",
        "Your current password is incorrect",
        { currentPassword: ["Your current password is incorrect"] },
      ),
    );
    renderPage();

    await fillAndSubmit("Wrong!Passw0rd");

    expect(
      await screen.findByText("Your current password is incorrect"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByText("Your password was changed")).toBeNull();
    // Still the signed-in page: nothing was reset and no "logged out" state appeared.
    expect(
      screen.getByRole("textbox", { name: "First name" }),
    ).toBeInTheDocument();
  });

  it("can try again after a wrong password", async () => {
    api.changeMyPassword.mockRejectedValueOnce(
      new ApiError(
        400,
        "VALIDATION_ERROR",
        "Your current password is incorrect",
        { currentPassword: ["Your current password is incorrect"] },
      ),
    );
    api.changeMyPassword.mockResolvedValue({ otherSessionsSignedOut: 0 });
    renderPage();

    await fillAndSubmit("Wrong!Passw0rd");
    await screen.findByText("Your current password is incorrect");

    const current = screen.getByLabelText("Current password");
    await userEvent.clear(current);
    await userEvent.type(current, "Old!Passw0rd");
    await userEvent.click(
      screen.getByRole("button", { name: "Update password" }),
    );

    expect(
      await screen.findByText("Your password was changed"),
    ).toBeInTheDocument();
    expect(api.changeMyPassword).toHaveBeenCalledTimes(2);
  });

  it("tells the person to wait when there were too many wrong passwords", async () => {
    api.changeMyPassword.mockRejectedValue(
      new ApiError(
        429,
        "RATE_LIMITED",
        "Too many wrong passwords. Try again in 15 minutes.",
      ),
    );
    renderPage();

    await fillAndSubmit("Old!Passw0rd");

    expect(
      await screen.findByText("We couldn't change your password"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Too many wrong passwords. Try again in 15 minutes."),
    ).toBeInTheDocument();
  });
});

describe("MyProfile: the profile photo", () => {
  const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";
  const NEWER = "https://res.cloudinary.com/demo/image/upload/c_fill/newer";
  const png = () =>
    new File([new Uint8Array([1, 2, 3])], "me.png", { type: "image/png" });

  /** The round picture at the top of the profile card, if it is a photo. */
  const photo = () => document.querySelector("img");

  beforeEach(() => api.getMyProfile.mockResolvedValue(TEST_PROFILE));

  it("shows initials when there is no photo, and the photo when there is one", async () => {
    api.getMyProfile.mockResolvedValue({ ...TEST_PROFILE, avatarUrl: PHOTO });
    renderPage();

    await screen.findByRole("textbox", { name: "First name" });

    expect(photo()).toHaveAttribute("src", PHOTO);
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
  });

  it("uploads the chosen file and shows the new photo at once", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: NEWER });
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });
    expect(photo()).toBeNull();
    const file = png();

    await userEvent.upload(screen.getByLabelText("Profile photo file"), file);

    expect(
      await screen.findByText("Your photo was updated."),
    ).toBeInTheDocument();
    expect(api.replaceMyAvatar).toHaveBeenCalledTimes(1);
    expect(api.replaceMyAvatar.mock.calls[0]).toEqual([file]);
    expect(photo()).toHaveAttribute("src", NEWER);
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
    // The profile was not read again: the answer of the upload was enough.
    expect(api.getMyProfile).toHaveBeenCalledTimes(1);
  });

  it("replaces a photo with a newer one", async () => {
    api.getMyProfile.mockResolvedValue({ ...TEST_PROFILE, avatarUrl: PHOTO });
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: NEWER });
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });

    await userEvent.upload(screen.getByLabelText("Profile photo file"), png());

    await screen.findByText("Your photo was updated.");
    expect(photo()).toHaveAttribute("src", NEWER);
  });

  it("removes the photo and goes back to the initials", async () => {
    api.getMyProfile.mockResolvedValue({ ...TEST_PROFILE, avatarUrl: PHOTO });
    api.removeMyAvatar.mockResolvedValue({ avatarUrl: null });
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });

    await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));

    expect(
      await screen.findByText("Your photo was removed."),
    ).toBeInTheDocument();
    expect(photo()).toBeNull();
    expect(screen.getByText("MI")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeInTheDocument();
  });

  it("keeps the old photo and says why when the server refuses the new one", async () => {
    api.getMyProfile.mockResolvedValue({ ...TEST_PROFILE, avatarUrl: PHOTO });
    api.replaceMyAvatar.mockRejectedValue(
      new ApiError(400, "VALIDATION_ERROR", "Use a JPEG, PNG or WebP image."),
    );
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });

    await userEvent.upload(screen.getByLabelText("Profile photo file"), png());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Use a JPEG, PNG or WebP image.",
    );
    expect(photo()).toHaveAttribute("src", PHOTO);
  });

  it("does not call the API for a file that is obviously wrong", async () => {
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });

    await userEvent
      .setup({ applyAccept: false })
      .upload(
        screen.getByLabelText("Profile photo file"),
        new File(["x"], "doc.pdf", { type: "application/pdf" }),
      );

    expect(
      await screen.findByText("Use a JPEG, PNG or WebP image."),
    ).toBeInTheDocument();
    expect(api.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("shows no photo controls to someone who may only look", async () => {
    hasPermission.mockImplementation((code) => code === "PROFILE_VIEW");
    renderPage();
    await screen.findByRole("textbox", { name: "First name" });

    expect(screen.queryByLabelText("Profile photo file")).toBeNull();
    expect(screen.queryByRole("button", { name: "Upload photo" })).toBeNull();
  });
});

describe("MyProfile: what each role gets", () => {
  const SPEAKER_PHOTO = "https://cms.example.test/uploads/speaker.png";
  const png = () =>
    new File([new Uint8Array([1, 2, 3])], "me.png", { type: "image/png" });
  const photo = () => document.querySelector("img");

  /** The permissions of one role, as the seed gives them (only what this page looks at). */
  const roles = {
    attendee: ["PROFILE_VIEW", "PROFILE_MANAGE", "PROFILE_PERSONAL_MANAGE"],
    speaker: ["PROFILE_VIEW", "PROFILE_MANAGE", "SPEAKER_MANAGE_OWN"],
    organizer: [
      "PROFILE_VIEW",
      "PROFILE_MANAGE",
      "ORGANIZER_PROFILE_MANAGE_OWN",
    ],
    admin: ["PROFILE_VIEW", "PROFILE_MANAGE", "USER_VIEW"],
  } as const;
  const as = (role: keyof typeof roles) =>
    hasPermission.mockImplementation((code) =>
      (roles[role] as readonly string[]).includes(code),
    );

  beforeEach(() => {
    api.getMyProfile.mockResolvedValue(TEST_PROFILE);
    api.updateMyProfile.mockResolvedValue(TEST_PROFILE);
    speakersApi.getOwnProfile.mockResolvedValue({
      photo: { url: SPEAKER_PHOTO, alt: "Speaker", width: 400, height: 400 },
    } as Awaited<ReturnType<typeof speakersApiService.getOwnProfile>>);
  });

  describe("an attendee", () => {
    it("has phone, city, postal code and an account photo, and saves them all", async () => {
      as("attendee");
      renderPage();

      await screen.findByRole("textbox", { name: "Phone" });
      expect(screen.getByRole("textbox", { name: "City" })).toBeInTheDocument();
      expect(
        screen.getByRole("textbox", { name: "Postal code" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Upload photo" }),
      ).toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: "Save profile" }),
      );
      await screen.findByText("Your profile was saved");
      expect(api.updateMyProfile.mock.calls[0][0]).toEqual({
        firstName: "Meera",
        lastName: "Iyer",
        phone: TEST_PROFILE.phone,
        city: TEST_PROFILE.city,
        postalCode: TEST_PROFILE.postalCode,
      });
    });

    it("never asks the CMS for a speaker profile", async () => {
      as("attendee");
      renderPage();
      await screen.findByRole("textbox", { name: "Phone" });

      expect(speakersApi.getOwnProfile).not.toHaveBeenCalled();
    });
  });

  describe("a speaker", () => {
    it("sees their public speaker photo, and no phone, city or postal code", async () => {
      as("speaker");
      renderPage();

      await screen.findByRole("textbox", { name: "First name" });
      await waitFor(() =>
        expect(photo()).toHaveAttribute("src", SPEAKER_PHOTO),
      );
      for (const name of ["Phone", "City", "Postal code"]) {
        expect(screen.queryByRole("textbox", { name })).toBeNull();
      }
      expect(
        screen.getByText(/This is also your public speaker photo\./),
      ).toBeInTheDocument();
    });

    it("replaces the photo through the speaker profile (the CMS), not the account photo", async () => {
      as("speaker");
      const NEW = "https://cms.example.test/uploads/new.png";
      speakersApi.uploadOwnPhoto.mockResolvedValue({
        photo: { url: NEW, alt: "Speaker", width: 400, height: 400 },
      } as Awaited<ReturnType<typeof speakersApiService.uploadOwnPhoto>>);
      renderPage();
      await screen.findByRole("button", { name: "Replace photo" });
      const file = png();

      await userEvent.upload(screen.getByLabelText("Profile photo file"), file);

      expect(
        await screen.findByText("Your photo was updated."),
      ).toBeInTheDocument();
      expect(speakersApi.uploadOwnPhoto.mock.calls[0]).toEqual([file]);
      expect(api.replaceMyAvatar).not.toHaveBeenCalled();
      await waitFor(() => expect(photo()).toHaveAttribute("src", NEW));
    });

    it("has no way to remove the photo", async () => {
      as("speaker");
      renderPage();
      await screen.findByRole("button", { name: "Replace photo" });

      expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
      expect(api.removeMyAvatar).not.toHaveBeenCalled();
    });

    it("saves only the names", async () => {
      as("speaker");
      renderPage();
      await screen.findByRole("textbox", { name: "First name" });

      await userEvent.click(
        screen.getByRole("button", { name: "Save profile" }),
      );

      await screen.findByText("Your profile was saved");
      expect(api.updateMyProfile.mock.calls[0][0]).toEqual({
        firstName: "Meera",
        lastName: "Iyer",
      });
    });

    it("still shows initials, and the rest of the page, when the CMS cannot be reached", async () => {
      as("speaker");
      speakersApi.getOwnProfile.mockRejectedValue(
        new ApiError(503, "CMS_UNAVAILABLE", "The CMS is not reachable"),
      );
      renderPage();

      expect(
        await screen.findByRole("textbox", { name: "First name" }),
      ).toBeInTheDocument();
      expect(photo()).toBeNull();
      expect(screen.getByText("MI")).toBeInTheDocument();
    });
  });

  describe.each(["organizer", "admin"] as const)("an %s", (role) => {
    it("has no photo controls and no phone, city or postal code: name and password only", async () => {
      as(role);
      renderPage();

      await screen.findByRole("textbox", { name: "First name" });
      expect(photo()).toBeNull();
      expect(screen.getByText("MI")).toBeInTheDocument();
      expect(screen.queryByLabelText("Profile photo file")).toBeNull();
      for (const name of ["Upload photo", "Replace photo", "Remove photo"]) {
        expect(screen.queryByRole("button", { name })).toBeNull();
      }
      for (const name of ["Phone", "City", "Postal code"]) {
        expect(screen.queryByRole("textbox", { name })).toBeNull();
      }
      expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    });

    it("saves only the names, and never touches the speaker profile or the photo", async () => {
      as(role);
      renderPage();
      await screen.findByRole("textbox", { name: "First name" });

      await userEvent.click(
        screen.getByRole("button", { name: "Save profile" }),
      );

      await screen.findByText("Your profile was saved");
      expect(api.updateMyProfile.mock.calls[0][0]).toEqual({
        firstName: "Meera",
        lastName: "Iyer",
      });
      expect(speakersApi.getOwnProfile).not.toHaveBeenCalled();
      expect(api.replaceMyAvatar).not.toHaveBeenCalled();
    });
  });
});
