import { readdirSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteFooter } from "./site-footer/site-footer";
import { SiteHeader } from "./site-header/site-header";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/careers") }));
vi.mock("next/navigation", () => ({ usePathname }));
vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ status: "disconnected", connect() {}, disconnect() {}, switchNetwork() {} }),
}));

/** The addresses of the app, read from its folders: "/campaign/[address]" for one with a parameter. */
const PAGES = readdirSync(join(__dirname, "../app"), { recursive: true, encoding: "utf8" })
  .filter((path) => /(^|\/)page\.tsx$/.test(path))
  .map((path) => `/${path.replace(/\(\w+\)\/|\/?page\.tsx$/g, "")}`);

const leadsToPage = (href: string) =>
  PAGES.some((page) => new RegExp(`^${page.replace(/\[\w+\]/g, "[^/]+")}$`).test(href.split("#")[0]));

describe("the header and the footer of the site", () => {
  it("know the pages of the app", () => {
    expect(PAGES).toEqual(expect.arrayContaining(["/", "/campaigns", "/create"]));
    expect(leadsToPage("/about")).toBe(false);
  });

  it.each([
    ["header", <SiteHeader key="header" />],
    ["footer", <SiteFooter key="footer" />],
  ])("lead only to pages that exist (%s)", (_, part) => {
    render(part);
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href")!);
    const inside = links.filter((href) => href.startsWith("/"));

    expect(inside.length).toBeGreaterThan(0);
    expect(inside.filter((href) => !leadsToPage(href))).toEqual([]);
  });

  it("lead home from the mark in the header, which has no text of its own", () => {
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Arkenia" })).toHaveAttribute("href", "/");
  });

  it("leave the top of the landing to its bridge", () => {
    usePathname.mockReturnValueOnce("/");
    const { container } = render(<SiteHeader />);

    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    { network: "the testnet", chain: "84532", offered: ["/faucet"] },
    { network: "the real network", chain: "8453", offered: [] },
  ])("offer test money on every page of the testnet, and nowhere else ($network)", async ({ chain, offered }) => {
    vi.stubEnv("NEXT_PUBLIC_CHAIN_ID", chain);
    vi.resetModules();
    const { SiteFooter } = await import("./site-footer/site-footer");
    render(<SiteFooter />);

    const links = screen.queryAllByRole("link", { name: "Get test USDC" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(offered);
    vi.unstubAllEnvs();
  });

  it("say on which page somebody is", () => {
    usePathname.mockReturnValueOnce("/campaigns");
    render(<SiteHeader />);

    const current = screen.getAllByRole("link").filter((link) => link.hasAttribute("aria-current"));
    expect(current.map((link) => link.textContent)).toEqual(["Campaigns"]);
  });
});
