/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StaticPreviewPicker } from "../StaticPreviewPicker";

const OPTIONS = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
} as const;

describe("StaticPreviewPicker", () => {
  it("is marked Static and lists every state", () => {
    render(
      <StaticPreviewPicker
        value="normal"
        options={OPTIONS}
        onChange={jest.fn()}
      />,
    );

    expect(screen.getByText("Static")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Normal",
      "Loading",
      "Could not load",
    ]);
    expect(screen.getByLabelText("Preview state")).toHaveValue("normal");
  });

  it("reports the state the reviewer picks", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(
      <StaticPreviewPicker
        value="normal"
        options={OPTIONS}
        onChange={onChange}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(onChange).toHaveBeenCalledWith("error");
  });
});
