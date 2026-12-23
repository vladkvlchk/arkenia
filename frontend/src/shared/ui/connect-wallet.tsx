"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/cn";
import { truncateAddress } from "@/shared/lib/format";
import { CHAIN_NAME } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { ExplorerLink } from "./address-chip";
import { Button } from "./button";
import { CopyButton } from "./copy-button";
import { ChevronDown, ChevronRight, Power, Warning } from "./icons";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./popover";
import { ThemeSwitcher } from "./theme-switcher";

interface ConnectWalletProps {
  wallet: WalletView;
  className?: string;
}

/** A little larger where it is touched, not clicked. */
const SIZE = "max-sm:h-8 max-sm:px-3";

/**
 * Renders every wallet state explicitly: disconnected → connecting →
 * wrong-network → connected. Purely presentational — state arrives via props.
 */
export function ConnectWallet({ wallet, className }: ConnectWalletProps) {
  const { status, connect, switchNetwork } = wallet;

  if (status === "disconnected") {
    return (
      <Button size="sm" onClick={connect} className={cn(SIZE, className)}>
        Connect wallet
      </Button>
    );
  }

  if (status === "connecting") {
    return (
      <Button size="sm" loading className={cn(SIZE, className)}>
        Connecting
      </Button>
    );
  }

  if (status === "wrong-network") {
    return (
      <Button
        size="sm"
        onClick={switchNetwork}
        className={cn(SIZE, "bg-warning-soft text-warning hover:bg-warning-soft hover:opacity-80", className)}
      >
        <Warning className="h-3.5 w-3.5" />
        Switch to {CHAIN_NAME}
      </Button>
    );
  }

  return <WalletMenu wallet={wallet} className={className} />;
}

function WalletMenu({ wallet: { address, disconnect }, className }: ConnectWalletProps) {
  const name = address ? truncateAddress(address) : "Wallet";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="plain" size="sm" className={cn(SIZE, "gap-2 pl-2 max-sm:pl-2", className)}>
          <span aria-hidden className="h-[18px] w-[18px] rounded-full bg-pool" />
          {name}
          <ChevronDown className="h-3 w-3 text-ink-subtle" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Wallet">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="h-8 w-8 shrink-0 rounded-full bg-pool" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm leading-4 text-ink">
              {name}
              {address && <CopyButton text={address} label={`Copy address ${address}`} className="-my-1" />}
            </p>
            <p className="mt-0.5 text-xs text-ink-subtle">{CHAIN_NAME}</p>
          </div>
          <div className="-mr-1 flex items-center gap-0.5">
            {address && <ExplorerLink address={address} />}
            <button
              type="button"
              onClick={disconnect}
              aria-label="Disconnect wallet"
              title="Disconnect"
              className="rounded-sm p-1 text-ink-subtle transition-colors duration-150 hover:text-ink"
            >
              <Power />
            </button>
          </div>
        </div>
        <div className="mt-5 border-t border-line pt-2">
          <PopoverClose asChild>
            <Link
              href="/profile/me"
              className="flex h-12 items-center justify-between text-sm text-ink transition-colors duration-150 hover:text-ink-subtle"
            >
              My profile
              <ChevronRight className="text-ink-subtle" />
            </Link>
          </PopoverClose>
          <div className="-mb-2 flex h-12 items-center justify-between text-sm text-ink">
            Theme
            <ThemeSwitcher compact />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
