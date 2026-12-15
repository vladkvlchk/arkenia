import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, CampaignStatus } from "@/entities/campaign";
import { OpenCampaigns } from "./open-campaigns";

const list = vi.hoisted(() => ({ campaigns: [] as Campaign[], isLoading: false }));

vi.mock("@/lib/hooks/campaign-data", () => ({ useAllCampaigns: () => list }));

function campaign(name: string, status: CampaignStatus): Campaign {
  return {
    address: `0x${name.toLowerCase()}`,
    name,
    description: "",
    angel: { address: "0x9999999999999999999999999999999999999999" },
    status,
    poolBalance: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    totalReturned: 0,
    cohortCount: 0,
    believers: 0,
    createdAt: "2026-03-12T10:00:00.000Z",
  };
}

const shown = () => screen.queryAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

beforeEach(() => {
  list.campaigns = [];
  list.isLoading = false;
});

describe("OpenCampaigns", () => {
  it("shows three campaigns that take deposits, and no others", () => {
    list.campaigns = [
      campaign("A", "closed"),
      campaign("B", "open"),
      campaign("C", "returning"),
      campaign("D", "open"),
      campaign("E", "open"),
      campaign("F", "open"),
    ];
    render(<OpenCampaigns />);

    expect(shown()).toEqual(["B", "D", "E"]);
  });

  it("shows the latest ones when none is open", () => {
    list.campaigns = [campaign("A", "closed"), campaign("B", "returning")];
    render(<OpenCampaigns />);

    expect(shown()).toEqual(["A", "B"]);
  });

  it("offers to start the first campaign where there is none", () => {
    render(<OpenCampaigns />);

    expect(screen.getByText(/No open campaigns yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create campaign" })).toHaveAttribute("href", "/create");
  });

  // "None yet" would be false while nobody has answered.
  it("does not say there is none before it knows", () => {
    list.isLoading = true;
    render(<OpenCampaigns />);

    expect(screen.queryByText(/No open campaigns yet/)).not.toBeInTheDocument();
  });
});
