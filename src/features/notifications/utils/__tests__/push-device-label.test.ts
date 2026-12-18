import { pushDeviceLabel } from "../push-device-label";

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

describe("pushDeviceLabel", () => {
  it.each([
    ["Chrome on Windows", CHROME_WINDOWS],
    ["Edge on Windows", `${CHROME_WINDOWS} Edg/120.0.0.0`],
    ["Opera on Windows", `${CHROME_WINDOWS} OPR/106.0.0.0`],
    [
      "Firefox on Linux",
      "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
    ],
    [
      "Safari on macOS",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
    ],
    [
      "Chrome on macOS",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    ],
    [
      "Chrome on Android",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    ],
    [
      "Samsung Internet on Android",
      "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
    ],
    [
      "Safari on iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
    ],
  ])("names %s", (label, userAgent) => {
    expect(pushDeviceLabel(userAgent)).toBe(label);
  });

  it("names only the system when the browser is not recognised", () => {
    expect(pushDeviceLabel("SomeBrowser (Windows NT 10.0)")).toBe("Windows");
  });

  it.each([null, undefined, "", "curl/8.4.0"])(
    "says Unknown device for %p",
    (userAgent) => {
      expect(pushDeviceLabel(userAgent)).toBe("Unknown device");
    },
  );
});
