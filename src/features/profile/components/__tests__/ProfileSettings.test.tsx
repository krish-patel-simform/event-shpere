/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { TEST_PROFILE, VALID_PASSWORD } from "../../__fixtures__/profile";
import type { ProfilePhoto } from "../../types/profile";
import { ProfileSettings as LoadedProfileSettings } from "../ProfileSettings";

/** An attendee's photo (the default): no photo yet, upload and remove both work. */
const ATTENDEE_PHOTO: ProfilePhoto = {
  kind: "account",
  url: null,
  upload: async () => ({ avatarUrl: null }),
  remove: async () => ({ avatarUrl: null }),
};

/** The page needs a loaded profile; most tests do not care whose, so they get TEST_PROFILE. */
function ProfileSettings({
  profile = TEST_PROFILE,
  onSaveProfile = jest.fn(),
  onChangePassword = jest.fn().mockResolvedValue({ otherSessionsSignedOut: 0 }),
  photo = ATTENDEE_PHOTO,
  ...rest
}: Partial<ComponentProps<typeof LoadedProfileSettings>>) {
  return (
    <LoadedProfileSettings
      profile={profile}
      onSaveProfile={onSaveProfile}
      onChangePassword={onChangePassword}
      photo={photo}
      {...rest}
    />
  );
}

// Only the permission hook is replaced: the schemas, forms and cards are the real ones.
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useHasPermission: jest.fn(),
}));
const hasPermission = jest.mocked(useHasPermission);

const PROFILE_SAVED = "Your profile was saved";
const PASSWORD_CHANGED = "Your password was changed";

/** The permissions of the signed-in person, whatever role they have. */
function grant(...codes: string[]) {
  hasPermission.mockImplementation((code) => codes.includes(code));
}

beforeEach(() => {
  // An attendee by default: the one role with phone, city, postal code and a photo.
  grant(
    "PROFILE_VIEW",
    "PROFILE_MANAGE",
    "PROFILE_PERSONAL_MANAGE",
    "NOTIFICATION_MANAGE",
  );
});

