"use client";

import { useEffect, useState } from "react";
import { useReadContracts } from "wagmi";
import { formatUnits, isAddress } from "viem";
import type { Campaign, CampaignStatus, Cohort } from "@/entities/campaign";
import { API_ENABLED } from "@/shared/config";
import type { CampaignMetadataDto } from "../api/client";
import { campaignContract } from "../contracts";
import { coverUrl, findPending, type PendingDetails } from "../details";
import { useAllPendingDetails, usePendingDetails } from "../details/hooks";
import { campaignMeta, isDerivedName, type CampaignMeta } from "../metadata";
import { useCampaigns, useCampaignSummary, type CampaignSummary } from "./campaign";
import { useApiCampaign, useApiCampaigns, useApiCampaignMetadata, useApiMetadataOf } from "./api";

type Addr = `0x${string}`;
const toNum = (x: bigint) => Number(formatUnits(x, 6));
const RAY = 10n ** 27n;
const ZERO = "0x0000000000000000000000000000000000000000" as Addr;

/**
 * Builds the UI `Campaign` shape from on-chain reads + off-chain metadata. This is the FALLBACK
 * path — used when the indexer/API is unreachable. Exact from-chain: poolBalance, totalWithdrawn
 * (== totalShares), cohortCount. Derived: totalDeposited = pool + deployed; totalReturned uses
 * rewardReserves (== lifetime returned until the first claim). believers/createdAt are unknown
 * without the indexer, and are left so.
 */
function toCampaign(address: Addr, s: Omit<CampaignSummary, "token">): Campaign {
  const pool = toNum(s.poolTotal);
  const withdrawn = toNum(s.totalShares);
  const cohortCount = Number(s.currentCohort);
  const meta = campaignMeta(address);
  const status: CampaignStatus = cohortCount === 0 ? "open" : "returning";
  return {
    address,
    name: meta.name,
    description: meta.description,
    coverUrl: meta.coverUrl,
    creator: { address: s.creator },
    status,
    poolClosed: s.poolClosed,
    poolBalance: pool,
    totalDeposited: pool + withdrawn,
    totalWithdrawn: withdrawn,
    totalReturned: toNum(s.rewardReserves),
    cohortCount,
    createdAt: "",
  };
}

/** A campaign that so far only this browser knows: its transaction has just been confirmed. */
function fromPending({ campaign, creator, createdAt }: PendingDetails): Campaign {
  const empty = { poolClosed: false, poolTotal: 0n, currentCohort: 0n, totalShares: 0n, rewardReserves: 0n };
  return { ...toCampaign(campaign!, { creator, ...empty }), createdAt: new Date(createdAt).toISOString() };
}

/** What the creator has stored, if the index carries it: a name made from the address is not stored. */
function storedInIndex(c: Campaign): CampaignMeta | undefined {
  return isDerivedName(c.address, c.name) ? undefined : c;
}

/** What the creator has stored. The backend marks a name that it only made up with the year 1970. */
function storedOnServer(m: CampaignMetadataDto | undefined): CampaignMetadataDto | undefined {
  return m && new Date(m.updatedAt).getTime() > 0 ? m : undefined;
}

/**
 * Name, description and cover come from the first source that has them:
 *   1. this browser, if it holds a version that is not published yet: whoever typed it sees it at once;
 *   2. the server, where the creator stored them;
 *   3. the address.
 */
function withDetails(c: Campaign, stored: CampaignMeta | undefined, pending: PendingDetails | undefined): Campaign {
  const known = stored ?? campaignMeta(c.address);
  if (!pending) return { ...c, name: known.name, description: known.description, coverUrl: known.coverUrl };
  const { name, description, cover, problem } = pending;
  // An image the server refused is never going to be public, so do not pretend that it is there.
  const shown = cover.kind === "set" && problem !== "cover-rejected" ? coverUrl(cover) : known.coverUrl;
  return { ...c, name, description, coverUrl: cover.kind === "none" ? undefined : shown };
}

/** How long a screen waits for the server to say what a campaign is called. */
const PATIENCE_MS = 2_000;

/**
 * The chain often answers before the server, and it knows no names. Without this, every visit would
 * begin with a name made from the address, replaced by the real one a moment later. True for as
 * long as `waiting` is, but not past what a person would sit through if the server is silent.
 */
