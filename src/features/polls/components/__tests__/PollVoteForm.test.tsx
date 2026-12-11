/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PollDto } from "../../schemas/poll.schemas";
import { PollVoteForm } from "../PollVoteForm";

const poll = {
  id: "00000000-0000-4000-8000-0000000000a1",
  type: "single_choice",
  options: [
    { id: "00000000-0000-4000-8000-0000000000b1", label: "Server Components" },
    { id: "00000000-0000-4000-8000-0000000000b2", label: "Edge runtime" },
  ],
} as unknown as PollDto;

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("PollVoteForm: offline", () => {
  it("keeps Submit vote off while offline, even with an option chosen, and says why", async () => {
    const onSubmit = jest.fn();
    render(<PollVoteForm poll={poll} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByLabelText("Server Components"));
    expect(screen.getByRole("button", { name: "Submit vote" })).toBeEnabled();

    act(() => setBrowserOnline(false));

    const submit = screen.getByRole("button", { name: "Submit vote" });
    expect(submit).toBeDisabled();
    expect(
      screen.getByText("You're offline. Reconnect to vote."),
    ).toBeInTheDocument();
    await userEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("lets the vote go again when the connection returns", async () => {
    const onSubmit = jest.fn();
    render(<PollVoteForm poll={poll} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByLabelText("Edge runtime"));
    act(() => setBrowserOnline(false));

    act(() => setBrowserOnline(true));
    await userEvent.click(screen.getByRole("button", { name: "Submit vote" }));

    expect(onSubmit).toHaveBeenCalledWith([
      "00000000-0000-4000-8000-0000000000b2",
    ]);
    expect(screen.queryByText(/You're offline/)).toBeNull();
  });
});
