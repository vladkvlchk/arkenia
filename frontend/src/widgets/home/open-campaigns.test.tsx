import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, CampaignStatus } from "@/entities/campaign";
import { OpenCampaigns } from "./open-campaigns";

const { list, factory } = vi.hoisted(() => ({
  list: { campaigns: [] as Campaign[], isLoading: false },
  factory: { isPaused: false },
}));

vi.mock("@/lib/hooks/campaign-data", () => ({ useAllCampaigns: () => list }));
vi.mock("@/lib/hooks/campaign", () => ({ useIsCreationPaused: () => factory.isPaused }));

function campaign(name: string, status: CampaignStatus, poolClosed = false, totalDeposited = 0, lately = 0): Campaign {
  return {
    address: `0x${name.toLowerCase()}`,
    name,
    description: "",
    creator: { address: "0x9999999999999999999999999999999999999999" },
    status,
    poolClosed,
    poolBalance: 0,
    totalDeposited,
    depositedWithin: { "7": lately, "30": lately, "90": lately },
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
  factory.isPaused = false;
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

    expect(shown()).toEqual(["B", "C", "D"]);
  });

  // The list begins with the newest. On a test network that is somebody's empty "test 1".
  it("begins with those that people put money into", () => {
    list.campaigns = [
      campaign("New", "open"),
      campaign("Newer", "open"),
      campaign("Large", "open", false, 5_000),
      campaign("Lively", "open", false, 900, 300),
    ];
    render(<OpenCampaigns />);

    expect(shown()).toEqual(["Lively", "Large", "New"]);
  });

  // A closed pool takes no deposits, even while no round has been sent to work and its status is still "open".
  it("leaves out a pool its creator has closed", () => {
    list.campaigns = [campaign("A", "open", true), campaign("B", "open"), campaign("C", "open", true)];
    render(<OpenCampaigns />);

    expect(shown()).toEqual(["B"]);
  });

  it("shows those there are when none is open", () => {
    list.campaigns = [campaign("A", "closed"), campaign("B", "returning", true)];
    render(<OpenCampaigns />);

    expect(shown()).toEqual(["A", "B"]);
  });

  it("offers to start the first campaign where there is none", () => {
    render(<OpenCampaigns />);

    expect(screen.getByText(/No open campaigns yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create campaign" })).toHaveAttribute("href", "/create");
  });

  it("invites nobody while new campaigns are paused", () => {
    factory.isPaused = true;
    render(<OpenCampaigns />);

    expect(screen.getByText("No open campaigns yet. New ones are paused right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create campaign" })).not.toBeInTheDocument();
  });

  // "None yet" would be false while nobody has answered.
  it("does not say there is none before it knows", () => {
    list.isLoading = true;
    render(<OpenCampaigns />);

    expect(screen.queryByText(/No open campaigns yet/)).not.toBeInTheDocument();
  });
});
