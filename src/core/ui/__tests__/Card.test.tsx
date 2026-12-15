/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { Card } from "..";

describe("Card", () => {
  it("shows its title, description and action, and names the card by its title", () => {
    render(
      <Card
        title="Registrations"
        description="Last 14 days"
        action={<a href="/x">More</a>}
      >
        Body
      </Card>,
    );

    const card = screen.getByRole("region", { name: "Registrations" });
    expect(card).toHaveTextContent("Last 14 days");
    expect(screen.getByRole("link", { name: "More" })).toBeInTheDocument();
    expect(card).toHaveTextContent("Body");
  });

  it("by default keeps the height of its content", () => {
    render(<Card title="Plain">Body</Card>);

    const card = screen.getByRole("region", { name: "Plain" });
    expect(card).not.toHaveClass("h-full");
    expect(card).not.toHaveClass("flex");
  });

  it("with fill: stretches to the row and lets its content grow, so a shorter card leaves no gap", () => {
    render(
      <Card title="Chart" fill>
        <div data-testid="content">Body</div>
      </Card>,
    );

    const card = screen.getByRole("region", { name: "Chart" });
    // The card is a column as tall as its row …
    expect(card).toHaveClass("flex", "h-full", "flex-col");
    // … and the box around the content takes whatever height is left under the heading.
    const body = screen.getByTestId("content").parentElement;
    expect(body).toHaveClass("flex", "flex-1", "flex-col", "p-5");
  });

  it("with fill and flush: no padding around the content, which still grows", () => {
    render(
      <Card title="Table" fill flush>
        <div data-testid="content">Rows</div>
      </Card>,
    );

    const body = screen.getByTestId("content").parentElement;
    expect(body).toHaveClass("flex-1");
    expect(body).not.toHaveClass("p-5");
  });
});
