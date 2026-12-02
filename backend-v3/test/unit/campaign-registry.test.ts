import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "../../src/domain/types.js";
import { ViemCampaignRegistry } from "../../src/infrastructure/chain/campaign-registry.js";
import { addr } from "../helpers/fake-chain.js";

const FACTORY = addr(0xfac);
const CAMPAIGN = addr(0xc0);
const ANGEL = "0xABCDEF1234567890ABCDEF1234567890ABCDEF12" as Address;

describe("ViemCampaignRegistry", () => {
  let created: Address[];
  let failure: Error | null;
  let calls: string[];

  const client = {
    readContract: async ({ functionName }: { functionName: string }) => {
      calls.push(functionName);
      if (failure) throw failure;
      return functionName === "getCampaigns" ? created : ANGEL;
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

  it("names the angel of a campaign our factory created", async () => {
    expect(await registry().angelOf(CAMPAIGN)).toBe(ANGEL.toLowerCase());
  });

  // A stranger's copy of the contract also answers angel(), with whatever its author likes.
  it("does not ask a contract our factory did not create", async () => {
    expect(await registry().angelOf(addr(0xbad))).toBeNull();
    expect(calls).toEqual(["getCampaigns"]);
  });

  it("throws when the chain does not answer, which is not the same as 'no such campaign'", async () => {
    failure = new Error("rpc timeout");
    await expect(registry().angelOf(CAMPAIGN)).rejects.toThrow("rpc timeout");
  });

  it("reads the list once for questions asked in the same second", async () => {
    const r = registry();
    await Promise.all(Array.from({ length: 50 }, (_, i) => r.angelOf(addr(1000 + i))));
    expect(calls).toEqual(["getCampaigns"]);
  });

  it("sees a campaign created a moment later, and recovers from a failed read", async () => {
    const r = registry();
    created = [];
    expect(await r.angelOf(CAMPAIGN)).toBeNull();

    failure = new Error("rpc timeout");
    vi.advanceTimersByTime(1_000);
    await expect(r.angelOf(CAMPAIGN)).rejects.toThrow();

    failure = null;
    created = [CAMPAIGN];
    vi.advanceTimersByTime(1_000);
    expect(await r.angelOf(CAMPAIGN)).toBe(ANGEL.toLowerCase());
  });
});
