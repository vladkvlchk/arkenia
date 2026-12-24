import { createPublicClient, custom, encodeAbiParameters, encodeEventTopics, numberToHex, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { campaignV4Abi } from "../../src/infrastructure/abi/campaignV4.js";
import { ViemChainSource } from "../../src/infrastructure/chain/viem-chain-source.js";
import { addr } from "../helpers/fake-chain.js";

const FACTORY = addr(0xfac);
const CAMPAIGN = addr(0xc0);
const BELIEVER = addr(0xb1);
const TX = `0x${"ab".repeat(32)}` as Hex;

const log = (topics: Hex[], data: Hex, logIndex: number) => ({
  address: CAMPAIGN,
  topics,
  data,
  blockNumber: numberToHex(7),
  blockHash: TX,
  transactionHash: TX,
  transactionIndex: "0x0",
  logIndex: numberToHex(logIndex),
  removed: false,
});

/** A node that has these logs. viem itself decodes them, as it does in production. */
function sourceWith(logs: ReturnType<typeof log>[]) {
  const client = createPublicClient({
    transport: custom({
      request: async ({ method }: { method: string }) => {
        if (method === "eth_getLogs") return logs;
        if (method === "eth_getBlockByNumber") return { number: numberToHex(7), timestamp: numberToHex(1_700_000_000), transactions: [] };
        throw new Error(`unexpected ${method}`);
      },
    }),
  });
  return new ViemChainSource(client, FACTORY, 8453);
}

describe("ViemChainSource", () => {
  it("reads an event with its amounts and the time of its block", async () => {
    const deposited = log(
      encodeEventTopics({ abi: campaignV4Abi, eventName: "Deposited", args: { believer: BELIEVER } }) as Hex[],
      encodeAbiParameters([{ type: "uint256" }], [5_000_000n]),
      0
    );

    expect(await sourceWith([deposited]).getEvents([CAMPAIGN], 1n, 9n)).toEqual([
      expect.objectContaining({
        name: "Deposited",
        campaign: CAMPAIGN,
        believer: BELIEVER,
        amount: 5_000_000n,
        blockTime: new Date(1_700_000_000_000),
      }),
    ]);
  });

  // It has no parameters, and viem then says nothing about them. It is an event all the same.
  it("reads that a pool was closed", async () => {
    const closed = log(encodeEventTopics({ abi: campaignV4Abi, eventName: "PoolClosed" }) as Hex[], "0x", 1);

    expect(await sourceWith([closed]).getEvents([CAMPAIGN], 1n, 9n)).toEqual([
      expect.objectContaining({ name: "PoolClosed", campaign: CAMPAIGN, logIndex: 1 }),
    ]);
  });
});