describe("sections", () => {
  it("shows the person with one role badge, a disabled email and editable contact details", () => {
    render(<ProfileSettings />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Profile & settings" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      TEST_PROFILE.firstName,
    );
    expect(screen.getByRole("textbox", { name: "Last name" })).toHaveValue(
      TEST_PROFILE.lastName,
    );
    const email = screen.getByRole("textbox", { name: "Email address" });
    expect(email).toHaveValue(TEST_PROFILE.email);
    expect(email).toBeDisabled();
    for (const [name, value] of [
      ["Phone", TEST_PROFILE.phone],
      ["City", TEST_PROFILE.city],
      ["Postal code", TEST_PROFILE.postalCode],
    ] as const) {
      const field = screen.getByRole("textbox", { name });
      expect(field).toHaveValue(value);
      expect(field).not.toHaveAttribute("readonly");
      expect(field).toBeEnabled();
    }
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getAllByText("Organizer")).toHaveLength(1);

    for (const name of ["Profile", "Change password", "Appearance"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  });

  it("uses the person it is given", () => {
    render(
      <ProfileSettings
        profile={{
          ...TEST_PROFILE,
          firstName: "Karan",
          email: "karan.shah@example.com",
          emailVerified: false,
          role: "speaker",
          phone: null,
          city: null,
          postalCode: null,
        }}
      />,
    );

    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Karan",
    );
    expect(screen.getByRole("textbox", { name: "Email address" })).toHaveValue(
      "karan.shah@example.com",
    );
    expect(screen.getByText("Speaker")).toBeInTheDocument();
    expect(screen.queryByText("Verified")).toBeNull();
    // Details never filled in are empty, with the placeholder saying so.
    expect(screen.getByRole("textbox", { name: "Phone" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Phone" })).toHaveAttribute(
      "placeholder",
      "Optional",
    );
  });

  it("shows only what works: nothing that is 'not available yet', no switches that do nothing", () => {
    render(<ProfileSettings />);

    // The cards that were only a design (email preferences, time zone, two-step sign-in, devices,
    // delete account) are gone, with their badges and their disabled switches.
    for (const name of ["Email notifications", "Not available yet"]) {
      expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/not available yet/i)).not.toBeInTheDocument();
    for (const text of [
      "Session reminders",
      "Two-step verification",
      "Where you are signed in",
      "Time zone and date format",
      "Delete account",
    ]) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
    for (const box of screen.queryAllByRole("checkbox")) {
      expect(box).toBeEnabled();
    }
    expect(
      screen.queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("lists only the three sections that exist in the side menu, each pointing at a real card", () => {
    render(<ProfileSettings />);

    const menu = within(
      screen.getByRole("navigation", { name: "Settings sections" }),
    );
    const links = menu.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Profile",
      "Sign-in & security",
      "Appearance",
    ]);
    for (const link of links) {
      const id = link.getAttribute("href")?.replace("#", "") ?? "";
      expect(document.getElementById(id)).not.toBeNull();
    }
    expect(
      menu.queryByRole("link", { name: "Email notifications" }),
    ).not.toBeInTheDocument();
    expect(
      menu.queryByRole("link", { name: "Not available yet" }),
    ).not.toBeInTheDocument();
  });

  it("shows the same page whatever permissions the person has beyond name and password", () => {
    // These used to decide which email topics were listed: they no longer change the page.
    grant(
      "PROFILE_VIEW",
      "PROFILE_MANAGE",
      "NOTIFICATION_MANAGE",
      "ORGANIZER_VERIFY",
    );
    render(<ProfileSettings />);

    expect(
      screen.queryByText("A new organizer applies"),
    ).not.toBeInTheDocument();
    // Profile, Change password, Appearance: the same three cards for everyone.
    expect(screen.getAllByRole("region")).toHaveLength(3);
  });
});

describe("phone, city and postal code: an attendee's details", () => {
  const contactBoxes = ["Phone", "City", "Postal code"];

  it("shows them to someone who has PROFILE_PERSONAL_MANAGE (an attendee)", () => {
    render(<ProfileSettings />);

    for (const name of contactBoxes) {
      expect(screen.getByRole("textbox", { name })).toBeInTheDocument();
    }
  });

  it.each([
    ["a speaker", ["SPEAKER_MANAGE_OWN"]],
    ["an organizer", ["ORGANIZER_PROFILE_MANAGE_OWN", "ORGANIZER_VERIFY"]],
    ["an admin", ["USER_VIEW", "ORGANIZER_VERIFY"]],
  ])("shows none of them to %s", (_name, extra) => {
    grant("PROFILE_VIEW", "PROFILE_MANAGE", ...extra);
    render(<ProfileSettings />);

    for (const name of contactBoxes) {
      expect(screen.queryByRole("textbox", { name })).not.toBeInTheDocument();
    }
    // Their name and email are still there.
    expect(screen.getByRole("textbox", { name: "First name" })).toBeEnabled();
    expect(
      screen.getByRole("textbox", { name: "Email address" }),
    ).toBeDisabled();
  });

  it("still lets someone without them save their name", async () => {
    grant("PROFILE_VIEW", "PROFILE_MANAGE");
    const onSaveProfile = jest.fn();
    const user = userEvent.setup();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    const first = screen.getByRole("textbox", { name: "First name" });
    await user.clear(first);
    await user.type(first, "Anaya");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(await screen.findByText(PROFILE_SAVED)).toBeInTheDocument();
    expect(onSaveProfile).toHaveBeenCalledTimes(1);
    expect(onSaveProfile.mock.calls[0][0]).toMatchObject({
      firstName: "Anaya",
      lastName: TEST_PROFILE.lastName,
    });
  });
});

describe("the profile photo, by who is signed in", () => {
  const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";
  const photoImage = () => document.querySelector("img");

  it("lets an attendee upload a photo, and replace or remove the one they have", () => {
    const { rerender } = render(<ProfileSettings />);
    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeInTheDocument();
    expect(photoImage()).toBeNull();

    rerender(
      <ProfileSettings
        photo={
          { ...ATTENDEE_PHOTO, kind: "account", url: PHOTO } as ProfilePhoto
        }
      />,
    );
    expect(photoImage()).toHaveAttribute("src", PHOTO);
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove photo" }),
    ).toBeInTheDocument();
  });

  it("lets a speaker upload or replace their public photo, but not remove it, and says what it is", () => {
    render(
      <ProfileSettings
        photo={{ kind: "speaker", url: PHOTO, upload: async () => undefined }}
      />,
    );

    expect(photoImage()).toHaveAttribute("src", PHOTO);
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove photo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/This is also your public speaker photo\./),
    ).toBeInTheDocument();
  });

  it("offers a speaker with no photo yet 'Upload photo'", () => {
    render(
      <ProfileSettings
        photo={{ kind: "speaker", url: null, upload: async () => undefined }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeInTheDocument();
  });

  it("does not offer 'Upload photo' to a speaker while their photo is still loading", () => {
    render(
      <ProfileSettings
        photo={{
          kind: "speaker",
          url: null,
          isLoading: true,
          upload: async () => undefined,
        }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Loading photo…" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Upload photo" }),
    ).not.toBeInTheDocument();
  });

  it("tells a speaker whose photo could not be loaded, and offers 'Replace photo'", () => {
    render(
      <ProfileSettings
        photo={{
          kind: "speaker",
          url: null,
          isError: true,
          upload: async () => undefined,
        }}
      />,
    );

    expect(
      screen.getByText(/couldn't load your current photo/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace photo" })).toBeEnabled();
  });

  it("sends a speaker's chosen file to the speaker photo upload", async () => {
    const upload = jest.fn().mockResolvedValue(undefined);
    render(<ProfileSettings photo={{ kind: "speaker", url: null, upload }} />);
    const file = new File([new Uint8Array([1, 2, 3])], "me.png", {
      type: "image/png",
    });

    await userEvent.upload(screen.getByLabelText("Profile photo file"), file);

    expect(
      await screen.findByText("Your photo was updated."),
    ).toBeInTheDocument();
    expect(upload).toHaveBeenCalledWith(file);
  });

  it("shows an organizer or an admin the initials and nothing to change", () => {
    render(<ProfileSettings photo={{ kind: "none" }} />);

    expect(photoImage()).toBeNull();
    expect(screen.getByText("MI")).toBeInTheDocument();
    expect(screen.queryByLabelText("Profile photo file")).toBeNull();
    for (const name of ["Upload photo", "Replace photo", "Remove photo"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("shows no photo controls to someone who may only look", () => {
    grant("PROFILE_VIEW", "PROFILE_PERSONAL_MANAGE");
    render(<ProfileSettings />);

    expect(screen.queryByLabelText("Profile photo file")).toBeNull();
  });
});

describe("what depends on permissions", () => {
  it("makes the forms read-only without PROFILE_MANAGE", () => {
    grant("PROFILE_VIEW");
    render(<ProfileSettings />);

    expect(screen.getByRole("textbox", { name: "First name" })).toHaveAttribute(
      "readonly",
    );
    expect(
      screen.queryByRole("button", { name: "Save profile" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Update password" }),
    ).not.toBeInTheDocument();
  });
});

describe("profile form: the saved profile changes while the page is open (a name saved on the speaker page)", () => {
  const renamed = { ...TEST_PROFILE, firstName: "Karan", lastName: "Shah" };

  it("shows the new name when the person was not editing", () => {
    const { rerender } = render(<ProfileSettings />);
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Meera",
    );

    rerender(<ProfileSettings profile={renamed} />);

    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Karan",
    );
    expect(screen.getByRole("textbox", { name: "Last name" })).toHaveValue(
      "Shah",
    );
    // The heading of the card follows too.
    expect(screen.getByText("Karan Shah")).toBeInTheDocument();
  });

  it("shows the other saved details too, not only the name", () => {
    const { rerender } = render(<ProfileSettings />);

    rerender(<ProfileSettings profile={{ ...renamed, city: "Mumbai" }} />);

    expect(screen.getByRole("textbox", { name: "City" })).toHaveValue("Mumbai");
  });

  it("does not overwrite what the person is typing", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProfileSettings />);
    const city = screen.getByRole("textbox", { name: "City" });
    await user.clear(city);
    await user.type(city, "Typing now");

    rerender(<ProfileSettings profile={renamed} />);

    expect(screen.getByRole("textbox", { name: "City" })).toHaveValue(
      "Typing now",
    );
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Meera",
    );
  });

  it("brings the new name in once the person has saved, whatever they saved", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ProfileSettings onSaveProfile={onSaveProfile} />,
    );
    const city = screen.getByRole("textbox", { name: "City" });
    await user.clear(city);
    await user.type(city, "Mumbai");
    // While they edit, the name is changed on the other page.
    rerender(
      <ProfileSettings
        profile={{ ...renamed, city: "Pune" }}
        onSaveProfile={onSaveProfile}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByText(PROFILE_SAVED);

    // The page gets the saved profile back (here with the other page's name and their city).
    rerender(
      <ProfileSettings
        profile={{ ...renamed, city: "Mumbai" }}
        onSaveProfile={onSaveProfile}
      />,
    );
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Karan",
    );
    expect(screen.getByRole("textbox", { name: "City" })).toHaveValue("Mumbai");
  });

  it("keeps the 'saved' message and the saved values after the person's own save", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProfileSettings />);
    const first = screen.getByRole("textbox", { name: "First name" });
    await user.clear(first);
    await user.type(first, "Anaya");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByText(PROFILE_SAVED);

    // What the save answers is cached, so the page gets the saved profile back.
    rerender(
      <ProfileSettings profile={{ ...TEST_PROFILE, firstName: "Anaya" }} />,
    );

    expect(screen.getByText(PROFILE_SAVED)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveValue(
      "Anaya",
    );
  });

  it("does not touch the form when the same profile is shown again", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProfileSettings />);
    const city = screen.getByRole("textbox", { name: "City" });
    await user.clear(city);
    await user.type(city, "Typing now");

    rerender(<ProfileSettings profile={TEST_PROFILE} />);

    expect(screen.getByRole("textbox", { name: "City" })).toHaveValue(
      "Typing now",
    );
  });
});

