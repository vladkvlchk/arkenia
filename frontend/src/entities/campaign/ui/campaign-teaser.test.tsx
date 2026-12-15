import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Campaign } from "../types";
import { CampaignTeaser } from "./campaign-teaser";

const ADDRESS = "0xce9ce282137528c916a15ad5542403bff51845ca" as const;

function campaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    address: ADDRESS,
    name: "Aurora Compute",
    description: "GPU cloud for small AI labs, billed hourly.",
    creator: { address: "0x9999999999999999999999999999999999999999" },
    status: "open",
    poolClosed: false,
    poolBalance: 60_000,
    totalDeposited: 120_000,
    totalWithdrawn: 45_000,
    totalReturned: 15_000,
    cohortCount: 2,
    believers: 48,
    createdAt: "2026-03-12T10:00:00.000Z",
    ...overrides,
  };
}

describe("CampaignTeaser", () => {
  it("is one link, named after the campaign it leads to", () => {
    render(<CampaignTeaser campaign={campaign()} />);

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Aurora Compute" })).toHaveAttribute("href", `/campaign/${ADDRESS}`);
  });

  // Four amounts of a campaign are of the same kind and easy to mix up. These two are not what is left in
  // the pool and not what came back.
  it("says how much was deposited and how much of it was sent to work", () => {
    render(<CampaignTeaser campaign={campaign()} />);

    expect(screen.getByText("deposited").parentElement).toHaveTextContent("120 000");
    expect(screen.getByText(/sent to work/)).toHaveTextContent("45 000 sent to work");
  });

  it.each([
    [1, "1 investor"],
    [48, "48 investors"],
  ])("counts %i as %s", (believers, text) => {
    render(<CampaignTeaser campaign={campaign({ believers })} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  // "Open" on a photo reads as "you can deposit here", which a closed pool no longer allows.
  it("shows a closed pool as closed, never as open", () => {
    render(<CampaignTeaser campaign={campaign({ poolClosed: true })} />);

    expect(screen.getByText("Pool closed")).toBeInTheDocument();
    expect(screen.queryByText("Open")).not.toBeInTheDocument();
  });

  it("shows a returning campaign with a closed pool as both", () => {
    render(<CampaignTeaser campaign={campaign({ status: "returning", poolClosed: true })} />);

    expect(screen.getByText("Returning")).toBeInTheDocument();
    expect(screen.getByText("Pool closed")).toBeInTheDocument();
  });
});
