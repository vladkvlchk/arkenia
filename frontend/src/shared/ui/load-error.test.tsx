import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LoadError } from "./load-error";

describe("LoadError", () => {
  it("shows that it is asking, and can be told to ask again", async () => {
    let end = () => {};
    const onRetry = vi.fn(() => new Promise<void>((done) => (end = done)));
    render(<LoadError onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "Retry" });
    expect(button).toHaveAttribute("aria-busy", "false");

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-busy", "true");
    // In a browser a button that is disabled loses the focus.
    expect(button).toBeEnabled();
    // Nobody has to be asked twice at the same time.
    await userEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);

    await act(async () => end());
    expect(button).toHaveAttribute("aria-busy", "false");
    await userEvent.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
