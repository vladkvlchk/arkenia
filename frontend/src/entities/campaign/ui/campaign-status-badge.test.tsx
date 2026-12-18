import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CampaignStatusBadge } from "./campaign-status-badge";

/**
 * "Open" tells people they can still put money in. After the creator closes the pool every deposit
 * fails, so the badge must not say "Open" any more, on the card, in the table or on the page.
 */
describe("CampaignStatusBadge", () => {
  it("shows only the status while the pool takes deposits", () => {
    render(<CampaignStatusBadge status="open" poolClosed={false} />);

    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.queryByText("Pool closed")).not.toBeInTheDocument();
  });

  it("does not call a closed pool open", () => {
    render(<CampaignStatusBadge status="open" poolClosed />);

    expect(screen.queryByText("Open")).not.toBeInTheDocument();
    expect(screen.getByText("Pool closed")).toBeInTheDocument();
  });

  // Returns still flow to the cohorts of a closed pool, so both facts are true at once.
  it("shows a returning campaign as returning, and its pool as closed", () => {
    render(<CampaignStatusBadge status="returning" poolClosed />);

    expect(screen.getByText("Returning")).toBeInTheDocument();
    expect(screen.getByText("Pool closed")).toBeInTheDocument();
  });
});
