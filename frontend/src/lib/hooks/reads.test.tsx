import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, custom, WagmiProvider } from "wagmi";
import { base } from "wagmi/chains";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi, type Hex } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { campaignContract } from "../contracts";
import { isNotThere, useReads } from "./reads";

/**
 * With the real wagmi, against a node made for this. A mock would only show what somebody believes that wagmi does
 * when a node does not answer, and that belief was wrong once: it said "0" to people who had money in a campaign.
 */
const node = vi.fn<(call: { functions: number }) => Hex>();

const config = createConfig({
  chains: [base],
  transports: {
    [base.id]: custom(
      {
        async request({ params }: { params: [{ data: Hex }] }) {
          const [calls] = decodeFunctionData({ abi: multicall3Abi, data: params[0].data }).args as readonly [readonly unknown[]];
          const returnData = node({ functions: calls.length });
          return encodeFunctionResult({
            abi: multicall3Abi,
            functionName: "aggregate3",
            result: calls.map(() => ({ success: true, returnData })),
          });
        },
      },
      { retryCount: 0 }
    ),
  },
});

const campaign = campaignContract("0xce9ce282137528c916a15ad5542403bff51845ca");
const READS = [
  { ...campaign, functionName: "poolTotal" },
  { ...campaign, functionName: "totalShares" },
];
const uint = (value: bigint) => encodeAbiParameters([{ type: "uint256" }], [value]);
const isDown = () => {
  throw new Error("503");
};

function reads(contracts: readonly unknown[] = READS) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return renderHook(() => useReads(contracts), {
    wrapper: ({ children }) => (
      <WagmiProvider config={config}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </WagmiProvider>
    ),
  }).result;
}

beforeEach(() => void node.mockReset().mockReturnValue(uint(500n)));

describe("useReads", () => {
  it("gives the plain answers, in the order of the questions", async () => {
    const result = reads();

    await waitFor(() => expect(result.current.data).toEqual([500n, 500n]));
  });

  it("knows nothing, and not zeroes, when the node has not answered at all", async () => {
    node.mockImplementation(isDown);
    const result = reads();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    // Once more, in case it was only this one request that got lost.
    expect(node).toHaveBeenCalledTimes(2);
  });

  it("keeps the last answers when the node goes down later", async () => {
    const result = reads();
    await waitFor(() => expect(result.current.data).toBeDefined());

    node.mockImplementation(isDown);
    await act(async () => void (await result.current.refetch()));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toEqual([500n, 500n]);
  });

  // The answer is final: a page that waited for a second one would only be slower to say "not found".
  it("does not ask twice about a contract that is not there", async () => {
    node.mockReturnValue("0x");
    const result = reads();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(isNotThere(result.current.error)).toBe(true);
    expect(node).toHaveBeenCalledTimes(1);
  });

  it("asks nothing where there is no question", () => {
    expect(reads([]).current.data).toBeUndefined();
    expect(node).not.toHaveBeenCalled();
  });
});
