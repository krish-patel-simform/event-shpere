/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { AVATAR_MAX_BYTES } from "../../constants";
import { AvatarControls } from "../AvatarControls";

const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";

const png = () =>
  new File([new Uint8Array([1, 2, 3])], "me.png", { type: "image/png" });

function renderControls(
  props: Partial<React.ComponentProps<typeof AvatarControls>> = {},
) {
  const onUpload = jest.fn().mockResolvedValue({ avatarUrl: PHOTO });
  const onRemove = jest.fn().mockResolvedValue({ avatarUrl: null });
  const utils = render(
    <AvatarControls
      hasPhoto={false}
      canEdit
      onUpload={onUpload}
      onRemove={onRemove}
      {...props}
    />,
  );
  const fileBox = () =>
    screen.getByLabelText("Profile photo file") as HTMLInputElement;
  return { ...utils, onUpload, onRemove, fileBox };
}

// applyAccept is off so a test can choose a file the box would normally filter out: the quick
// check in the component must hold even if the browser's own filter is bypassed.
const setup = () => userEvent.setup({ applyAccept: false });

describe("AvatarControls: what is shown", () => {
  it("offers 'Upload photo' and the rules when there is no photo yet", () => {
    renderControls();

    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove photo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("JPEG, PNG or WebP, up to 2 MB."),
    ).toBeInTheDocument();
  });

  it("offers 'Replace photo' and 'Remove photo' when there is one", () => {
    renderControls({ hasPhoto: true });

    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove photo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Upload photo" }),
    ).not.toBeInTheDocument();
  });

  it("has no 'Remove photo' when there is no way to remove it (a speaker's public photo)", () => {
    renderControls({ hasPhoto: true, onRemove: undefined });

    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove photo" }),
    ).not.toBeInTheDocument();
  });

  it("waits while the photo is still being read: no upload, no guess about 'Upload' or 'Replace'", () => {
    renderControls({ photoState: "loading" });

    expect(
      screen.getByRole("button", { name: "Loading photo…" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Upload photo" }),
    ).not.toBeInTheDocument();
  });

  it("says so, and uses the safe wording 'Replace photo', when the photo could not be read", () => {
    renderControls({ photoState: "error", onRemove: undefined });

    expect(
      screen.getByText(/couldn't load your current photo/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace photo" })).toBeEnabled();
  });

  it("shows no such note when the photo was read", () => {
    renderControls({ hasPhoto: true });

    expect(
      screen.queryByText(/couldn't load your current photo/i),
    ).not.toBeInTheDocument();
  });

  it("adds the note after the rules when there is one", () => {
    renderControls({ note: "This is also your public speaker photo." });

    expect(
      screen.getByText(
        "JPEG, PNG or WebP, up to 2 MB. This is also your public speaker photo.",
      ),
    ).toBeInTheDocument();
  });

  it("shows nothing at all for someone who may not edit", () => {
    const { container } = renderControls({ canEdit: false, hasPhoto: true });

    expect(container).toBeEmptyDOMElement();
  });

  it("only lets the file box take JPEG, PNG and WebP", () => {
    const { fileBox } = renderControls();

    expect(fileBox()).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp",
    );
  });
});

describe("AvatarControls: choosing a photo", () => {
  it("sends the chosen file and says the photo was updated", async () => {
    const { onUpload, fileBox } = renderControls();
    const file = png();

    await setup().upload(fileBox(), file);

    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(onUpload).toHaveBeenCalledWith(file);
    expect(
      await screen.findByText("Your photo was updated."),
    ).toBeInTheDocument();
  });

  it("opens the file box from the button", async () => {
    const { fileBox } = renderControls();
    const click = jest.spyOn(fileBox(), "click");

    await setup().click(screen.getByRole("button", { name: "Upload photo" }));

    expect(click).toHaveBeenCalledTimes(1);
  });

  it("shows 'Uploading…' and disables both buttons while the photo is sent", async () => {
    let finish: (value: { avatarUrl: string }) => void = () => {};
    const onUpload = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { fileBox } = renderControls({ hasPhoto: true, onUpload });

    await setup().upload(fileBox(), png());

    const busy = await screen.findByRole("button", { name: "Uploading…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeDisabled();

    finish({ avatarUrl: PHOTO });
    expect(
      await screen.findByRole("button", { name: "Replace photo" }),
    ).toBeEnabled();
  });

  it("forgets the choice after it, so the same file can be chosen again", async () => {
    const { fileBox } = renderControls();

    await setup().upload(fileBox(), png());
    await screen.findByText("Your photo was updated.");

    expect(fileBox().files).toHaveLength(0);
  });

  describe("a file that is obviously wrong never starts an upload", () => {
    it("refuses a type that is not JPEG, PNG or WebP", async () => {
      const { onUpload, fileBox } = renderControls();

      await setup().upload(
        fileBox(),
        new File(["x"], "me.gif", { type: "image/gif" }),
      );

      expect(
        await screen.findByText("Use a JPEG, PNG or WebP image."),
      ).toBeInTheDocument();
      expect(screen.getByText("Photo not changed")).toBeInTheDocument();
      expect(onUpload).not.toHaveBeenCalled();
    });

    it("refuses a file over 2 MB", async () => {
      const { onUpload, fileBox } = renderControls();
      const big = new File(["x"], "big.png", { type: "image/png" });
      Object.defineProperty(big, "size", { value: AVATAR_MAX_BYTES + 1 });

      await setup().upload(fileBox(), big);

      expect(
        await screen.findByText("The photo must be 2 MB or smaller."),
      ).toBeInTheDocument();
      expect(onUpload).not.toHaveBeenCalled();
    });

    it("refuses an empty file", async () => {
      const { onUpload, fileBox } = renderControls();

      await setup().upload(
        fileBox(),
        new File([], "empty.png", { type: "image/png" }),
      );

      expect(
        await screen.findByText("That file is empty. Choose another photo."),
      ).toBeInTheDocument();
      expect(onUpload).not.toHaveBeenCalled();
    });
  });

  describe("when the server refuses or fails", () => {
    it("shows what the server said about a refused photo (400), as an alert", async () => {
      const onUpload = jest
        .fn()
        .mockRejectedValue(
          new ApiError(
            400,
            "VALIDATION_ERROR",
            "Use a JPEG, PNG or WebP image.",
          ),
        );
      const { fileBox } = renderControls({ onUpload });

      await setup().upload(fileBox(), png());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Use a JPEG, PNG or WebP image.",
      );
      expect(screen.queryByText("Your photo was updated.")).toBeNull();
    });

    it("shows 'not available right now' for a 503", async () => {
      const onUpload = jest
        .fn()
        .mockRejectedValue(
          new ApiError(
            503,
            "AVATAR_UNAVAILABLE",
            "Profile photos are not available right now. Try again later.",
          ),
        );
      const { fileBox } = renderControls({ onUpload });

      await setup().upload(fileBox(), png());

      expect(
        await screen.findByText(
          "Profile photos are not available right now. Try again later.",
        ),
      ).toBeInTheDocument();
    });

    it("asks to wait after too many changes (429)", async () => {
      const onUpload = jest
        .fn()
        .mockRejectedValue(new ApiError(429, "RATE_LIMITED", "Too many"));
      const { fileBox } = renderControls({ onUpload });

      await setup().upload(fileBox(), png());

      expect(
        await screen.findByText(
          "Too many photo changes. Wait a minute and try again.",
        ),
      ).toBeInTheDocument();
    });

    it("never shows the detail of an unexpected failure", async () => {
      const onUpload = jest
        .fn()
        .mockRejectedValue(new ApiError(500, "SERVER", "stack trace here"));
      const { fileBox } = renderControls({ onUpload });

      await setup().upload(fileBox(), png());

      expect(
        await screen.findByText(
          "We couldn't update your photo. Try again in a moment.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("stack trace here")).toBeNull();
    });

    it("lets the person try again, and the new try clears the old message", async () => {
      const onUpload = jest
        .fn()
        .mockRejectedValueOnce(new ApiError(500, "SERVER", "boom"))
        .mockResolvedValue({ avatarUrl: PHOTO });
      const { fileBox } = renderControls({ onUpload });
      const user = setup();

      await user.upload(fileBox(), png());
      await screen.findByText("Photo not changed");
      await user.upload(fileBox(), png());

      expect(
        await screen.findByText("Your photo was updated."),
      ).toBeInTheDocument();
      expect(screen.queryByText("Photo not changed")).toBeNull();
      expect(onUpload).toHaveBeenCalledTimes(2);
    });
  });
});

describe("AvatarControls: the messages", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const timedSetup = () =>
    userEvent.setup({
      applyAccept: false,
      advanceTimers: jest.advanceTimersByTime,
    });

  it("lets the success message go away on its own after a few seconds, not before", async () => {
    const { fileBox } = renderControls();
    await timedSetup().upload(fileBox(), png());
    expect(
      await screen.findByText("Your photo was updated."),
    ).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(4900));
    expect(screen.getByText("Your photo was updated.")).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(200));
    expect(screen.queryByText("Your photo was updated.")).toBeNull();
  });

  it("does the same for 'Your photo was removed.'", async () => {
    renderControls({ hasPhoto: true });
    await timedSetup().click(
      screen.getByRole("button", { name: "Remove photo" }),
    );
    expect(
      await screen.findByText("Your photo was removed."),
    ).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5100));
    expect(screen.queryByText("Your photo was removed.")).toBeNull();
  });

  it("keeps an error on screen until the person acts again", async () => {
    const { fileBox } = renderControls({
      onUpload: jest.fn().mockRejectedValue(new Error("boom")),
    });
    await timedSetup().upload(fileBox(), png());
    expect(await screen.findByText("Photo not changed")).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(60_000));
    expect(screen.getByText("Photo not changed")).toBeInTheDocument();
  });
});

describe("AvatarControls: removing the photo", () => {
  it("asks to remove it and says it was removed", async () => {
    const { onRemove } = renderControls({ hasPhoto: true });

    await setup().click(screen.getByRole("button", { name: "Remove photo" }));

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Your photo was removed."),
    ).toBeInTheDocument();
  });

  it("shows 'Removing…' while it runs", async () => {
    let finish: (value: { avatarUrl: null }) => void = () => {};
    const onRemove = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderControls({ hasPhoto: true, onRemove });

    await setup().click(screen.getByRole("button", { name: "Remove photo" }));

    expect(
      await screen.findByRole("button", { name: "Removing…" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeDisabled();
    finish({ avatarUrl: null });
    await screen.findByText("Your photo was removed.");
  });

  it("says it could not remove the photo when that fails, without the detail", async () => {
    const onRemove = jest
      .fn()
      .mockRejectedValue(new ApiError(500, "SERVER", "stack trace here"));
    renderControls({ hasPhoto: true, onRemove });

    await setup().click(screen.getByRole("button", { name: "Remove photo" }));

    expect(
      await screen.findByText(
        "We couldn't update your photo. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("stack trace here")).toBeNull();
  });
});
