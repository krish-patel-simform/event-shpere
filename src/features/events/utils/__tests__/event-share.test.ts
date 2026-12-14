import {
  canShareNatively,
  copyToClipboard,
  eventShareUrl,
  isShareCancelled,
} from "../event-share";

describe("eventShareUrl", () => {
  it("is the public page of the event on the origin the app is open on", () => {
    expect(eventShareUrl("https://events.example.com", "tech-conf-2026")).toBe(
      "https://events.example.com/events/tech-conf-2026",
    );
    expect(eventShareUrl("http://localhost:3000", "tech-conf-2026")).toBe(
      "http://localhost:3000/events/tech-conf-2026",
    );
  });

  it("carries nothing from the address bar (no query, no fragment)", () => {
    // The origin comes from window.location.origin, which has neither; a slug cannot add one
    // either, because the API only accepts a-z, 0-9 and dashes.
    expect(eventShareUrl("https://x.test", "a-b")).not.toMatch(/[?#]/);
  });
});

describe("canShareNatively / isShareCancelled", () => {
  it("is true only when navigator.share is a function", () => {
    expect(canShareNatively({ share: jest.fn() })).toBe(true);
    expect(canShareNatively({} as Navigator)).toBe(false);
    expect(canShareNatively(undefined)).toBe(false);
  });

  it("recognises the user closing the share sheet", () => {
    expect(isShareCancelled(new DOMException("closed", "AbortError"))).toBe(
      true,
    );
    expect(isShareCancelled(new DOMException("no", "NotAllowedError"))).toBe(
      false,
    );
    expect(isShareCancelled(new Error("AbortError"))).toBe(false);
  });
});

describe("copyToClipboard", () => {
  it("writes the text and says it worked", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    await expect(
      copyToClipboard("https://x.test", { clipboard: { writeText } as never }),
    ).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://x.test");
  });

  it("is false when the clipboard is missing (an insecure page) or refuses", async () => {
    await expect(copyToClipboard("x", undefined)).resolves.toBe(false);
    await expect(
      copyToClipboard("x", { clipboard: undefined as never }),
    ).resolves.toBe(false);
    await expect(
      copyToClipboard("x", {
        clipboard: {
          writeText: jest.fn().mockRejectedValue(new Error("denied")),
        } as never,
      }),
    ).resolves.toBe(false);
  });
});
