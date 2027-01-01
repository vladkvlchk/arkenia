"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { useReadContracts } from "wagmi";
import { BaseError, ContractFunctionRevertedError, ContractFunctionZeroDataError } from "viem";
import { toAnswer } from "./answer";

/**
 * Several reads of the chain as one question, with all of the answers or none.
 *
 * wagmi gives each answer on its own by default, and one that is missing is easily taken for a zero: a person with
 * money in a campaign would see none for as long as the network is silent. This way the last answers stand until there
 * are new ones, and `data` is undefined until there are any. `every` is for what hardly ever changes.
 */
export function useReads(contracts: readonly unknown[], { every }: { every?: number } = {}) {
  const query = useReadContracts({
    allowFailure: false,
    // They are put together from lists, and wagmi wants to know the type of each one beforehand.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contracts: contracts as any,
    query: {
      enabled: contracts.length > 0,
      retry: (count, error) => count < 1 && !isNotThere(error),
      ...(every && { refetchInterval: every, staleTime: every }),
    },
  });
  return toAnswer(query as UseQueryResult<readonly unknown[]>);
}

/** The network has answered, and no such contract is there. No answer at all is something else. */
export function isNotThere(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false;
  const answer = (e: unknown) => e instanceof ContractFunctionZeroDataError || e instanceof ContractFunctionRevertedError;
  return error.walk(answer) !== null;
}
