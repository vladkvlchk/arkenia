import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteHeader } from "./site-header";

const at = vi.hoisted(() => ({ path: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => at.path }));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  useAccount: () => ({ isConnected: false, chainId: undefined }),
  useSwitchChain: () => ({ switchChain() {}, isPending: false }),
}));
vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ status: "disconnected", connect() {}, disconnect() {}, switchNetwork() {} }),
}));

describe("SiteHeader", () => {
  it("is the name alone on the landing", () => {
    at.path = "/";
    render(<SiteHeader />);

    expect(screen.getByRole("img", { name: "Arkenia" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("is the bar with the wallet everywhere else", () => {
    at.path = "/campaigns";
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Arkenia" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: /connect/i })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Arkenia" })).not.toBeInTheDocument();
  });
});
