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
  profileApiService: { getMyProfile: jest.fn() },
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
      "+91 98765 43210",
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
