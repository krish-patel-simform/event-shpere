import { goToGoogle, isGoogleSignInAddress } from "../go-to-google";

describe("isGoogleSignInAddress", () => {
  it("accepts Google's sign-in address", () => {
    expect(
      isGoogleSignInAddress(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id=1",
      ),
    ).toBe(true);
  });

  it.each([
    "https://evil.example.com/o/oauth2/v2/auth",
    "https://accounts.google.com.evil.example.com/x",
    "https://evil.example.com/?u=https://accounts.google.com",
    "http://accounts.google.com/x",
    "javascript:alert(1)",
    "not a url",
    "",
  ])("refuses %s", (url) => {
    expect(isGoogleSignInAddress(url)).toBe(false);
  });
});

describe("goToGoogle", () => {
  it("throws, and goes nowhere, for an address that is not Google's", () => {
    expect(() => goToGoogle("https://evil.example.com/x")).toThrow(
      /not Google/,
    );
  });
});
