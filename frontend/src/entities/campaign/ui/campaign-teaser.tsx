import Link from "next/link";
import { Picture } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { fmtCount, fmtMoney, truncateAddress } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { Campaign } from "../types";
import { CampaignBanner } from "./campaign-banner";
import { CampaignStatusPill } from "./campaign-status";

/** A campaign in brief, for somebody who sees it for the first time. The whole card is one link. */
export function CampaignTeaser({ campaign }: { campaign: Campaign }) {
  const { address, name, creator } = campaign;
  return (
    <Card
      campaign={campaign}
      className="group transition-shadow duration-200 hover:shadow-[0_12px_28px_hsl(var(--shadow-color)/0.12)]"
      banner={(className) => <CampaignBanner name={name} coverUrl={campaign.coverUrl} className={className} />}
      name={
        <Link
          href={`/campaign/${address}`}
          className="after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
        >
          {name}
        </Link>
      }
      by={
        <>
          <span className="text-ink-subtle">By</span> {creator.label ?? truncateAddress(creator.address)}
        </>
      }
      description={campaign.description}
    />
  );
}

/** The same card while the campaign is still being written. What is missing is named in its place. */
export function CampaignPreview({ name, description, coverUrl }: Pick<Campaign, "name" | "description" | "coverUrl">) {
  const missing = (text: string) => <span className="text-ink-faint">{text}</span>;
  return (
    <Card
      campaign={NEW}
      banner={(className) =>
        coverUrl ? (
          <CampaignBanner name={name} coverUrl={coverUrl} className={className} />
        ) : (
          <div className={cn("grid place-items-center bg-line-strong text-surface-2", className)}>
            <Picture className="h-12 w-12" />
          </div>
        )
      }
      name={name || missing("Campaign name")}
      by={missing("By you")}
      description={description || missing("Short description")}
    />
  );
}

/** What every campaign begins with. */
const NEW = { status: "open", poolClosed: false, totalDeposited: 0, totalWithdrawn: 0, believers: 0 } as const;

interface CardProps {
  campaign: Pick<Campaign, "status" | "poolClosed" | "totalDeposited" | "totalWithdrawn" | "believers">;
  banner: (className: string) => React.ReactNode;
  name: React.ReactNode;
  by: React.ReactNode;
  description: React.ReactNode;
  className?: string;
}

function Card({ campaign, banner, name, by, description, className }: CardProps) {
  const { totalDeposited, totalWithdrawn, believers } = campaign;

  return (
    <article
      className={cn(
        "relative rounded-[14px] border border-line-strong bg-surface shadow-[0_8px_16px_hsl(var(--shadow-color)/0.08)]",
        className
      )}
    >
      {banner("aspect-[2/1] rounded-t-[13px] xl:aspect-auto xl:h-[179px]")}
      <div className="absolute left-5 top-5">
        <CampaignStatusPill campaign={campaign} />
      </div>

      <div className="p-5 pt-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 truncate text-[21px] font-medium leading-7 text-ink">{name}</h3>
          <svg
            viewBox="0 0 14 14"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            aria-hidden
            className="shrink-0 text-ink-faint transition-[color,transform] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink"
          >
            <path d="M.5 13.5 13 1M3 .75h10.25V11" />
          </svg>
        </div>
        <p className="mt-1 truncate text-[13px] leading-5 text-ink-muted">{by}</p>
        {/* The line stays where there is no description: the figures of neighbouring cards are level. */}
        <p className="mt-[7px] h-6 truncate text-base leading-6 text-ink-subtle">{description}</p>

        <p className="mt-6 flex items-baseline gap-[7px] border-t border-line-strong pt-4 text-lg leading-6 text-ink">
          {fmtMoney(totalDeposited)} {TOKEN_SYMBOL}
          <span className="text-[13px] text-ink-subtle">deposited</span>
        </p>
        <p className="mt-1.5 flex justify-between gap-3 text-[13px] leading-5 text-ink-muted">
          {fmtMoney(totalWithdrawn)} sent to work
          {believers !== undefined && <span className="text-ink-subtle">{fmtCount(believers, "investor")}</span>}
        </p>
      </div>
    </article>
  );
}
