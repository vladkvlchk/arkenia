import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCampaign, isDeclined, StillMining } from "./create";
import { CreationFailed } from "./machine";
import { createDetailsStore, type DetailsStore } from "./store";
import { ANGEL, CAMPAIGN, CHAIN_ID, DETAILS, fakeDisk, TX } from "./test-helpers";

const declined = Object.assign(new Error("no"), { name: "UserRejectedRequestError", code: 4001 });

describe("creating a campaign with its details", () => {
  let disk: ReturnType<typeof fakeDisk>;
  let store: DetailsStore;
  const findCampaign = vi.fn();
  const send = vi.fn();
  const create = () => createCampaign({ store, findCampaign }, DETAILS, send);

  beforeEach(() => {
    vi.clearAllMocks();
    disk = fakeDisk();
    store = createDetailsStore(disk.tab(), CHAIN_ID);
    send.mockResolvedValue(TX);
    findCampaign.mockResolvedValue("0xcE9ce282137528c916A15Ad5542403bfF51845ca");
  });
  afterEach(() => void vi.useRealTimers());

  it("ends with a campaign whose details wait for a signature", async () => {
    const { campaign, txHash, recordId } = await create();

    expect([campaign, txHash]).toEqual([CAMPAIGN, TX]);
    expect(findCampaign).toHaveBeenCalledWith(TX, ANGEL);
    expect(store.get(recordId!)).toMatchObject({ stage: "signing", campaign: CAMPAIGN, txHash: TX });
    expect(store.isHeld(recordId!)).toBe(false);
  });

  // On a phone, opening the wallet app may unload this page for good.
  it("has the details on disk before the wallet opens", async () => {
    send.mockImplementation(async () => {
      expect([...disk.files.values()]).toMatchObject([{ name: "Aurora Compute", stage: "wallet" }]);
      return TX;
    });
    await create();
    expect(send).toHaveBeenCalled();
  });

  it("opens the wallet within a second even if the disk hangs", async () => {
    vi.useFakeTimers();
    store = createDetailsStore({ ...disk.tab(), save: () => new Promise(() => {}) }, CHAIN_ID);
    const creating = create();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(send).toHaveBeenCalled();
    await creating;
  });

  it("keeps the sync away from the transaction meanwhile", async () => {
    findCampaign.mockImplementation(async () => {
      expect(store.all().map((r) => [r.stage, store.isHeld(r.id)])).toEqual([["mining", true]]);
      return CAMPAIGN;
    });
    await create();
  });

  it("leaves nothing behind when the person declines", async () => {
    send.mockRejectedValue(declined);
    await expect(create()).rejects.toBe(declined);
    expect(store.all()).toEqual([]);
  });

  // "The wallet did not answer" does not mean that nothing was sent.
  it("keeps the details after any other error of the wallet", async () => {
    send.mockRejectedValue(new Error("the connection to the wallet was lost"));
    await expect(create()).rejects.toThrow("lost");
    expect(store.all()).toMatchObject([{ stage: "wallet", name: "Aurora Compute" }]);
  });

  it.each(["reverted", "replaced"] as const)("reports a %s transaction, which made no campaign", async (reason) => {
    findCampaign.mockRejectedValue(new CreationFailed(reason));
    await expect(create()).rejects.toMatchObject({ name: "CreationFailed", reason });
    expect(store.all()).toEqual([]);
  });

  it("hands a slow transaction over to the sync", async () => {
    findCampaign.mockRejectedValue(new Error("timed out"));
    await expect(create()).rejects.toBeInstanceOf(StillMining);

    const [record] = store.all();
    expect(record).toMatchObject({ stage: "mining", txHash: TX });
    expect(store.isHeld(record.id)).toBe(false);
  });

  // Both tabs wait for the same receipt. The other one may have got it first, and gone on from there.
  it("does not undo what another tab has done since", async () => {
    findCampaign.mockImplementation(async () => {
      const [{ id }] = store.all();
      store.update(id, { stage: "signing", campaign: CAMPAIGN });
      store.update(id, { stage: "saving", issuedAt: "2026-12-02T12:00:00.000Z", signature: "0xsigned" });
      return CAMPAIGN;
    });
    const { recordId } = await create();
    expect(store.get(recordId!)).toMatchObject({ stage: "saving", signature: "0xsigned" });
  });

  it("only creates the campaign when there is no server for details", async () => {
    const result = await createCampaign({ findCampaign }, DETAILS, send);
    expect(result).toEqual({ campaign: CAMPAIGN, txHash: TX, recordId: undefined });
  });
});

describe("isDeclined", () => {
  it("finds the refusal however deep the libraries have wrapped it", () => {
    expect(isDeclined(declined)).toBe(true);
    expect(isDeclined(new Error("failed", { cause: new Error("failed", { cause: declined }) }))).toBe(true);
  });

  it("is not fooled by other errors", () => {
    expect(isDeclined(new Error("insufficient funds"))).toBe(false);
    expect(isDeclined(undefined)).toBe(false);
  });
});
