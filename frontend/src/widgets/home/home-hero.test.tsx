import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HomeHero } from "./home-hero";

const network = vi.hoisted(() => ({ testnet: true }));

vi.mock("@/shared/config", async (original) => ({
  ...(await original<typeof import("@/shared/config")>()),
  get IS_TESTNET() {
    return network.testnet;
  },
}));

describe("HomeHero", () => {
  it("says what Arkenia is, and leads to the campaigns and to the explanation below", () => {
    render(<HomeHero />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Pooled angel investing, refundable until deployed."
    );
    expect(screen.getByRole("link", { name: "Explore campaigns" })).toHaveAttribute("href", "/campaigns");
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#how-it-works");
  });

  // "Try on testnet" would lead from the testnet to itself.
  it.each([
    { testnet: false, href: "https://testnet.arkenia.xyz" },
    { testnet: true, href: "/faucet" },
  ])("shows a newcomer where to try it for free (testnet: $testnet)", ({ testnet, href }) => {
    network.testnet = testnet;
    render(<HomeHero />);

    expect(screen.getByRole("link", { name: /New here\?/ })).toHaveAttribute("href", href);
  });
});
