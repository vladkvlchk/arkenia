"use client";

/**
 * React-query reads against the V3 backend. All are gated on API_ENABLED (testnet contour) and
 * fail soft: consumers fall back to on-chain reads / empty states when the backend is unreachable.
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { API_ENABLED } from "@/shared/config";
import { api } from "../api/client";
import { toAnswer, useAnswer } from "./answer";

type Addr = `0x${string}`;
const STALE = 10_000;

interface Question<T> {
  queryKey: unknown[];
  queryFn: () => Promise<T>;
  enabled: boolean;
  staleTime?: number;
}

/** Asks the server, and once more before that counts as a failure. */
function useServer<T>(question: Question<T>) {
  return useAnswer(useQuery({ staleTime: STALE, retry: 1, ...question }));
}

export function useApiCampaigns() {
  return useServer({
    queryKey: ["v3", "campaigns"],
    queryFn: () => api.listCampaigns(),
    enabled: API_ENABLED,
  });
}

/**
 * One campaign's indexed record plus its cohort ledger. Carries the aggregates the chain cannot
 * answer cheaply — lifetime deposited/returned, believer count, creation and cohort formation
 * times. Deliberately queried without an `account`: viewer-scoped figures are read from the chain
 * so they stay correct the moment a tx confirms, and omitting it keeps one shared cache entry
 * across every viewer of the page.
 */
export function useApiCampaign(address?: Addr) {
  return useServer({
    queryKey: ["v3", "campaign", address?.toLowerCase()],
    queryFn: () => api.getCampaign(address as Addr),
    enabled: API_ENABLED && !!address,
  });
}

const metadataQuery = (address?: Addr) => ({
  queryKey: ["v3", "metadata", address?.toLowerCase()],
  queryFn: () => api.metadata(address as Addr),
  enabled: API_ENABLED && !!address,
  staleTime: 60_000,
  retry: 1,
});

export function useApiCampaignMetadata(address?: Addr) {
  return useServer(metadataQuery(address));
}

/** The same for several campaigns at once: one query for each, in the same order and the same cache. */
export function useApiMetadataOf(addresses: Addr[]) {
  return useQueries({ queries: addresses.map(metadataQuery) }).map(toAnswer);
}

/** What the creator has changed about a campaign's name, description and cover. */
export function useApiDetailsHistory(address?: Addr) {
  return useServer({
    queryKey: ["v3", "details-history", address?.toLowerCase()],
    queryFn: () => api.detailsHistory(address as Addr),
    enabled: API_ENABLED && !!address,
    staleTime: 60_000,
  });
}

export function useApiCampaignActivity(address?: Addr, limit = 50) {
  return useServer({
    queryKey: ["v3", "activity", address?.toLowerCase(), limit],
    queryFn: () => api.campaignActivity(address as Addr, limit),
    enabled: API_ENABLED && !!address,
  });
}

/** The most the server gives at once. */
export const HOLDERS_LIMIT = 500;

/** Who has money in a campaign. One question for everything that is made of it. */
export function useApiHolders(address?: Addr) {
  return useServer({
    queryKey: ["v3", "holders", address?.toLowerCase()],
    queryFn: () => api.campaignHolders(address as Addr, HOLDERS_LIMIT),
    enabled: API_ENABLED && !!address,
  });
}

export function useApiAccountPositions(address?: Addr) {
  return useServer({
    queryKey: ["v3", "positions", address?.toLowerCase()],
    queryFn: () => api.accountPositions(address as Addr),
    enabled: API_ENABLED && !!address,
  });
}

export function useApiAccountOrders(address?: Addr) {
  return useServer({
    queryKey: ["v3", "account-orders", address?.toLowerCase()],
    queryFn: () => api.accountOrders(address as Addr),
    enabled: API_ENABLED && !!address,
  });
}

export function useApiAccountActivity(address?: Addr, limit = 50) {
  return useServer({
    queryKey: ["v3", "account-activity", address?.toLowerCase(), limit],
    queryFn: () => api.accountActivity(address as Addr, limit),
    enabled: API_ENABLED && !!address,
  });
}

export function useApiOrderBook(address?: Addr, cohort?: number) {
  return useServer({
    queryKey: ["v3", "orderbook", address?.toLowerCase(), cohort],
    queryFn: () => api.orderBook(address as Addr, cohort),
    enabled: API_ENABLED && !!address,
  });
}
