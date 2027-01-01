import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoneyChart } from "./money-chart";

/** Longer than the whole example plays. */
const ALL_OF_IT = 10_000;

let scrollIntoView: () => void;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        scrollIntoView = () => act(() => seen([{ isIntersecting: true }]));
      }
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pause = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** The legend, as numbers: what is in the pool, what is at work, what came back. */
function amounts() {
  return screen.getAllByRole("definition").map((figure) => Number(figure.textContent!.replace(/\D/g, "")));
}

function step(name: string) {
  return within(screen.getByRole("group", { name: "Steps of the example" })).getByRole("button", { name });
}

describe("MoneyChart", () => {
  // The figures are made up. Right under the name of the site they would pass for its totals.
  it("says in plain sight that it is an example", () => {
    render(<MoneyChart />);

    expect(screen.getByText("Example:")).toBeVisible();
  });

  it("starts with all of the money in the pool, and waits there until somebody sees it", () => {
    render(<MoneyChart />);
    pause(ALL_OF_IT);

    expect(amounts()).toEqual([150_000, 0, 0]);
  });

  it("plays to the end once it is in view, and stays there", () => {
    render(<MoneyChart />);
    scrollIntoView();
    pause(ALL_OF_IT);
    pause(ALL_OF_IT);

    expect(amounts()).toEqual([93_000, 39_500, 17_500]);
    expect(step("Returned")).toHaveAttribute("aria-pressed", "true");
  });

  // The example is about where money is. It may move, but it may not appear or get lost on the way.
  it("has the same amount of money at every step", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoneyChart />);

    for (const name of ["Pool", "At work", "Returned"]) {
      await user.click(step(name));
      expect(amounts().reduce((sum, amount) => sum + amount)).toBe(150_000);
    }
  });

  // The page has no colour for money, so the look of a dot is all that says where its money is.
  it("draws as many dots of each kind as the legend counts", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoneyChart />);

    for (const name of ["Pool", "At work", "Returned"]) {
      await user.click(step(name));

      const kinds = new Map<string, number>();
      for (const dot of screen.getByRole("img").children) {
        const look = dot.getAttribute("class")!;
        kinds.set(look, (kinds.get(look) ?? 0) + 500);
      }
      expect([...kinds.values()]).toEqual(amounts().filter((amount) => amount > 0));
    }
  });

  it("stops playing when somebody picks a step", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoneyChart />);
    scrollIntoView();

    await user.click(step("Pool"));
    pause(ALL_OF_IT);

    expect(amounts()).toEqual([150_000, 0, 0]);
  });

  it("shows the outcome at once to somebody who asked for less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<MoneyChart />);

    expect(amounts()).toEqual([93_000, 39_500, 17_500]);
  });
});
