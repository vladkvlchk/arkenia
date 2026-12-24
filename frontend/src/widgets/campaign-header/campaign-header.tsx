import Link from "next/link";
import { Button, EmptyState, PageHeader, Stat } from "@/shared/ui";
import { ArrowLeft, ArrowUpRight } from "@/shared/ui/icons";
import { fmtMoney, fmtNum, truncateAddress } from "@/shared/lib/format";
import { explorerAddressUrl } from "@/shared/config";
import { CampaignMonogram, CampaignStatusLine, type Campaign } from "@/entities/campaign";
import { DetailsHistory } from "@/features/details/details-history";

/** What a campaign is, who runs it, and its figures: the top of its page. */
export function CampaignHeader({ campaign }: { campaign: Campaign }) {
  const { address, name, coverUrl, creator } = campaign;
  return (
    <>
      <Link
        href="/campaigns"
        className="mb-8 inline-flex items-center gap-2 text-sm leading-5 text-ink-subtle transition-colors duration-150 hover:text-ink sm:mb-10"
      >
        <ArrowLeft />
        Back
      </Link>
      <PageHeader
        picture={<CampaignMonogram name={name} coverUrl={coverUrl} size="lg" />}
        title={name}
        titleEnd={
          <a
            href={explorerAddressUrl(address)}
            target="_blank"
            rel="noreferrer"
            aria-label="View the contract on BaseScan"
            title="View the contract on BaseScan"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface text-ink transition-colors duration-150 hover:text-ink-subtle"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        }
        stats={
          <>
            <Stat label="Total deposited" value={fmtMoney(campaign.totalDeposited)} />
            <Stat label="Refundable" value={fmtMoney(campaign.poolBalance)} />
            <Stat label="Sent to work" value={fmtMoney(campaign.totalWithdrawn)} />
            <Stat
              label="Profit returned"
              value={campaign.totalReturned === undefined ? "—" : fmtMoney(campaign.totalReturned)}
            />
            <Stat label="Investors" value={campaign.believers === undefined ? "—" : fmtNum(campaign.believers)} />
          </>
        }
      >
        <a
          href={explorerAddressUrl(creator.address)}
          target="_blank"
          rel="noreferrer"
          title={creator.address}
          className="transition-colors duration-150 hover:text-ink"
        >
          By {creator.label ?? truncateAddress(creator.address)}
        </a>
        <CampaignStatusLine campaign={campaign} />
        <DetailsHistory address={address} />
      </PageHeader>
    </>
  );
}

export function CampaignNotFound({ address }: { address: string }) {
  return (
    <EmptyState
      title="Campaign not found"
      description={
        <>
          There is no campaign at <span className="break-all">{address}</span> on this network.
        </>
      }
      action={
        <Button asChild>
          <Link href="/campaigns">See all campaigns</Link>
        </Button>
      }
    />
  );
}
