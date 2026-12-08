/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { LEGAL_CONTACT_EMAIL } from "../../constants";
import { PrivacyPolicy } from "../PrivacyPolicy";
import { TermsOfService } from "../TermsOfService";

describe("PrivacyPolicy", () => {
  beforeEach(() => {
    render(<PrivacyPolicy />);
  });

  it("has one main heading and a dated, labelled page", () => {
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy policy" }),
    ).toBeVisible();
    expect(screen.getByText("December 8, 2026")).toBeVisible();
  });

  it("explains the Google Calendar data Google asks about", () => {
    expect(
      screen.getByRole("heading", {
        name: /Google Calendar \(Google user data\)/,
      }),
    ).toBeVisible();
    // The three scopes the app really asks for.
    expect(screen.getByText("openid")).toBeVisible();
    expect(screen.getByText("email")).toBeVisible();
    expect(screen.getByText("calendar.events")).toBeVisible();
  });

  it("states the Limited Use commitment and links Google's policy", () => {
    expect(
      screen.getByText(/adhere to the/, { exact: false }),
    ).toHaveTextContent(/including the Limited Use requirements/);
    expect(
      screen.getByRole("link", {
        name: "Google API Services User Data Policy",
      }),
    ).toHaveAttribute(
      "href",
      "https://developers.google.com/terms/api-services-user-data-policy",
    );
  });

  it("tells people how to stop sharing and who to ask", () => {
    expect(
      screen.getByRole("link", {
        name: "your Google account permissions page",
      }),
    ).toHaveAttribute("href", "https://myaccount.google.com/permissions");
    expect(
      screen.getAllByRole("link", { name: LEGAL_CONTACT_EMAIL })[0],
    ).toHaveAttribute("href", `mailto:${LEGAL_CONTACT_EMAIL}`);
  });
});

describe("TermsOfService", () => {
  beforeEach(() => {
    render(<TermsOfService />);
  });

  it("has one main heading and links back to the privacy policy", () => {
    expect(
      screen.getByRole("heading", { level: 1, name: "Terms of service" }),
    ).toBeVisible();
    expect(
      screen.getAllByRole("link", { name: "Privacy policy" })[0],
    ).toHaveAttribute("href", "/privacy");
  });

  it("links the Google part of the terms to the matching privacy section", () => {
    const links = screen.getAllByRole("link", { name: "Privacy policy" });
    expect(links.map((link) => link.getAttribute("href"))).toContain(
      "/privacy#google",
    );
  });
});
