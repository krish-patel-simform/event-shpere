import { notificationEmail } from "../notification.template";

const base = {
  firstName: "Olga",
  title: "Doors open early",
  body: "At 8:00.",
  isUrgent: true,
  action: {
    label: "View event",
    url: "https://app.test/events/cloud-native-day",
  },
};

describe("notificationEmail", () => {
  it("greets by name, shows the title, the message and the link, in HTML and in text", () => {
    const { subject, html, text } = notificationEmail(base);

    expect(subject).toBe("Urgent: Doors open early");
    for (const body of [html, text]) {
      expect(body).toContain("Olga");
      expect(body).toContain("Doors open early");
      expect(body).toContain("At 8:00.");
      expect(body).toContain("https://app.test/events/cloud-native-day");
    }
    expect(html).toContain(
      '<a href="https://app.test/events/cloud-native-day">View event</a>',
    );
  });

  it("marks an urgent one in the subject and the body, and a normal one in neither", () => {
    const urgent = notificationEmail(base);
    const normal = notificationEmail({ ...base, isUrgent: false });

    expect(urgent.subject.startsWith("Urgent: ")).toBe(true);
    expect(urgent.html).toContain("Urgent");
    expect(urgent.text).toContain("URGENT");
    expect(normal.subject).toBe("Doors open early");
    expect(normal.html).not.toContain("Urgent");
    expect(normal.text).not.toContain("URGENT");
  });

  it("escapes what an organizer typed before it goes into HTML", () => {
    const { html } = notificationEmail({
      ...base,
      firstName: "<b>Olga</b>",
      title: '<script>alert("x")</script>',
      body: "a < b & c > d",
    });

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Olga</b>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("a &lt; b &amp; c &gt; d");
  });

  it("escapes the link text and address, so a link cannot break out of its attribute", () => {
    const { html } = notificationEmail({
      ...base,
      action: { label: "Open <now>", url: 'https://app.test/x"onmouseover="y' },
    });

    expect(html).not.toContain('"onmouseover="');
    expect(html).toContain("Open &lt;now&gt;");
  });

  it("keeps the subject on ONE line, so a line break in the title is not a second header", () => {
    const { subject } = notificationEmail({
      ...base,
      title: "Hall change\r\nBcc: someone@evil.test",
    });

    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject).toBe("Urgent: Hall change Bcc: someone@evil.test");
  });

  it("keeps the line breaks of the message", () => {
    const { html } = notificationEmail({ ...base, body: "Line one\nLine two" });

    expect(html).toContain("Line one<br>Line two");
  });

  it("leaves out the message and the link when there are none", () => {
    const { html, text } = notificationEmail({
      ...base,
      body: "  ",
      action: undefined,
    });

    expect(html).not.toContain("<a ");
    expect(html.match(/<p>/g)).toHaveLength(4);
    expect(text).not.toContain("View event");
  });
});
