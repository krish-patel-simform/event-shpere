/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { TEST_PROFILE, VALID_PASSWORD } from "../../__fixtures__/profile";
import { ProfileSettings as LoadedProfileSettings } from "../ProfileSettings";

/** The page needs a loaded profile; most tests do not care whose, so they get TEST_PROFILE. */
function ProfileSettings({
  profile = TEST_PROFILE,
  onSaveProfile = jest.fn(),
  onChangePassword = jest.fn().mockResolvedValue({ otherSessionsSignedOut: 0 }),
  ...rest
}: Partial<ComponentProps<typeof LoadedProfileSettings>>) {
  return (
    <LoadedProfileSettings
      profile={profile}
      onSaveProfile={onSaveProfile}
      onChangePassword={onChangePassword}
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
  grant("PROFILE_VIEW", "PROFILE_MANAGE", "NOTIFICATION_MANAGE");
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

    for (const name of [
      "Profile",
      "Change password",
      "Appearance",
      "Email notifications",
      "Not available yet",
    ]) {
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

  it("lists what is not available yet instead of faking it", () => {
    render(<ProfileSettings />);

    const card = screen.getByRole("region", { name: "Not available yet" });
    for (const label of [
      "Profile photo upload",
      "Two-step verification",
      "Where you are signed in",
      "Delete account",
    ]) {
      expect(within(card).getByText(label)).toBeInTheDocument();
    }
    expect(
      within(card).getAllByText("Not available yet").length,
    ).toBeGreaterThan(3);
    expect(
      screen.getByText(/Photo upload is not available yet/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the email topics as disabled switches", () => {
    render(<ProfileSettings />);

    const card = screen.getByRole("region", { name: "Email notifications" });
    const boxes = within(card).getAllByRole("checkbox");
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) expect(box).toBeDisabled();
    expect(within(card).getByText("Session reminders")).toBeInTheDocument();
    expect(within(card).getByText("Not available yet")).toBeInTheDocument();
  });
});

describe("what depends on permissions", () => {
  it("shows the platform topics to someone who reviews organizers", () => {
    grant(
      "PROFILE_VIEW",
      "PROFILE_MANAGE",
      "NOTIFICATION_MANAGE",
      "ORGANIZER_VERIFY",
    );
    render(<ProfileSettings />);

    expect(screen.getByText("A new organizer applies")).toBeInTheDocument();
    expect(screen.queryByText("Session reminders")).not.toBeInTheDocument();
  });

  it("hides the email card without NOTIFICATION_MANAGE", () => {
    grant("PROFILE_VIEW", "PROFILE_MANAGE");
    render(<ProfileSettings />);

    expect(
      screen.queryByRole("region", { name: "Email notifications" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Email notifications" }),
    ).not.toBeInTheDocument();
  });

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
