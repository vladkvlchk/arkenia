import { useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createConfig, http, useAccount, useConnect, WagmiProvider } from "wagmi";
import { mock } from "wagmi/connectors";
import { base } from "wagmi/chains";
import { useTheme } from "@/shared/lib/theme";
import { Providers } from "./Providers";

const { ME } = vi.hoisted(() => ({ ME: "0x9999999999999999999999999999999999999999" as const }));

vi.mock("@/lib/config", () => ({
  activeChain: base,
  wagmiConfig: createConfig({ chains: [base], transports: { [base.id]: http() }, connectors: [mock({ accounts: [ME] })] }),
}));
vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ config, children }: { config: { appearance: { theme: string } }; children: React.ReactNode }) => (
    <div data-testid="privy" data-theme={config.appearance.theme}>
      {children}
    </div>
  ),
}));
// What the package does around the provider of wagmi: the connections are Privy's to restore, not wagmi's.
vi.mock("@privy-io/wagmi", () => ({
  WagmiProvider: (props: React.ComponentProps<typeof WagmiProvider>) => (
    <WagmiProvider reconnectOnMount={false} {...props} />
  ),
}));

let choose: ReturnType<typeof useTheme>["choose"];

function Visitor() {
  choose = useTheme().choose;
  const { address } = useAccount();
  const { connect, connectors } = useConnect();
  // Once, like somebody who presses the button.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => connect({ connector: connectors[0] }), []);
  return <p>{address ?? "nobody"}</p>;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

/** The provider of wagmi forgets its connections whenever it renders, and the theme once made it render. */
it("stays connected when the theme changes, and so does the look of the window that connects", async () => {
  render(
    <Providers>
      <Visitor />
    </Providers>
  );
  expect(await screen.findByText(ME)).toBeInTheDocument();
  expect(screen.getByTestId("privy")).toHaveAttribute("data-theme", "light");

  await act(async () => choose("dark"));

  expect(screen.getByTestId("privy")).toHaveAttribute("data-theme", "dark");
  expect(screen.getByText(ME)).toBeInTheDocument();
});
