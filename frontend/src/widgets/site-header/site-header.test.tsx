import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteHeader } from "./site-header";

vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  useAccount: () => ({ isConnected: false, chainId: undefined }),
  useSwitchChain: () => ({ switchChain() {}, isPending: false }),
}));
vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ status: "disconnected", connect() {}, disconnect() {}, switchNetwork() {} }),
}));

describe("SiteHeader", () => {
  it("leads home and connects the wallet", () => {
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Arkenia" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: /connect/i })).toBeInTheDocument();
  });
});
