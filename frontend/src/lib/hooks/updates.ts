"use client";

/** What the creator of a campaign tells the investors. */
import { useRef } from "react";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useSignMessage } from "wagmi";
import { API_ENABLED } from "@/shared/config";
import { useWallet } from "@/shared/lib/mock-wallet";
import { ApiError, api, buildUpdateMessage, type SignedUpdate, type UpdateDto, type UpdatesDto } from "../api/client";
import { activeChain } from "../config";
import { toPages, useAnswer } from "./answer";

type Addr = `0x${string}`;

const ASK_SERVER_FOR_MS = 10_000;

const keyOf = (campaign: Addr) => ["v3", "updates", campaign.toLowerCase()];

/** All that there are so far, newest first and page by page. */
export function useUpdates(campaign: Addr) {
  const query = useInfiniteQuery({
    queryKey: keyOf(campaign),
    queryFn: ({ pageParam }) => api.updates(campaign, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next,
    enabled: API_ENABLED,
    staleTime: 10_000,
    // The server learns of a new campaign within seconds. After that there is nothing to hurry for.
    refetchInterval: ({ state }) => (state.data ? 60_000 : 10_000),
    retry: 1,
  });
  return { ...useAnswer(query), list: query.data?.pages.flatMap((page) => page.updates), ...toPages(query) };
}

/** Has the connected account sign an update, and posts it. */
export function usePostUpdate(campaign: Addr) {
  const { address: account } = useWallet();
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  /** Signed, and not known to have arrived. The same words need no other signature. */
  const signed = useRef<SignedUpdate>();

  return async (body: string): Promise<void> => {
    if (signed.current?.body !== body) signed.current = await sign(body);
    let update: UpdateDto;
    try {
      update = await api.postUpdate(campaign, signed.current);
    } catch (e) {
      // It has arrived, and was refused. It would be again.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) signed.current = undefined;
      throw e;
    }
    signed.current = undefined;
    queryClient.setQueryData<InfiniteData<UpdatesDto>>(keyOf(campaign), (known) => known && withFirst(update, known));
    void queryClient.invalidateQueries({ queryKey: keyOf(campaign) });
  };

  async function sign(body: string): Promise<SignedUpdate> {
    // By the clock of the server. It refuses what looks old, and the clock of this device may be wrong.
    const { serverTime } = await api.detailsForSigning(campaign, ASK_SERVER_FOR_MS);
    const issuedAt = serverTime ?? new Date().toISOString();
    const message = buildUpdateMessage({ chainId: activeChain.id, campaign, issuedAt, body });
    return { body, issuedAt, signature: await signMessageAsync({ account, message }) };
  }
}

function withFirst(update: UpdateDto, { pages: [first, ...rest], pageParams }: InfiniteData<UpdatesDto>) {
  const others = first.updates.filter(({ id }) => id !== update.id);
  return { pages: [{ ...first, updates: [update, ...others] }, ...rest], pageParams };
}
