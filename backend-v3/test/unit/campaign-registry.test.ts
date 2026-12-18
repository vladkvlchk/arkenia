import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "../../src/domain/types.js";
import { ViemCampaignRegistry } from "../../src/infrastructure/chain/campaign-registry.js";
import { addr } from "../helpers/fake-chain.js";

const FACTORY = addr(0xfac);
const CAMPAIGN = addr(0xc0);
const CREATOR = "0xABCDEF1234567890ABCDEF1234567890ABCDEF12" as Address;

describe("ViemCampaignRegistry", () => {
  let created: Address[];
  let failure: Error | null;
  let calls: string[];

  const client = {
    readContract: async ({ functionName }: { functionName: string }) => {
      calls.push(functionName);
      if (failure) throw failure;
      return functionName === "getCampaigns" ? created : CREATOR;
    },
  };

  const registry = () => new ViemCampaignRegistry(client as never, FACTORY);

  beforeEach(() => {
    vi.useFakeTimers();
    created = [CAMPAIGN];
    failure = null;
    calls = [];
  });
  afterEach(() => void vi.useRealTimers());

  it("names the creator of a campaign our factory created", async () => {
    expect(await registry().creatorOf(CAMPAIGN)).toBe(CREATOR.toLowerCase());
  });

  // A stranger's copy of the contract also answers creator(), with whatever its author likes.
  it("does not ask a contract our factory did not create", async () => {
    expect(await registry().creatorOf(addr(0xbad))).toBeNull();
    expect(calls).toEqual(["getCampaigns"]);
  });

  it("throws when the chain does not answer, which is not the same as 'no such campaign'", async () => {
    failure = new Error("rpc timeout");
    await expect(registry().creatorOf(CAMPAIGN)).rejects.toThrow("rpc timeout");
  });

  it("reads the list once for questions asked in the same second", async () => {
    const r = registry();
    await Promise.all(Array.from({ length: 50 }, (_, i) => r.creatorOf(addr(1000 + i))));
    expect(calls).toEqual(["getCampaigns"]);
  });

  it("sees a campaign created a moment later, and recovers from a failed read", async () => {
    const r = registry();
    created = [];
    expect(await r.creatorOf(CAMPAIGN)).toBeNull();

    failure = new Error("rpc timeout");
    vi.advanceTimersByTime(1_000);
    await expect(r.creatorOf(CAMPAIGN)).rejects.toThrow();

    failure = null;
    created = [CAMPAIGN];
    vi.advanceTimersByTime(1_000);
    expect(await r.creatorOf(CAMPAIGN)).toBe(CREATOR.toLowerCase());
  });
});
