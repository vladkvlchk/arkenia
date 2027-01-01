import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CampaignLinks } from "./campaign-links";

const links = () => screen.queryAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);

describe("CampaignLinks", () => {
  it("leads to what the creator gave, in the same order every time", () => {
    render(<CampaignLinks links={{ discord: "https://discord.gg/aurora", website: "https://aurora.xyz/" }} />);
    expect(links()).toEqual([
      ["Website", "https://aurora.xyz/"],
      ["Discord", "https://discord.gg/aurora"],
    ]);
  });

  // The creator of a campaign is anybody, and the page behind the address is theirs.
  it("shows where it leads, and gives the other page no hold on this one", () => {
    render(<CampaignLinks links={{ website: "https://aurora.xyz/" }} />);
    const link = screen.getByRole("link", { name: "Website" });
    expect(link).toHaveAttribute("title", "https://aurora.xyz/");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it.each([
    { website: "javascript:alert(document.cookie)" },
    { website: "http://aurora.xyz/" },
    { x: "https://evil.com/aurora" },
    { discord: "https://discord.gg.evil.com/aurora" },
  ])("does not trust the server with %j", (wrong) => {
    render(<CampaignLinks links={wrong} />);
    expect(links()).toEqual([]);
  });
});
