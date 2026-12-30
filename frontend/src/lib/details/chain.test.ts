import { encodeAbiParameters, encodeEventTopics, pad } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory";
import { FACTORY_ADDRESS, TOKEN_ADDRESS } from "../config";
import { findCampaign } from "./chain";
import { CREATOR, CAMPAIGN, TX } from "./test-helpers";
import type { Address } from "./types";

const { waitForTransactionReceipt } = vi.hoisted(() => ({ waitForTransactionReceipt: vi.fn() }));

vi.mock("wagmi/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi/actions")>()),
  getPublicClient: () => ({ waitForTransactionReceipt }),
}));

const STRANGER = "0x9999999999999999999999999999999999999999" as const;

const created = ({ campaign = CAMPAIGN as Address, creator = CREATOR as Address, by = FACTORY_ADDRESS } = {}) => ({
  address: by,
  topics: encodeEventTopics({
    abi: campaignV4FactoryAbi,
    eventName: "CampaignCreated",
    args: { campaign, creator, token: TOKEN_ADDRESS },
  }),
  data: encodeAbiParameters([], []),
});

const receipt = (logs: unknown[], status = "success") => waitForTransactionReceipt.mockResolvedValue({ status, logs });

describe("findCampaign", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => void vi.useRealTimers());

  it("reads the new campaign from the factory's event", async () => {
    receipt([created()]);
    expect((await findCampaign(TX, CREATOR)).toLowerCase()).toBe(CAMPAIGN);
  });

  it("looks past the other events of the transaction", async () => {
    receipt([{ address: STRANGER, topics: [pad("0x1")], data: "0x" }, created()]);
    expect((await findCampaign(TX, CREATOR)).toLowerCase()).toBe(CAMPAIGN);
  });

  // Smart wallets send several people's actions in one transaction.
  it("picks this creator's campaign out of several", async () => {
    receipt([created({ campaign: STRANGER, creator: STRANGER }), created()]);
    expect((await findCampaign(TX, CREATOR)).toLowerCase()).toBe(CAMPAIGN);
  });

  it("does not believe another contract's copy of the event", async () => {
    receipt([created({ by: STRANGER })]);
    await expect(findCampaign(TX, CREATOR)).rejects.toMatchObject({ name: "CreationFailed" });
  });

  it("reports a failed transaction", async () => {
    receipt([], "reverted");
    await expect(findCampaign(TX, CREATOR)).rejects.toMatchObject({ name: "CreationFailed", reason: "reverted" });
  });

  // Cancelling in the wallet sends another transaction in its place: it succeeds, and creates nothing.
  it("reports a cancelled transaction", async () => {
    waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason: "cancelled" });
      return { status: "success", logs: [] };
    });
    await expect(findCampaign(TX, CREATOR)).rejects.toMatchObject({ name: "CreationFailed", reason: "replaced" });
  });

  it("accepts one that was sped up", async () => {
    waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason: "repriced" });
      return { status: "success", logs: [created()] };
    });
    expect((await findCampaign(TX, CREATOR)).toLowerCase()).toBe(CAMPAIGN);
  });

  it("does not call silence a failure", async () => {
    vi.useFakeTimers();
    waitForTransactionReceipt.mockRejectedValue(new Error("timed out"));
    const answer = findCampaign(TX, CREATOR).catch((e) => e);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await answer).toMatchObject({ message: "timed out" });
  });
});
