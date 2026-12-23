import { cn } from "@/shared/lib/cn";
import { truncateAddress } from "@/shared/lib/format";
import { explorerAddressUrl } from "@/shared/config";
import { CopyButton } from "./copy-button";
import { External } from "./icons";

interface AddressChipProps {
  address: string;
  /** Optional human label (e.g. a basename); the address stays visible on hover via title. */
  label?: string;
  /** Hide the explorer link (e.g. when the row itself links out). */
  explorer?: boolean;
  className?: string;
}

/**
 * The canonical way to show an account: shortened, one-click copy, explorer link.
 * Trust cue — never render a bare unverifiable address string.
 */
export function AddressChip({ address, label, explorer = true, className }: AddressChipProps) {
  // Tolerate a missing address (e.g. a read that hasn't resolved) rather than crashing.
  if (!address) return <span className="text-ink-faint">—</span>;

  return (
    <span className={cn("inline-flex max-w-full items-center text-sm text-ink-subtle", className)}>
      <span title={address} className="mr-1 truncate">
        {label ?? truncateAddress(address)}
      </span>
      <CopyButton text={address} label={`Copy address ${address}`} />
      {explorer && <ExplorerLink address={address} />}
    </span>
  );
}

export function ExplorerLink({ address, className }: { address: string; className?: string }) {
  return (
    <a
      href={explorerAddressUrl(address)}
      target="_blank"
      rel="noreferrer"
      aria-label="View on block explorer"
      className={cn("rounded-sm p-1 text-ink-subtle transition-colors duration-150 hover:text-ink", className)}
    >
      <External />
    </a>
  );
}
