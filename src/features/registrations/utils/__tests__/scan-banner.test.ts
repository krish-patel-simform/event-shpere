import { isNewerAnswer, scanBanner, type ScanAnswer } from "../scan-banner";

const answer = (overrides: Partial<ScanAnswer> = {}): ScanAnswer => ({
  id: 1,
  token: {},
  tone: "success",
  title: "Checked in",
  name: "Priya Shah",
  ...overrides,
});

describe("isNewerAnswer", () => {
  it("is new when nothing has been shown yet", () => {
    expect(isNewerAnswer(answer(), null)).toBe(true);
  });

  it("is new for a later scan, and not for an earlier one (closing the newest answer makes an old one 'latest')", () => {
    const shown = answer({ id: 5 });

    expect(isNewerAnswer(answer({ id: 6 }), shown)).toBe(true);
    expect(isNewerAnswer(answer({ id: 4 }), shown)).toBe(false);
  });

  it("is not new for the answer already shown, but is for the same scan answered again", () => {
    const shown = answer({ id: 5 });

    expect(isNewerAnswer(shown, shown)).toBe(false);
    expect(isNewerAnswer(answer({ id: 5, token: {} }), shown)).toBe(true);
  });
});

describe("scanBanner", () => {
  it("is calm and neutral while it waits for a ticket", () => {
    expect(scanBanner({ kind: "ready" })).toEqual({
      tone: "neutral",
      title: "Ready",
      detail: "Show a ticket's QR to the camera.",
    });
  });

  it("says the QR was taken, names the code, and asks for the next ticket, before any answer", () => {
    expect(scanBanner({ kind: "scanned", code: "ES7K3Q9PX2" })).toEqual({
      // Blue: the QR was read, the door has not answered yet (green is for "let them in").
      tone: "info",
      title: "Scanned ✓",
      detail: "ES7K3Q9PX2 is being checked. Next ticket, please.",
    });
  });

  it("tells the person the QR in view was already taken", () => {
    expect(scanBanner({ kind: "repeat" })).toMatchObject({
      tone: "neutral",
      title: "Already scanned",
      detail: "Next ticket, please.",
    });
  });

  it("warns about a QR that is not a ticket, and says nothing was sent", () => {
    expect(scanBanner({ kind: "not-ticket" })).toMatchObject({
      tone: "warning",
      title: "Not a ticket QR",
    });
    expect(scanBanner({ kind: "not-ticket" }).detail).toMatch(
      /Nothing was sent/,
    );
  });

  describe("the door's answer", () => {
    it("green: the name, what happened, and the next ticket", () => {
      expect(scanBanner({ kind: "answer", answer: answer() })).toEqual({
        tone: "success",
        title: "Checked in",
        detail: "Priya Shah. Next ticket, please.",
      });
    });

    it("amber: sends the staff to the status panel instead of saying next", () => {
      const banner = scanBanner({
        kind: "answer",
        answer: answer({
          tone: "warning",
          title: "Already checked in for this day",
        }),
      });

      expect(banner.tone).toBe("warning");
      expect(banner.title).toBe("Already checked in for this day");
      expect(banner.detail).toBe(
        "Priya Shah. Check the answer in the status panel.",
      );
    });

    it("red: never says next, and works when the API named nobody", () => {
      const banner = scanBanner({
        kind: "answer",
        answer: answer({
          tone: "danger",
          title: "Ticket not found",
          name: null,
        }),
      });

      expect(banner.tone).toBe("danger");
      expect(banner.detail).toBe("Check the answer in the status panel.");
      expect(banner.detail).not.toMatch(/next/i);
    });
  });
});
