import { readdirSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HomeFooter } from "./home-footer";
import { HomeHeader } from "./home-header";

vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ status: "disconnected", connect() {}, disconnect() {}, switchNetwork() {} }),
}));

/** The addresses of the app, read from its folders: "/campaign/[address]" for one with a parameter. */
const PAGES = readdirSync(join(__dirname, "../../app"), { recursive: true, encoding: "utf8" })
  .filter((path) => /(^|\/)page\.tsx$/.test(path))
  .map((path) => `/${path.replace(/\(\w+\)\/|\/?page\.tsx$/g, "")}`);

const leadsToPage = (href: string) =>
  PAGES.some((page) => new RegExp(`^${page.replace(/\[\w+\]/g, "[^/]+")}$`).test(href.split("#")[0]));

describe("the header and the footer of the landing", () => {
  it("know the pages of the app", () => {
    expect(PAGES).toEqual(expect.arrayContaining(["/", "/campaigns", "/create"]));
    expect(leadsToPage("/about")).toBe(false);
  });

  it.each([
    ["header", <HomeHeader key="header" />],
    ["footer", <HomeFooter key="footer" />],
  ])("lead only to pages that exist (%s)", (_, part) => {
    render(part);
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href")!);
    const inside = links.filter((href) => href.startsWith("/"));

    expect(inside.length).toBeGreaterThan(0);
    expect(inside.filter((href) => !leadsToPage(href))).toEqual([]);
  });

  it("lead home from the mark in the header, which has no text of its own", () => {
    render(<HomeHeader />);

    expect(screen.getByRole("link", { name: "Arkenia" })).toHaveAttribute("href", "/");
  });
});
