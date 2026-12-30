import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

/**
 * What is checked is what would silently break if somebody edited this file: the accessible name that stands in
 * for a visible label, the value shown while closed, and that an option reaches the page. Radix tests the rest
 * upstream (typeahead, arrow keys, Escape). How the list looks needs a real browser.
 */
const OPTIONS = [
  { value: "new", label: "Newest" },
  { value: "raised", label: "Most raised" },
  { value: "returned", label: "Most returned" },
];

function renderSelect(value = "new", onValueChange = vi.fn()) {
  render(
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-label="Sort campaigns">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

describe("Select trigger", () => {
  /**
   * The visible "Sort" label is gone, so the aria-label is the only thing left saying what this
   * control does. Without it the trigger announces just "Newest" — a value with no subject.
   */
  it("names itself even though no label is visible", () => {
    renderSelect();

    expect(screen.getByRole("combobox", { name: "Sort campaigns" })).toBeInTheDocument();
    expect(screen.queryByText("Sort")).not.toBeInTheDocument();
  });

  it("offers every option once it is opened, and reports the chosen one", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect("new", onValueChange);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(OPTIONS.map((o) => o.label));
    await user.click(screen.getByRole("option", { name: "Most returned" }));

    expect(onValueChange).toHaveBeenCalledWith("returned");
  });

  // A native select shows its selection for free; rendering it is now this component's job.
  it("shows the selected option while closed", () => {
    renderSelect("raised");

    expect(screen.getByRole("combobox")).toHaveTextContent("Most raised");
  });

  it("exposes itself as a combobox, not a plain button", () => {
    renderSelect();

    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("aria-autocomplete", "none");
  });
});