describe("profile form", () => {
  it("asks for both names", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    await user.clear(screen.getByRole("textbox", { name: "First name" }));
    await user.clear(screen.getByRole("textbox", { name: "Last name" }));
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("First name is required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Last name is required")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "First name" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(onSaveProfile).not.toHaveBeenCalled();
    expect(screen.queryByText(PROFILE_SAVED)).not.toBeInTheDocument();
  });

  it("says the profile was saved after a valid save", async () => {
    const user = userEvent.setup();
    render(<ProfileSettings />);

    const first = screen.getByRole("textbox", { name: "First name" });
    await user.clear(first);
    await user.type(first, "Anaya");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(await screen.findByText(PROFILE_SAVED)).toBeInTheDocument();
    // Saving the profile says nothing about the password form.
    expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
  });

  describe("the saved message", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    async function saveWithNewName(user: ReturnType<typeof userEvent.setup>) {
      const first = screen.getByRole("textbox", { name: "First name" });
      await user.clear(first);
      await user.type(first, "Anaya");
      await user.click(screen.getByRole("button", { name: "Save profile" }));
      expect(await screen.findByText(PROFILE_SAVED)).toBeInTheDocument();
    }

    it("goes away on its own after a few seconds, not before", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      render(<ProfileSettings />);
      await saveWithNewName(user);

      act(() => jest.advanceTimersByTime(4900));
      expect(screen.getByText(PROFILE_SAVED)).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(200));
      expect(screen.queryByText(PROFILE_SAVED)).not.toBeInTheDocument();
    });

    it("starts a fresh countdown when the profile is saved again", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const onSaveProfile = jest.fn();
      render(<ProfileSettings onSaveProfile={onSaveProfile} />);
      await saveWithNewName(user);
      act(() => jest.advanceTimersByTime(3000));

      const last = screen.getByRole("textbox", { name: "Last name" });
      await user.clear(last);
      await user.type(last, "Mehta");
      await user.click(screen.getByRole("button", { name: "Save profile" }));
      // The first message is still on screen, so wait for the SECOND save itself, then let it finish.
      await waitFor(() => expect(onSaveProfile).toHaveBeenCalledTimes(2));
      await act(async () => {});
      expect(screen.getByText(PROFILE_SAVED)).toBeInTheDocument();

      // 3 s after the first save would have been 6 s in total: the second save restarted it.
      act(() => jest.advanceTimersByTime(3000));
      expect(screen.getByText(PROFILE_SAVED)).toBeInTheDocument();
      act(() => jest.advanceTimersByTime(2100));
      expect(screen.queryByText(PROFILE_SAVED)).not.toBeInTheDocument();
    });
  });

  it("hands every field, trimmed, to onSaveProfile, and shows the trimmed text afterwards", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    const first = screen.getByRole("textbox", { name: "First name" });
    await user.clear(first);
    await user.type(first, "  Anaya ");
    const city = screen.getByRole("textbox", { name: "City" });
    await user.clear(city);
    await user.type(city, " Mumbai ");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() =>
      expect(onSaveProfile).toHaveBeenCalledWith({
        firstName: "Anaya",
        lastName: TEST_PROFILE.lastName,
        phone: TEST_PROFILE.phone,
        city: "Mumbai",
        postalCode: TEST_PROFILE.postalCode,
      }),
    );
    expect(await screen.findByText(PROFILE_SAVED)).toBeInTheDocument();
    expect(first).toHaveValue("Anaya");
    expect(city).toHaveValue("Mumbai");
  });

  it("lets the contact details be emptied (they are optional), but not the names", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    await user.clear(screen.getByRole("textbox", { name: "Phone" }));
    await user.clear(screen.getByRole("textbox", { name: "City" }));
    await user.clear(screen.getByRole("textbox", { name: "Postal code" }));
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() =>
      expect(onSaveProfile).toHaveBeenCalledWith({
        firstName: TEST_PROFILE.firstName,
        lastName: TEST_PROFILE.lastName,
        phone: "",
        city: "",
        postalCode: "",
      }),
    );
  });

  it("checks the phone number, the city and the postal code before saving", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    const phone = screen.getByRole("textbox", { name: "Phone" });
    await user.clear(phone);
    await user.type(phone, "not a number");
    const postal = screen.getByRole("textbox", { name: "Postal code" });
    await user.clear(postal);
    await user.type(postal, "1".repeat(21));
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText(/Please enter a valid phone number/),
    ).toBeInTheDocument();
    expect(screen.getByText("Use at most 20 characters")).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(onSaveProfile).not.toHaveBeenCalled();
  });

  it("cannot change the email address: the box is disabled, and a save never carries it", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn();
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    const email = screen.getByRole("textbox", { name: "Email address" });
    expect(email).toBeDisabled();
    expect(
      screen.getByText("Your email address cannot be changed."),
    ).toBeInTheDocument();

    await user.type(email, "other@example.com");
    expect(email).toHaveValue(TEST_PROFILE.email);

    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(onSaveProfile).toHaveBeenCalledTimes(1));
    expect(onSaveProfile.mock.calls[0][0]).not.toHaveProperty("email");
  });

  it("shows an error and no note when saving fails, and keeps what was typed", async () => {
    const user = userEvent.setup();
    const onSaveProfile = jest.fn().mockRejectedValue(new Error("boom"));
    render(<ProfileSettings onSaveProfile={onSaveProfile} />);

    const city = screen.getByRole("textbox", { name: "City" });
    await user.clear(city);
    await user.type(city, "Mumbai");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("We couldn't save your profile"),
    ).toBeInTheDocument();
    expect(screen.queryByText(PROFILE_SAVED)).not.toBeInTheDocument();
    expect(city).toHaveValue("Mumbai");
  });
});

