import {
  cameraProblem,
  createScanGuard,
  SCAN_COOLDOWN_MS,
} from "../scan-guard";

describe("cameraProblem", () => {
  it("says what to do for each way the camera can fail", () => {
    expect(cameraProblem("permission-denied")).toMatch(/blocked/i);
    expect(cameraProblem("no-camera")).toMatch(/type the ticket code/i);
    expect(cameraProblem("in-use")).toMatch(/another app/i);
    expect(cameraProblem("insecure-context")).toMatch(/https/i);
    expect(cameraProblem("unsupported")).toMatch(/browser/i);
  });

  it("has a plain fallback for any other failure", () => {
    expect(cameraProblem("unknown")).toMatch(/could not start/i);
  });
});

function setup() {
  let time = 1_000_000;
  const guard = createScanGuard(() => time);
  const wait = (ms: number) => {
    time += ms;
  };
  return { guard, wait };
}

describe("createScanGuard", () => {
  it("accepts a ticket code, trimmed and upper-cased", () => {
    const { guard } = setup();

    expect(guard.read("  es7k3q9px2 ")).toEqual({
      kind: "accept",
      code: "ES7K3Q9PX2",
    });
  });

  it("ignores the same QR read again straight away (the camera sees it many times a second)", () => {
    const { guard, wait } = setup();

    expect(guard.read("ES7K3Q9PX2").kind).toBe("accept");
    wait(200);
    expect(guard.read("ES7K3Q9PX2")).toEqual({ kind: "repeat" });
    wait(200);
    expect(guard.read("es7k3q9px2")).toEqual({ kind: "repeat" });
  });

  it("accepts a DIFFERENT QR at once, while the first is still being checked", () => {
    const { guard, wait } = setup();

    guard.read("ES7K3Q9PX2");
    wait(100);

    expect(guard.read("ES8M4R2NV5")).toEqual({
      kind: "accept",
      code: "ES8M4R2NV5",
    });
  });

  it("accepts the same QR again once the cooldown has passed with nothing in front of the camera", () => {
    const { guard, wait } = setup();

    guard.read("ES7K3Q9PX2");
    wait(SCAN_COOLDOWN_MS);

    expect(guard.read("ES7K3Q9PX2").kind).toBe("accept");
  });

  it("keeps ignoring a QR that stays in front of the camera: every sighting extends the cooldown", () => {
    const { guard, wait } = setup();

    guard.read("ES7K3Q9PX2");
    // Seen every second for 20 seconds: far longer than one cooldown.
    for (let second = 0; second < 20; second++) {
      wait(1_000);
      expect(guard.read("ES7K3Q9PX2")).toEqual({ kind: "repeat" });
    }
  });

  it.each([
    ["a website", "https://example.com/ticket/ES7K3Q9PX2"],
    ["a sentence", "hello world"],
    ["a code with a symbol", "ES7K3-Q9PX2"],
    ["only spaces", "   "],
    ["an empty reading", ""],
    ["too long to be a ticket", "A".repeat(33)],
  ])("says %s is not a ticket and sends nothing", (_name, raw) => {
    const { guard } = setup();

    expect(guard.read(raw)).toEqual({ kind: "not-a-ticket" });
  });

  it("tells the staff about a wrong QR once, not on every reading", () => {
    const { guard, wait } = setup();

    expect(guard.read("https://example.com")).toEqual({ kind: "not-a-ticket" });
    wait(300);
    expect(guard.read("https://example.com")).toEqual({ kind: "repeat" });
  });

  it("forgets everything on reset, so the same QR can be read again", () => {
    const { guard } = setup();
    guard.read("ES7K3Q9PX2");

    guard.reset();

    expect(guard.read("ES7K3Q9PX2").kind).toBe("accept");
  });
});
