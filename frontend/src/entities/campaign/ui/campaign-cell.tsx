import Link from "next/link";
import { Td } from "@/shared/ui";
import type { Campaign } from "../types";
import { CampaignMonogram } from "./campaign-monogram";

interface CampaignCellProps {
  campaign: Pick<Campaign, "address" | "name" | "coverUrl">;
  /** Quiet, after the name. On a phone it stands below. */
  note?: React.ReactNode;
}

/** The first cell of a row about a campaign, or about something in it. */
export function CampaignCell({ campaign, note }: CampaignCellProps) {
  const { address, name, coverUrl } = campaign;
  return (
    <Td>
      <Link
        href={`/campaign/${address}`}
        title={name}
        className="flex items-center gap-3 transition-colors duration-150 hover:text-ink-subtle"
      >
        <CampaignMonogram name={name} coverUrl={coverUrl} className="max-[379px]:hidden" />
        <span className="items-baseline gap-2 sm:flex">
          <span className="block max-w-[25vw] truncate sm:max-w-[240px]">{name}</span>
          {note && <span className="block text-xs text-ink-subtle sm:text-sm">{note}</span>}
        </span>
      </Link>
    </Td>
  );
}