describe("change password form", () => {
  async function fill(
    user: ReturnType<typeof userEvent.setup>,
    values: { current?: string; next?: string; confirm?: string },
  ) {
    if (values.current)
      await user.type(
        screen.getByLabelText("Current password"),
        values.current,
      );
    if (values.next)
      await user.type(screen.getByLabelText("New password"), values.next);
    if (values.confirm)
      await user.type(
        screen.getByLabelText("Confirm new password"),
        values.confirm,
      );
    await user.click(screen.getByRole("button", { name: "Update password" }));
  }

  it("asks for the current password and the confirmation", async () => {
    const user = userEvent.setup();
    render(<ProfileSettings />);

    await fill(user, { next: VALID_PASSWORD });

    expect(
      await screen.findByText("Enter your current password"),
    ).toBeInTheDocument();
    expect(screen.getByText("Confirm your new password")).toBeInTheDocument();
    expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
  });

  it("applies the password rules", async () => {
    const user = userEvent.setup();
    render(<ProfileSettings />);

    await fill(user, {
      current: "Old!Passw0rd",
      next: "weak",
      confirm: "weak",
    });

    expect(
      await screen.findByText(/Password must be at least 8 characters/),
    ).toBeInTheDocument();
    expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
  });

  it("says when the confirmation does not match", async () => {
    const user = userEvent.setup();
    render(<ProfileSettings />);

    await fill(user, {
      current: "Old!Passw0rd",
      next: VALID_PASSWORD,
      confirm: "Different!Passw0rd1",
    });

    expect(
      await screen.findByText("Passwords do not match"),
    ).toBeInTheDocument();
  });

  it("hands the three values to onChangePassword, says it was changed and empties the fields", async () => {
    const user = userEvent.setup();
    const onChangePassword = jest
      .fn()
      .mockResolvedValue({ otherSessionsSignedOut: 0 });
    render(<ProfileSettings onChangePassword={onChangePassword} />);

    await fill(user, {
      current: "Old!Passw0rd",
      next: VALID_PASSWORD,
      confirm: VALID_PASSWORD,
    });

    expect(await screen.findByText(PASSWORD_CHANGED)).toBeInTheDocument();
    expect(onChangePassword).toHaveBeenCalledTimes(1);
    expect(onChangePassword).toHaveBeenCalledWith({
      currentPassword: "Old!Passw0rd",
      newPassword: VALID_PASSWORD,
      confirmPassword: VALID_PASSWORD,
    });
    // Never keep a password in the form after it was used.
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
    expect(screen.getByLabelText("Confirm new password")).toHaveValue("");
  });

  describe("the changed message", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const ALL = {
      current: "Old!Passw0rd",
      next: VALID_PASSWORD,
      confirm: VALID_PASSWORD,
    };

    it("goes away on its own after a few seconds, not before", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      render(<ProfileSettings />);
      await fill(user, ALL);
      expect(await screen.findByText(PASSWORD_CHANGED)).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(4900));
      expect(screen.getByText(PASSWORD_CHANGED)).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(200));
      expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
    });

    it("starts a fresh countdown when the password is changed again (same count)", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const onChangePassword = jest
        .fn()
        .mockResolvedValue({ otherSessionsSignedOut: 0 });
      render(<ProfileSettings onChangePassword={onChangePassword} />);
      await fill(user, ALL);
      expect(await screen.findByText(PASSWORD_CHANGED)).toBeInTheDocument();
      act(() => jest.advanceTimersByTime(3000));

      await fill(user, ALL);
      // The first message is still on screen, so wait for the SECOND change itself.
      await waitFor(() => expect(onChangePassword).toHaveBeenCalledTimes(2));
      await act(async () => {});
      expect(screen.getByText(PASSWORD_CHANGED)).toBeInTheDocument();

      // 3 s after the first change would have been 6 s in total: the second one restarted it.
      act(() => jest.advanceTimersByTime(3000));
      expect(screen.getByText(PASSWORD_CHANGED)).toBeInTheDocument();
      act(() => jest.advanceTimersByTime(2100));
      expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
    });
  });

  it.each([
    [0, "You are not signed in anywhere else."],
    [1, "We signed you out of 1 other device. You stay signed in here."],
    [3, "We signed you out of 3 other devices. You stay signed in here."],
  ])(
    "tells how many other sign-ins were ended (%i)",
    async (count, sentence) => {
      const user = userEvent.setup();
      render(
        <ProfileSettings
          onChangePassword={jest
            .fn()
            .mockResolvedValue({ otherSessionsSignedOut: count })}
        />,
      );

      await fill(user, {
        current: "Old!Passw0rd",
        next: VALID_PASSWORD,
        confirm: VALID_PASSWORD,
      });

      expect(await screen.findByText(sentence)).toBeInTheDocument();
    },
  );

  it("shows a wrong current password under that field, not as an alert, and keeps what was typed", async () => {
    const user = userEvent.setup();
    const onChangePassword = jest
      .fn()
      .mockRejectedValue(
        new ApiError(
          400,
          "VALIDATION_ERROR",
          "Your current password is incorrect",
          { currentPassword: ["Your current password is incorrect"] },
        ),
      );
    render(<ProfileSettings onChangePassword={onChangePassword} />);

    await fill(user, {
      current: "Wrong!Passw0rd",
      next: VALID_PASSWORD,
      confirm: VALID_PASSWORD,
    });

    const current = screen.getByLabelText("Current password");
    expect(
      await screen.findByText("Your current password is incorrect"),
    ).toBeInTheDocument();
    expect(current).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.queryByText("We couldn't change your password"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
    expect(current).toHaveValue("Wrong!Passw0rd");
    expect(screen.getByLabelText("New password")).toHaveValue(VALID_PASSWORD);
  });

  it.each([
    [429, "RATE_LIMITED", "Too many wrong passwords. Try again in 15 minutes."],
    [
      409,
      "PASSWORD_CHANGED",
      "Your password was changed while you were doing this. Try again.",
    ],
  ])("shows what the server said for a %i", async (status, code, message) => {
    const user = userEvent.setup();
    render(
      <ProfileSettings
        onChangePassword={jest
          .fn()
          .mockRejectedValue(new ApiError(status, code, message))}
      />,
    );

    await fill(user, {
      current: "Old!Passw0rd",
      next: VALID_PASSWORD,
      confirm: VALID_PASSWORD,
    });

    expect(
      await screen.findByText("We couldn't change your password"),
    ).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText(PASSWORD_CHANGED)).not.toBeInTheDocument();
  });

  it("says nothing was changed for any other failure, without leaking its message", async () => {
    const user = userEvent.setup();
    render(
      <ProfileSettings
        onChangePassword={jest
          .fn()
          .mockRejectedValue(new ApiError(500, "SERVER", "stack trace here"))}
      />,
    );

    await fill(user, {
      current: "Old!Passw0rd",
      next: VALID_PASSWORD,
      confirm: VALID_PASSWORD,
    });

    expect(
      await screen.findByText("We couldn't change your password"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nothing was changed. Try again in a moment."),
    ).toBeInTheDocument();
    expect(screen.queryByText("stack trace here")).not.toBeInTheDocument();
  });

  it("does not call the server for an invalid form", async () => {
    const user = userEvent.setup();
    const onChangePassword = jest.fn();
    render(<ProfileSettings onChangePassword={onChangePassword} />);

    await fill(user, {
      current: "Old!Passw0rd",
      next: "weak",
      confirm: "weak",
    });

    await screen.findByText(/Password must be at least 8 characters/);
    expect(onChangePassword).not.toHaveBeenCalled();
  });

  it("can show a password with the Show button", async () => {
    const user = userEvent.setup();
    render(<ProfileSettings />);

    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "type",
      "password",
    );
    const [, showNew] = screen.getAllByRole("button", {
      name: "Show password",
    });
    await user.click(showNew);
    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "type",
      "text",
    );
  });
});
