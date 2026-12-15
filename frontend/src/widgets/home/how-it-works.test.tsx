import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { HowItWorks } from "./how-it-works";

/** The names of the steps that are open. */
const open = () => screen.queryAllByRole("button", { expanded: true }).map((step) => step.textContent);

describe("HowItWorks", () => {
  it("opens one step at a time", async () => {
    render(<HowItWorks />);
    expect(open()).toEqual(["Deposit"]);

    await userEvent.click(screen.getByRole("button", { name: "Profit returned" }));
    expect(open()).toEqual(["Profit returned"]);
  });

  // The picture beside the list is of the open step, so without one it would have nothing to show.
  it("does not close the step that is open", async () => {
    render(<HowItWorks />);

    await userEvent.click(screen.getByRole("button", { name: "Deposit" }));
    expect(open()).toEqual(["Deposit"]);
  });

  it("says plainly which money is at risk", () => {
    render(<HowItWorks />);

    expect(screen.getByRole("region", { name: "Sent to work" })).toHaveTextContent(
      "This money is at risk. The rest stays refundable."
    );
  });
});
