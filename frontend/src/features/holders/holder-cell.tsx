import Link from "next/link";
import { Td } from "@/shared/ui";
import { truncateAddress } from "@/shared/lib/format";

interface HolderCellProps {
  account: `0x${string}`;
  /** Who it is to the viewer or to the campaign, if anybody. */
  tag?: string;
}

/** The first cell of a holder's row. It leads to everything else the account has. */
export function HolderCell({ account, tag }: HolderCellProps) {
  return (
    <Td>
      <Link
        href={`/profile/${account}`}
        title={account}
        className="transition-colors duration-150 hover:text-ink-subtle"
      >
        <span
          aria-hidden
          className="mr-2 inline-block h-[18px] w-[18px] rounded-full bg-surface-2 align-[-4px] max-sm:hidden"
        />
        {truncateAddress(account)}
      </Link>
      {tag && <span className="ml-2 text-xs text-ink-subtle sm:text-sm">{tag}</span>}
    </Td>
  );
}
