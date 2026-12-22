/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { profileApiService } from "../../api/profile-api.service";
import { TEST_PROFILE } from "../../__fixtures__/profile";
import { MyProfile } from "../MyProfile";

jest.mock("../../api/profile-api.service", () => ({
  profileApiService: {
    getMyProfile: jest.fn(),
    updateMyProfile: jest.fn(),
    changeMyPassword: jest.fn(),
  },
}));
const api = jest.mocked(profileApiService);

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