function usePatience(waiting: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setOver(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waiting && !over;
}

/** Contract reads per campaign in `useOnchainCampaigns`. */
const READS = 6;

/** The given campaigns, in the given order, read from the chain. */
function useOnchainCampaigns(addresses: Addr[]) {
  const contracts = addresses.flatMap((a) => {
    const c = campaignContract(a);
    return [
      { ...c, functionName: "creator" },
      { ...c, functionName: "poolTotal" },
      { ...c, functionName: "currentCohort" },
      { ...c, functionName: "totalShares" },
      { ...c, functionName: "rewardReserves" },
      { ...c, functionName: "poolClosed" },
    ];
  });
  const { data, isLoading, refetch } = useReadContracts({
    query: { enabled: addresses.length > 0 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contracts: contracts as any,
  });
  const results = data as ({ result?: unknown } | undefined)[] | undefined;

  const campaigns: Campaign[] = [];
  if (results) {
    addresses.forEach((a, i) => {
      const b = i * READS;
      const creator = results[b]?.result as Addr | undefined;
      if (!creator) return; // skip entries whose reads didn't resolve (RPC hiccup / non-campaign)
      campaigns.push(
        toCampaign(a, {
          creator,
          poolTotal: (results[b + 1]?.result as bigint) ?? 0n,
          currentCohort: (results[b + 2]?.result as bigint) ?? 0n,
          totalShares: (results[b + 3]?.result as bigint) ?? 0n,
          rewardReserves: (results[b + 4]?.result as bigint) ?? 0n,
          poolClosed: (results[b + 5]?.result as boolean) ?? false,
        })
      );
    });
  }
  return { campaigns, isLoading, refetch };
}

/** More than a few campaigns missing from the index means it is being rebuilt: do not ask for each. */
const MAX_UNINDEXED = 20;

/**
 * All campaigns, newest first. The indexer's list carries real names, believer counts and creation
 * times, but trails the chain by a minute or more. So whatever the factory has created since then
 * is read from the chain and added, and the whole list comes from there while the backend is down.
 */
export function useAllCampaigns() {
  const apiQ = useApiCampaigns();
  const { campaigns: created, isLoading: loadingCreated, isError: noChain, refetch: refetchCreated } = useCampaigns();
  const pending = useAllPendingDetails();
  const waiting = usePatience(API_ENABLED && apiQ.isLoading);

  const indexed = (API_ENABLED && apiQ.data) || [];
  const inIndex = new Set(indexed.map((c) => c.address.toLowerCase()));
  const missing = created.filter((a) => !inIndex.has(a.toLowerCase()));
  const chain = useOnchainCampaigns(missing);
  const isLoading = waiting || (indexed.length === 0 && (loadingCreated || chain.isLoading));

  // The index does not have these yet. The server may know their names all the same.
  const asked = API_ENABLED && apiQ.data ? missing.slice(-MAX_UNINDEXED) : [];
  const answers = useApiMetadataOf(asked);
  const answerFor = new Map(asked.map((a, i) => [a.toLowerCase(), answers[i]]));
  const fresh = chain.campaigns.flatMap((c) => {
    const own = findPending(pending, c.address);
    const answer = answerFor.get(c.address.toLowerCase());
    if (!own && answer?.isLoading) return []; // joins the list as soon as it is clear what to call it
    return [withDetails(c, storedOnServer(answer?.data), own)];
  });

  const listed = new Set([...inIndex, ...chain.campaigns.map((c) => c.address.toLowerCase())]);
  const own = pending
    .filter((p) => p.campaign && !listed.has(p.campaign))
    .map((p) => withDetails(fromPending(p), undefined, p));

  // An empty list says that there are no campaigns. It must not stand for "nobody answered", nor for
  // campaigns that are known to exist and could not be read.
  const found = own.length + chain.campaigns.length + indexed.length > 0;
  const isError = !isLoading && !found && (created.length > 0 || (Boolean(noChain) && !(API_ENABLED && apiQ.data)));
  const retry = () => {
    if (API_ENABLED) void apiQ.refetch();
    void refetchCreated();
    if (missing.length > 0) void chain.refetch();
  };

  return {
    campaigns: isLoading
      ? []
      : [
          ...own,
          ...fresh.reverse(),
          ...indexed.map((c) => withDetails(c, storedInIndex(c), findPending(pending, c.address))),
        ],
    isLoading,
    isError,
    retry,
  };
}

/**
 * A single campaign for the detail page, drawing each figure from the source that can actually
 * answer it:
 *
 *   chain   — pool, deployed, cohort count, closed pool. These change the moment a tx confirms, and this is
 *             the page people transact on, so they must not wait on an indexer poll.
 *   indexer — lifetime deposited/returned, believers, createdAt. The chain has no cheap answer:
 *             `rewardReserves` is returned *minus claimed*, so reading it as "returned"
 *             under-reports by every claim ever made — a campaign that had returned 210 read
 *             0.000001 once its believer claimed. `pool + deployed` likewise under-reports
 *             lifetime deposits by everything since refunded. believers/createdAt have no
 *             on-chain source at all.
 *
 * Losing the API degrades to exactly the on-chain-only campaign this used to build; losing the
 * chain reads still renders, from the indexed record alone.
 */
export function useCampaignView(address?: Addr) {
  const { summary, isMissing, isLoading, refetch } = useCampaignSummary(address);
  const apiQ = useApiCampaign(address);
  const metaQ = useApiCampaignMetadata(address);
  const stored = storedOnServer(metaQ.data);
  const pending = usePendingDetails(address, stored);

  const chain = address && summary?.creator ? toCampaign(address, summary) : undefined;
  const indexed = apiQ.data?.campaign;
  const known = stored ?? (indexed && storedInIndex(indexed));
  const waiting = usePatience(API_ENABLED && !pending && !known && metaQ.isLoading);

  // Indexed record as the base — the chain overlays only what it answers more currently.
  let base: Campaign | undefined;
  if (indexed && chain) {
    base = {
      ...indexed,
      // Whatever is in the pool or at work has been deposited, even if the indexer has not heard of it yet.
      totalDeposited: Math.max(indexed.totalDeposited, chain.totalDeposited),
      poolBalance: chain.poolBalance,
      totalWithdrawn: chain.totalWithdrawn,
      cohortCount: chain.cohortCount,
      status: chain.status,
      poolClosed: chain.poolClosed,
    };
  } else {
    // The node may not have the block yet that this browser has already seen the receipt from.
    base = chain ?? indexed ?? (pending && fromPending(pending));
  }

  const campaign = waiting ? undefined : base && withDetails(base, known, pending);
  const isAsking = waiting || (!campaign && (isLoading || (!isMissing && apiQ.isLoading)));
  return {
    campaign,
    isLoading: isAsking,
    /** Nobody has answered. Without this it would look as if there were no such campaign. */
    isError: !campaign && !isAsking && !isMissing && isAddress(address ?? ""),
    retry: () => {
      void refetch();
      if (API_ENABLED) void apiQ.refetch();
    },
    /** What the server holds, for a change to start from. */
    stored,
    /** The server has answered, and nobody has named this campaign. */
    isUnnamed: metaQ.isSuccess && !stored,
  };
}

/**
 * Per-cohort ledger for a viewer: supply, lifetime returned, your shares, your claimable.
 *
 * Every figure here is read from the chain so a viewer's own numbers are never a poll behind.
 * The one exception is `formedAt`: a cohort's formation time lives in the Withdrawn event, not
 * in contract state, so it can only come from the indexer.
 *
 * `accrued` is what shares had earned for the viewer by the time they changed hands. It belongs to no
 * cohort any more, and every claim pays it out. The contract counts it into whatever it is asked about, so
 * it has to be taken off each cohort: otherwise a viewer with three of them would see it three times.
 */
export function useCohortsView(address?: Addr, user?: Addr, currentCohort = 0n) {
  const n = Number(currentCohort);
  const ids = Array.from({ length: n }, (_, i) => i + 1);
  const c = address ? campaignContract(address) : undefined;
  const viewer = user ?? ZERO;
  const contracts = c
    ? [
        { ...c, functionName: "globalAccRay" },
        { ...c, functionName: "pendingRewardOf", args: [viewer, []] },
        ...ids.flatMap((i) => [
          { ...c, functionName: "totalCohortShares", args: [BigInt(i)] },
          { ...c, functionName: "cohortAccRay", args: [BigInt(i)] },
          { ...c, functionName: "cohortSharesOf", args: [viewer, BigInt(i)] },
          { ...c, functionName: "pendingRewardOf", args: [viewer, [BigInt(i)]] },
        ]),
      ]
    : [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, isLoading } = useReadContracts({
    query: { enabled: !!address && n > 0 },
    contracts: contracts as any,
  });
  const r = data as ({ result?: unknown } | undefined)[] | undefined;

  const apiQ = useApiCampaign(address);
  const formedAt = new Map((apiQ.data?.cohorts ?? []).map((c) => [c.index, c.formedAt]));

  const cohorts: Cohort[] = [];
  const accrued = (r?.[1]?.result as bigint) ?? 0n;
  if (r && address) {
    const globalAcc = (r[0]?.result as bigint) ?? 0n;
    ids.forEach((i, k) => {
      const b = 2 + k * 4;
      const totalShares = (r[b]?.result as bigint) ?? 0n;
      const cohortAcc = (r[b + 1]?.result as bigint) ?? 0n;
      const yourShares = (r[b + 2]?.result as bigint) ?? 0n;
      const withAccrued = (r[b + 3]?.result as bigint) ?? 0n;
      cohorts.push({
        campaignAddress: address,
        // Empty without the indexer — fmtDate renders that as "—" rather than "Invalid Date".
        formedAt: formedAt.get(i) ?? "",
        index: i,
        totalShares: toNum(totalShares),
        // The contract keeps profit per share, rounded down. Rounding up gives back the amount that was sent.
        returned: toNum((totalShares * (cohortAcc + globalAcc) + RAY - 1n) / RAY),
        yourShares: toNum(yourShares),
        yourClaimable: toNum(withAccrued > accrued ? withAccrued - accrued : 0n),
      });
    });
  }
  return { cohorts, accrued: toNum(accrued), isLoading };
}
