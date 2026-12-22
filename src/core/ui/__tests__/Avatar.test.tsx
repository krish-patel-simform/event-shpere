/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { fireEvent, render } from "@testing-library/react";
import { Avatar, getInitials } from "../Avatar";

const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";

const image = (container: HTMLElement) => container.querySelector("img");

describe("getInitials", () => {
  it.each([
    ["Ananya Rao", "AR"],
    ["  ananya   rao ", "AR"],
    ["Ananya", "A"],
    ["Mary Jane Watson", "MW"],
    ["", ""],
  ])("turns %j into %j", (name, initials) => {
    expect(getInitials(name)).toBe(initials);
  });
});

describe("Avatar", () => {
  it("shows the initials when there is no photo", () => {
    const { container } = render(<Avatar name="Ananya Rao" />);

    expect(container).toHaveTextContent("AR");
    expect(image(container)).toBeNull();
  });

  it.each([null, undefined, ""])(
    "shows the initials for the photo %j",
    (src) => {
      const { container } = render(<Avatar name="Ananya Rao" src={src} />);

      expect(container).toHaveTextContent("AR");
      expect(image(container)).toBeNull();
    },
  );

  it("shows the photo when there is one, as a decorative image", () => {
    const { container } = render(<Avatar name="Ananya Rao" src={PHOTO} />);

    const img = image(container);
    expect(img).toHaveAttribute("src", PHOTO);
    // The name is always shown next to it, so a screen reader skips the picture.
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("aria-hidden", "true");
    expect(container).not.toHaveTextContent("AR");
  });

  it("keeps the size classes on the photo, and the caller's can change them", () => {
    const { container } = render(
      <Avatar name="Ananya Rao" src={PHOTO} className="size-16" />,
    );

    expect(image(container)).toHaveClass("rounded-full", "object-cover");
    expect(image(container)).toHaveClass("size-16");
  });

  it("falls back to the initials when the photo cannot be loaded, never a broken image", () => {
    const { container } = render(<Avatar name="Ananya Rao" src={PHOTO} />);

    fireEvent.error(image(container)!);

    expect(image(container)).toBeNull();
    expect(container).toHaveTextContent("AR");
  });

  it("tries a NEW photo again after the old one failed", () => {
    const { container, rerender } = render(
      <Avatar name="Ananya Rao" src={PHOTO} />,
    );
    fireEvent.error(image(container)!);
    expect(image(container)).toBeNull();

    const newer = `${PHOTO}-2`;
    rerender(<Avatar name="Ananya Rao" src={newer} />);

    expect(image(container)).toHaveAttribute("src", newer);
  });

  it("does not try the photo that failed again", () => {
    const { container, rerender } = render(
      <Avatar name="Ananya Rao" src={PHOTO} />,
    );
    fireEvent.error(image(container)!);

    rerender(<Avatar name="Ananya Rao" src={PHOTO} />);

    expect(image(container)).toBeNull();
    expect(container).toHaveTextContent("AR");
  });
});
